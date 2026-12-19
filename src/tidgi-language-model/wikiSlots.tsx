import { ParentWidgetContext, useRenderTiddler } from '$:/plugins/linonetwo/tw-react/index.js';
import type { ComposerAction } from '@memeloop/react-ui/agent';
import type { MessageContentPresentation, MessageContentToolRenderer } from '@memeloop/react-ui/chat';
import { type ConversationMessageListProjection, readConversationToolActivity } from 'memeloop';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Widget, Wiki } from 'tiddlywiki';

const prefix = '$:/tags/AI/UI/';
const slots = [
  'ChatHeader', 'ChatToolbar', 'ChatEmpty', 'ConversationMenu', 'Settings', 'MessageHeader', 'MessageActions', 'MessageFooter',
  'ComposerActions', 'ComposerSelectors', 'ComposerFooter', 'MessageBodyFilter', 'ToolResultFilter',
] as const;
type Slot = typeof slots[number];
type Variables = Record<string, string>;

export type WikiSlots = Map<Slot, string[]>;
const tags = new Map(slots.map(slot => [prefix + slot, slot]));
const watchedTitles = new WeakMap<WikiSlots, Set<string>>();

export function readSlots(wiki: Wiki | undefined): WikiSlots {
  if (!wiki) return new Map();
  // TW's index includes shadows, the tag's list and list-before/list-after.
  // Share the result across chat widgets until TW invalidates its global cache.
  return wiki.getGlobalCache('memeloop-ui-slots', () => {
    const entries: WikiSlots = new Map();
    for (const [tag, slot] of tags) {
      const titles = wiki.getTiddlersWithTag(tag).filter(title => !wiki.getTiddler(title)?.isDraft());
      if (titles.length) entries.set(slot, titles);
    }
    watchedTitles.set(entries, new Set(Array.from(entries.values()).flat()));
    return entries;
  });
}

export function slotsChanged(wiki: Wiki, previous: WikiSlots, changes: Record<string, unknown>) {
  const watched = watchedTitles.get(previous);
  return Object.keys(changes).some(title =>
    tags.has(title) || watched?.has(title) || wiki.getTiddlerList(title, 'tags').some(tag => tags.has(tag))
  );
}

function toolCallId(presentation: MessageContentPresentation, message: ConversationMessageListProjection) {
  if ('toolCallId' in presentation && typeof presentation.toolCallId === 'string') return presentation.toolCallId;
  // The bounded projection retains call IDs on toolActivity, not the payload.
  // Multiple results from one tool can be paired only when neither list was cut.
  const results = readConversationToolActivity(message.metadata?.toolActivity)
    .filter(item => item.kind === 'result' && item.name === presentation.toolName);
  const cards = message.presentations?.filter(item => item.toolName === presentation.toolName) ?? [];
  if (results.length === 1 && cards.length <= 1) return results[0].callId ?? '';
  if (results.length && results.length === cards.length) return results[cards.indexOf(presentation)]?.callId ?? '';
  return typeof message.metadata?.toolCallId === 'string' ? message.metadata.toolCallId : '';
}

export function attachScope(parent: Widget, scope: Widget) {
  parent.children.push(scope);
  return () => {
    const index = parent.children.indexOf(scope);
    if (index !== -1) parent.children.splice(index, 1);
    // tw-react 0.6.4's variable-based cleanup can miss the root. Dispose the
    // private scope, not any other template sharing this conversation.
    scope.removeChildDomNodes();
    scope.children = [];
  };
}

function Transclusion({ title }: { title: string }) {
  const container = useRef<HTMLDivElement>(null);
  useRenderTiddler(title, container);
  return <div className='memeloop-tw-slot' ref={container} />;
}

