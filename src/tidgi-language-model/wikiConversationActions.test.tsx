import { canonicalJsonString, type PromptPreviewAuditDetailRequest, PromptPreviewAuditSessionStore, type PromptPreviewPreparedExecution } from 'memeloop';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWikiConversationActions } from './wikiConversationActions';
import { readWikiPrompt, saveWikiPrompt, visibleContributions, type WikiPromptBridge, wikiPromptPorts } from './wikiPromptPorts';

const root = () => createRoot(document.createElement('div'));
let mounted: ReturnType<typeof root> | undefined;
afterEach(async () => {
  await act(async () => { mounted?.unmount(); });
  mounted = undefined;
  window.service = {};
  vi.unstubAllGlobals();
});

async function setup() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const store = new PromptPreviewAuditSessionStore({ createSessionId: () => 'session-test', createRevision: () => 'revision-test' });
  const execution = store.createSession({
    request: {
      providerId: 'provider', logicalModelId: 'logical', wireModelId: 'wire', apiMode: 'responses',
      messages: [{ role: 'system', content: 'computed prompt' }, { role: 'user', content: 'current input' }],
    },
    sources: ['system', 'preview-input'],
  });
  const definition = {
    id: 'def',
    name: 'Assistant',
    description: '',
    workflow: { kind: 'builtin', id: 'builtin:agent-tool-loop/default' },
    contributions: { prompts: [{ id: 'start', text: 'Original' }] },
    workflowInputs: { keep: 'yes' },
    toolPolicy: { disabledTools: ['shell'] },
  };
  const instance = {
    getAgentMetadata: vi.fn().mockResolvedValue({ id: 'chat', agentDefId: 'def' }),
    updateAgent: vi.fn().mockResolvedValue({}),
    getPersonaContributionsSchema: vi.fn().mockResolvedValue({
      type: 'object',
      additionalProperties: false,
      definitions: {
        prompt: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', minLength: 1 },
            enabled: { type: 'boolean', default: true },
            text: { type: 'string' },
            children: { type: 'array', items: { $ref: '#/definitions/prompt' } },
          },
        },
      },
      properties: {
        prompts: { type: 'array', items: { $ref: '#/definitions/prompt' } },
        promptTrees: { type: 'object', additionalProperties: { type: 'array', items: { $ref: '#/definitions/prompt' } } },
        settings: { type: 'object', additionalProperties: { type: ['string', 'boolean', 'number'] } },
      },
    }),
    preparePromptPreviewExecutionModelRequest: vi.fn<WikiPromptBridge['preparePromptPreviewExecutionModelRequest']>().mockResolvedValue(execution),
    cancelPromptPreview: vi.fn().mockResolvedValue(undefined),
    getPromptPreviewAuditDetail: vi.fn(async (request: PromptPreviewAuditDetailRequest) => {
      const chunk = store.getDetail(request);
      // IPC clones Node's TextEncoder output into the renderer's Uint8Array realm.
      return { ...chunk, canonicalUtf8: new Uint8Array(chunk.canonicalUtf8) };
    }),
    releasePromptPreviewAuditSession: vi.fn().mockResolvedValue(undefined),
  };
  Object.assign(window.service, {
    agentInstance: instance, agentDefinition: { getAgentDef: vi.fn().mockResolvedValue(definition) },
    preference: { get: vi.fn().mockResolvedValue('chat') },
  });
  const refresh = vi.fn();
  const container = mounted = root();
  let result!: ReturnType<typeof useWikiConversationActions>;
  function Probe({ conversationId }: { conversationId: string }) {
    result = useWikiConversationActions({ conversationId, definitionId: 'def', language: 'en', refresh });
    return result.dialogs;
  }
  const render = async (id: string) => {
    await act(async () => { container.render(<Probe conversationId={id} />); });
  };
  await render('chat');
  const run = async (id: string) => {
    await act(async () => { result.actions.find(action => action.id === id)!.run('private draft'); });
  };
  return { run, render, execution, instance, refresh, definition };
}

