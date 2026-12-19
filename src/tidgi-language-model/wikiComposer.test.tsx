import { act, isValidElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDesktopWikiAgentHostAdapter } from './hostAdapter';
import { getWikiAgentLabels } from './labels';
import { useWikiComposer, type WikiComposerResult } from './selectors';
import type { Picker } from './wikiComposerControls';

function setup() {
  const account = {
    providerId: 'provider', enabled: true,
    models: [{ modelId: 'alias', wireModelId: 'wire' }],
    catalogProvider: { name: 'Provider', models: [{ id: 'wire', name: 'Example', reasoning: true, temperature: true }] },
  };
  const instance = {
    getAgentMetadata: vi.fn().mockResolvedValue({ id: 'chat', agentDefId: 'current', modelConfig: { providerId: 'provider', modelId: 'alias' } }),
    getConversationWorkspace: vi.fn().mockResolvedValue(undefined),
    setConversationWorkspace: vi.fn().mockResolvedValue(undefined),
    updateAgent: vi.fn().mockResolvedValue({}),
    setConversationExecutionPeer: vi.fn().mockResolvedValue(undefined),
    getConversationWorkflowCapabilities: vi.fn().mockResolvedValue({
      workflowId: 'custom', defaultSendMode: 'queue', sendModes: [{ id: 'queue', label: 'My queue' }],
      composerActions: [{ id: 'extra', kind: 'text', label: 'Extra text' }],
    }),
  };
  const definition = {
    getWorkflowChoices: vi.fn().mockResolvedValue([
      { definitionId: 'current', assistant: 'Current', key: 'one', builtinId: 'builtin:agent-tool-loop/default' },
      { definitionId: 'other', assistant: 'Other', key: 'two' },
    ]),
    getAgentDef: vi.fn().mockResolvedValue({ agentFrameworkConfig: { prompts: [], plugins: [], workflowInputs: { existing: 'keep' } } }),
  };
  const browser = {
    switchChatAssistant: vi.fn().mockResolvedValue({ agentId: 'chat', agentDefinitionId: 'other' }),
  };
  const service = {
    agentInstance: instance, agentDefinition: definition, agentBrowser: browser,
    context: {}, deepLink: {},
    preference: { get: vi.fn().mockResolvedValue('rings') },
    workspace: { getWorkspacesAsList: vi.fn().mockResolvedValue([
      { id: 'here', name: 'Here', wikiFolderLocation: 'wiki' },
      { id: 'sidebar', name: 'Not a wiki' },
      { id: 'child', name: 'Child', wikiFolderLocation: 'sub', isSubWiki: true },
    ]) },
    deviceNetwork: {
      getLocalIdentity: vi.fn().mockResolvedValue({ peerId: 'self', deviceName: 'This machine' }),
      listDevices: vi.fn().mockResolvedValue([
        { peerId: 'trusted', displayName: 'Trusted', trusted: true, capabilities: { agentLoop: true } },
        { peerId: 'other', trusted: false, capabilities: { agentLoop: true } },
      ]),
      listSharedModelAccounts: vi.fn().mockResolvedValue([{ ...account, ownerPeerId: 'trusted', ownerDisplayName: 'Trusted' }]),
    },
    externalAPI: {
      getProviderAccounts: vi.fn().mockResolvedValue([account, account, { ...account, enabled: false, providerId: 'disabled' }]),
      getProviderCatalog: vi.fn().mockResolvedValue({ catalog: { providers: [] } }),
    },
  };
  Object.assign(window.service, service);
  vi.stubGlobal('$tw', { wiki: { getTiddlerText: (key: string) => key === '$:/info/tidgi/workspaceID' ? 'here' : '' } });
  return { instance, definition, browser, hostAdapter: createDesktopWikiAgentHostAdapter() };
}

afterEach(() => {
  window.service = {};
  vi.unstubAllGlobals();
});

