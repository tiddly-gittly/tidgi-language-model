import { act, isValidElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDesktopWikiAgentHostAdapter } from './hostAdapter';
import type { WikiAgentDesktopHost } from './hostEnvironment';
import { getWikiAgentLabels } from './labels';
import { useWikiComposer, type WikiComposerResult } from './selectors';
import { projectModelOptions } from './wikiModelOptions';
import type { Picker } from './wikiComposerControls';

async function renderComposer(hostAdapter: ReturnType<typeof createDesktopWikiAgentHostAdapter>, language = 'zh-Hans') {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  let result!: WikiComposerResult;
  function Probe() {
    result = useWikiComposer({ conversationId: 'chat', definitionId: 'current', disabled: false, language, labels: getWikiAgentLabels(language), hostAdapter });
    return result.workflowRecovery;
  }
  await act(async () => { root.render(<Probe />); });
  return {
    container,
    current: () => result,
    controls() {
      const controls = result.toolbar.primary;
      if (!isValidElement<{ pickers: Picker[]; rings: boolean; disabled: boolean; error?: string }>(controls)) throw new Error('no composer controls');
      return controls.props;
    },
    dispose: async () => { await act(async () => { root.unmount(); }); },
  };
}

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
    selectWikiWorkflow: vi.fn<NonNullable<WikiAgentDesktopHost['agentDefinition']>['selectWikiWorkflow']>().mockResolvedValue(true),
    getWorkflowChoices: vi.fn().mockResolvedValue([
      { definitionId: 'current', assistant: 'Current', key: 'one', builtinId: 'builtin:agent-tool-loop/default' },
      { definitionId: 'other', assistant: 'Other', key: 'two' },
    ]),
    getAgentDef: vi.fn().mockResolvedValue({ id: 'current', contributions: { prompts: [] }, workflowInputs: { inherited: 'base' } }),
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
  it('keeps a stale workflow blocked after cancellation and restores the original without switching assistants', async () => {
    const { hostAdapter, instance, definition, browser } = setup();
    const log = vi.spyOn(hostAdapter, 'logError');
    const old = {
      key: 'v1', definitionId: 'current', current: true, unavailable: true, scriptName: 'Board',
      wiki: { workspaceId: 'here', title: 'Board', version: '1.0', plugin: 'Sample', approved: true },
    };
    const replacement = { ...old, key: 'v2', current: false, unavailable: false, wiki: { ...old.wiki, version: '2.0', approved: false } };
    const original = { key: 'base', definitionId: 'current', assistant: 'Assistant', restoreBase: true };
    instance.getConversationWorkflowCapabilities.mockRejectedValue(new Error('stale'));
    definition.getWorkflowChoices.mockResolvedValue([old, original, replacement]);
    definition.selectWikiWorkflow.mockResolvedValueOnce(false).mockImplementationOnce(async () => {
      definition.getWorkflowChoices.mockResolvedValue([{ ...original, restoreBase: false, current: true }, replacement]);
      instance.getConversationWorkflowCapabilities.mockResolvedValue({});
      return true;
    });
    const view = await renderComposer(hostAdapter);
    try {
      expect(view.current().executionBlocked).toBe(true);
      expect(view.container.textContent).toContain('Board · 1.0');
      expect(view.container.textContent).toContain('重新授权');
      expect(view.controls().error).toBeUndefined();
      expect(view.controls().disabled).toBe(false);
      expect(log).not.toHaveBeenCalled();
      const buttons = view.container.querySelectorAll('button');
      expect(buttons[0].textContent).toContain('审核新版本 2.0');
      await act(async () => { buttons[0].click(); });
      expect(view.current().executionBlocked).toBe(true);
      await act(async () => { buttons[1].click(); });
      expect(definition.selectWikiWorkflow.mock.calls.map(([request]) => request.targetKey)).toEqual(['v2', 'base']);
      expect(view.current().executionBlocked).toBe(false);
      expect(view.container.textContent).toBe('');
      expect(browser.switchChatAssistant).not.toHaveBeenCalled();
    } finally {
      await view.dispose();
    }
  });

  it('does not suggest a similarly named workflow from a different plugin when an entry disappears', async () => {
    const { hostAdapter, definition } = setup();
    const old = { key: 'old', definitionId: 'current', current: true, unavailable: true, wiki: { title: 'Review', workspaceId: 'here', plugin: 'A' } };
    definition.getWorkflowChoices.mockResolvedValue([
      old, { key: 'base', definitionId: 'current', assistant: 'Original', restoreBase: true },
      { ...old, key: 'other', current: false, unavailable: false, wiki: { ...old.wiki, plugin: 'B' } },
    ]);
    const view = await renderComposer(hostAdapter, 'en');
    try {
      expect(view.current().executionBlocked).toBe(true);
      expect(view.current().sendModes).toBeUndefined();
      expect(view.container.textContent).toContain('unavailable');
      expect(view.container.querySelectorAll('button')).toHaveLength(1);
      expect(view.container.querySelector('button')?.textContent).toBe('Restore original workflow');
    } finally {
      await view.dispose();
    }
  });

  it('keeps recovery available when a refresh cannot verify the stale binding', async () => {
    const { hostAdapter, definition, instance } = setup();
    vi.spyOn(hostAdapter, 'logError').mockImplementation(() => {});
    const subscribe = vi.spyOn(hostAdapter.composer!, 'subscribe');
    instance.getConversationWorkflowCapabilities.mockRejectedValue(new Error('stale'));
    definition.getWorkflowChoices.mockResolvedValueOnce([
      { key: 'old', definitionId: 'current', current: true, unavailable: true, wiki: { title: 'Review', workspaceId: 'here' } },
      { key: 'base', definitionId: 'current', assistant: 'Original', restoreBase: true },
    ]).mockRejectedValueOnce(new Error('offline'));
    const view = await renderComposer(hostAdapter, 'en');
    try {
      const refresh = subscribe.mock.calls[0][2];
      await act(async () => { refresh(); });
      expect(definition.getWorkflowChoices).toHaveBeenCalledTimes(2);
      expect(view.current().executionBlocked).toBe(true);
      expect(view.container.querySelector('button')?.textContent).toBe('Restore original workflow');
      expect(view.controls().disabled).toBe(false);
    } finally {
      await view.dispose();
    }
  });

  it('unblocks only after the host reports the reviewed version as current', async () => {
    const { hostAdapter, definition, instance } = setup();
    const wiki = { title: 'Review', workspaceId: 'here', plugin: 'Board', version: '2' };
    const previous = { key: 'old', definitionId: 'current', current: true, unavailable: true, wiki: { ...wiki, version: '1' } };
    const next = { key: 'next', definitionId: 'current', scriptName: 'Review', wiki };
    const original = { key: 'base', definitionId: 'current', assistant: 'Original', restoreBase: true };
    definition.getWorkflowChoices.mockResolvedValueOnce([previous, original, next]).mockResolvedValue([{ ...next, current: true }, original]);
    instance.getConversationWorkflowCapabilities.mockRejectedValueOnce(new Error('stale'));
    const view = await renderComposer(hostAdapter, 'en');
    try {
      expect(view.current().executionBlocked).toBe(true);
      expect(view.container.textContent).toContain('Review new version 2');
      await act(async () => { view.container.querySelector('button')!.click(); });
      expect(definition.selectWikiWorkflow).toHaveBeenCalledWith(expect.objectContaining({ currentKey: 'old', targetKey: 'next' }));
      expect(view.current().executionBlocked).toBe(false);
      expect(view.current().defaultSendMode).toBe('queue');
    } finally {
      await view.dispose();
    }
  });

  it('indexes each catalog once and prefers the model ID over a matching wire alias', async () => {
    const { hostAdapter } = setup();
    const [account] = await hostAdapter.listProviderAccounts({ signal: new AbortController().signal });
    const provider = account.catalogProvider!;
    const wire = provider.models[0];
    const direct = { ...wire, id: 'alias', name: 'Direct' };
    const entries = [wire, direct, { ...direct, name: 'Duplicate' }];
    const iterator = vi.spyOn(entries, Symbol.iterator);
    const shared = { ...account, catalogProvider: { ...provider, models: entries } };
    const result = projectModelOptions([{ ...shared, ownerPeerId: 'self' }, { ...shared, ownerPeerId: 'peer' }], undefined);
    expect(result.options.map(option => option.label)).toEqual(['Direct', 'Direct']);
    expect(iterator).toHaveBeenCalledTimes(1);
  });

  it('binds local Wiki credentials to their owner while the paired execution peer offers the same model', async () => {
    const { hostAdapter, instance } = setup();
    const port = hostAdapter.composer!;
    vi.spyOn(port, 'getDevices').mockResolvedValue({
      local: { peerId: 'self', deviceName: 'Laptop' }, selectedPeerId: 'trusted',
      peers: [{ peerId: 'trusted', displayName: 'Remote', paired: true }],
    });
    vi.spyOn(port, 'getWorkflow').mockResolvedValue({});
    const models = [{ modelId: 'board', wireModelId: 'board-api', apiMode: 'responses' as const }];
    const wiki = { workspaceId: 'here', providerId: 'project', models, name: 'Wiki model', plugin: 'Board', authorized: false };
    vi.spyOn(port, 'getWikiProviders').mockResolvedValue([wiki, { ...wiki, workspaceId: 'other', providerId: 'wrong' }]);
    const review = vi.spyOn(port, 'reviewWikiProvider').mockResolvedValue(true);
    vi.spyOn(port, 'getDirectory').mockResolvedValue([{
      providerType: 'openai-compatible', providerId: 'project', models, ownerPeerId: 'trusted', ownerDisplayName: 'Remote',
    }]);
    const view = await renderComposer(hostAdapter);
    try {
      const picker = view.controls().pickers[0];
      const board = picker.options.filter(option => option.label === 'board');
      expect(board).toHaveLength(2);
      expect(board[0].key).not.toBe(board[1].key);
      await act(async () => { picker.choose(board[0].key); });
      expect(review).toHaveBeenCalledWith('chat', 'project', expect.anything());
      expect(instance.updateAgent).toHaveBeenCalledExactlyOnceWith('chat', {
        modelConfig: { ownerPeerId: 'self', providerId: 'project', modelId: 'board' },
      });
    } finally {
      await view.dispose();
    }
  });

  it('keeps all model IDs searchable and scopes Wiki routes to the credential owner', () => {
    const models = Array.from({ length: 535 }, (_, n) => ({ modelId: `m-${n}`, wireModelId: `wire-${n}`, apiMode: 'responses' as const }));
    const account = { providerType: 'openai-compatible', providerId: 'example', models };
    const wiki = { providerId: 'project', workspaceId: 'here', plugin: 'Board', name: 'Custom', models: [models[0]], authorized: false };
    const selection = { ownerPeerId: 'owner', providerId: 'project', modelId: 'm-0' };
    const { options, selected } = projectModelOptions([account], undefined, selection, [wiki], 'owner');
    expect(options).toHaveLength(536);
    expect(options.at(-1)?.search).toContain('wire-534');
    expect(selected?.selection).toEqual(selection);
    expect(selected?.wiki).toEqual(wiki);
  });

  it('selects a Wiki model only after an explicit owner grant and discards cancelled IPC replies', async () => {
    const { hostAdapter } = setup();
    const request = vi.fn();
    window.service.externalAPI!.requestWikiModelProviderBinding = request;
    const controller = new AbortController();
    const review = () => hostAdapter.composer!.reviewWikiProvider('chat', 'project', { signal: controller.signal });
    for (const result of ['cancelled', 'revoked', 'unavailable', 'authorized']) {
      request.mockResolvedValueOnce(result);
      expect(await review()).toBe(result === 'authorized');
    }
    request.mockResolvedValueOnce('authorized');
    const pending = review();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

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
    instance.getAgentMetadata.mockResolvedValue({
      id: 'chat',
      agentDefId: 'current',
      workflowInputs: { existing: 'keep' },
      toolPolicy: { disabledTools: ['shell'] },
      contributions: { prompts: [] },
    });
    await port.saveInput('chat', 'current', 'extra', 'hello', call);
    expect(instance.updateAgent).toHaveBeenCalledWith('chat', {
      workflowInputs: { existing: 'keep', extra: 'hello' },
    });
    await port.saveInput('chat', 'current', 'inherited', '', call);
    expect(instance.updateAgent).toHaveBeenLastCalledWith('chat', { workflowInputs: { existing: 'keep', inherited: '' } });
    await expect(port.saveInput('chat', 'other', 'extra', 'wrong', call)).rejects.toThrow();
    expect(instance.updateAgent).toHaveBeenCalledTimes(2);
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

  it('selects and restores a plugin workflow independently of the assistant definition', async () => {
    const { browser, definition, hostAdapter } = setup();
    const call = { signal: new AbortController().signal };
    const load = () => hostAdapter.composer!.getWorkflowChoices('chat', 'current', { id: 'here', name: 'Here' }, call);
    const base = { definitionId: 'current', key: 'base', assistant: 'Assistant' };
    const plugin = { ...base, key: 'board', wiki: { workspaceId: 'here', title: 'Board' } };
    definition.getWorkflowChoices.mockResolvedValueOnce([{ ...base, current: true }, plugin]);
    await (await load())?.switchTo('board', call);
    definition.getWorkflowChoices.mockResolvedValueOnce([{ ...base, restoreBase: true }, { ...plugin, current: true, unavailable: true }]);
    const orphaned = await hostAdapter.composer!.getWorkflowChoices('chat', 'current', undefined, call);
    await orphaned?.switchTo('base', call);
    expect(definition.selectWikiWorkflow).toHaveBeenLastCalledWith(expect.objectContaining({ workspaceId: '' }));
    expect(definition.selectWikiWorkflow.mock.calls.map(([request]) => [request.currentKey, request.targetKey])).toEqual([
      ['base', 'board'], ['board', 'base'],
    ]);
    expect(browser.switchChatAssistant).not.toHaveBeenCalled();
  });

  it('switches live between rings and dropdowns without reloading the conversation or its catalogs', async () => {
    const { hostAdapter, instance, definition } = setup();
    const unsubscribe = vi.fn();
    const subscribe = vi.fn((_listener: (value: { agentSelectorStyle: 'rings' | 'dropdowns' }) => void) => ({ unsubscribe }));
    vi.stubGlobal('observables', { preference: { preference$: { subscribe } } });
    const view = await renderComposer(hostAdapter);
    const emit = subscribe.mock.calls[0][0];
    try {
      for (const agentSelectorStyle of ['dropdowns', 'rings', 'dropdowns'] as const) {
        await act(async () => { emit({ agentSelectorStyle }); });
        expect(view.controls().rings).toBe(agentSelectorStyle === 'rings');
        expect(view.controls().pickers[0].selected?.label).toBe('Example');
      }
      expect(definition.getWorkflowChoices).toHaveBeenCalledOnce();
      expect(instance.updateAgent).not.toHaveBeenCalled();
    } finally {
      await view.dispose();
    }
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('projects owner-aware controls, modes and actions for the shared shell', async () => {
    const { hostAdapter, instance } = setup();
    const view = await renderComposer(hostAdapter);
    try {
      const result = view.current();
      expect(result.sendModes).toEqual([{ id: 'queue', label: 'My queue' }]);
      expect(result.defaultSendMode).toBe('queue');
      expect(result.actions.map(item => item.id)).toEqual([
        'prompt-edit-action', 'prompt-preview-action', 'bind-conversation-entries', 'conversation-model-parameters', 'workflow-action-extra',
      ]);
      const { rings, pickers } = view.controls();
      expect(rings).toBe(true);
      expect(pickers.find(item => item.id === 'conversation-workflow-select')?.selected?.key).toBe('one');
      const [models] = pickers;
      expect(models.options).toHaveLength(2);
      expect(models.selected?.label).toBe('Example');
      expect(models.selected?.search).toContain('wire');
      expect(pickers.find(item => item.id === 'execution-target-select')?.options.map(item => item.key)).toEqual(['self', 'trusted']);
      await act(async () => { models.choose(models.options[1].key); });
      expect(instance.updateAgent).toHaveBeenCalledWith('chat', { modelConfig: { ownerPeerId: 'trusted', providerId: 'provider', modelId: 'alias' } });
    } finally {
      await view.dispose();
    }
  });
});