describe('Wiki conversation actions', () => {
  it('uses the shared inspector for tree, flat and the evaluated request, releasing on scope change', async () => {
    const { run, render, instance } = await setup();
    expect(instance.getAgentMetadata).not.toHaveBeenCalled();
    await run('prompt-preview-action');
    expect(instance.preparePromptPreviewExecutionModelRequest).toHaveBeenCalledOnce();
    const [request] = instance.preparePromptPreviewExecutionModelRequest.mock.calls[0];
    expect(request.requestId).toBeTruthy();
    expect(request).toEqual({ requestId: request.requestId, conversationId: 'chat', inputText: 'private draft' });
    expect(document.querySelector('[data-testid="prompt-preview-tree"]')?.textContent).toContain('computed prompt');
    await act(async () => { document.querySelectorAll<HTMLElement>('[role="tab"]')[1].click(); });
    expect(document.querySelector('[data-testid="prompt-preview-flat"]')).toBeTruthy();
    await act(async () => { document.querySelector<HTMLElement>('[data-testid="prompt-preview-model-request-detail"]')!.click(); });
    expect(document.querySelector('[data-testid="prompt-preview-audit-detail"]')?.textContent).toContain('current input');
    await render('different');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(instance.releasePromptPreviewAuditSession).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-test', expectedRevision: 'revision-test' });
    expect(instance.updateAgent).not.toHaveBeenCalled();
  });

  it('cancels precisely the pending preview and releases a late session', async () => {
    const { run, render, instance, execution } = await setup();
    let finish!: (result: PromptPreviewPreparedExecution) => void;
    instance.preparePromptPreviewExecutionModelRequest.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await run('prompt-preview-action');
    const [{ requestId }] = instance.preparePromptPreviewExecutionModelRequest.mock.calls[0];
    await render('different');
    expect(instance.cancelPromptPreview).toHaveBeenCalledExactlyOnceWith(requestId, 'chat');
    await act(async () => { finish(execution); });
    expect(instance.releasePromptPreviewAuditSession).toHaveBeenCalledOnce();
  });

  it('edits through the shared schema form and only sends the draft on explicit preview', async () => {
    const { run, instance, refresh } = await setup();
    await run('prompt-edit-action');
    expect(instance.getPersonaContributionsSchema).toHaveBeenCalledExactlyOnceWith();
    expect(window.service.agentDefinition!.getAgentDef).toHaveBeenCalledWith('def', 'chat');
    expect(document.querySelector('[data-testid="prompt-config-form"]')).toBeTruthy();
    expect(instance.preparePromptPreviewExecutionModelRequest).not.toHaveBeenCalled();
    expect(instance.updateAgent).not.toHaveBeenCalled();
    await act(async () => { document.querySelector<HTMLElement>('[aria-label="Expand"]')!.click(); });
    const text = document.querySelector<HTMLTextAreaElement>('textarea:not([aria-hidden])')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(text, 'Edited');
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save and preview')!.click(); });
    expect(instance.updateAgent).toHaveBeenCalledWith('chat', {
      contributions: { prompts: [{ id: 'start', text: 'Edited' }] },
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(instance.preparePromptPreviewExecutionModelRequest).toHaveBeenCalledOnce();
  });

  it('saves a conversation override only and rejects changed prompts or definition identity', async () => {
    const { instance, definition } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const snapshot = await readWikiPrompt(ports, 'chat', 'def', signal);
    expect(visibleContributions(snapshot)).toEqual(definition.contributions);
    const edited = { prompts: [] };
    const save = () => saveWikiPrompt(ports, 'chat', 'def', snapshot, edited, signal);
    await save();
    expect(instance.updateAgent).toHaveBeenCalledWith('chat', { contributions: edited });
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'def', contributions: edited });
    await expect(save()).rejects.toThrow('wiki_prompt_config_changed');
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'def', contributions: definition.contributions });
    await expect(save()).rejects.toThrow('wiki_prompt_config_changed');
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'another' });
    await expect(save()).rejects.toThrow('wiki_prompt_binding_changed');
    expect(instance.updateAgent).toHaveBeenCalledOnce();
  });

  it('accepts canonical key sorting across the workflow, inherited tree and saved overrides', async () => {
    const { instance, definition } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const tree = [{ id: 'group', role: 'system' as const, children: [{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }] }];
    Object.assign(definition, { contributions: { prompts: tree } });
    const agent = {
      id: 'chat',
      agentDefId: 'def',
      contributions: { settings: { z: false, a: 0 }, promptTrees: { rules: tree } },
    };
    instance.getAgentMetadata.mockResolvedValue(agent);
    const original = await readWikiPrompt(ports, 'chat', 'def', signal);
    Object.assign(definition, JSON.parse(canonicalJsonString(definition)));
    instance.getAgentMetadata.mockResolvedValue(JSON.parse(canonicalJsonString(agent)));
    const persisted = await readWikiPrompt(ports, 'chat', 'def', signal);
    expect(persisted).toStrictEqual(original);
    expect(Object.keys(persisted.inherited!.prompts![0])).toEqual(['children', 'id', 'role']);
    expect(Object.keys(original.inherited!.prompts![0])).toEqual(['id', 'role', 'children']);
    const edited = { ...agent.contributions, prompts: [] };
    await saveWikiPrompt(ports, 'chat', 'def', original, edited, signal);
    expect(instance.updateAgent).toHaveBeenCalledExactlyOnceWith('chat', { contributions: edited });
  });

  it('rejects reordered children, changed content and a newly cleared tree as stale snapshots', async () => {
    const { instance } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const first = { id: 'a', text: 'First' };
    const second = { id: 'b', text: 'Second' };
    const rules = (children: typeof first[]) => ({ promptTrees: { rules: [{ id: 'group', children }] } });
    const agent = { id: 'chat', agentDefId: 'def', contributions: rules([first, second]) };
    instance.getAgentMetadata.mockResolvedValue(agent);
    const original = await readWikiPrompt(ports, 'chat', 'def', signal);
    expect(original.overrides?.prompts).toBeUndefined();
    for (
      const contributions of [
        rules([second, first]),
        rules([first, { ...second, text: 'Changed' }]),
        { ...agent.contributions, prompts: [] },
      ]
    ) {
      instance.getAgentMetadata.mockResolvedValue({ ...agent, contributions });
      await expect(saveWikiPrompt(ports, 'chat', 'def', original, { prompts: [] }, signal)).rejects.toThrow('wiki_prompt_config_changed');
    }
    expect(instance.updateAgent).not.toHaveBeenCalled();
  });

  it('clears one inherited slot without pinning sibling defaults or changing host policy', async () => {
    const { run, instance, definition } = await setup();
    const inherited = {
      prompts: [{ id: 'same', text: 'Main' }],
      settings: { inherited: true, amount: 5 },
      promptTrees: { rules: [{ id: 'same', children: [{ id: 'leaf', text: 'Child' }] }], footer: [{ id: 'same', text: 'Footer' }] },
    };
    Object.assign(definition, { contributions: inherited });
    const overrides = { prompts: [], settings: { amount: 0, active: false, name: '' }, promptTrees: { local: [] } };
    instance.getAgentMetadata.mockResolvedValue({
      id: 'chat',
      agentDefId: 'def',
      contributions: overrides,
      workflowInputs: { unrelated: 'keep' },
      toolPolicy: { disabledTools: ['shell'] },
    });
    const snapshot = await readWikiPrompt(wikiPromptPorts()!, 'chat', 'def', new AbortController().signal);
    expect(visibleContributions(snapshot)).toStrictEqual({
      prompts: [],
      settings: { inherited: true, ...overrides.settings },
      promptTrees: { ...inherited.promptTrees, local: [] },
    });
    await run('prompt-edit-action');
    const rules = document.querySelector('[data-prompt-slot="rules"]')!;
    expect(rules.querySelectorAll('[data-testid^="prompt-array-item-toggle-"]')).toHaveLength(1);
    expect(document.querySelector('[data-prompt-slot="local"] [data-testid^="prompt-array-item-toggle-"]')).toBeNull();
    await act(async () => {
      rules.querySelector<HTMLElement>('[aria-label="Delete subtree"]')!.click();
    });
    await act(async () => {
      Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save')!.click();
    });
    expect(instance.updateAgent).toHaveBeenCalledExactlyOnceWith('chat', {
      contributions: { ...overrides, promptTrees: { local: [], rules: [] } },
    });
    expect(inherited.promptTrees.rules[0].children[0].text).toBe('Child');
  });

  it('does not copy inherited prompts on an untouched save and refuses a changed workflow', async () => {
    const { run, instance, definition } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const snapshot = await readWikiPrompt(ports, 'chat', 'def', signal);
    await run('prompt-edit-action');
    await act(async () => {
      Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save')!.click();
    });
    Object.assign(definition, { workflow: { kind: 'specifier', specifier: './changed.mjs' } });
    await expect(saveWikiPrompt(ports, 'chat', 'def', snapshot, { prompts: [] }, signal)).rejects.toThrow('wiki_prompt_config_changed');
    expect(instance.updateAgent).not.toHaveBeenCalled();
  });

  it('does not write when removing and restoring a setting only changes key order', async () => {
    const { run, instance, definition, refresh } = await setup();
    Object.assign(definition.contributions, { settings: { count: 9 } });
    instance.getAgentMetadata.mockResolvedValue({
      id: 'chat',
      agentDefId: 'def',
      contributions: { settings: { count: 2, active: false } },
    });
    await run('prompt-edit-action');
    const count = () => document.getElementById('root/settings/count') as HTMLInputElement;
    const change = async (value: string) => {
      await act(async () => {
        const input = count();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };
    expect(count().value).toBe('2');
    await change('');
    expect(count().value).toBe('9');
    await change('2');
    expect(count().value).toBe('2');
    await act(async () => {
      Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save')!.click();
    });
    expect(instance.updateAgent).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('stores an empty string setting without copying the other inherited fields', async () => {
    const { run, instance, definition } = await setup();
    Object.assign(definition.contributions, { settings: { title: 'Default', inherited: true } });
    instance.getAgentMetadata.mockResolvedValue({
      id: 'chat',
      agentDefId: 'def',
      contributions: { settings: { count: 0, active: false } },
    });
    await run('prompt-edit-action');
    const title = document.getElementById('root/settings/title')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, '');
      title.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save')!.click();
    });
    expect(instance.updateAgent).toHaveBeenCalledExactlyOnceWith('chat', {
      contributions: { settings: { count: 0, active: false, title: '' } },
    });
  });

  it('refuses host grants inside contributions and duplicate IDs within a single tree', async () => {
    const { instance } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const snapshot = await readWikiPrompt(ports, 'chat', 'def', signal);
    const invalid = { prompts: [], toolPolicy: { allowedTools: ['shell'] } };
    await expect(saveWikiPrompt(ports, 'chat', 'def', snapshot, invalid, signal)).rejects.toThrow(TypeError);
    instance.getAgentMetadata.mockResolvedValue({
      id: 'chat',
      agentDefId: 'def',
      contributions: { promptTrees: { rules: [{ id: 'a', children: [{ id: 'a' }] }] } },
    });
    await expect(readWikiPrompt(ports, 'chat', 'def', signal)).rejects.toThrow(TypeError);
    expect(instance.updateAgent).not.toHaveBeenCalled();
  });

  it('opens the shared binding dialog without accessing the prompt or composer draft', async () => {
    const { run, instance } = await setup();
    await run('bind-conversation-entries');
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(document.body.textContent).not.toContain('private draft');
    expect(instance.getAgentMetadata).not.toHaveBeenCalled();
  });
});
