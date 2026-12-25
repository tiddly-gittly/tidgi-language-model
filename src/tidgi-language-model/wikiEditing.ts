import {
  AgentRunFailure,
  type AgentSessionSnapshot,
  type ConversationBranchState,
  type ConversationEditingPort,
  type ConversationForkRequest,
  type ConversationTimelinePageSuccess,
  createConversationEditingAdapter,
  type MemeLoopRunHandle,
} from 'memeloop';
import { useEffect, useMemo, useState } from 'react';
import { createSecureBrowserUuid, runWikiBranch, type WikiBranchSubmission } from './hostBindings';
import { getWikiAgentHost, type WikiAgentDesktopHost } from './hostEnvironment';

type EditingService = NonNullable<WikiAgentDesktopHost['agentInstance']> & Omit<ConversationEditingPort, 'getPendingConversationBranchReplacement'>;
interface WikiBranchHost {
  stageWikiBranch(input: ConversationForkRequest, draftRevision: number): Promise<string>;
  preparePendingWikiBranch(conversationId: string): Promise<WikiBranchSubmission | null>;
  acknowledgeWikiBranch(handle: MemeLoopRunHandle, finished: boolean): Promise<void>;
}

function branchHost() {
  const host = getWikiAgentHost()?.agentInstance as Partial<WikiBranchHost> | undefined;
  return host?.stageWikiBranch && host.preparePendingWikiBranch && host.acknowledgeWikiBranch ? host as WikiBranchHost : undefined;
}

export function useWikiBranchRecovery(
  conversationId: string,
  open: (id: string) => Promise<void>,
  onError: (error: unknown) => void,
) {
  const host = branchHost();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'checking' | 'running' | 'failed' | 'idle'>(host ? 'checking' : 'idle');
  useEffect(() => {
    if (!host) return;
    const abort = new AbortController();
    const { signal } = abort;
    async function resume(service: WikiBranchHost) {
      setState('checking');
      const submission = await service.preparePendingWikiBranch(conversationId);
      if (signal.aborted || !submission) return;
      // Reopening the original Wiki entry after a crash must find the
      // already-created target, not fork another conversation.
      if (submission.request.conversationId !== conversationId) {
        await open(submission.request.conversationId);
        return;
      }
      setState('running');
      await runWikiBranch(submission, (handle, finished) => service.acknowledgeWikiBranch(handle, finished), signal);
    }
    void resume(host).then(() => {
      if (!signal.aborted) setState('idle');
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      onError(error);
      setState('failed');
    });
    return () => { abort.abort(); };
  }, [attempt, conversationId, host, open, onError]);
  return { state, retry: () => { setAttempt(previous => previous + 1); } };
}

function editingService() {
  const service = getWikiAgentHost()?.agentInstance as (Partial<ConversationEditingPort> & NonNullable<WikiAgentDesktopHost['agentInstance']>) | undefined;
  return service?.loadConversationEditSource && service.saveConversationEditDraft && service.forkConversation && service.getConversationBranches
    ? service as EditingService
    : undefined;
}

async function isLocal(peerId?: string) {
  return !peerId || peerId === (await getWikiAgentHost()?.deviceNetwork?.getLocalIdentity())?.peerId;
}

// Local-only compatibility for Desktop versions without a branch outbox.
async function acceptWikiBranch(service: EditingService, request: ConversationForkRequest) {
  const { targetConversationId: conversationId, replacementMessageId: turnId, requestId, text } = request;
  const target = await service.getAgentMetadata(conversationId);
  if (target?.id !== conversationId || target.closed || !await isLocal(target.executionPeerId)) throw new Error('wiki_branch_target_unavailable');
  const prepared = await service.prepareAgentDeviceRpcRunTurnForRenderer({
    target: { kind: 'local' },
    provenance: { conversationId, turnId, requestId, definitionId: target.agentDefId },
    message: text,
  });
  if (prepared.kind !== 'success') throw new AgentRunFailure(prepared.error);
  const matches = (value: { conversationId: string; requestId: string; turnId: string }) =>
    value.conversationId === conversationId && value.turnId === turnId && value.requestId === requestId;
  if (!matches(prepared.value)) throw new Error('wiki_branch_request_mismatch');
  const accepted = await service.executeAgentRunForRenderer(prepared.value);
  if (accepted.kind !== 'success') throw new AgentRunFailure(accepted.error);
  if (!matches(accepted.value) || !accepted.value.runId) throw new Error('wiki_branch_run_mismatch');
}

