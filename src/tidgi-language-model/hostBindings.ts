import type { ConversationTimelinePageClient, ConversationTimelinePageRequest } from '@memeloop/react-ui/chat';
import {
  type AgentAttachmentInput,
  type AgentCommittedAttachment,
  type AgentConversationClient,
  type AgentDeviceRpcRunTurnRequest,
  type AgentInstanceClient,
  type AgentModelConfig,
  AgentRunFailure,
  type MemeLoopRunHandle,
  type MemeLoopRunStatus,
} from 'memeloop';
import { getWikiAgentHost, getWikiAgentObservables, type WikiAgentHostResult } from './hostEnvironment';
import { executionDevice, uploadToDevice } from './wikiComposerDevice';
import { waitForWikiRun } from './wikiRunStatus';

const TIMELINE_PAGE_LIMIT = 50;
const TIMELINE_PAGE_MAX_BYTES = 256 * 1024;
const DESKTOP_ATTACHMENT_CHUNK_BYTES = 256 * 1024;
const DESKTOP_ATTACHMENT_TOTAL_BYTES = 64 * 1024 * 1024;

export function createSecureBrowserUuid(): string {
  const cryptoProvider = typeof globalThis.crypto === 'object' ? globalThis.crypto : undefined;
  if (typeof cryptoProvider?.randomUUID === 'function') return cryptoProvider.randomUUID();
  if (typeof cryptoProvider?.getRandomValues !== 'function') {
    throw new Error('secure_random_unavailable');
  }
  const values = new Uint32Array(4);
  cryptoProvider.getRandomValues(values);
  if (values.every(value => value === 0)) throw new Error('secure_random_unavailable');
  return Array.from(values, value => value.toString(16).padStart(8, '0')).join('-');
}

/** Keep File reads lazy so the host upload bridge controls the byte budget. */
export function createFileAttachmentSource(file: File): AgentAttachmentInput {
  return {
    kind: 'source',
    filename: file.name,
    mimeType: file.type || 'application/octet-stream',
    totalBytes: file.size,
    async readChunk(offset, maxBytes, options) {
      options?.signal?.throwIfAborted();
      if (offset >= file.size) return null;
      const data = new Uint8Array(await file.slice(offset, Math.min(file.size, offset + maxBytes)).arrayBuffer());
      options?.signal?.throwIfAborted();
      return data;
    },
  };
}

export function createWikiAgentInstanceClient(): AgentInstanceClient {
  return {
    async createAgent(definitionId, options) {
      options?.signal?.throwIfAborted();
      const instance = await requireAgentInstance().createAgent(definitionId, { preview: options?.preview });
      options?.signal?.throwIfAborted();
      return { id: instance.id };
    },
    async fetchAgent(agentId, options) {
      options?.signal?.throwIfAborted();
      const agent = await requireAgentInstance().getAgentMetadata(agentId);
      options?.signal?.throwIfAborted();
      if (!agent) throw new Error(`Agent not found: ${agentId}`);
      return agent;
    },
    async updateAgent(agentId, data, options) {
      options?.signal?.throwIfAborted();
      const agent = await requireAgentInstance().updateAgent(agentId, data);
      options?.signal?.throwIfAborted();
      return agent;
    },
    async cancelAgent(agentId, options) {
      options?.signal?.throwIfAborted();
      const candidates = [...activeRuns].filter(run => run.conversationId === agentId);
      const active = candidates.find(run => run.state === 'running') ?? candidates.find(run => run.state !== 'preparing') ?? candidates.at(0);
      if (active) await active.cancel();
      else {
        const instance = requireAgentInstance();
        if (instance.getActiveAgentRun) {
          const current = await instance.getActiveAgentRun(agentId);
          options?.signal?.throwIfAborted();
          if (current?.conversationId === agentId) await instance.cancelAgentRun(current.runId);
        } else await instance.cancelAgent(agentId);
      }
      options?.signal?.throwIfAborted();
    },
    async deleteAgent(agentId, options) {
      options?.signal?.throwIfAborted();
      await requireAgentInstance().deleteAgent(agentId);
      options?.signal?.throwIfAborted();
    },
    subscribeToUpdates(agentId, listener) {
      const observable = getWikiAgentObservables()?.agentInstance;
      if (!observable) throw new Error('wiki_agent_observables_unavailable');
      const subscription = observable.subscribeToAgentUpdates(agentId).subscribe(update => {
        if (update) listener(update);
      });
      return () => {
        subscription.unsubscribe();
      };
    },
    async getAgentFrameworkId(agentId, options) {
      const agent = await this.fetchAgent(agentId, options);
      return agent.agentDefId;
    },
    async getFrameworkConfigSchema(frameworkId, options) {
      options?.signal?.throwIfAborted();
      const schema = await requireAgentInstance().getFrameworkConfigSchema(frameworkId);
      options?.signal?.throwIfAborted();
      return schema;
    },
  };
}

