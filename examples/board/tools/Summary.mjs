/** @typedef {{ id: string, status: 'todo' | 'doing' | 'done' }[]} Cards */

/** @param {import('memeloop/scripts').ScriptContext<{cards?: Cards}>} context */
export default async function summarize({ input, tools }) {
  let cards = input.cards;
  if (cards === undefined) {
    if (!(await tools.list()).some(tool => tool.name === 'board_list')) {
      throw new Error('Pass the cards array from board_list as input.cards.');
    }
    const listed = /** @type {{cards: Cards} | {result: {cards: Cards}}} */ (await tools.call('board_list', {}));
    cards = 'result' in listed ? listed.result.cards : listed.cards;
  }
  const counts = { todo: 0, doing: 0, done: 0 };
  const seen = new Set();
  for (const { id, status } of cards) {
    if (seen.has(id) || !Object.hasOwn(counts, status)) throw new Error('Invalid or duplicate picnic card');
    seen.add(id);
    counts[status]++;
  }
  return { total: cards.length, ...counts };
}