export function useWikiEditing(
  conversationId: string,
  snapshot: AgentSessionSnapshot,
  timeline: ConversationTimelinePageSuccess | undefined,
  open: (conversationId: string, messageId?: string) => Promise<void>,
  onError: (error: unknown) => void,
) {
  const service = editingService();
  const durable = branchHost();
  const peer = snapshot.agent?.executionPeerId;
  const [localPeer, setLocalPeer] = useState<string>();
  const [branches, setBranches] = useState<ConversationBranchState[]>([]);
  useEffect(() => {
    if (durable || !service || !peer) return;
    let active = true;
    void isLocal(peer).then(local => {
      if (active) setLocalPeer(local ? peer : undefined);
    }).catch(onError);
    return () => { active = false; };
  }, [durable, peer, service, onError]);
  const enabled = service && snapshot.agent?.id === conversationId && (durable !== undefined || !peer || peer === localPeer);
  const ids = JSON.stringify([...new Set([
    ...snapshot.messages.filter(item => item.role === 'user').map(item => item.messageId),
    ...(timeline?.items.flatMap(item => item.kind === 'message' && item.role === 'user' ? [item.messageId] : []) ?? []),
  ])]);
  const running = snapshot.agent?.status.state === 'working';
  // Ignore streaming token revisions; refresh on a changed window, idle
  // revision or focus (a branch may have been created in another renderer).
  const idleRevision = running ? undefined : snapshot.revision;
  useEffect(() => {
    if (!enabled || running) return;
    const messageIds = JSON.parse(ids) as string[];
    let generation = 0;
    const refresh = () => {
      const current = ++generation;
      void service.getConversationBranches(conversationId, messageIds).then(result => {
        if (current === generation) setBranches(result);
      }).catch((error: unknown) => {
        if (current === generation) onError(error);
      });
    };
    if (!messageIds.length) {
      setBranches([]);
      return;
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      generation++;
      window.removeEventListener('focus', refresh);
    };
  }, [enabled, service, conversationId, ids, running, idleRevision, onError]);

  // Keep Core's pending fork identity across focus and branch-list updates.
  const editing = useMemo(() => {
    if (!enabled) return;
    const create = (revision: number) => createConversationEditingAdapter({
      conversationId,
      port: durable ? {
        loadConversationEditSource: (id, messageId) => service.loadConversationEditSource(id, messageId),
        saveConversationEditDraft: input => service.saveConversationEditDraft(input),
        forkConversation: input => durable.stageWikiBranch(input, revision),
      } : service,
      createId: createSecureBrowserUuid,
      branches: [],
      switchBranch: open,
      acceptBranch: async (request, draftRevision) => {
        if (!durable) {
          await acceptWikiBranch(service, request);
          if (draftRevision > 0) {
            // A conflicting write belongs to another editor; never overwrite it
            // or make the user resubmit an already accepted run.
            await service.saveConversationEditDraft({
              conversationId, messageId: request.messageId, text: null, expectedRevision: draftRevision,
            }).catch(onError);
          }
        }
        await open(request.targetConversationId);
      },
    });
    let revision = 0;
    let adapter = create(revision);
    // Core's fork port doesn't carry the draft revision. Bind the revision
    // on submit so it can be committed with the fork in one transaction.
    return {
      ...adapter,
      submit(messageId: string, text: string, sourceRevision: string, draftRevision: number) {
        if (durable && revision !== draftRevision) {
          revision = draftRevision;
          adapter = create(revision);
        }
        return adapter.submit(messageId, text, sourceRevision, draftRevision);
      },
    };
  }, [conversationId, enabled, durable, service, open, onError]);
  return useMemo(() => editing && { ...editing, branches }, [editing, branches]);
}