export function createWikiAgentConversationClient(): AgentConversationClient {
  return {
    async getMessagePage(conversationId, options, callOptions) {
      callOptions?.signal?.throwIfAborted();
      const page = await requireAgentInstance().getAgentMessagePage(conversationId, options);
      callOptions?.signal?.throwIfAborted();
      return page;
    },
    async getMessageWindowAround(request, options) {
      options?.signal?.throwIfAborted();
      const page = await requireAgentInstance().getAgentMessageWindowAround(request);
      options?.signal?.throwIfAborted();
      return page;
    },
    async getTurnDetail(request, options) {
      options?.signal?.throwIfAborted();
      const detail = await requireAgentInstance().getAgentTurnDetail(request);
      options?.signal?.throwIfAborted();
      return detail;
    },
    async continueConversation(conversationId, requestId, options) {
      await withExecution(conversationId, options?.signal, async ({ instance, remote, modelConfig, wait }) => {
        const handle = remote
          ? await remote.client.continueConversation({ conversationId, requestId, modelConfig })
          : await instance.continueAgentConversation(conversationId, requestId);
        await wait(handle, requestId);
      });
    },
    async sendMessage(conversationId, content, attachment, wikiTiddlers, options) {
      await withExecution(conversationId, options?.signal, async ({ instance, definitionId, remote, modelConfig, wait, signal }) => {
        const staged = await stageAttachment(attachment, conversationId, signal);
        try {
          signal.throwIfAborted();
          const requestId = `wiki-agent:request:${createSecureBrowserUuid()}`;
          const turnId = `wiki-agent:turn:${createSecureBrowserUuid()}`;
          const request = unwrap(await instance.prepareAgentDeviceRpcRunTurnForRenderer({
            target: remote ? { kind: 'remote', peerId: remote.peerId } : { kind: 'local' },
            provenance: { conversationId, definitionId, requestId, turnId },
            message: content,
            ...(modelConfig && { modelConfig }),
            ...(options?.sendMode === undefined ? {} : { sendMode: options.sendMode }),
            ...(staged && { attachment: staged.attachment }),
            ...(wikiTiddlers === undefined ? {} : { wikiTiddlers }),
          }));
          signal.throwIfAborted();
          if (remote) {
            for (const reference of request.userMessage?.attachments ?? []) {
              await uploadToDevice(instance, remote.client, conversationId, reference, signal);
            }
          }
          signal.throwIfAborted();
          const handle = remote ? await remote.client.runTurn(request) : unwrap(await instance.executeAgentRunForRenderer(request));
          await wait(handle, requestId, turnId);
        } finally {
          if (staged?.scope) await instance.abortAgentAttachmentUpload(staged.scope).catch(() => undefined);
        }
      });
    },
    subscribeToMessages(conversationId, listener) {
      const observable = getWikiAgentObservables()?.agentInstance;
      if (!observable) throw new Error('wiki_agent_observables_unavailable');
      const subscription = observable.subscribeToConversationUpdates(conversationId).subscribe(update => {
        listener(update);
      });
      return () => {
        subscription.unsubscribe();
      };
    },
    async deleteTurn(request, options) {
      return withExecution(request.conversationId, options?.signal, ({ instance, remote }) =>
        remote ? remote.client.deleteTurn(request) : instance.deleteConversationTurn(request), false);
    },
    async retryTurn(request, options) {
      return withExecution(request.conversationId, options?.signal, async ({ instance, remote, modelConfig, wait }) => {
        const response = remote ? await remote.client.retryTurn({ ...request, modelConfig }) : await instance.retryConversationTurn(request);
        await wait(response, request.requestId, request.newTurnId);
        return response;
      });
    },
  };
}

/**
 * Move a browser `File` into the Desktop-owned attachment store before a run
 * is prepared. The renderer reads lazy, bounded chunks only; it never exposes
 * a whole file to the plugin or to a device transport.
 */
