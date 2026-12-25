import type { AgentDeviceRpcRunTurnRequest, RemoteAgentExecuteRequest } from 'memeloop';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWikiAgentConversationClient, createWikiAgentInstanceClient } from './hostBindings';

function desktop() {
  const conversationId = 'chat';
  const handle = { conversationId, requestId: 'request', turnId: 'turn', runId: 'run', state: 'accepted' };
  const instance = {
    getAgentMetadata: vi.fn().mockResolvedValue({ id: conversationId, agentDefId: 'def' }),
    prepareAgentDeviceRpcRunTurnForRenderer: vi.fn(async (request: RemoteAgentExecuteRequest) => ({
      kind: 'success', value: { ...request.provenance, message: request.message },
    })),
    executeAgentRunForRenderer: vi.fn(async (request: AgentDeviceRpcRunTurnRequest) => ({
      kind: 'success', value: Object.assign(handle, { requestId: request.requestId, turnId: request.turnId }),
    })),
    continueAgentConversation: vi.fn().mockResolvedValue(handle),
    getAgentRunStatus: vi.fn(async () => ({ ...handle, state: 'completed' })),
    cancelAgentRun: vi.fn().mockResolvedValue(true),
    cancelAgent: vi.fn(),
  };
  Object.defineProperty(window.service, 'agentInstance', { value: instance, configurable: true });
  const controller = new AbortController();
  const client = createWikiAgentConversationClient();
  const send = () => client.sendMessage(conversationId, 'hello', undefined, undefined, { signal: controller.signal, sendMode: 'queue' });
  return { instance, controller, handle, client, send };
}

