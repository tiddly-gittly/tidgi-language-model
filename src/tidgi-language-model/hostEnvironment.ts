import type {
  AgentCommittedAttachment,
  AgentConversationMessagePage,
  AgentConversationMessagePageOptions,
  AgentConversationMessageWindowRequest,
  AgentConversationMessageWindowResult,
  AgentConversationUpdate,
  AgentDefinition,
  AgentDeviceRpcDeleteTurnRequest,
  AgentDeviceRpcDeleteTurnResponse,
  AgentDeviceRpcGetTurnDetailRequest,
  AgentDeviceRpcGetTurnDetailResponse,
  AgentDeviceRpcRetryTurnRequest,
  AgentDeviceRpcRetryTurnResponse,
  AgentDeviceRpcRunTurnRequest,
  AgentInstanceClient,
  AgentModelConfig,
  AgentRunError,
  AgentRuntimeView,
  AttachmentReference,
  ConversationTimelinePage,
  Device,
  GetConversationTimelinePageOptions,
  GoalClient,
  LoopScriptCapabilities,
  MemeLoopRunHandle,
  MemeLoopRunStatus,
  ModelCatalog,
  ProviderAccountConfig,
  RemoteAgentExecuteRequest,
} from 'memeloop';
import type { SharedModelAccount } from 'memeloop/device-network';

export interface WikiWorkflow extends LoopScriptCapabilities {
  workflowId?: string;
  defaultSendMode?: string;
}

export interface WikiWorkflowChoice {
  key: string;
  definitionId: string;
  assistant: string;
  unavailable?: boolean;
  current?: boolean;
  restoreBase?: boolean;
  wiki?: { workspaceId: string; title: string; description?: string; plugin?: string; version?: string; approved: boolean };
  scriptName?: string;
  builtinId?: string;
}

type WorkflowScope = { workspaceId?: string; workspaceName?: string };

export interface WikiWorkspace {
  id: string;
  name: string;
  wikiFolderLocation?: string;
  isSubWiki?: boolean;
  mainWikiID?: string;
}

export interface WikiModelProvider {
  providerId: string;
  workspaceId: string;
  name: string;
  plugin: string;
  models: ProviderAccountConfig['models'];
  authorized: boolean;
}

