import type {
  AgentDefinition,
  AgentInstanceClient,
  AgentModelConfig,
  AgentRunErrorSettingTarget,
  AgentSessionTarget,
  GoalClient,
  ModelCatalog,
  ProviderAccountConfig,
} from 'memeloop';
import type { SharedModelAccount } from 'memeloop/device-network';

import { resolveWikiAgentId } from './agentDiscovery';
import type { WikiModelProvider } from './hostEnvironment';
import { getWikiAgentHost, getWikiAgentObservables, type WikiAgentDesktopHost, type WikiWorkflow, type WikiWorkflowChoice, type WikiWorkspace } from './hostEnvironment';
import { buildConversationDeepLink } from './relatedChats';
import { deviceClient } from './wikiComposerDevice';

const MAX_AGENT_DEFINITIONS = 128;
const MAX_MODEL_OPTIONS = 512;

type Call = { signal: AbortSignal };
export interface WikiExecutionDevices {
  local: { peerId: string; deviceName: string };
  selectedPeerId: string;
  peers: readonly { peerId: string; displayName: string; paired: boolean }[];
}

export interface WikiComposerHost {
  hasLocalWorkflow(conversationId: string, definitionId: string): Promise<boolean>;
  getWikiProviders(conversationId: string, options: Call): Promise<WikiModelProvider[]>;
  reviewWikiProvider(conversationId: string, providerId: string, options: Call): Promise<boolean>;
  getWorkspace(conversationId: string, options: Call): Promise<{ workspaces: readonly WikiWorkspace[]; selected: string | null }>;
  selectWorkspace(conversationId: string, workspaceId: string | null, options: Call): Promise<void>;
  getDevices(conversationId: string, options: Call): Promise<WikiExecutionDevices | undefined>;
  selectDevice(conversationId: string, peerId: string, options: Call): Promise<void>;
  getDirectory(conversationId: string, definitionId: string, peerId: string | undefined, options: Call): Promise<readonly SharedModelAccount[]>;
  getWorkflow(conversationId: string, peerId: string | undefined, options: Call): Promise<WikiWorkflow>;
  getWorkflowChoices(conversationId: string, definitionId: string, workspace: WikiWorkspace | undefined, options: Call): Promise<{
    choices: WikiWorkflowChoice[];
    current: WikiWorkflowChoice;
    switchTo(key: string, options: Call): Promise<void>;
  } | undefined>;
  goalClient(peerId?: string): GoalClient | undefined;
  saveInput(conversationId: string, definitionId: string, id: string, text: string, options: Call): Promise<void>;
  watchSelectorStyle(onChange: (rings: boolean) => void): () => void;
  subscribe(conversationId: string, definitionId: string, refresh: () => void): () => void;
  watchWorkspace(workspaceId: string, refresh: () => void): () => void;
}

/**
 * Narrow host boundary used by the example plugin. The React view does not
 * know about Electron IPC or settings storage. Tests and alternate Wiki hosts
 * can inject a compatible adapter without importing this Desktop bridge.
 */
export interface WikiAgentHostAdapter {
  composer?: WikiComposerHost;
  isReady(): boolean;
  /** Optional native bridge; otherwise views use the ordinary deep link. */
  openConversation?(conversationId: string): Promise<void>;
  getConversationTitle?(conversationId: string): Promise<string | undefined>;
  resolveAgentTarget(requestedAgentId: string | undefined, options: { signal: AbortSignal }): Promise<AgentSessionTarget>;
  listAgentDefinitions(options: { signal: AbortSignal }): Promise<readonly AgentDefinition[]>;
  createAgent(definition: AgentDefinition, options: { signal: AbortSignal }): ReturnType<AgentInstanceClient['createAgent']>;
  getAgentDefinition(definitionId: string, options: { signal: AbortSignal }): Promise<AgentDefinition | undefined>;
  getWorkflowInput(conversationId: string, definitionId: string, inputId: string, options: Call): Promise<string | undefined>;
  getModelConfig(agentId: string, definitionId: string, options: { signal: AbortSignal }): Promise<AgentModelConfig | undefined>;
  listProviderAccounts(options: { signal: AbortSignal }): Promise<readonly ProviderAccountConfig[]>;
  getProviderCatalog(options: { signal: AbortSignal }): Promise<ModelCatalog>;
  selectModel(agentId: string, selection: AgentModelConfig, options: { signal: AbortSignal }): Promise<void>;
  /** Exact Core target when available; hosts without field focus may degrade to its section. */
  openSettings(target?: AgentRunErrorSettingTarget): Promise<void>;
  logError(message: string, error: unknown): void;
}

