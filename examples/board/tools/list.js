/*\
title: $:/plugins/linonetwo/board/list.js
type: application/javascript
module-type: tidgi-ai-tool
\*/
'use strict';

/**
 * @param {unknown} _input
 * @param {{$tw: {wiki: import('tiddlywiki').Wiki}, signal: AbortSignal}} context
 */
exports.execute = function (_input, { $tw, signal }) {
  signal.throwIfAborted();
  const cards = ['map', 'signs', 'water'].map(id => {
    const card = $tw.wiki.getTiddler('$:/plugins/linonetwo/board/Card/' + id);
    if (!card) throw new Error('Missing picnic card: ' + id);
    return {
      id,
      caption: card.getFieldString('caption'),
      assignee: card.getFieldString('assignee'),
      status: card.getFieldString('status'),
    };
  });
  // MemeLoop projects an object under `result` into the tool presentation payload.
  return { result: { cards } };
};