export interface WikiAgentDesktopHost {
  workspace?: { getWorkspacesAsList(): Promise<readonly WikiWorkspace[]> };
  workspaceView?: { getActiveWikiWorkspaceId(): Promise<string | undefined> };
  preference?: { get(key: 'agentSelectorStyle'): Promise<'dropdowns' | 'rings' | undefined> };
  deviceNetwork?: {
    getLocalIdentity(): Promise<{ peerId: string; deviceName: string }>;
    listDevices(): Promise<readonly Device[]>;
    listSharedModelAccounts(): Promise<readonly SharedModelAccount[]>;
    sendRpc(peerId: string, method: string, parameters: unknown, options?: { operationId: string }): Promise<unknown>;
    syncWithDevice(peerId: string, options: { conversationIds: string[]; operationId: string }): Promise<{ complete: boolean }>;
    abortOperation(operationId: string): Promise<void>;
    finishOperation(operationId: string): Promise<void>;
  };
  agentDefinition?: {
    hasLocalWikiWorkflow?(conversationId: string, definitionId: string): Promise<boolean>;
    getWorkflowChoices?(conversationId: string, expectedDefinitionId: string): Promise<WikiWorkflowChoice[]>;
    selectWikiWorkflow(request: {
      conversationId: string; expectedDefinitionId: string; tabId: null; workspaceId: string; currentKey: string; targetKey: string;
    }): Promise<boolean>;
    getAgentDefs(): Promise<readonly AgentDefinition[]>;
    getAgentDef(definitionId: string, conversationId?: string): Promise<AgentDefinition | undefined>;
  };
  agentBrowser?: {
    switchChatAssistant(request: {
      tabId: null;
      expectedConversationId: string;
      expectedDefinitionId: string;
      definitionId: string;
      workflow: { currentKey: string; targetKey: string; scope: WorkflowScope };
    }): Promise<{ agentId: string; agentDefinitionId: string }>;
  };
  agentInstance?: Partial<import('./wikiMessagePorts').WikiMessageService> & {
    getAgents(page: number, pageSize: number, filters: { closed: false }): Promise<readonly Pick<AgentRuntimeView, 'id'>[]>;
    createAgent(definitionId: string, options?: { preview?: boolean }): Promise<{ id: string }>;
    getAgentMetadata(agentId: string): Promise<AgentRuntimeView | undefined>;
    getConversationWorkspace(conversationId: string): Promise<string | null | undefined>;
    setConversationWorkspace(conversationId: string, workspaceId: string | null): Promise<void>;
    setConversationExecutionPeer(conversationId: string, peerId: string): Promise<void>;
    pinConversationModelConfig(conversationId: string): Promise<AgentModelConfig | undefined>;
    getConversationWorkflowCapabilities?(conversationId: string): Promise<WikiWorkflow>;
    getGoal?: GoalClient['get'];
    startGoal?: GoalClient['start'];
    pauseGoal?: GoalClient['pause'];
    resumeGoal?: GoalClient['resume'];
    completeGoal?: GoalClient['complete'];
    updateAgent(agentId: string, data: Parameters<AgentInstanceClient['updateAgent']>[1]): Promise<AgentRuntimeView>;
    cancelAgent(agentId: string): Promise<void>;
    deleteAgent(agentId: string): Promise<void>;
    getPersonaContributionsSchema(): Promise<Record<string, unknown>>;
    getAgentMessagePage(conversationId: string, options: AgentConversationMessagePageOptions): Promise<AgentConversationMessagePage>;
    getAgentMessageWindowAround(request: AgentConversationMessageWindowRequest): Promise<AgentConversationMessageWindowResult>;
    getAgentConversationTimelinePage(conversationId: string, options: GetConversationTimelinePageOptions): Promise<ConversationTimelinePage>;
    getAgentTurnDetail(request: AgentDeviceRpcGetTurnDetailRequest): Promise<AgentDeviceRpcGetTurnDetailResponse>;
    prepareAgentDeviceRpcRunTurnForRenderer(request: RemoteAgentExecuteRequest): Promise<WikiAgentHostResult<AgentDeviceRpcRunTurnRequest>>;
    executeAgentRunForRenderer(request: AgentDeviceRpcRunTurnRequest): Promise<WikiAgentHostResult<MemeLoopRunHandle>>;
    continueAgentConversation(conversationId: string, requestId: string): Promise<MemeLoopRunHandle>;
    getActiveAgentRun?(conversationId: string): Promise<MemeLoopRunHandle | undefined>;
    getAgentRunStatus(runId: string): Promise<MemeLoopRunStatus | undefined>;
    cancelAgentRun(runId: string): Promise<boolean>;
    beginAgentAttachmentUpload(input: {
      conversationId: string;
      filename: string;
      mimeType: string;
      totalBytes: number;
      sha256?: string;
    }): Promise<{ uploadId: string }>;
    writeAgentAttachmentChunk(input: {
      conversationId: string;
      uploadId: string;
      offset: number;
      data: Uint8Array;
    }): Promise<{ nextOffset: number }>;
    commitAgentAttachmentUpload(input: { conversationId: string; uploadId: string }): Promise<AgentCommittedAttachment>;
    abortAgentAttachmentUpload(input: { conversationId: string; uploadId: string }): Promise<void>;
    readAgentAttachmentChunk(input: { conversationId: string; reference: AttachmentReference; offset: number; maxBytes: number }): Promise<Uint8Array | null>;
    deleteConversationTurn(request: AgentDeviceRpcDeleteTurnRequest): Promise<AgentDeviceRpcDeleteTurnResponse>;
    retryConversationTurn(request: AgentDeviceRpcRetryTurnRequest): Promise<AgentDeviceRpcRetryTurnResponse>;
    resolveAskQuestion(conversationId: string, questionId: string, answer: string): Promise<void>;
  };
  externalAPI?: {
    listWikiModelProviders?(conversationId: string): Promise<WikiModelProvider[]>;
    requestWikiModelProviderBinding?(conversationId: string, providerId: string): Promise<'authorized' | 'revoked' | 'cancelled' | 'unavailable'>;
    getAIConfig(): Promise<{ default?: AgentModelConfig }>;
    getProviderAccounts(): Promise<readonly ProviderAccountConfig[]>;
    getProviderCatalog(): Promise<{ catalog: ModelCatalog }>;
  };
  context?: { get(key: 'isTest'): Promise<boolean | undefined> };
  deepLink?: { openDeepLink(url: string): Promise<void> };
  native?: { log(level: 'error' | 'warn', message: string, data: Record<string, unknown>): Promise<void> };
}

/** The Desktop renderer IPC result is the only plugin-owned host-bridge DTO. */
export type WikiAgentHostResult<T> =
  | { kind: 'success'; value: T }
  | { kind: 'agent-run-error'; error: AgentRunError };

interface WikiAgentObservable<T> {
  subscribe(listener: (value: T) => void, error?: (reason: unknown) => void): { unsubscribe(): void };
}

export interface WikiAgentDesktopObservables {
  preference?: { preference$: WikiAgentObservable<{ agentSelectorStyle: 'dropdowns' | 'rings' } | undefined> };
  wiki?: { getWikiChangeObserver$(workspaceId: string): WikiAgentObservable<Record<string, { composerChanged?: boolean }>> };
  agentDefinition?: { workflowChanged$: WikiAgentObservable<string> };
  deviceNetwork?: { devices$: WikiAgentObservable<readonly Device[]> };
  agentInstance?: {
    conversationWorkspaceChanged$?: WikiAgentObservable<{ conversationId: string; workspaceId: string | null }>;
    subscribeToAgentUpdates(agentId: string): WikiAgentObservable<AgentRuntimeView | undefined>;
    subscribeToAgentRunStatus?(conversationId: string, runId: string): WikiAgentObservable<MemeLoopRunStatus | undefined>;
    subscribeToConversationUpdates(conversationId: string): WikiAgentObservable<AgentConversationUpdate>;
  };
}

declare global {
  interface Window {
    service: WikiAgentDesktopHost;
    observables: WikiAgentDesktopObservables;
  }
}

export function getWikiAgentHost(): WikiAgentDesktopHost | undefined {
  return typeof window === 'undefined' ? undefined : window.service;
}

export function getWikiAgentObservables(): WikiAgentDesktopObservables | undefined {
  return typeof window === 'undefined' ? undefined : window.observables;
}
