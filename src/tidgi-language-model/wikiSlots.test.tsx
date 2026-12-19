import { createRequire } from 'node:module';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { readSlots, slotsChanged, wikiChatExtensions } from './wikiSlots';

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
  wiki.addTiddler({ title: 'Card', text: '<<toolName>>: <$text text=<<toolResult>>/>' });
  const extensions = wikiChatExtensions(parent, readSlots(wiki), 'session');
  extensions.actions[0].run('<<draft>> <$button>literal</$button>');
  expect(wiki.getTiddler('Captured')?.fields).toMatchObject({ source: 'session', text: '<<draft>> <$button>literal</$button>' });
  const container = document.createElement('div');
  const root = createRoot(container);
  const renderer = extensions.toolResultRenderers.board;
  const result = renderer(
    { kind: 'tool-result', toolName: 'board', payload: { done: 3 }, detailAvailable: false },
    {
      message: {
        role: 'tool', turnId: 't', messageId: 'm', content: '', conversationId: 'session',
        originNodeId: 'node', originSequence: 1, timestamp: 1, lamportClock: 1,
      },
      labels: {} as Parameters<typeof renderer>[1]['labels'],
    },
  );
  expect(result).toBeTruthy();
  await act(async () => { root.render(<>{result}</>); });
  expect(container.textContent).toBe('board: {"done":3}');
  await act(async () => { root.unmount(); });
});