export class WikiAgentHostUnavailableError extends Error {
  readonly code = 'wiki_agent_host_unavailable';

  constructor() {
    super('MemeLoop host services are unavailable');
    this.name = 'WikiAgentHostUnavailableError';
  }
}

function serviceWindow(): WikiAgentDesktopHost | undefined {
  return getWikiAgentHost();
}

function assertReady(): WikiAgentDesktopHost {
  const service = serviceWindow();
  if (
    !service?.agentDefinition || !service.agentInstance || !service.externalAPI ||
    !service.context || !service.deepLink
  ) throw new WikiAgentHostUnavailableError();
  return service;
}

function assertPluginHostReady(): void {
  assertReady();
  const observables = getWikiAgentObservables();
  if (!observables?.agentInstance) {
    throw new WikiAgentHostUnavailableError();
  }
}

function throwIfAborted(signal: AbortSignal): void {
  signal.throwIfAborted();
}

function boundedDefinitions(definitions: readonly AgentDefinition[]): AgentDefinition[] {
  const seen = new Set<string>();
  const result: AgentDefinition[] = [];
  for (const definition of definitions) {
    if (!definition.id || seen.has(definition.id)) continue;
    seen.add(definition.id);
    result.push(definition);
    if (result.length === MAX_AGENT_DEFINITIONS) break;
  }
  return result;
}

async function resolvedModelConfig(agentId: string, definitionId: string): Promise<AgentModelConfig | undefined> {
  const service = assertReady();
  const instance = await requireAgentInstance(service).getAgentMetadata(agentId);
  if (instance?.modelConfig) return instance.modelConfig;
  const definition = await requireAgentDefinition(service).getAgentDef(instance?.agentDefId || definitionId);
  if (definition?.modelConfig) return definition.modelConfig;
  const globalConfig = await requireExternalAPI(service).getAIConfig();
  return globalConfig.default
    ? globalConfig.default
    : undefined;
}

function logError(message: string, error: unknown) {
  void serviceWindow()?.native?.log('error', message, { error }).catch(() => undefined);
}

