import type { MemeLoopRunHandle } from 'memeloop';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { hasWikiRun, subscribeToWikiRuns } from './hostBindings';
import { getWikiAgentHost } from './hostEnvironment';
import { waitForWikiRun } from './wikiRunStatus';

/** A sidebar and a full view can share a submission. Only resume observation
 * from Desktop when the original view has released its subscription. */
export function useWikiRun(conversationId: string, report: (error: unknown) => void) {
  const submitting = useSyncExternalStore(subscribeToWikiRuns, () => hasWikiRun(conversationId));
  const [resumed, setResumed] = useState<MemeLoopRunHandle>();
  const instance = getWikiAgentHost()?.agentInstance;
  const current = resumed?.conversationId === conversationId ? resumed : undefined;
  useEffect(() => {
    if (submitting || current || !instance?.getActiveAgentRun) return;
    let attached = true;
    void instance.getActiveAgentRun(conversationId).then(handle => {
      if (attached && handle?.conversationId === conversationId) setResumed(handle);
    }, report);
    return () => { attached = false; };
  }, [conversationId, current, submitting, instance, report]);
  useEffect(() => {
    if (!current || !instance) return;
    const controller = new AbortController();
    const { signal } = controller;
    void waitForWikiRun(current, signal, false, () => instance.getAgentRunStatus(current.runId)).then(() => {
      if (!signal.aborted) setResumed(undefined);
    }, (error: unknown) => {
      if (!signal.aborted) report(error);
    });
    return () => { controller.abort(); };
  }, [current, instance, report]);
  const cancel = useCallback(async () => {
    if (current && instance) await instance.cancelAgentRun(current.runId);
  }, [current, instance]);
  return { running: submitting || !!current, cancel: current ? cancel : undefined };
}
