import { type PromptPreviewAuditDetailRequest, PromptPreviewAuditSessionStore, type PromptPreviewPreparedExecution } from 'memeloop';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWikiConversationActions } from './wikiConversationActions';
import { readWikiPrompt, saveWikiPrompt, type WikiPromptBridge, wikiPromptPorts } from './wikiPromptPorts';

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
  const definition = { id: 'def', agentFrameworkConfig: { prompts: [{ id: 'start', text: 'Original' }], plugins: [], workflowInputs: { keep: 'yes' } } };
  const instance = {
    getAgentMetadata: vi.fn().mockResolvedValue({ id: 'chat', agentDefId: 'def' }),
    updateAgent: vi.fn().mockResolvedValue({}),
    getFrameworkConfigSchema: vi.fn().mockResolvedValue({
      type: 'object', properties: { prompts: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' } } } } },
      uiSchema: { prompts: { items: { text: { 'ui:widget': 'textarea' } } } },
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
    expect(instance.getFrameworkConfigSchema).toHaveBeenCalledWith('agent-tool-loop');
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
      agentFrameworkConfig: { prompts: [{ id: 'start', text: 'Edited' }], plugins: [], workflowInputs: { keep: 'yes' } },
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(instance.preparePromptPreviewExecutionModelRequest).toHaveBeenCalledOnce();
  });

  it('saves a conversation override only and rejects changed prompts or definition identity', async () => {
    const { instance, definition } = await setup();
    const ports = wikiPromptPorts()!;
    const { signal } = new AbortController();
    const { config } = await readWikiPrompt(ports, 'chat', 'def', signal);
    expect(config).toEqual(definition.agentFrameworkConfig);
    const edited = { ...config, workflowInputs: { keep: 'yes', another: 'new' } };
    const save = () => saveWikiPrompt(ports, 'chat', 'def', config, edited, signal);
    await save();
    expect(instance.updateAgent).toHaveBeenCalledWith('chat', { agentFrameworkConfig: edited });
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'def', agentFrameworkConfig: edited });
    await expect(save()).rejects.toThrow('wiki_prompt_config_changed');
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'another' });
    await expect(save()).rejects.toThrow('wiki_prompt_binding_changed');
    expect(instance.updateAgent).toHaveBeenCalledOnce();
  });

  it('opens the shared binding dialog without accessing the prompt or composer draft', async () => {
    const { run, instance } = await setup();
    await run('bind-conversation-entries');
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(document.body.textContent).not.toContain('private draft');
    expect(instance.getAgentMetadata).not.toHaveBeenCalled();
  });
});
