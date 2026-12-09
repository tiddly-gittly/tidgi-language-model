// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { Wiki } from 'tiddlywiki';
import { describe, expect, it } from 'vitest';
import { buildConversationDeepLink, readRelatedChats } from './relatedChats';

const require = createRequire(resolve(process.cwd(), 'package.json'));
const { TiddlyWiki } = require('tiddlywiki') as { TiddlyWiki(): { wiki: Wiki; boot: { argv: string[]; boot(): void } } };
const runtime = TiddlyWiki();
runtime.boot.argv = ['--version'];
runtime.boot.boot();

describe('related conversation Wiki lists', () => {
  it('uses real Wiki list parsing and preserves the first item and all conversations', () => {
    runtime.wiki.addTiddler({ title: 'Related source', 'memeloop-relatedChats': 'first [[two words]] 中文 last' });
    expect(readRelatedChats(runtime.wiki, 'Related source')).toEqual(['first', 'two words', '中文', 'last']);
  });

  it('reads array fields and subsequent edits, including removal', () => {
    runtime.wiki.addTiddler({ title: 'Array source', 'memeloop-relatedChats': ['third', 'first'] });
    expect(readRelatedChats(runtime.wiki, 'Array source')).toEqual(['third', 'first']);
    runtime.wiki.addTiddler({ title: 'Array source', 'memeloop-relatedChats': 'new-default' });
    expect(readRelatedChats(runtime.wiki, 'Array source')).toEqual(['new-default']);
    runtime.wiki.addTiddler({ title: 'Array source' });
    expect(readRelatedChats(runtime.wiki, 'Array source')).toEqual([]);
    expect(readRelatedChats(runtime.wiki, '')).toEqual([]);
    expect(readRelatedChats(runtime.wiki, 'Missing tiddler')).toEqual([]);
  });

  it('encodes identifiers as a single query value in both production and test schemes', () => {
    const id = '会话 / ? &=+#';
    for (const scheme of ['tidgi', 'tidgi-test'] as const) {
      const url = new URL(buildConversationDeepLink(id, scheme));
      expect(url.protocol).toBe(`${scheme}:`);
      expect(url.hostname).toBe('agent');
      expect([...url.searchParams.entries()]).toEqual([['conversationId', id]]);
    }
  });
});

describe('ordinary note ViewTemplate entry', () => {
  it('automatically includes a list only for a note with a nonempty related-chats field', () => {
    const template = readFileSync(resolve(process.cwd(), 'src/tidgi-language-model/tiddlywiki-ui/RelatedChats.tid'), 'utf8');
    expect(template).toContain('tags: $:/tags/ViewTemplate');
    expect(template).toContain('<$memeloopRelatedChats tiddler=<<relatedChatsTiddler>> />');
    expect(template).not.toContain('<$memeloopAgentChat');
    // Render the real ViewTemplate gate with a marker in place of the browser-only widget.
    const body = template.slice(template.indexOf('\n\n') + 2).replace(
      '<$memeloopRelatedChats tiddler=<<relatedChatsTiddler>> />',
      '<span class="related-entry"><$text text=<<relatedChatsTiddler>> /></span>',
    );
    runtime.wiki.addTiddler({ title: 'Ordinary linked note', text: 'No embedded widgets', 'memeloop-relatedChats': 'first second' });
    runtime.wiki.addTiddler({ title: 'Ordinary unlinked note', text: 'No embedded widgets' });
    runtime.wiki.addTiddler({ title: 'Empty field note', 'memeloop-relatedChats': '' });
    const render = (title: string) => runtime.wiki.renderText('text/html', 'text/vnd.tiddlywiki', body, { variables: { currentTiddler: title } });
    expect(render('Ordinary linked note')).toContain('<span class="related-entry">Ordinary linked note</span>');
    expect(render('Ordinary unlinked note')).not.toContain('related-entry');
    expect(render('Empty field note')).not.toContain('related-entry');
  });
});
