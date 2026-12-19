import { useEffect, useState } from 'react';
import type { WikiAgentHostAdapter } from './hostAdapter';
import type { WikiAgentLabels } from './labels';
import { buildConversationDeepLink } from './relatedChats';

export function RelatedChats({ conversationIds, hostAdapter, labels, onOpen }: {
  conversationIds: readonly string[];
  hostAdapter: WikiAgentHostAdapter;
  labels: WikiAgentLabels;
  onOpen?: (conversationId: string) => void;
}) {
  const [failedId, setFailedId] = useState<string>();
  const [titles, setTitles] = useState<Record<string, string>>({});
  const idsKey = JSON.stringify(conversationIds);
  useEffect(() => {
    const cancellation = new AbortController();
    const isCancelled = () => cancellation.signal.aborted;
    setTitles({});
    const ids = JSON.parse(idsKey) as string[];
    // Read metadata only: opening a note must not start a chat session or run.
    void (async () => {
      for (const id of ids) {
        if (isCancelled() || !hostAdapter.getConversationTitle) break;
        try {
          const title = await hostAdapter.getConversationTitle(id);
          if (!isCancelled() && title) setTitles(previous => ({ ...previous, [id]: title }));
        } catch (error) {
          hostAdapter.logError('MemeLoop Wiki conversation title lookup failed', error);
        }
      }
    })();
    return () => {
      cancellation.abort();
    };
  }, [hostAdapter, idsKey]);
  if (conversationIds.length === 0) return null;
  return (
    <nav className='memeloop-tw-related-chats' aria-label={labels.relatedChats}>
      <strong>{labels.relatedChats}</strong>
      <ol>
        {conversationIds.map((id, index) => (
          <li key={index}>
            <a
              href={buildConversationDeepLink(id)}
              aria-current={index === 0 ? 'true' : undefined}
              onClick={event => {
                if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                if (onOpen) {
                  event.preventDefault();
                  onOpen(id);
                  return;
                }
                if (!hostAdapter.openConversation) return;
                event.preventDefault();
                setFailedId(undefined);
                void hostAdapter.openConversation(id).catch((error: unknown) => {
                  setFailedId(id);
                  hostAdapter.logError('MemeLoop Wiki conversation navigation failed', error);
                });
              }}
            >
              {titles[id] || labels.conversationNumber(index + 1)}
              {index === 0 && <span>— {labels.defaultConversation}</span>}
            </a>
            {failedId === id && <span role='alert'>{labels.conversationOpenFailed}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
