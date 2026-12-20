import { type AgentChatShellProps, AgentSessionProvider } from '@memeloop/react-ui/agent';
import { ConversationTimelineWindowController, MEMELOOP_MESSAGE_DETAIL_LIMIT, MEMELOOP_MESSAGE_DETAIL_MAX_BYTES } from '@memeloop/react-ui/chat';
import { AgentSessionController, type ConversationForkRequest, type RemoteAgentExecuteRequest } from 'memeloop';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoundMemeLoopWikiChat } from './boundChat';
import { createDesktopWikiAgentHostAdapter } from './hostAdapter';
import { createWikiAgentConversationClient, createWikiAgentInstanceClient, createWikiConversationTimelineClient } from './hostBindings';
import { seekWikiMessage, useWikiNavigation } from './wikiNavigation';

let shell: AgentChatShellProps;
vi.mock('@memeloop/react-ui/agent', async importOriginal => ({
  ...await importOriginal<typeof import('@memeloop/react-ui/agent')>(),
  AgentChatShell: (props: AgentChatShellProps) => {
    shell = props;
    return null;
  },
}));
const composerState = vi.hoisted(() => ({ executionBlocked: false }));
vi.mock('./selectors', () => ({ useWikiComposer: () => ({ toolbar: {}, actions: [], ...composerState }) }));

