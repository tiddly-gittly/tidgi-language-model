import { useEffect, useState } from 'react';
import type { WikiAgentHostAdapter } from './hostAdapter';
import { getWikiAgentObservables } from './hostEnvironment';
import type { WikiAgentLabels } from './labels';
import { buildConversationDeepLink } from './relatedChats';
import type { HistoryUpdates } from './wikiHistory';

export function RelatedChats({ conversationIds, currentId = conversationIds[0], hostAdapter, labels, onOpen }: {
  conversationIds: readonly string[];
  currentId?: string | null;
  hostAdapter: WikiAgentHostAdapter;
  labels: WikiAgentLabels;
  onOpen?: (conversationId: string) => void;
}) {
  const [failedId, setFailedId] = useState<string>();
  const [titles, setTitles] = useState<Record<string, string>>({});
  const idsKey = JSON.stringify(conversationIds);
  useEffect(() => {
    setTitles({});
    const ids = JSON.parse(idsKey) as string[];
    const lookup = hostAdapter.getConversationTitle?.bind(hostAdapter);
    if (!lookup || !ids.length) return;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Read metadata only: opening a note must not start a chat session or run.
    const refresh = async () => {
      const current = ++generation;
      for (const id of ids) {
        if (current !== generation) break;
        try {
          const title = await lookup(id) ?? '';
          if (current === generation) setTitles(previous => previous[id] === title ? previous : { ...previous, [id]: title });
        } catch (error) {
          if (current === generation) hostAdapter.logError('MemeLoop Wiki conversation title lookup failed', error);
        }
      }
    };
    void refresh();
    const updates = getWikiAgentObservables()?.agentInstance as HistoryUpdates | undefined;
    const subscription = updates?.subscribeToConversationListUpdates?.().subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { void refresh(); }, 300);
    });
    return () => {
      generation++;
      clearTimeout(timer);
      subscription?.unsubscribe();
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
              aria-current={id === currentId ? 'true' : undefined}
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
