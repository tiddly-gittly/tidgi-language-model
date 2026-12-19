import { ParentWidgetContext, useRenderTiddler } from '$:/plugins/linonetwo/tw-react/index.js';
import type { ComposerAction } from '@memeloop/react-ui/agent';
import type { MessageContentToolRenderer } from '@memeloop/react-ui/chat';
import type { ConversationMessageListProjection } from 'memeloop';
import { useEffect, useMemo, useRef } from 'react';
import type { Widget, Wiki } from 'tiddlywiki';

const prefix = '$:/tags/AI/UI/';
const slots = [
  'ChatHeader', 'ChatToolbar', 'ChatEmpty', 'MessageHeader', 'MessageActions', 'MessageFooter',
  'ComposerActions', 'ComposerSelectors', 'ComposerFooter', 'MessageBodyFilter', 'ToolResultFilter',
] as const;
type Slot = typeof slots[number];
type Variables = Record<string, string>;

export function readSlots(wiki: Wiki) {
  const entries = new Map<Slot, string[]>();
  for (const slot of slots) {
    const titles = wiki.filterTiddlers(`[all[shadows+tiddlers]tag[${prefix}${slot}]!is[draft]]`);
    if (titles.length) entries.set(slot, titles);
  }
  return entries;
}

export type WikiSlots = ReturnType<typeof readSlots>;

export function slotsChanged(wiki: Wiki, previous: WikiSlots, changes: Record<string, unknown>) {
  return Object.keys(changes).some(title =>
    title.startsWith(prefix) || wiki.getTiddlerList(title, 'tags').some(tag => tag.startsWith(prefix)) ||
    Array.from(previous.values()).some(titles => titles.includes(title))
  );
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
  const scope = useMemo(() => {
    const widget = parent.makeChildWidget({ type: 'widget' });
    for (const [name, value] of Object.entries(variables)) widget.setVariable(name, value);
    return widget;
  }, [parent, key]);
  useEffect(() => {
    parent.children.push(scope);
    return () => {
      parent.children = parent.children.filter(child => child !== scope);
    };
  }, [parent, scope]);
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
      if (template && parent.wiki.getTiddler(template)) return render(template, context);
    }
  }
  const actions: ComposerAction[] = [];
  const toolResultRenderers: Record<string, MessageContentToolRenderer> = {};
  if (parent) {
    for (const title of entries.get('ComposerActions') ?? []) {
      const fields = parent.wiki.getTiddler(title)!.fields;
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
        ...messageVariables(message), toolName, toolResult: JSON.stringify(presentation.payload),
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
