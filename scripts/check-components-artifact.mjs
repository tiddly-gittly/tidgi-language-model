import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const archivePath = resolve(process.cwd(), 'dist/$__plugins_linonetwo_tidgi-language-model.json');
const nodeRequire = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body></body></html>');
const archive = JSON.parse(readFileSync(archivePath, 'utf8'));
const tiddlers = JSON.parse(archive.text).tiddlers;
const components = tiddlers['$:/plugins/linonetwo/tidgi-language-model/components.js']?.text;

if (typeof components !== 'string') {
  throw new Error('components.js was not emitted into the TidGi Language Model plugin archive');
}
if (!/require\((['"])react\1\)/u.test(components)) {
  throw new Error('components.js must keep React as an external require');
}
// A few dependencies safely inspect the singleton dispatcher at runtime. These
// markers identify React's own bundled hook implementation instead of those
// consumers of the external singleton.
for (
  const embeddedReactMarker of [
    'Invalid hook call. Hooks can only be called inside of the body of a function component.',
    'function resolveDispatcher()',
    'ReactSharedInternals',
    'ReactCurrentOwner',
  ]
) {
  if (components.includes(embeddedReactMarker)) {
    throw new Error(`components.js embeds React internals (${embeddedReactMarker}) instead of sharing tw-react's singleton`);
  }
}

const relatedLists = new Map([['Source', ['first', 'second']], ['Other', ['third']]]);
const wiki = {
  getTiddlerList(title, field) {
    if (field === 'tags') return [];
    assert.equal(field, 'memeloop-relatedChats');
    return relatedLists.get(title) ?? [];
  },
  filterTiddlers() { return []; },
  getTiddlerText(_title, fallback) { return fallback; },
  getTiddler() { return undefined; },
};
const module = { exports: {} };
try {
  runInNewContext(components, {
    $tw: { wiki },
    navigator: dom.window.navigator,
    AbortController,
    DOMException,
    HTMLElement: dom.window.HTMLElement,
    ReadableStream,
    TextEncoder,
    TransformStream,
    URL,
    WritableStream,
    console,
    document: dom.window.document,
    module,
    exports: module.exports,
    queueMicrotask,
    require(specifier) {
      if (specifier === '$:/plugins/linonetwo/tw-react/widget.js') {
        return { widget: class Widget { refreshChildren() { return false; } } };
      }
      if (specifier === '$:/plugins/linonetwo/tw-react/index.js') return nodeRequire('tw-react');
      if (specifier === 'react' || specifier === 'react/jsx-runtime' || specifier === 'react-dom' || specifier === 'react-dom/client') {
        return nodeRequire(specifier);
      }
      throw new Error(`Unexpected external module in components.js smoke test: ${specifier}`);
    },
    window: dom.window,
  }, { filename: 'components.js', timeout: 5_000 });
} catch (error) {
  throw new Error(`components.js smoke test failed: ${error instanceof Error ? error.message : String(error)}`);
}

if (typeof module.exports.MemeLoopAgentChatWidget !== 'function') {
  throw new Error('components.js smoke test did not expose MemeLoopAgentChatWidget');
}

// Exercise the actual emitted widget against TiddlyWiki refresh notifications.
const widget = new module.exports.MemeLoopAgentChatWidget();
let currentTiddler = 'Source';
let attributes = {};
let changedAttributes = {};
let refreshCount = 0;
widget.getVariable = () => currentTiddler;
widget.getAttribute = (name, fallback) => attributes[name] ?? fallback;
widget.computeAttributes = () => changedAttributes;
widget.refreshSelf = () => { refreshCount++; widget.getProps(); };
assert.deepEqual(Array.from(widget.getProps().relatedChats), ['first', 'second']);
assert.equal(widget.refresh({ Unrelated: {} }), false);
relatedLists.set('Source', ['new-default', 'first', 'second']);
assert.equal(widget.refresh({ Source: {} }), true);
assert.deepEqual(Array.from(widget.getProps().relatedChats), ['new-default', 'first', 'second']);
currentTiddler = 'Other';
assert.equal(widget.refresh({}), true);
assert.deepEqual(Array.from(widget.getProps().relatedChats), ['third']);
attributes = { tiddler: 'Source', agentId: 'explicit' };
changedAttributes = { tiddler: true, agentId: true };
assert.equal(widget.refresh({}), true);
assert.equal(widget.getProps().agentId, 'explicit');
assert.deepEqual(Array.from(widget.getProps().relatedChats), ['new-default', 'first', 'second']);
assert.equal(refreshCount, 3);

const noteWidget = new module.exports.MemeLoopRelatedChatsWidget();
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
const noteMarkup = renderToStaticMarkup(React.createElement(noteWidget.reactComponent, { relatedChats: ['first', 'second'], language: 'en' }));
assert.match(noteMarkup, /memeloop-tw-related-chats/);
assert.match(noteMarkup, /conversationId=first/);
assert.match(noteMarkup, /Conversation 1/);
assert.doesNotMatch(noteMarkup, /memeloop-tw-chat--/);
assert.equal(renderToStaticMarkup(React.createElement(noteWidget.reactComponent, { relatedChats: [], language: 'en' })), '');
const noteTemplate = tiddlers['$:/plugins/linonetwo/tidgi-language-model/RelatedChats'];
assert.ok(noteTemplate?.tags.includes('$:/tags/ViewTemplate'));
assert.match(noteTemplate.text, /memeloopRelatedChats/);
