import type { AgentSessionController } from 'memeloop';
import { useCallback, useEffect, useState } from 'react';
import { createSecureBrowserUuid } from './hostBindings';
import { getWikiAgentHost } from './hostEnvironment';

interface MessageLookup {
  getAgentMessage?(messageId: string): Promise<{ conversationId: string; messageId: string; turnId: string } | undefined>;
}

export async function seekWikiMessage(
  controller: Pick<AgentSessionController, 'getSnapshot' | 'seekToMessage'>,
  conversationId: string,
  messageId: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const { messages, revision } = controller.getSnapshot();
  if (messages.some(item => item.conversationId === conversationId && item.messageId === messageId)) return;
  const service = getWikiAgentHost()?.agentInstance;
  const identity = await service?.getAgentMessageIdentity?.(conversationId, messageId);
  signal.throwIfAborted();
  if (!revision || identity === null || (identity && identity.messageId !== messageId)) throw new Error('conversation_message_not_found');
  let turnId = identity?.turnId;
  // Compatibility only for Desktop versions predating scoped turn identities.
  if (!turnId) {
    const message = await (service as MessageLookup | undefined)?.getAgentMessage?.(messageId);
    signal.throwIfAborted();
    if (message?.conversationId !== conversationId || message.messageId !== messageId || !message.turnId) throw new Error('conversation_message_not_found');
    turnId = message.turnId;
  }
  let result = await controller.seekToMessage(messageId, turnId, undefined, { expectedRevision: revision, signal });
  signal.throwIfAborted();
  if (result?.reset) {
    result = await controller.seekToMessage(messageId, turnId, undefined, { expectedRevision: result.revision, signal });
    signal.throwIfAborted();
  }
  if (!result || result.reset) throw new Error('conversation_message_seek_failed');
}

interface Destination {
  id?: string;
  messageId?: string;
  parents: string[];
}

export function useWikiNavigation(initialId?: string) {
  const [destination, setDestination] = useState<Destination>({ id: initialId, parents: [] });
  const select = useCallback((id?: string) => {
    setDestination({ id, parents: [] });
  }, []);
  useEffect(() => { select(initialId); }, [initialId, select]);
  const follow = useCallback((from: string, id: string, messageId?: string) => {
    setDestination(previous => {
      if (previous.id && previous.id !== from) return previous;
      if (id === from) return messageId ? { ...previous, messageId } : previous;
      const index = previous.parents.indexOf(id);
      const parents = index < 0 ? [...previous.parents, from].slice(-32) : previous.parents.slice(0, index);
      return { id, messageId, parents };
    });
  }, []);
  const back = useCallback(() => {
    setDestination(previous => ({ id: previous.parents.at(-1), parents: previous.parents.slice(0, -1) }));
  }, []);
  return { destination, select, follow, back: destination.parents.length ? back : undefined };
}

export function useWikiFocus(
  controller: AgentSessionController,
  conversationId: string,
  destination: Destination,
  onError: (error: unknown) => void,
) {
  const [focus, setFocus] = useState<{ messageId: string; requestId: string }>();
  useEffect(() => {
    const { messageId, id } = destination;
    if (!messageId || (id && id !== conversationId)) return;
    const abort = new AbortController();
    void seekWikiMessage(controller, conversationId, messageId, abort.signal).then(() => {
      if (!abort.signal.aborted) setFocus({ messageId, requestId: createSecureBrowserUuid() });
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) onError(error);
    });
    return () => { abort.abort(); };
  }, [controller, conversationId, destination, onError]);
  return focus;
}