async function stageAttachment(
  attachment: AgentAttachmentInput | undefined,
  conversationId: string,
  signal: AbortSignal | undefined,
): Promise<{ attachment: AgentCommittedAttachment; scope?: { conversationId: string; uploadId: string } } | undefined> {
  if (attachment === undefined) return;
  if (attachment.kind === 'committed') return { attachment };
  signal?.throwIfAborted();
  if (attachment.totalBytes > DESKTOP_ATTACHMENT_TOTAL_BYTES) {
    throw new RangeError('attachment exceeds Desktop upload limit');
  }
  const instance = requireAgentInstance();
  const upload = await instance.beginAgentAttachmentUpload({
    conversationId,
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    totalBytes: attachment.totalBytes,
    ...(attachment.sha256 === undefined ? {} : { sha256: attachment.sha256 }),
  });
  const scope = { conversationId, uploadId: upload.uploadId };
  try {
    let offset = 0;
    while (offset < attachment.totalBytes) {
      signal?.throwIfAborted();
      const maximum = Math.min(DESKTOP_ATTACHMENT_CHUNK_BYTES, attachment.totalBytes - offset);
      const data = await attachment.readChunk(offset, maximum, { signal });
      signal?.throwIfAborted();
      if (!data || data.byteLength === 0 || data.byteLength > maximum) {
        throw new Error('attachment source returned an invalid chunk');
      }
      const written = await instance.writeAgentAttachmentChunk({ ...scope, offset, data });
      if (written.nextOffset !== offset + data.byteLength) throw new Error('attachment upload offset diverged');
      offset = written.nextOffset;
    }
    signal?.throwIfAborted();
    const committed = await instance.commitAgentAttachmentUpload(scope);
    if (committed.reference.size !== attachment.totalBytes) throw new Error('attachment committed size diverged');
    return { attachment: committed, scope };
  } catch (error) {
    await instance.abortAgentAttachmentUpload(scope).catch(() => undefined);
    throw error;
  }
}

export function createWikiConversationTimelineClient(): ConversationTimelinePageClient {
  return {
    async getPage(request: ConversationTimelinePageRequest, options) {
      options.signal.throwIfAborted();
      if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > TIMELINE_PAGE_LIMIT) {
        throw new RangeError(`Timeline pages are limited to ${TIMELINE_PAGE_LIMIT} entries`);
      }
      if (!Number.isSafeInteger(request.maxBytes) || request.maxBytes < 1 || request.maxBytes > TIMELINE_PAGE_MAX_BYTES) {
        throw new RangeError(`Timeline pages are limited to ${TIMELINE_PAGE_MAX_BYTES} bytes`);
      }
      const page = await requireAgentInstance().getAgentConversationTimelinePage(request.conversationId, {
        limit: request.limit,
        maxBytes: request.maxBytes,
        expectedRevision: request.expectedRevision,
        beforeCursor: request.beforeCursor,
        afterCursor: request.afterCursor,
        aroundEntryIndex: request.aroundEntryIndex,
      });
      options.signal.throwIfAborted();
      return page;
    },
  };
}

export async function resolveAskQuestion(conversationId: string, questionId: string, answer: string): Promise<void> {
  await requireAgentInstance().resolveAskQuestion(conversationId, questionId, answer);
}

function requireAgentInstance() {
  const instance = getWikiAgentHost()?.agentInstance;
  if (!instance) throw new Error('wiki_agent_host_unavailable');
  return instance;
}

function unwrap<T>(result: WikiAgentHostResult<T>): T {
  if (result.kind === 'success') return result.value;
  throw new AgentRunFailure(result.error);
}

interface ActiveRun {
  conversationId: string;
  state: MemeLoopRunStatus['state'] | 'preparing';
  cancel(): Promise<unknown>;
}

// Instance and conversation clients are created separately, and a sidebar and
// full view may control the same conversation. Prefer its running turn to a queue.
const activeRuns = new Set<ActiveRun>();
const runListeners = new Set<() => void>();

export function subscribeToWikiRuns(listener: () => void) {
  runListeners.add(listener);
  return () => { runListeners.delete(listener); };
}

export function hasWikiRun(conversationId: string) {
  return [...activeRuns].some(run => run.conversationId === conversationId);
}

type Remote = Awaited<ReturnType<typeof executionDevice>>;

export interface WikiBranchSubmission {
  request: AgentDeviceRpcRunTurnRequest;
  peerId: string | null;
  runId?: string;
}

/** Reuse the normal execution target, attachment, cancellation and status
 * pipeline, but never regenerate the host's durable replacement request. */