// Give each mounted template its own variable scope, including when two views
// display the same conversation. TW owns the children of this scope.
function WikiTemplate({ parent, title, variables }: { parent: Widget; title: string; variables: Variables }) {
  const key = JSON.stringify(variables);
  const widgetName = parent.wiki.getTiddler(title)?.fields.widget;
  const container = useRef<HTMLDivElement>(null);
  const scope = useMemo(() => {
    const widget = parent.makeChildWidget({ type: 'widget' });
    for (const [name, value] of Object.entries(JSON.parse(key) as Variables)) widget.setVariable(name, value);
    return widget;
  }, [parent, key, title, widgetName]);
  useLayoutEffect(() => {
    const detach = attachScope(parent, scope);
    // A widget field names an already registered TW widget, never JS to eval.
    if (container.current && typeof widgetName === 'string' && widgetName) {
      const child = scope.makeChildWidget({ type: widgetName });
      scope.children.push(child);
      try {
        child.render(container.current, null);
      } catch (error) {
        detach();
        throw error;
      }
    }
    return detach;
  }, [parent, scope, widgetName]);
  if (widgetName) return <div className='memeloop-tw-slot' ref={container} />;
  return <ParentWidgetContext.Provider value={scope}><Transclusion title={title} /></ParentWidgetContext.Provider>;
}

export function wikiChatExtensions(parent: Widget | undefined, entries: WikiSlots = new Map(), conversationId: string) {
  const variables = { conversationId };
  const render = (title: string, context: Variables) =>
    parent && <WikiTemplate key={title} parent={parent} title={title} variables={context} />;
  const slot = (name: Slot, context: Variables = variables) => entries.get(name)?.map(title => render(title, context));
  const messageVariables = (message: ConversationMessageListProjection) => ({
    conversationId, messageId: message.messageId, turnId: message.turnId, messageRole: message.role,
  });
  function selectTemplate(name: 'MessageBodyFilter' | 'ToolResultFilter', context: Variables) {
    const filters = entries.get(name);
    if (!parent || !filters) return;
    const scope = parent.wiki.makeWidget({ tree: [] }, { parentWidget: parent, document });
    for (const [key, value] of Object.entries(context)) scope.setVariable(key, value);
    // Filter variables resolve from the widget's parent, like a child of <$let>.
    const child = parent.wiki.makeWidget({ tree: [] }, { parentWidget: scope, document });
    for (const title of filters) {
      if (name === 'ToolResultFilter' && parent.wiki.getTiddler(title)?.fields.tool !== context.toolName) continue;
      const filter = parent.wiki.getTiddlerText(title, '');
      const template = filter && parent.wiki.filterTiddlers(filter, child)[0];
      // The selected template need not carry a slot tag. Reconsider fallback
      // if it disappears, or if a previously missing candidate is created.
      if (template) watchedTitles.get(entries)?.add(template);
      if (template && parent.wiki.getTiddler(template)) return render(template, context);
    }
  }
  const actions: ComposerAction[] = [];
  const toolResultRenderers = Object.create(null) as Record<string, MessageContentToolRenderer>;
  if (parent) {
    for (const title of entries.get('ComposerActions') ?? []) {
      const fields = parent.wiki.getTiddler(title)?.fields;
      if (!fields) continue;
      actions.push({
        id: title,
        label: typeof fields.caption === 'string' && fields.caption ? fields.caption : title,
        description: typeof fields.description === 'string' ? fields.description : undefined,
        run: draft => {
          parent.invokeActionString(parent.wiki.getTiddlerText(title, ''), parent, null, { ...variables, draft });
        },
      });
    }
    for (const title of entries.get('ToolResultFilter') ?? []) {
      const toolName = parent.wiki.getTiddler(title)?.fields.tool;
      if (typeof toolName !== 'string' || !toolName) continue;
      toolResultRenderers[toolName] = (presentation, { message }) => selectTemplate('ToolResultFilter', {
        ...messageVariables(message), toolName, toolCallId: toolCallId(presentation, message),
        toolResult: presentation.payload === undefined ? '' : JSON.stringify(presentation.payload),
      });
    }
  }
  return {
    slot, actions, toolResultRenderers,
    decorate(message: ConversationMessageListProjection, body: React.ReactNode, streaming: boolean) {
      const context = messageVariables(message);
      return (
        <>
          {slot('MessageHeader', context)}
          {(!streaming && selectTemplate('MessageBodyFilter', { ...context, messageText: message.content })) || body}
          {slot('MessageActions', context)}
          {slot('MessageFooter', context)}
        </>
      );
    },
  };
}
