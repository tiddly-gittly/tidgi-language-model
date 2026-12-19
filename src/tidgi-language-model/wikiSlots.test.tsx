import { projectConversationMessageForList } from 'memeloop';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { readSlots, slotsChanged, wikiChatExtensions } from './wikiSlots';
import { layoutConfig, layoutTitle, makeTargets, mountLayout } from './wikiLayout';

beforeAll(async () => {
  const load = createRequire(`${process.cwd()}/package.json`);
  const { bootprefix } = load('tiddlywiki/boot/bootprefix.js') as { bootprefix(): { browser: object | null } };
  const environment = bootprefix();
  environment.browser = null;
  const { TiddlyWiki } = load('tiddlywiki') as { TiddlyWiki(options: typeof environment): { boot: { argv: string[]; boot(done: () => void): void } } };
  const tw = TiddlyWiki(environment);
  tw.boot.argv = ['--version'];
  await new Promise<void>(resolve => { tw.boot.boot(resolve); });
  vi.stubGlobal('$tw', tw);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterAll(() => vi.unstubAllGlobals());

it('uses TW ordering, independent conversation variables, dynamic transclusion and removal', async () => {
  const wiki = $tw.wiki;
  const parent = wiki.makeWidget({ tree: [] }, { document });
  const tags = ['$:/tags/AI/UI/ChatHeader'];
  wiki.addTiddler({ title: 'Last', text: '<<conversationId>>', tags });
  wiki.addTiddler({ title: 'First', text: 'Status:', tags, 'list-before': 'Last' });
  wiki.addTiddler({ title: 'Draft', text: 'hidden', tags, 'draft.of': 'Draft' });
  const slots = readSlots(wiki);
  expect(slots.get('ChatHeader')).toEqual(['First', 'Last']);
  const container = document.createElement('div');
  const root = createRoot(container);
  const headers = ['one', 'two'].map(id => wikiChatExtensions(parent, slots, id).slot('ChatHeader'));
  await act(async () => { root.render(<>{headers}</>); });
  expect(container.textContent).toBe('Status:oneStatus:two');
  wiki.addTiddler({ title: 'Last', text: '<<conversationId>>!', tags });
  parent.refreshChildren({ Last: { modified: true } });
  expect(container.textContent).toBe('Status:one!Status:two!');
  wiki.deleteTiddler('First');
  expect(slotsChanged(wiki, slots, { First: { deleted: true } })).toBe(true);
  await act(async () => { root.render(<>{wikiChatExtensions(parent, readSlots(wiki), 'one').slot('ChatHeader')}</>); });
  expect(container.textContent).toBe('one!');
  await act(async () => { root.unmount(); });
  expect(parent.children).toHaveLength(0);
});

it('runs a composer action with literal draft data and selects a typed tool result template', async () => {
  const wiki = $tw.wiki;
  const parent = wiki.makeWidget({ tree: [] }, { document });
  wiki.addTiddler({
    title: 'Capture', caption: 'Save', tags: ['$:/tags/AI/UI/ComposerActions'],
    text: '<$action-setfield $tiddler="Captured" text=<<draft>> source=<<conversationId>>/>',
  });
  wiki.addTiddler({
    title: 'Choose result', tags: ['$:/tags/AI/UI/ToolResultFilter'], tool: 'board',
    text: '[<toolName>match[board]then[Card]]',
  });
  wiki.addTiddler({ title: 'Card', text: '<<toolName>>/<<toolCallId>>: <$text text=<<toolResult>>/>' });
  const extensions = wikiChatExtensions(parent, readSlots(wiki), 'session');
  extensions.actions[0].run('<<draft>> <$button>literal</$button>');
  expect(wiki.getTiddler('Captured')?.fields).toMatchObject({ source: 'session', text: '<<draft>> <$button>literal</$button>' });
  const container = document.createElement('div');
  const root = createRoot(container);
  const renderer = extensions.toolResultRenderers.board;
  const message = projectConversationMessageForList({
    role: 'tool', turnId: 't', messageId: 'm', content: '', conversationId: 'session',
    originNodeId: 'node', originSequence: 1, timestamp: 1, lamportClock: 1,
    parts: [
      { type: 'tool-result', toolName: 'board', toolCallId: 'call-6', result: '', payload: { done: 2 } },
      { type: 'tool-result', toolName: 'board', toolCallId: 'call-7', result: '', payload: { done: 3 } },
    ],
  }, 16384, { presentationProjectors: [{ toolName: 'board', project: value => value }] });
  const result = renderer(message.presentations![1], { message, labels: {} as Parameters<typeof renderer>[1]['labels'] });
  expect(result).toBeTruthy();
  await act(async () => { root.render(<>{result}</>); });
  expect(container.textContent).toBe('board/call-7: {"done":3}');
  await act(async () => { root.unmount(); });
});

it('keeps the streaming body and rechecks an untagged template on creation and deletion', async () => {
  const wiki = $tw.wiki;
  const parent = wiki.makeWidget({ tree: [] }, { document });
  const message = {
    role: 'assistant' as const, turnId: 't', messageId: 'm', content: '<<literal>>', conversationId: 'session',
    originNodeId: 'node', originSequence: 1, timestamp: 1, lamportClock: 1,
  };
  const rootElement = document.createElement('div');
  const root = createRoot(rootElement);
  wiki.addTiddler({ title: 'Select body', tags: ['$:/tags/AI/UI/MessageBodyFilter'], text: '[<messageRole>match[assistant]then[Body]]' });
  const render = async (streaming = false) => {
    const extensions = wikiChatExtensions(parent, readSlots(wiki), 'session');
    await act(async () => { root.render(extensions.decorate(message, 'standard', streaming)); });
  };
  const before = readSlots(wiki);
  await render();
  expect(rootElement.textContent).toBe('standard');
  wiki.addTiddler({ title: 'Body', text: '<$text text=<<messageText>>/>' });
  expect(slotsChanged(wiki, before, { Body: {} })).toBe(true);
  await render(true);
  expect(rootElement.textContent).toBe('standard');
  await render();
  expect(rootElement.textContent).toBe('<<literal>>');
  const after = readSlots(wiki);
  wiki.deleteTiddler('Body');
  expect(slotsChanged(wiki, after, { Body: { deleted: true } })).toBe(true);
  await render();
  expect(rootElement.textContent).toBe('standard');
  await act(async () => { root.unmount(); });
});

it('moves stable regions on layout refresh and falls back safely for missing or duplicate regions', () => {
  const wiki = $tw.wiki;
  for (const name of ['Widgets', 'Example']) {
    const source = readFileSync(`src/tidgi-language-model/wikiLayout${name}.tid`, 'utf8');
    wiki.addTiddlers(wiki.deserializeTiddlers('application/x-tiddler', source));
  }
  const parent = wiki.makeWidget({ tree: [] }, { document });
  const title = '$:/plugins/linonetwo/tidgi-language-model/ComposerFirst';
  wiki.addTiddler({ title: layoutConfig, text: title });
  expect(layoutTitle(parent)).toBe(title);
  const container = document.createElement('div');
  const targets = makeTargets();
  const input = document.createElement('textarea');
  input.value = 'draft';
  targets.composer.append(input);
  const cleanup = mountLayout(parent, title, 'first', container, targets);
  const order = () => Array.from(container.querySelectorAll('[data-memeloop-region]'), node => node.getAttribute('data-memeloop-region'));
  expect(order()).toEqual(['header', 'composer', 'messages']);
  expect(parent.children).toHaveLength(1);
  const refresh = (text: string) => {
    wiki.addTiddler({ title, text });
    parent.refreshChildren({ [title]: { modified: true } });
    expect(container.querySelector('textarea')).toBe(input);
    expect(input.value).toBe('draft');
    expect(container.querySelectorAll('.memeloop-layout-messages')).toHaveLength(1);
  };
  refresh('<<conversationId>>\n\n<$memeloop.messages/>\n\n<$memeloop.composer/>\n\n<$memeloop.header/>');
  expect(order()).toEqual(['messages', 'composer', 'header']);
  expect(container.textContent).toContain('first');
  refresh('<$memeloop.messages/>\n\n<$memeloop.messages/>');
  expect(targets.messages.parentNode).toBe(targets.composer.parentNode);
  expect(targets.header.parentNode).toBe(targets.composer.parentNode);
  cleanup();
  expect(container.childElementCount).toBe(0);
  expect(parent.children).toHaveLength(0);
});

it('honors the tag list, caches the ordered index and mounts a registered JS widget in its own scope', async () => {
  const wiki = $tw.wiki;
  const parent = wiki.makeWidget({ tree: [] }, { document });
  const tag = '$:/tags/AI/UI/ConversationMenu';
  const settings = '$:/tags/AI/UI/Settings';
  const Base = parent.widgetClasses.widget;
  parent.widgetClasses.testMenu = class extends Base {
    render(element: Element) {
      const node = document.createElement('span');
      node.textContent = `JS:${this.getVariable('conversationId')}`;
      element.append(node);
      this.domNodes.push(node);
    }
  };
  wiki.addTiddler({ title: 'Wiki entry', text: 'Wiki:<<conversationId>>', tags: [tag] });
  wiki.addTiddler({ title: 'JS entry', widget: 'testMenu', tags: [tag, settings] });
  wiki.addTiddler({ title: tag, list: ['JS entry', 'Wiki entry'] });
  const entries = readSlots(wiki);
  expect(readSlots(wiki)).toBe(entries);
  expect(entries.get('ConversationMenu')).toEqual(['JS entry', 'Wiki entry']);
  expect(slotsChanged(wiki, entries, { Unrelated: {} })).toBe(false);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    const menu = wikiChatExtensions(parent, entries, 'A').slot('ConversationMenu');
    const panel = wikiChatExtensions(parent, entries, 'B').slot('Settings');
    await act(async () => { root.render(<>{menu}{panel}</>); });
    expect(container.textContent).toBe('JS:AWiki:AJS:B');
    const oldScopes = [...parent.children];
    wiki.addTiddler({ title: tag, list: ['Wiki entry', 'JS entry'] });
    expect(slotsChanged(wiki, entries, { [tag]: {} })).toBe(true);
    expect(readSlots(wiki).get('ConversationMenu')).toEqual(['Wiki entry', 'JS entry']);
    await act(async () => { root.render(<></>); });
    expect(parent.children).toHaveLength(0);
    expect(oldScopes.every(scope => !scope.children.length)).toBe(true);
  } finally {
    await act(async () => { root.unmount(); });
    delete parent.widgetClasses.testMenu;
  }
});