export async function runWikiBranch(
  submission: WikiBranchSubmission,
  acknowledge: (handle: MemeLoopRunHandle, finished: boolean) => Promise<void>,
  signal: AbortSignal,
) {
  const { request, peerId, runId } = submission;
  const { conversationId, requestId, turnId } = request;
  await withExecution(conversationId, signal, async ({ instance, remote, wait, signal: active }) => {
    let handle: MemeLoopRunHandle;
    if (runId) {
      handle = { runId, conversationId, requestId, turnId, state: 'accepted' };
    } else {
      if (remote) {
        for (const reference of request.userMessage?.attachments ?? []) {
          await uploadToDevice(instance, remote.client, conversationId, reference, active);
        }
      }
      active.throwIfAborted();
      handle = remote ? await remote.client.runTurn(request) : unwrap(await instance.executeAgentRunForRenderer(request));
      if (!handle.runId || handle.conversationId !== conversationId || handle.requestId !== requestId || handle.turnId !== turnId) {
        throw new Error('wiki_branch_run_mismatch');
      }
      // Preserve even a late admission. Reloading should only resume observation.
      await acknowledge(handle, false);
    }
    await wait(handle, requestId, turnId, async () => {
      await remote?.sync(active);
      await acknowledge(handle, true);
    });
  }, true, peerId);
}

async function withExecution<T>(
  conversationId: string,
  signal = new AbortController().signal,
  execute: (context: {
    signal: AbortSignal;
    instance: ReturnType<typeof requireAgentInstance>;
    definitionId: string;
    remote: Remote;
    modelConfig?: AgentModelConfig;
    wait: (handle: MemeLoopRunHandle, requestId: string, turnId?: string, onTerminal?: () => Promise<void>) => Promise<void>;
  }) => Promise<T>,
  pinModel = true,
  pinnedPeer?: string | null,
): Promise<T> {
  signal.throwIfAborted();
  const instance = requireAgentInstance();
  const agent = await instance.getAgentMetadata(conversationId);
  signal.throwIfAborted();
  if (!agent || agent.closed || agent.id !== conversationId) throw new Error('agent_conversation_not_found');
  const remote = await executionDevice(getWikiAgentHost()!, conversationId, agent.executionPeerId);
  signal.throwIfAborted();
  if (pinnedPeer !== undefined && (remote?.peerId ?? null) !== pinnedPeer) throw new Error('wiki_branch_execution_target_changed');
  const modelConfig = remote && pinModel && pinnedPeer === undefined ? await instance.pinConversationModelConfig(conversationId) : undefined;
  await remote?.sync(signal);
  signal.throwIfAborted();
  const stop = new AbortController();
  const run: ActiveRun = {
    conversationId,
    state: 'preparing',
    cancel() {
      stop.abort();
      return Promise.resolve();
    },
  };
  const executionSignal = AbortSignal.any([signal, stop.signal]);
  if (pinModel) {
    activeRuns.add(run);
    for (const listener of runListeners) listener();
  }
  try {
    const result = await execute({
      signal: executionSignal, instance, definitionId: agent.agentDefId, remote, modelConfig,
      async wait(handle, requestId, turnId, onTerminal) {
        if (!handle.runId || handle.conversationId !== conversationId ||
          handle.requestId !== requestId || (turnId && handle.turnId !== turnId)) {
          throw new Error('durable_agent_run_identity_mismatch');
        }
        const { runId } = handle;
        let cancellation: Promise<unknown> | undefined;
        run.state = handle.state;
        run.cancel = () => cancellation ??= remote ? remote.client.cancel({ runId }) : instance.cancelAgentRun(runId);
        // Only the Stop command cancels a durable run. The view can disappear
        // while admission is in flight or while the host is executing it.
        if (stop.signal.aborted) await run.cancel();
        await waitForRun(run, handle, executionSignal, !!remote, async () =>
          remote ? (await remote.client.getRunStatus({ runId }, { signal: executionSignal })).status ?? undefined : instance.getAgentRunStatus(runId), onTerminal);
      },
    });
    signal.throwIfAborted();
    return result;
  } finally {
    if (activeRuns.delete(run)) for (const listener of runListeners) listener();
    // A terminal failure or cancellation may also have appended events.
    if (remote && pinnedPeer === undefined && !signal.aborted) {
      await remote.sync(signal).catch((error: unknown) => {
        void getWikiAgentHost()?.native?.log('warn', 'Failed to sync remote Wiki conversation', { conversationId, error }).catch(() => undefined);
      });
    }
  }
}

async function waitForRun(
  run: ActiveRun,
  handle: MemeLoopRunHandle,
  signal: AbortSignal,
  remote: boolean,
  load: () => Promise<MemeLoopRunStatus | undefined>,
  onTerminal?: () => Promise<void>,
) {
  const status = await waitForWikiRun(handle, signal, remote, load, state => { run.state = state; });
  signal.throwIfAborted();
  await onTerminal?.();
  if (status.state === 'failed') {
    if (status.error) throw new AgentRunFailure(status.error);
    throw new Error('agent_run_failed');
  }
  if (status.state === 'cancelled') throw new Error('agent_run_cancelled');
}
