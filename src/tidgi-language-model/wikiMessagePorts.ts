import {
  getDisplayTruncation,
  type MemeLoopMessageReasoningLoader,
  type MessageDetailLoader,
  messageHydrationIdentity,
  validateMessageDetailPage,
  type WebMemeLoopChatAdapter,
} from '@memeloop/react-ui/chat';
import type { ConversationMessageDetailRange } from 'memeloop';
import type { MessageDetailPageRequest, MessageDetailTextPage } from 'memeloop/conversation';
import { createSecureBrowserUuid } from './hostBindings';

export interface WikiMessageService {
  readAgentMessageDetailPage(request: MessageDetailPageRequest): Promise<MessageDetailTextPage | null>;
  readAgentMessageReasoningRange(conversationId: string, messageId: string, offset: number, maxBytes: number): Promise<ConversationMessageDetailRange>;
  searchMentionableConversations(query: string, limit: number): Promise<Array<{ conversationId: string; title: string }>>;
  deliverConversationMention(input: { requestId: string; sourceConversationId: string; recipientConversationIds: readonly string[]; text: string }): Promise<void>;
}

export function wikiMessagePorts(service?: Partial<WikiMessageService>) {
  const loadMessageDetail: MessageDetailLoader = async (message, { signal, ...request }) => {
    signal.throwIfAborted();
    const page = await service?.readAgentMessageDetailPage?.({
      identity: messageHydrationIdentity(message),
      ...request,
      omittedFields: getDisplayTruncation(message)?.omittedFields ?? [],
    });
    signal.throwIfAborted();
    return page ? validateMessageDetailPage(page, request.maxBytes) : null;
  };
  const loadMessageReasoning: MemeLoopMessageReasoningLoader = async (message, { signal, offset, maxBytes }) => {
    signal.throwIfAborted();
    const range = await service?.readAgentMessageReasoningRange?.(message.conversationId, message.messageId, offset, maxBytes);
    signal.throwIfAborted();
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