export function createDesktopWikiAgentHostAdapter(): WikiAgentHostAdapter {
  return {
    composer: desktopComposer(),
    async getConversationTitle(conversationId) {
      const metadata = await serviceWindow()?.agentInstance?.getAgentMetadata(conversationId);
      return metadata?.name || undefined;
    },
    ...(serviceWindow()?.deepLink
      ? {
        async openConversation(conversationId: string) {
          const service = serviceWindow();
          if (!service?.deepLink) throw new WikiAgentHostUnavailableError();
          const isTest = await service.context?.get('isTest');
          await service.deepLink.openDeepLink(buildConversationDeepLink(conversationId, isTest ? 'tidgi-test' : 'tidgi'));
        },
      }
      : {}),
    isReady: () => {
      try {
        assertPluginHostReady();
        return true;
      } catch {
        return false;
      }
    },

    async resolveAgentTarget(requestedAgentId, { signal }) {
      throwIfAborted(signal);
      const agentId = await resolveWikiAgentId(requestedAgentId, requireAgentInstance(assertReady()));
      throwIfAborted(signal);
      return { agentId, conversationId: agentId };
    },

    async listAgentDefinitions({ signal }) {
      throwIfAborted(signal);
      const definitions = await requireAgentDefinition(assertReady()).getAgentDefs();
      throwIfAborted(signal);
      return boundedDefinitions(definitions);
    },

    async createAgent(definition, { signal }) {
      throwIfAborted(signal);
      const instance = await requireAgentInstance(assertReady()).createAgent(definition.id);
      throwIfAborted(signal);
      return { id: instance.id };
    },

    async getAgentDefinition(definitionId, { signal }) {
      throwIfAborted(signal);
      const definition = await requireAgentDefinition(assertReady()).getAgentDef(definitionId);
      throwIfAborted(signal);
      return definition;
    },

    async getWorkflowInput(conversationId, definitionId, inputId, { signal }) {
      throwIfAborted(signal);
      const service = assertReady();
      const instance = await requireAgentInstance(service).getAgentMetadata(conversationId);
      throwIfAborted(signal);
      if (instance?.id !== conversationId || instance.agentDefId !== definitionId) throw new WikiAgentHostUnavailableError();
      if (instance.workflowInputs && Object.hasOwn(instance.workflowInputs, inputId)) return instance.workflowInputs[inputId];
      const definition = await requireAgentDefinition(service).getAgentDef(definitionId, conversationId);
      throwIfAborted(signal);
      if (definition?.id !== definitionId) throw new WikiAgentHostUnavailableError();
      return definition.workflowInputs && Object.hasOwn(definition.workflowInputs, inputId) ? definition.workflowInputs[inputId] : undefined;
    },

    async getModelConfig(agentId, definitionId, { signal }) {
      throwIfAborted(signal);
      const selection = await resolvedModelConfig(agentId, definitionId);
      throwIfAborted(signal);
      return selection;
    },

    async listProviderAccounts({ signal }) {
      throwIfAborted(signal);
      const accounts = await requireExternalAPI(assertReady()).getProviderAccounts();
      throwIfAborted(signal);
      return accounts;
    },

    async getProviderCatalog({ signal }) {
      throwIfAborted(signal);
      const resolution = await requireExternalAPI(assertReady()).getProviderCatalog();
      throwIfAborted(signal);
      return resolution.catalog;
    },

    async selectModel(agentId, selection, { signal }) {
      throwIfAborted(signal);
      const service = assertReady();
      const instance = await requireAgentInstance(service).getAgentMetadata(agentId);
      throwIfAborted(signal);
      if (!instance) throw new WikiAgentHostUnavailableError();
      await requireAgentInstance(service).updateAgent(agentId, {
        modelConfig: selection,
      });
      throwIfAborted(signal);
    },

    async openSettings(target) {
      const service = assertReady();
      const isTestMode = await requireContext(service).get('isTest');
      await requireDeepLink(service).openDeepLink(buildSettingsDeepLink(isTestMode === true ? 'tidgi-test' : 'tidgi', target));
    },

    logError,
  };
}