describe('Wiki composer', () => {
  it('defaults only an unset workspace, preserves explicit none, and merges workflow inputs', async () => {
    const { hostAdapter, instance } = setup();
    const port = hostAdapter.composer!;
    const call = { signal: new AbortController().signal };
    const state = await port.getWorkspace('chat', call);
    expect(state.workspaces.map(item => item.id)).toEqual(['here']);
    expect(instance.setConversationWorkspace).toHaveBeenCalledExactlyOnceWith('chat', 'here');
    instance.getConversationWorkspace.mockResolvedValue(null);
    expect((await port.getWorkspace('chat', call)).selected).toBeNull();
    expect(instance.setConversationWorkspace).toHaveBeenCalledTimes(1);
    await port.saveInput('chat', 'current', 'extra', 'hello', call);
    expect(instance.updateAgent).toHaveBeenCalledWith('chat', {
      agentFrameworkConfig: { prompts: [], plugins: [], workflowInputs: { existing: 'keep', extra: 'hello' } },
    });
  });

  it('refreshes the embedded composer when another view changes this conversation workspace', () => {
    const { hostAdapter } = setup();
    const refresh = vi.fn();
    const unsubscribe = vi.fn();
    const subscribe = vi.fn((_listener: (change: { conversationId: string; workspaceId: string | null }) => void) => ({ unsubscribe }));
    vi.stubGlobal('observables', {
      agentInstance: {
        conversationWorkspaceChanged$: { subscribe },
        subscribeToAgentUpdates: () => ({ subscribe: () => ({ unsubscribe: vi.fn() }) }),
      },
    });
    const dispose = hostAdapter.composer!.subscribe('chat', 'current', refresh);
    const emit = subscribe.mock.calls[0][0];
    emit({ conversationId: 'other', workspaceId: 'here' });
    expect(refresh).not.toHaveBeenCalled();
    emit({ conversationId: 'chat', workspaceId: null });
    expect(refresh).toHaveBeenCalledOnce();
    dispose();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('switches a standalone Wiki conversation by scope and workflow keys without any tab APIs', async () => {
    const { browser, definition, hostAdapter } = setup();
    const call = { signal: new AbortController().signal };
    const load = () => hostAdapter.composer!.getWorkflowChoices('chat', 'current', { id: 'here', name: 'Here' }, call);
    await (await load())?.switchTo('two', call);
    const scope = { workspaceId: 'here', workspaceName: 'Here' };
    expect(definition.getWorkflowChoices).toHaveBeenCalledWith('chat', 'current');
    expect(browser.switchChatAssistant).toHaveBeenCalledExactlyOnceWith({
      tabId: null, expectedConversationId: 'chat', expectedDefinitionId: 'current', definitionId: 'other',
      workflow: { currentKey: 'one', targetKey: 'two', scope },
    });
    definition.getWorkflowChoices.mockResolvedValue([{ definitionId: 'current', key: 'one' }]);
    expect(await load()).toBeUndefined();
  });

  it('projects owner-aware controls, modes and actions for the shared shell', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const { hostAdapter, instance } = setup();
    const root = createRoot(document.createElement('div'));
    let result!: WikiComposerResult;
    function Probe() {
      result = useWikiComposer({ conversationId: 'chat', definitionId: 'current', disabled: false, language: 'zh-Hans', labels: getWikiAgentLabels('zh-Hans'), hostAdapter });
      return null;
    }
    try {
      await act(async () => { root.render(<Probe />); });
      expect(result.sendModes).toEqual([{ id: 'queue', label: 'My queue' }]);
      expect(result.defaultSendMode).toBe('queue');
      expect(result.actions.map(item => item.id)).toEqual(['conversation-model-parameters', 'workflow-action-extra']);
      const controls = result.toolbar.primary;
      if (!isValidElement<{ pickers: Picker[]; rings: boolean }>(controls)) throw new Error('no composer controls');
      expect(controls.props.rings).toBe(true);
      expect(controls.props.pickers.find(item => item.id === 'conversation-workflow-select')?.selected?.key).toBe('one');
      const [models] = controls.props.pickers;
      expect(models.options).toHaveLength(2);
      expect(models.selected?.label).toBe('Example');
      expect(models.selected?.search).toContain('wire');
      expect(controls.props.pickers.find(item => item.id === 'execution-target-select')?.options.map(item => item.key)).toEqual(['self', 'trusted']);
      await act(async () => { models.choose(models.options[1].key); });
      expect(instance.updateAgent).toHaveBeenCalledWith('chat', { modelConfig: { ownerPeerId: 'trusted', providerId: 'provider', modelId: 'alias' } });
    } finally {
      await act(async () => { root.unmount(); });
    }
  });
});
