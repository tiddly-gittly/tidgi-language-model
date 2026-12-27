// @vitest-environment node
import { resolve } from 'node:path';
import { TiddlyWiki } from 'tiddlywiki';
import { assert, expect, it } from 'vitest';

it('boots the picnic plugin with a single, directly callable board_list module', { timeout: 30_000 }, async () => {
  const tw = TiddlyWiki();
  // Load this folder as a plugin before TW registers JavaScript modules.
  tw.boot.argv = [`++${resolve('examples/board')}`, resolve('examples')];
  await new Promise<void>(ready => {
    tw.boot.boot(ready);
  });

  const title = '$:/plugins/linonetwo/board/list.js';
  const readers = tw.wiki.getTiddlersWithTag('$:/tags/AI/Tool')
    .filter(candidate => tw.wiki.getTiddler(candidate)?.getFieldString('name') === 'board_list');
  expect(readers).toEqual([title]);
  expect(tw.wiki.getShadowSource(title)).toBe('$:/plugins/linonetwo/board');
  const reader = tw.wiki.getTiddler(title);
  assert.isDefined(reader);
  expect(reader.fields).toMatchObject({ type: 'application/javascript', 'module-type': 'ai-tool', language: 'en' });
  expect(reader.getFieldString('description').trim()).not.toBe('');
  expect(JSON.parse(reader.getFieldString('parameters'))).toEqual({ type: 'object', properties: {}, additionalProperties: false });
  expect(tw.modules.titles[title].moduleType).toBe('ai-tool');

  const context = { $tw: tw, workspaceId: 'picnic', signal: new AbortController().signal };
  const { execute } = tw.modules.execute(title, '') as { execute: (args: object, host: typeof context) => unknown };
  const output = await execute({}, context);
  expect(output).toMatchObject({
    result: {
      cards: [
        { id: 'map', status: 'todo' },
        { id: 'signs', status: 'doing' },
        { id: 'water', status: 'done' },
      ],
    },
  });
});