function desktopComposer(): WikiComposerHost {
  return {
    async hasLocalWorkflow(conversationId, definitionId) {
      return await assertReady().agentDefinition?.hasLocalWikiWorkflow?.(conversationId, definitionId) ?? false;
    },
    async getWikiProviders(conversationId, { signal }) {
      signal.throwIfAborted();
      return await assertReady().externalAPI?.listWikiModelProviders?.(conversationId) ?? [];
    },
    async reviewWikiProvider(conversationId, providerId, { signal }) {
      signal.throwIfAborted();
      const result = await assertReady().externalAPI?.requestWikiModelProviderBinding?.(conversationId, providerId);
      signal.throwIfAborted();
      return result === 'authorized';
    },
    async getWorkspace(conversationId, { signal }) {
      signal.throwIfAborted();
      const service = assertReady();
      const instance = requireAgentInstance(service);
      if (!service.workspace) return { workspaces: [], selected: null };
      const [all, saved] = await Promise.all([service.workspace.getWorkspacesAsList(), instance.getConversationWorkspace(conversationId)]);
      signal.throwIfAborted();
      const workspaces = all.filter(item => 'wikiFolderLocation' in item && !item.isSubWiki);
      // null is the user's deliberate "no workspace"; only undefined needs a default.
      if (saved !== undefined) return { workspaces, selected: saved };
      const wikiId = typeof $tw === 'undefined' ? '' : $tw.wiki.getTiddlerText('$:/info/tidgi/workspaceID', '');
      const currentId = wikiId || await service.workspaceView?.getActiveWikiWorkspaceId();
      const current = all.find(item => item.id === currentId);
      const selected = workspaces.find(item => item.id === (current?.isSubWiki ? current.mainWikiID : currentId))?.id ?? null;
      signal.throwIfAborted();
      if (selected) await instance.setConversationWorkspace(conversationId, selected);
      return { workspaces, selected };
    },
    async selectWorkspace(conversationId, workspaceId, { signal }) {
      signal.throwIfAborted();
      await requireAgentInstance(assertReady()).setConversationWorkspace(conversationId, workspaceId);
      signal.throwIfAborted();
    },
    async getDevices(conversationId, { signal }) {
      signal.throwIfAborted();
      const service = assertReady();
      const network = service.deviceNetwork;
      if (!network) return;
      const [local, devices, agent] = await Promise.all([
        network.getLocalIdentity(), network.listDevices(), requireAgentInstance(service).getAgentMetadata(conversationId),
      ]);
      signal.throwIfAborted();
      const peers = devices.filter(device => device.peerId !== local.peerId && device.trusted && device.capabilities.agentLoop);
      return {
        local, selectedPeerId: agent?.executionPeerId || local.peerId,
        peers: peers.map(({ peerId, displayName, trustMode }) => ({ peerId, displayName, paired: trustMode === 'local-pairing' })),
      };
    },
    async selectDevice(conversationId, peerId, { signal }) {
      signal.throwIfAborted();
      await requireAgentInstance(assertReady()).setConversationExecutionPeer(conversationId, peerId);
      signal.throwIfAborted();
    },
    async getDirectory(conversationId, definitionId, peerId, { signal }) {
      signal.throwIfAborted();
      const network = assertReady().deviceNetwork;
      if (!network) return [];
      if (!peerId) return network.listSharedModelAccounts();
      return (await deviceClient(network, peerId).listExecutionModels({ conversationId, definitionId }, { signal })).accounts;
    },
    async getWorkflow(conversationId, peerId, { signal }) {
      signal.throwIfAborted();
      const service = assertReady();
      if (!peerId) return requireAgentInstance(service).getConversationWorkflowCapabilities?.(conversationId) ?? {};
      if (!service.deviceNetwork) throw new WikiAgentHostUnavailableError();
      return await deviceClient(service.deviceNetwork, peerId).getConversationWorkflowCapabilities({ conversationId }, { signal }) ?? {};
    },
    async getWorkflowChoices(conversationId, definitionId, workspace, { signal }) {
      signal.throwIfAborted();
      const { agentBrowser, agentDefinition } = assertReady();
      if (!agentBrowser || !agentDefinition?.getWorkflowChoices) return;
      const scope = { workspaceId: workspace?.id, workspaceName: workspace?.name };
      const choices = await agentDefinition.getWorkflowChoices(conversationId, definitionId);
      signal.throwIfAborted();
      const current = choices.find(item => item.current) ?? choices.find(item => item.definitionId === definitionId && !item.wiki);
      if (!current || choices.length < 2) return;
      return {
        choices, current,
        async switchTo(key, options) {
          options.signal.throwIfAborted();
          const target = choices.find(item => item.key === key);
          if (!target || target.unavailable || current.key === key) return;
          if (target.wiki || target.restoreBase) {
            if (target.wiki && target.wiki.workspaceId !== workspace?.id) throw new Error('wiki_workflow_workspace_changed');
            await agentDefinition.selectWikiWorkflow({
              tabId: null, conversationId, expectedDefinitionId: definitionId, workspaceId: workspace?.id ?? '',
              currentKey: current.key, targetKey: target.key,
            });
            options.signal.throwIfAborted();
            return;
          }
          await agentBrowser.switchChatAssistant({
            tabId: null, expectedConversationId: conversationId, expectedDefinitionId: definitionId, definitionId: target.definitionId,
            workflow: { scope, currentKey: current.key, targetKey: target.key },
          });
          options.signal.throwIfAborted();
        },
      };
    },
    goalClient(peerId) {
      const service = assertReady();
      if (peerId) return service.deviceNetwork && deviceClient(service.deviceNetwork, peerId).goals;
      const { getGoal, startGoal, pauseGoal, resumeGoal, completeGoal } = requireAgentInstance(service);
      if (!getGoal || !startGoal || !pauseGoal || !resumeGoal || !completeGoal) return;
      return {
        get: getGoal, start: startGoal, pause: pauseGoal, resume: resumeGoal, complete: completeGoal,
      };
    },
    async saveInput(conversationId, definitionId, id, text, { signal }) {
      signal.throwIfAborted();
      const service = assertReady();
      const instance = requireAgentInstance(service);
      const agent = await instance.getAgentMetadata(conversationId);
      signal.throwIfAborted();
      if (agent?.id !== conversationId || agent.agentDefId !== definitionId) throw new WikiAgentHostUnavailableError();
      await instance.updateAgent(conversationId, {
        workflowInputs: { ...agent.workflowInputs, [id]: text },
      });
      signal.throwIfAborted();
    },
    watchSelectorStyle(onChange) {
      const reportError = (error: unknown) => { logError('Failed to read the model selector style', error); };
      const preferences = getWikiAgentObservables()?.preference?.preference$;
      if (preferences) {
        const subscription = preferences.subscribe(value => {
          if (value) onChange(value.agentSelectorStyle === 'rings');
        }, reportError);
        return () => { subscription.unsubscribe(); };
      }
      let mounted = true;
      void serviceWindow()?.preference?.get('agentSelectorStyle').then(style => {
        if (mounted) onChange(style === 'rings');
      }, reportError);
      return () => { mounted = false; };
    },
    watchWorkspace(workspaceId, refresh) {
      const incoming = getWikiAgentObservables()?.wiki?.getWikiChangeObserver$(workspaceId).subscribe(changes => {
        if (Object.values(changes).some(change => change.composerChanged)) refresh();
      });
      return () => { incoming?.unsubscribe(); };
    },
    subscribe(conversationId, _definitionId, refresh) {
      const sources = getWikiAgentObservables();
      const workflow = sources?.agentDefinition?.workflowChanged$.subscribe(refresh);
      const workspace = sources?.agentInstance?.conversationWorkspaceChanged$?.subscribe(change => {
        if (change.conversationId === conversationId) refresh();
      });
      let previousDevices: string | undefined;
      const devices = sources?.deviceNetwork?.devices$.subscribe(items => {
        const key = JSON.stringify(items.map(item => [item.peerId, item.displayName, item.trusted, item.trustMode, item.capabilities.agentLoop]));
        if (previousDevices !== undefined && previousDevices !== key) refresh();
        previousDevices = key;
      });
      let previous: string | undefined;
      const agent = sources?.agentInstance?.subscribeToAgentUpdates(conversationId).subscribe(value => {
        if (!value) return;
        const key = JSON.stringify([value.agentDefId, value.executionPeerId, value.modelConfig]);
        if (previous !== undefined && previous !== key) refresh();
        previous = key;
      });
      return () => {
        workflow?.unsubscribe();
        workspace?.unsubscribe();
        devices?.unsubscribe();
        agent?.unsubscribe();
      };
    },
  };
}

