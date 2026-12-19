import {
  createAgentRunLogDetailLoader,
  getDisplayTruncation,
  type MemeLoopMessageReasoningLoader,
  type MessageDetailLoader,
  messageHydrationIdentity,
  validateMessageDetailPage,
  type WebMemeLoopChatAdapter,
} from '@memeloop/react-ui/chat';
import type { ConversationMessageDetailRange, ConversationMessageIdentity } from 'memeloop';
import type { MessageDetailPageRequest, MessageDetailTextPage } from 'memeloop/conversation';
import { createSecureBrowserUuid } from './hostBindings';
import { getWikiAgentHost } from './hostEnvironment';
import { deviceClient } from './wikiComposerDevice';

export interface WikiMessageService {
  getAgentMessageIdentity?(conversationId: string, messageId: string): Promise<(ConversationMessageIdentity & { turnId?: string }) | null>;
  readAgentMessageDetailPage(request: MessageDetailPageRequest): Promise<MessageDetailTextPage | null>;
  readAgentMessageReasoningRange(conversationId: string, messageId: string, offset: number, maxBytes: number): Promise<ConversationMessageDetailRange>;
  searchMentionableConversations(query: string, limit: number): Promise<Array<{ conversationId: string; title: string }>>;
  deliverConversationMention(input: { requestId: string; sourceConversationId: string; recipientConversationIds: readonly string[]; text: string }): Promise<void>;
}

const loadRunLog = createAgentRunLogDetailLoader({
  async pull({ message, cursor, limit, maxBytes, signal }) {
    const reference = message.detailRef;
    const host = getWikiAgentHost();
    const network = host?.deviceNetwork;
    if (!network || !host.agentInstance || reference?.type !== 'agent-run' || !reference.nodeId || !reference.conversationId) {
      throw new Error('agent_run_detail_unavailable');
    }
    const { peerId } = await network.getLocalIdentity();
    signal.throwIfAborted();
    const options = { direction: 'forward' as const, cursor, limit, maxBytes };
    const page = peerId === reference.nodeId
      ? await host.agentInstance.getAgentMessagePage(reference.conversationId, options)
      : await deviceClient(network, reference.nodeId).getMessagePage({ ...options, conversationId: reference.conversationId }, { signal });
    signal.throwIfAborted();
    if (page.reset) throw new Error('agent_run_detail_revision_changed');
    return {
      items: page.items.map(item => ({ label: item.role, content: item.content })),
      truncated: page.hasMoreAfter || page.items.some(item => getDisplayTruncation(item)?.truncated),
      ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
    };
  },
});

export function wikiMessagePorts(service?: Partial<WikiMessageService>) {
  const loadMessageDetail: MessageDetailLoader = async (message, request) => {
    const { signal, limit: _limit, ...fields } = request;
    signal.throwIfAborted();
    // A tool inside a run still reads its own input/output, not the run log.
    if (!request.toolInput && !request.toolResult && message.detailRef?.type === 'agent-run') return loadRunLog(message, request);
    const page = await service?.readAgentMessageDetailPage?.({
      identity: messageHydrationIdentity(message),
      ...fields,
      omittedFields: getDisplayTruncation(message)?.omittedFields ?? [],
    });
    signal.throwIfAborted();
    return page ? validateMessageDetailPage(page, request.maxBytes) : null;
  };
  const loadMessageReasoning: MemeLoopMessageReasoningLoader = async (message, { signal, offset, maxBytes }) => {
    signal.throwIfAborted();
    async function checkIdentity() {
      if (!service?.getAgentMessageIdentity) return;
      const actual = await service.getAgentMessageIdentity(message.conversationId, message.messageId);
      signal.throwIfAborted();
      const expected = messageHydrationIdentity(message);
      if (!actual || actual.messageId !== expected.messageId || actual.timestamp !== expected.timestamp ||
        actual.originNodeId !== expected.originNodeId || actual.lamportClock !== expected.lamportClock) {
        throw new Error('message_reasoning_identity_changed');
      }
    }
    await checkIdentity();
    signal.throwIfAborted();
    const range = await service?.readAgentMessageReasoningRange?.(message.conversationId, message.messageId, offset, maxBytes);
    signal.throwIfAborted();
    if (range?.found) await checkIdentity();
    return range ?? { found: false };
  };
  const conversationMentions: WebMemeLoopChatAdapter['conversationMentions'] = service?.searchMentionableConversations && service.deliverConversationMention
    ? {
      createRequestId: createSecureBrowserUuid,
      search: async ({ query, limit, signal }) => {
        signal.throwIfAborted();
        const results = await service.searchMentionableConversations!(query, limit);
        signal.throwIfAborted();
        return results;
      },
      deliver: input => service.deliverConversationMention!(input),
    }
    : undefined;
  return { loadMessageDetail, loadMessageReasoning, conversationMentions };
}