const message = {
  conversationId: 'chat', messageId: 'm', turnId: 'm', role: 'user' as const,
  timestamp: 42, lamportClock: 2, originNodeId: 'local', originSequence: 1, content: 'Hello',
};
const page = { revision: 'rev', reset: false, hasMoreBefore: false, hasMoreAfter: false };
let cleanup: (() => void) | undefined;
afterEach(() => {
  composerState.executionBlocked = false;
  cleanup?.();
  cleanup = undefined;
  window.service = {};
  window.observables = {};
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderChat(branchHost?: object, subscribeToAgentRunStatus?: () => unknown) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('$tw', { wiki: { getTiddlerText: () => 'Wiki' } });
  const updates = new Map<string, (value: unknown) => void>();
  const release = vi.fn();
  const observe = vi.fn((id: string) => ({
    subscribe(listener: (value: unknown) => void) {
      updates.set(id, listener);
      return { unsubscribe: () => { updates.delete(id); release(id); } };
    },
  }));
  window.observables = { agentInstance: {
    subscribeToAgentRunStatus,
    subscribeToAgentUpdates: observe,
    subscribeToConversationUpdates: () => ({ subscribe: () => ({ unsubscribe: () => { release('messages'); } }) }),
  } } as unknown as typeof window.observables;
  const service = {
    ...branchHost,
    getAgentMetadata: vi.fn(async (id: string) => ({ id, agentDefId: 'def', name: id, status: { state: 'completed' } })),
    getAgentMessagePage: vi.fn(async () => ({ ...page, conversationId: 'chat', items: [message] })),
    getAgentConversationTimelinePage: vi.fn(async () => ({ ...page, items: [], totalEntries: 0, totalMessages: 0, totalTurns: 0 })),
    getConversationBranches: vi.fn().mockResolvedValue([]),
    loadConversationEditSource: vi.fn(),
    saveConversationEditDraft: vi.fn().mockResolvedValue(2),
    forkConversation: vi.fn(async (request: ConversationForkRequest) => request.targetConversationId),
    prepareAgentDeviceRpcRunTurnForRenderer: vi.fn(async (request: RemoteAgentExecuteRequest) => ({ kind: 'success', value: request.provenance })),
    executeAgentRunForRenderer: vi.fn(async (request: object) => ({ kind: 'success', value: { ...request, runId: 'run' } })),
    retryConversationTurn: vi.fn().mockRejectedValue(new Error('offline')),
    uploadAgentAvatar: vi.fn(),
    readAgentMessageDetailPage: vi.fn().mockResolvedValue({ text: 'tool input', truncated: false, itemCount: 1 }),
    getAgentMessageIdentity: vi.fn().mockResolvedValue(message),
    readAgentMessageReasoningRange: vi.fn().mockResolvedValue({ found: true, bytes: new Uint8Array([65]), totalBytes: 1, offset: 0 }),
  };
  window.service = {
    agentInstance: service, deviceNetwork: { getLocalIdentity: async () => ({ peerId: 'local' }) },
  } as unknown as typeof window.service;
  const controller = new AgentSessionController({
    agentInstanceClient: createWikiAgentInstanceClient(), conversationClient: createWikiAgentConversationClient(),
  });
  const timelineController = new ConversationTimelineWindowController(createWikiConversationTimelineClient());
  const root = createRoot(document.createElement('div'));
  const hostAdapter = createDesktopWikiAgentHostAdapter();
  let navigation: ReturnType<typeof useWikiNavigation>;
  function View() {
    navigation = useWikiNavigation('chat');
    return (
      <BoundMemeLoopWikiChat
        conversationId='chat'
        navigation={navigation}
        onAgentChange={navigation.select}
        hostAdapter={hostAdapter}
        language='zh-Hans'
        mode='full'
        timelineController={timelineController}
      />
    );
  }
  cleanup = () => {
    act(() => { root.unmount(); });
    timelineController.dispose();
    controller.stop();
  };
  await controller.start({ agentId: 'chat', conversationId: 'chat' });
  await act(async () => {
    root.render(<AgentSessionProvider controller={controller}><View /></AgentSessionProvider>);
  });
  return { service, updates, release, observe, navigation: () => navigation };
}

describe('Wiki chat with the shared session and adapter', () => {
  it('reattaches to the running turn and stops only that turn before following the queue', async () => {
    const first = { conversationId: 'chat', requestId: 'r1', turnId: 't1', runId: 'first', state: 'running' };
    const next = { ...first, requestId: 'r2', turnId: 't2', runId: 'next', state: 'queued' };
    const getActiveAgentRun = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next).mockResolvedValue(undefined);
    const cancelAgentRun = vi.fn().mockResolvedValue(true);
    const unsubscribe = vi.fn();
    let receive!: (status: typeof first) => void;
    const observe = vi.fn(() => ({
      subscribe(listener: typeof receive) {
        receive = listener;
        return { unsubscribe };
      },
    }));
    const { service } = await renderChat({ getActiveAgentRun, cancelAgentRun }, observe);
    expect(shell.adapter.isRunning).toBe(true);
    expect(observe).toHaveBeenCalledWith('chat', 'first');
    await act(async () => { await shell.adapter.cancel(); });
    expect(cancelAgentRun).toHaveBeenCalledExactlyOnceWith('first');
    await act(async () => { receive({ ...first, state: 'cancelled' }); });
    expect(observe).toHaveBeenLastCalledWith('chat', 'next');
    expect(shell.adapter.isRunning).toBe(true);
    await act(async () => { receive({ ...next, state: 'completed' }); });
    expect(shell.adapter.isRunning).toBe(false);
    expect(service.executeAgentRunForRenderer).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });

  it('blocks new execution without simulating a running turn or discarding branch editing', async () => {
    composerState.executionBlocked = true;
    const { service } = await renderChat();
    expect(shell.disabled).toBe(true);
    expect(shell.adapter.isRunning).toBe(false);
    expect(shell.adapter.canContinue).toBe(false);
    expect(shell.adapter.continueConversation).toBeUndefined();
    await expect(shell.adapter.sendMessage({ text: 'do not run' })).rejects.toThrow('wiki_workflow_unavailable');
    await expect(shell.adapter.retryTurn('m')).rejects.toThrow('wiki_workflow_unavailable');
    await expect(shell.adapter.editing!.submit('m', 'do not fork', 'rev', 1)).rejects.toThrow('wiki_workflow_unavailable');
    expect(shell.adapter.editing!.switchBranch).toBeTypeOf('function');
    expect(service.forkConversation).not.toHaveBeenCalled();
    expect(service.prepareAgentDeviceRpcRunTurnForRenderer).not.toHaveBeenCalled();
    expect(service.retryConversationTurn).not.toHaveBeenCalled();
  });

  it('observes current status once, releases child identities and offers a localized avatar draft', async () => {
    const { updates, observe, release, navigation } = await renderChat();
    act(() => { updates.get('chat')!({ status: { state: 'working', progress: 'Reading…' }, avatarUrl: 'new.png' }); });
    expect(shell.adapter.isRunning).toBe(true);
    expect(shell.adapter.runningStatus).toBe('Reading…');
    expect(shell.adapter.participants?.agent?.avatarUrl).toBe('new.png');
    expect(observe).toHaveBeenCalledExactlyOnceWith('chat');
    let stop: () => void;
    await act(async () => { stop = shell.adapter.participants!.observeConversation!('child'); });
    act(() => { updates.get('child')!({ shortName: 'Child', avatarUrl: 'child.png' }); });
    expect(shell.adapter.participants?.byConversationId?.child).toMatchObject({ name: 'Child', avatarUrl: 'child.png' });
    act(() => { stop(); });
    expect(release).toHaveBeenCalledWith('child');
    act(() => { updates.get('chat')!({ status: { state: 'completed' } }); });
    expect(shell.adapter.isRunning).toBe(false);
    const participants = shell.adapter.participants!;
    const context = { conversationId: 'chat', signal: new AbortController().signal };
    await act(async () => { await participants.generateAvatar!(participants.agent!, context); });
    expect(shell.adapter.composerDraft?.text).toContain('生成头像');
    await act(async () => { shell.adapter.onOpenToolConversation!({ conversationId: 'child', messageId: 'detail' }); });
    expect(navigation().destination).toEqual({ id: 'child', messageId: 'detail', parents: ['chat'] });
    act(() => { navigation().back!(); });
    expect(navigation().destination.id).toBe('chat');
    cleanup!();
    cleanup = undefined;
    expect(release.mock.calls.flat()).toEqual(['child', 'chat', 'messages']);
  });

  it('passes retry through the existing durable turn endpoint and propagates admission failure', async () => {
    const { service } = await renderChat();
    await act(async () => {
      await expect(shell.adapter.retryTurn('m')).rejects.toThrow('INTERNAL');
    });
    expect(service.retryConversationTurn).toHaveBeenCalledOnce();
    const retry = service.retryConversationTurn.mock.calls[0][0] as { requestId: string; newTurnId: string };
    expect(retry).toMatchObject({ conversationId: 'chat', turnId: 'm', definitionId: 'def' });
    expect(retry.requestId).toBeTruthy();
    expect(retry.newTurnId).not.toBe('m');
  });

  it('uploads only a cropped PNG and releases the picker on abort', async () => {
    const { service } = await renderChat();
    const participants = shell.adapter.participants!;
    const abort = new AbortController();
    const context = { conversationId: 'chat', signal: abort.signal };
    const upload = () => participants.uploadAvatar!(participants.agent!, context);
    const picker = () => document.querySelector<HTMLInputElement>('input[type=file]');
    const bitmap = { width: 300, height: 200, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    const pending = upload();
    Object.defineProperty(picker(), 'files', { value: [new File(['data'], 'sample.jpg', { type: 'image/jpeg' })] });
    picker()!.dispatchEvent(new Event('change'));
    await pending;
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(drawImage).toHaveBeenCalledWith(bitmap, 50, 0, 200, 200, 0, 0, 128, 128);
    expect(picker()).toBeNull();
    const cancelled = upload();
    abort.abort();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect(picker()).toBeNull();
    expect(service.uploadAgentAvatar).toHaveBeenCalledExactlyOnceWith('chat', 'data:image/png;base64,AAAA');
  });

  it('reuses a failed fork across list refreshes and admits the exact replacement before navigating', async () => {
    const { service, navigation } = await renderChat();
    expect(service.getConversationBranches).toHaveBeenCalledWith('chat', ['m']);
    const submit = () => shell.adapter.editing!.submit('m', 'edited', 'source-rev', 3);
    service.executeAgentRunForRenderer.mockRejectedValueOnce(new Error('offline'));
    await expect(submit()).rejects.toThrow('offline');
    expect(navigation().destination.id).toBe('chat');
    expect(service.saveConversationEditDraft).not.toHaveBeenCalled();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await act(async () => { await submit(); });
    const request = service.forkConversation.mock.calls[0][0];
    expect(service.forkConversation).toHaveBeenNthCalledWith(2, request);
    expect(request).not.toHaveProperty('navigation');
    expect(service.executeAgentRunForRenderer).toHaveBeenLastCalledWith({
      conversationId: request.targetConversationId, definitionId: 'def', requestId: request.requestId, turnId: request.replacementMessageId,
    });
    expect(service.saveConversationEditDraft).toHaveBeenCalledWith({ conversationId: 'chat', messageId: 'm', text: null, expectedRevision: 3 });
    expect(navigation().destination.id).toBe(request.targetConversationId);
  });

  it('does not offer a local fork when the execution peer changes to another device', async () => {
    const { updates, service } = await renderChat();
    expect(shell.adapter.editing).toBeDefined();
    await act(async () => { updates.get('chat')!({ executionPeerId: 'remote' }); });
    expect(shell.adapter.editing).toBeUndefined();
    expect(service.forkConversation).not.toHaveBeenCalled();
    await act(async () => { updates.get('chat')!({ executionPeerId: 'local' }); });
    expect(shell.adapter.editing).toBeDefined();
  });

  it('stages a remote edit with its draft revision and recovers the existing child from the original Wiki entry', async () => {
    const stageWikiBranch = vi.fn(async (request: ConversationForkRequest, _revision: number) => request.targetConversationId);
    const preparePendingWikiBranch = vi.fn().mockResolvedValue(null);
    const host = { stageWikiBranch, preparePendingWikiBranch, acknowledgeWikiBranch: vi.fn() };
    const { updates, navigation, service } = await renderChat(host);
    await act(async () => { updates.get('chat')!({ executionPeerId: 'remote' }); });
    await act(async () => { await shell.adapter.editing!.submit('m', 'edited', 'rev', 7); });
    const [request, revision] = stageWikiBranch.mock.calls[0];
    expect(revision).toBe(7);
    expect(navigation().destination.id).toBe(request.targetConversationId);
    expect(service.executeAgentRunForRenderer).not.toHaveBeenCalled();
    cleanup!();
    preparePendingWikiBranch.mockResolvedValue({ request: { conversationId: request.targetConversationId }, peerId: 'remote' });
    const reopened = await renderChat(host);
    expect(reopened.navigation().destination.id).toBe(request.targetConversationId);
    expect(stageWikiBranch).toHaveBeenCalledOnce();
    expect(reopened.service.executeAgentRunForRenderer).not.toHaveBeenCalled();
  });

  it('pages child logs separately from tool arguments and rejects stale reasoning', async () => {
    const { service } = await renderChat();
    const load = shell.adapter.loadMessageDetail!;
    const signal = new AbortController().signal;
    const request = { limit: MEMELOOP_MESSAGE_DETAIL_LIMIT, maxBytes: MEMELOOP_MESSAGE_DETAIL_MAX_BYTES, signal } as const;
    const projection = { ...message, detailRef: { type: 'agent-run' as const, conversationId: 'child', nodeId: 'local' } };
    await expect(load(projection, request)).resolves.toMatchObject({ text: 'user: Hello' });
    expect(service.getAgentMessagePage).toHaveBeenLastCalledWith('child', expect.objectContaining({ direction: 'forward', limit: request.limit, maxBytes: request.maxBytes }));
    expect(service.readAgentMessageDetailPage).not.toHaveBeenCalled();
    const toolInput = { name: 'lookup', callId: 'call', index: 0 };
    await expect(load(projection, { ...request, toolInput })).resolves.toMatchObject({ text: 'tool input' });
    expect(service.readAgentMessageDetailPage).toHaveBeenCalledWith(expect.objectContaining({ toolInput }));
    service.getAgentMessageIdentity.mockResolvedValueOnce(message).mockResolvedValueOnce({ ...message, lamportClock: 3 });
    await expect(shell.adapter.loadMessageReasoning!(message, { signal, offset: 0, maxBytes: 100 })).rejects.toThrow('identity_changed');
  });

  it('skips resident seeks, retries one stale revision and rejects a foreign anchor', async () => {
    const { service } = await renderChat();
    const signal = new AbortController().signal;
    const getAgentMessage = vi.fn().mockResolvedValue({ ...message, messageId: 'older' });
    Object.assign(window.service.agentInstance!, { getAgentMessage });
    const seekToMessage = vi.fn().mockResolvedValueOnce({ reset: true, revision: 'new' }).mockResolvedValue({ reset: false });
    const controller = { getSnapshot: vi.fn().mockReturnValue({ revision: 'rev', messages: [message] }), seekToMessage };
    await seekWikiMessage(controller, 'chat', 'm', signal);
    expect(service.getAgentMessageIdentity).not.toHaveBeenCalled();
    expect(getAgentMessage).not.toHaveBeenCalled();
    service.getAgentMessageIdentity.mockResolvedValueOnce({ ...message, messageId: 'older' }).mockResolvedValueOnce(null);
    await seekWikiMessage(controller, 'chat', 'older', signal);
    expect(service.getAgentMessageIdentity).toHaveBeenCalledWith('chat', 'older');
    expect(seekToMessage).toHaveBeenLastCalledWith('older', 'm', undefined, { expectedRevision: 'new', signal });
    await expect(seekWikiMessage(controller, 'other', 'older', signal)).rejects.toThrow('not_found');
    expect(seekToMessage).toHaveBeenCalledTimes(2);
    expect(getAgentMessage).not.toHaveBeenCalled();
  });
});