export const WIKI_AGENT_HOST_LIMITS = Object.freeze({
  agentDefinitions: MAX_AGENT_DEFINITIONS,
  modelOptions: MAX_MODEL_OPTIONS,
});

function requireAgentDefinition(service: WikiAgentDesktopHost) {
  if (!service.agentDefinition) throw new WikiAgentHostUnavailableError();
  return service.agentDefinition;
}

function requireAgentInstance(service: WikiAgentDesktopHost) {
  if (!service.agentInstance) throw new WikiAgentHostUnavailableError();
  return service.agentInstance;
}

function requireExternalAPI(service: WikiAgentDesktopHost) {
  if (!service.externalAPI) throw new WikiAgentHostUnavailableError();
  return service.externalAPI;
}

function requireContext(service: WikiAgentDesktopHost) {
  if (!service.context) throw new WikiAgentHostUnavailableError();
  return service.context;
}

function requireDeepLink(service: WikiAgentDesktopHost) {
  if (!service.deepLink) throw new WikiAgentHostUnavailableError();
  return service.deepLink;
}

function buildSettingsDeepLink(scheme: 'tidgi' | 'tidgi-test', target?: AgentRunErrorSettingTarget): string {
  const section = target?.kind === 'runtime' ? target.section === 'network' ? 'network' : 'aiAgent' : 'externalAPI';
  const url = new URL(`${scheme}://preferences/${section}`);
  if (target?.kind === 'provider') {
    url.searchParams.set('provider', target.providerId);
    url.searchParams.set('field', target.field);
  } else if (target?.kind === 'model') {
    url.searchParams.set('provider', target.providerId);
    url.searchParams.set('model', target.modelId);
    url.searchParams.set('field', 'model');
  }
  return url.toString();
}
