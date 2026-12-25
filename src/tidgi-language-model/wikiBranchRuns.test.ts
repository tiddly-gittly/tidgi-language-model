import type { AgentDeviceRpcRunTurnRequest, MemeLoopRunHandle } from 'memeloop';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWikiAgentInstanceClient, runWikiBranch } from './hostBindings';

const request: AgentDeviceRpcRunTurnRequest = {
  conversationId: 'child', definitionId: 'definition', requestId: 'original-request', turnId: 'replacement', message: 'edited',
  userMessage: {
    content: 'edited', parts: [{ type: 'text', text: 'edited' }],
    metadata: { memeloopBranch: { rootConversationId: 'parent', rootMessageId: 'initial', variantConversationId: 'child', variantMessageId: 'replacement' } },
  },
};
const handle: MemeLoopRunHandle = {
  runId: 'original-run', requestId: request.requestId, turnId: request.turnId, conversationId: 'child', state: 'accepted',
};

function setup() {
  const executeAgentRunForRenderer = vi.fn();
  const getAgentMetadata = vi.fn().mockResolvedValue({ id: 'child', executionPeerId: 'remote' });
  const syncWithDevice = vi.fn().mockResolvedValue({ complete: true });
  const sendRpc = vi.fn(async (_peer: string, method: string, parameters: unknown) => {
    if (method === 'memeloop.agent.runTurn') {
      expect(parameters).toEqual(request);
      return { ok: true, ...handle };
    }
    if (method !== 'memeloop.agent.getRunStatus') throw new Error('unexpected RPC');
    return { status: {
      ...handle, definitionId: 'definition', requestPeerId: 'self', payloadDigest: 'digest', state: 'completed', acceptedAt: 1, updatedAt: 2, finishedAt: 2,
    } };
  });
  window.service = {
    agentInstance: { getAgentMetadata, executeAgentRunForRenderer },
    deviceNetwork: {
      getLocalIdentity: async () => ({ peerId: 'self' }),
      listDevices: async () => [{ peerId: 'remote', trusted: true, capabilities: { agentLoop: true } }],
      syncWithDevice, sendRpc, finishOperation: async () => {},
    },
  } as unknown as typeof window.service;
  const acknowledge = vi.fn().mockResolvedValue(undefined);
  const run = (runId?: string) => runWikiBranch({ request, peerId: 'remote', runId }, acknowledge, new AbortController().signal);
  return { run, acknowledge, sendRpc, syncWithDevice, getAgentMetadata, executeAgentRunForRenderer };
}

afterEach(() => { window.service = {}; });

describe('durable Wiki branch execution', () => {
  it('replays byte-equivalent branch requests on a lost admission reply, preserving Core deduplication identity', async () => {
    const { sendRpc, run, acknowledge, executeAgentRunForRenderer } = setup();
    sendRpc.mockRejectedValueOnce(new Error('reply lost'));
    await expect(run()).rejects.toThrow();
    expect(acknowledge).not.toHaveBeenCalled();
    await run();
    expect(sendRpc.mock.calls[0]).toEqual(sendRpc.mock.calls[1]);
    expect(sendRpc.mock.calls[1]).toEqual(['remote', 'memeloop.agent.runTurn', request]);
    expect(acknowledge).toHaveBeenNthCalledWith(1, expect.objectContaining(handle), false);
    expect(acknowledge).toHaveBeenNthCalledWith(2, expect.objectContaining(handle), true);
    expect(executeAgentRunForRenderer).not.toHaveBeenCalled();
  });

  it('only polls the original run after a lost terminal sync; never re-admits it', async () => {
    const { sendRpc, run, syncWithDevice, acknowledge } = setup();
    syncWithDevice.mockResolvedValueOnce({ complete: true }).mockResolvedValueOnce({ complete: false });
    await expect(run()).rejects.toThrow('sync_failed');
    expect(acknowledge).toHaveBeenCalledOnce();
    await run(handle.runId);
    expect(sendRpc.mock.calls.map(([, method]) => method)).toEqual(['memeloop.agent.runTurn', 'memeloop.agent.getRunStatus', 'memeloop.agent.getRunStatus']);
    expect(acknowledge).toHaveBeenLastCalledWith(handle, true);
  });

  it('fails closed on a changed execution peer', async () => {
    const { run, getAgentMetadata, sendRpc, executeAgentRunForRenderer } = setup();
    getAgentMetadata.mockResolvedValue({ id: 'child', executionPeerId: 'self' });
    await expect(run()).rejects.toThrow('execution_target_changed');
    expect(sendRpc).not.toHaveBeenCalled();
    expect(executeAgentRunForRenderer).not.toHaveBeenCalled();
  });

  it.each([false, true])('persists a late admission and cancels only for explicit Stop (stop=%s)', async stop => {
    const { executeAgentRunForRenderer, getAgentMetadata, acknowledge } = setup();
    const controller = new AbortController();
    const cancelAgentRun = vi.fn().mockResolvedValue(true);
    Object.assign(window.service.agentInstance!, { cancelAgentRun });
    getAgentMetadata.mockResolvedValue({ id: 'child', executionPeerId: 'self' });
    executeAgentRunForRenderer.mockImplementation(async () => {
      if (stop) await createWikiAgentInstanceClient().cancelAgent('child');
      else controller.abort();
      return { kind: 'success', value: handle };
    });
    await expect(runWikiBranch({ request, peerId: null }, acknowledge, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(handle, false);
    if (stop) expect(cancelAgentRun).toHaveBeenCalledExactlyOnceWith(handle.runId);
    else expect(cancelAgentRun).not.toHaveBeenCalled();
  });
});
