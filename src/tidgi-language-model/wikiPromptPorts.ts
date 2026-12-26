import { deepEquals } from '@rjsf/utils';
import {
  assertPersonaContributions,
  type PersonaContributions,
  type PromptPreviewAuditDetailChunk,
  type PromptPreviewAuditDetailRequest,
  type PromptPreviewAuditPage,
  type PromptPreviewAuditPageRequest,
  type PromptPreviewAuditReleaseRequest,
  PromptPreviewController,
  type PromptPreviewPreparedExecution,
  type PromptPreviewPrepareRequest,
  resolvePromptSource,
} from 'memeloop';
import { createSecureBrowserUuid } from './hostBindings';
import { getWikiAgentHost, type WikiAgentDesktopHost } from './hostEnvironment';

type Instance = NonNullable<WikiAgentDesktopHost['agentInstance']>;
export interface WikiPromptBridge extends Pick<Instance, 'getAgentMetadata' | 'updateAgent' | 'getPersonaContributionsSchema'> {
  preparePromptPreviewExecutionModelRequest(input: PromptPreviewPrepareRequest): Promise<PromptPreviewPreparedExecution>;
  cancelPromptPreview(requestId: string, conversationId: string): Promise<void>;
  getPromptPreviewAuditPage(input: PromptPreviewAuditPageRequest): Promise<PromptPreviewAuditPage>;
  getPromptPreviewAuditDetail(input: PromptPreviewAuditDetailRequest): Promise<PromptPreviewAuditDetailChunk>;
  releasePromptPreviewAuditSession(input: PromptPreviewAuditReleaseRequest): Promise<void>;
}

export function wikiPromptPorts() {
  const host = getWikiAgentHost();
  const instance = host?.agentInstance as WikiPromptBridge | undefined;
  const definitions = host?.agentDefinition;
  if (!instance || !definitions) return;
  return { instance, definitions };
}

export type WikiPromptPorts = NonNullable<ReturnType<typeof wikiPromptPorts>>;

export async function readWikiPrompt(
  { instance, definitions }: WikiPromptPorts,
  conversationId: string,
  definitionId: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const agent = await instance.getAgentMetadata(conversationId);
  signal.throwIfAborted();
  if (agent?.id !== conversationId || agent.agentDefId !== definitionId) throw new Error('wiki_prompt_binding_changed');
  const definition = await definitions.getAgentDef(definitionId, conversationId);
  signal.throwIfAborted();
  if (!definition || definition.id !== definitionId) throw new Error('wiki_prompt_definition_missing');
  if (definition.contributions !== undefined) assertPersonaContributions(definition.contributions);
  if (agent.contributions !== undefined) assertPersonaContributions(agent.contributions);
  return { workflow: definition.workflow, inherited: definition.contributions, overrides: agent.contributions };
}

export type WikiPromptSnapshot = Awaited<ReturnType<typeof readWikiPrompt>>;

/** Inheritance is for display only. Never write host defaults, inputs or grants back to the conversation. */
export function visibleContributions({ inherited, overrides }: WikiPromptSnapshot) {
  return resolvePromptSource({ contributions: inherited }, { contributions: overrides }).contributions;
}

/** An explicit override equal to a default is still a change to the saved state. */
export async function saveWikiPrompt(
  ports: WikiPromptPorts,
  conversationId: string,
  definitionId: string,
  original: WikiPromptSnapshot,
  contributions: PersonaContributions,
  signal: AbortSignal,
) {
  assertPersonaContributions(contributions);
  const current = await readWikiPrompt(ports, conversationId, definitionId, signal);
  signal.throwIfAborted();
  // Persistence may reorder object keys, but tree order and explicit empty overrides matter.
  if (!deepEquals(current, original)) throw new Error('wiki_prompt_config_changed');
  await ports.instance.updateAgent(conversationId, { contributions });
  signal.throwIfAborted();
}

/** Core validates page bounds and revisions and releases stale or closed audit sessions. */
export function createWikiPromptController(instance: WikiPromptBridge) {
  return new PromptPreviewController({
    previewClient: {
      async getAuditPage(request, { signal }) {
        signal.throwIfAborted();
        const page = await instance.getPromptPreviewAuditPage(request);
        signal.throwIfAborted();
        return page;
      },
      async getAuditDetail(request, { signal }) {
        signal.throwIfAborted();
        const detail = await instance.getPromptPreviewAuditDetail(request);
        signal.throwIfAborted();
        return detail;
      },
      releaseAuditSession(request) {
        void instance.releasePromptPreviewAuditSession(request).catch(() => undefined);
      },
    },
    async prepareExecutionModelRequest(conversationId, _contributions, { inputText, signal, source }) {
      signal.throwIfAborted();
      const requestId = createSecureBrowserUuid();
      const cancel = () => {
        void instance.cancelPromptPreview(requestId, conversationId).catch(() => undefined);
      };
      signal.addEventListener('abort', cancel, { once: true });
      try {
        // The host resolves saved prompts and history. Return even a late handle
        // to Core so it can release that exact session instead of leaking it.
        return await instance.preparePromptPreviewExecutionModelRequest({
          requestId,
          conversationId,
          ...(source ? { source } : inputText?.trim() ? { inputText } : {}),
        });
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    },
  });
}
