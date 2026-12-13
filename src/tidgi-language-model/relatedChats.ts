import type { Wiki } from 'tiddlywiki';

export const RELATED_CHATS_FIELD = 'memeloop-relatedChats';

/** Use the Wiki parser, including bracketed titles and array fields. */
export function readRelatedChats(wiki: Pick<Wiki, 'getTiddlerList'>, title: string): string[] {
  return title ? wiki.getTiddlerList(title, RELATED_CHATS_FIELD) : [];
}

export function buildConversationDeepLink(conversationId: string, scheme: 'tidgi' | 'tidgi-test' = 'tidgi'): string {
  const url = new URL(scheme + '://agent');
  url.searchParams.set('conversationId', conversationId);
  return url.toString();
}