afterEach(() => {
  window.service = {};
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Wiki durable runs', () => {
  it('observes queue and completion without polling the local runtime, then detaches', async () => {
    vi.useFakeTimers();
    const { instance, send, controller, handle } = desktop();
    const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
    const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    const unsubscribe = vi.fn();
    let update!: (value: typeof handle) => void;
    const subscribeToAgentRunStatus = vi.fn(() => ({
      subscribe(listener: typeof update) {
        update = listener;
        return { unsubscribe };
      },
    }));
    const previous = window.observables;
    window.observables = { agentInstance: { subscribeToAgentRunStatus } } as unknown as typeof previous;
    try {
      const result = send();
      await vi.advanceTimersByTimeAsync(0);
      expect(subscribeToAgentRunStatus).toHaveBeenCalledWith('chat', 'run');
      update({ ...handle, state: 'queued' });
      update({ ...handle, state: 'running' });
      await vi.advanceTimersByTimeAsync(60_000);
      update({ ...handle, state: 'completed' });
      await result;
    } finally {
      window.observables = previous;
    }
    expect(instance.prepareAgentDeviceRpcRunTurnForRenderer).toHaveBeenCalledWith(expect.objectContaining({ sendMode: 'queue', target: { kind: 'local' } }));
    expect(instance.getAgentRunStatus).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(add.mock.calls.length).toBeGreaterThan(0);
    for (const [, listener] of add.mock.calls) expect(remove).toHaveBeenCalledWith('abort', listener);
    controller.abort();
    expect(instance.cancelAgentRun).not.toHaveBeenCalled();
  });

  it('remembers an explicit stop during admission without invoking conversation-wide cancellation', async () => {
    const { instance, handle, send } = desktop();
    instance.executeAgentRunForRenderer.mockImplementation(async request => {
      await createWikiAgentInstanceClient().cancelAgent('chat');
      return { kind: 'success', value: { ...handle, requestId: request.requestId, turnId: request.turnId } };
    });
    await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
    expect(instance.cancelAgentRun).toHaveBeenCalledExactlyOnceWith('run');
    expect(instance.cancelAgent).not.toHaveBeenCalled();
  });

  it('leaves a late admission with the host after switching sidebar tabs', async () => {
    const { instance, controller, handle, send } = desktop();
    instance.executeAgentRunForRenderer.mockImplementation(async request => {
      controller.abort();
      return { kind: 'success', value: { ...handle, requestId: request.requestId, turnId: request.turnId } };
    });
    await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
    expect(instance.cancelAgentRun).not.toHaveBeenCalled();
    expect(instance.getAgentRunStatus).not.toHaveBeenCalled();
  });

  it('releases the status subscription when a running conversation leaves the sidebar', async () => {
    const { instance, controller, handle, send } = desktop();
    const unsubscribe = vi.fn();
    const observed = Promise.withResolvers<undefined>();
    const subscribe = (receive: (status: typeof handle) => void) => {
      receive({ ...handle, state: 'running' });
      observed.resolve(undefined);
      return { unsubscribe };
    };
    vi.stubGlobal('observables', { agentInstance: { subscribeToAgentRunStatus: () => ({ subscribe }) } });
    try {
      const waiting = send();
      await observed.promise;
      controller.abort();
      await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
      expect(unsubscribe).toHaveBeenCalledOnce();
      expect(instance.cancelAgentRun).not.toHaveBeenCalled();
      expect(instance.cancelAgent).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stops an exact continuation run without cancelling the entire conversation', async () => {
    vi.useFakeTimers();
    const { client, instance, handle, controller } = desktop();
    instance.getAgentRunStatus.mockResolvedValueOnce({ ...handle, state: 'running' });
    const result = client.continueConversation!('chat', 'request', { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(0);
    await createWikiAgentInstanceClient().cancelAgent('chat');
    expect(instance.cancelAgentRun).toHaveBeenCalledExactlyOnceWith('run');
    expect(instance.cancelAgent).not.toHaveBeenCalled();
    await vi.advanceTimersToNextTimerAsync();
    await result;
  });

  it('synchronizes only this conversation and admits and polls on the selected trusted device', async () => {
    const { instance, send } = desktop();
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'def', executionPeerId: 'remote' });
    Object.assign(instance, { pinConversationModelConfig: vi.fn().mockResolvedValue(undefined) });
    const syncWithDevice = vi.fn().mockResolvedValue({ complete: true });
    let accepted: AgentDeviceRpcRunTurnRequest;
    const sendRpc = vi.fn(async (_peer: string, method: string, request: AgentDeviceRpcRunTurnRequest) => {
      if (method === 'memeloop.agent.runTurn') {
        accepted = request;
        return { ok: true, conversationId: request.conversationId, turnId: request.turnId, requestId: request.requestId, runId: 'remote-run', state: 'accepted' };
      }
      if (method === 'memeloop.agent.getRunStatus') {
        return {
          status: {
            conversationId: 'chat', definitionId: 'def', turnId: accepted.turnId, requestId: accepted.requestId,
            requestPeerId: 'self', payloadDigest: 'digest', runId: 'remote-run', state: 'completed', acceptedAt: 1, updatedAt: 2, finishedAt: 2,
          },
        };
      }
      throw new Error(method);
    });
    Object.assign(window.service, { deviceNetwork: {
      getLocalIdentity: vi.fn().mockResolvedValue({ peerId: 'self' }),
      listDevices: vi.fn().mockResolvedValue([{ peerId: 'remote', trusted: true, capabilities: { agentLoop: true } }]),
      syncWithDevice, sendRpc, finishOperation: vi.fn().mockResolvedValue(undefined),
    } });
    await send();
    expect(instance.executeAgentRunForRenderer).not.toHaveBeenCalled();
    expect(instance.getAgentRunStatus).not.toHaveBeenCalled();
    expect(syncWithDevice).toHaveBeenCalledTimes(2);
    expect(syncWithDevice).toHaveBeenCalledWith('remote', expect.objectContaining({ conversationIds: ['chat'] }));
    expect(sendRpc.mock.calls.map(([peer, method]) => [peer, method])).toEqual([
      ['remote', 'memeloop.agent.runTurn'], ['remote', 'memeloop.agent.getRunStatus'],
    ]);
  });

  it('never dispatches a prepared request after abort, or silently runs a remote selection locally', async () => {
    const { instance, controller, send } = desktop();
    instance.prepareAgentDeviceRpcRunTurnForRenderer.mockImplementationOnce(async request => {
      controller.abort();
      return { kind: 'success', value: { ...request.provenance, message: request.message } };
    });
    await expect(send()).rejects.toMatchObject({ name: 'AbortError' });
    instance.getAgentMetadata.mockResolvedValue({ id: 'chat', agentDefId: 'def', executionPeerId: 'peer' });
    await expect(createWikiAgentConversationClient().sendMessage('chat', 'hello')).rejects.toThrow('device_network_unavailable');
    expect(instance.executeAgentRunForRenderer).not.toHaveBeenCalled();
  });
});
