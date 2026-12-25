import type { Widget as TiddlyWikiWidget } from 'tiddlywiki';
import type { WikiAgentHostAdapter } from './hostAdapter';
import type { WikiAgentColorScheme } from './presentation';
import type { WikiSlots } from './wikiSlots';

export interface MemeLoopAgentChatProps {
  agentId?: string;
  relatedChats?: readonly string[];
  colorScheme?: WikiAgentColorScheme;
  hostAdapter?: WikiAgentHostAdapter;
  language?: string;
  mode?: 'full' | 'sidebar';
  parentWidget?: TiddlyWikiWidget;
  slots?: WikiSlots;
}
