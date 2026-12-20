import type { MemeLoopRunHandle, MemeLoopRunStatus } from 'memeloop';
import { getWikiAgentObservables } from './hostEnvironment';

const remoteStatusIntervalMs = 1_000;

/** Local runs push changes. Paired executors expose a status read over device RPC. */
export async function waitForWikiRun(
  handle: MemeLoopRunHandle,
  signal: AbortSignal,
  remote: boolean,
  read: () => Promise<MemeLoopRunStatus | undefined>,
  onState?: (state: MemeLoopRunStatus['state']) => void,
) {
  signal.throwIfAborted();
  const stream = remote ? undefined : getWikiAgentObservables()?.agentInstance?.subscribeToAgentRunStatus?.(handle.conversationId, handle.runId);
  let subscription: { unsubscribe(): void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const terminal = Promise.withResolvers<MemeLoopRunStatus>();
  function abort() {
    terminal.reject(signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));
  }
  function receive(status: MemeLoopRunStatus | undefined) {
    if (signal.aborted) return;
    if (!status) {
      terminal.reject(new Error('durable_agent_run_disappeared'));
      return;
    }
    if (
      status.runId !== handle.runId || status.conversationId !== handle.conversationId ||
      status.requestId !== handle.requestId || status.turnId !== handle.turnId
    ) {
      terminal.reject(new Error('durable_agent_run_identity_mismatch'));
      return;
    }
    onState?.(status.state);
    if (status.state === 'completed' || status.state === 'failed' || status.state === 'cancelled') terminal.resolve(status);
    else if (!stream) timer = setTimeout(refresh, remoteStatusIntervalMs);
  }
  function refresh() {
    void read().then(receive, terminal.reject);
  }
  signal.addEventListener('abort', abort, { once: true });
  try {
    if (stream) subscription = stream.subscribe(receive, terminal.reject);
    else refresh();
    return await terminal.promise;
  } finally {
    signal.removeEventListener('abort', abort);
    subscription?.unsubscribe();
    clearTimeout(timer);
  }
}
