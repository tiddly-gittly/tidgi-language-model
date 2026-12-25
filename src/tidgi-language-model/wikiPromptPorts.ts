import {
  type AgentFrameworkConfig,
  type PromptPreviewAuditDetailChunk,
  type PromptPreviewAuditDetailRequest,
  type PromptPreviewAuditPage,
  type PromptPreviewAuditPageRequest,
  type PromptPreviewAuditReleaseRequest,
  PromptPreviewController,
  type PromptPreviewPreparedExecution,
  type PromptPreviewPrepareRequest,
} from 'memeloop';
import { mergeAgentToolsIntoFrameworkConfig } from 'memeloop/tools';
import { createSecureBrowserUuid } from './hostBindings';
import { getWikiAgentHost, type WikiAgentDesktopHost } from './hostEnvironment';

type Instance = NonNullable<WikiAgentDesktopHost['agentInstance']>;
export interface WikiPromptBridge extends Pick<Instance, 'getAgentMetadata' | 'updateAgent' | 'getFrameworkConfigSchema'> {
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
  const definition = await definitions.getAgentDef(definitionId);
  signal.throwIfAborted();
  if (!definition || definition.id !== definitionId) throw new Error('wiki_prompt_definition_missing');
  const config = mergeAgentToolsIntoFrameworkConfig(agent.agentFrameworkConfig ?? definition.agentFrameworkConfig, definition.agentTools);
  const framework = definition.agentFrameworkID ?? definition.loopId ?? 'agent-tool-loop';
  return { config, framework };
}

/** Re-read the effective config before writing so a stale editor cannot replace another edit. */
export async function saveWikiPrompt(
  ports: WikiPromptPorts,
  conversationId: string,
  definitionId: string,
  original: AgentFrameworkConfig,
  config: AgentFrameworkConfig,
  signal: AbortSignal,
) {
  const current = await readWikiPrompt(ports, conversationId, definitionId, signal);
  signal.throwIfAborted();
  if (JSON.stringify(current.config) !== JSON.stringify(original)) throw new Error('wiki_prompt_config_changed');
  await ports.instance.updateAgent(conversationId, { agentFrameworkConfig: config });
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
    async prepareExecutionModelRequest(conversationId, _config, { inputText, signal }) {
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
          requestId, conversationId, ...(inputText?.trim() ? { inputText } : {}),
        });
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    },
  });
}
