// A turn uses the host's model, tool approvals, cancellation and event stream.
// Selecting the workflow never changes a card or starts a tool on its own.
/** @satisfies {import('memeloop').LoopScriptCapabilities} */
export const capabilities = { inbox: true, promptTemplate: ['persona', 'toolGuides'] };

/** @param {import('memeloop/loop-api').AgentToolLoopScriptContext} ctx */
export default async function* picnicBoard(ctx) {
  const state = ctx.createState();
  state.workflowSettings = ctx.input.workflowSettings ?? {};
  try {
    const start = await ctx.startTurn(state);
    if (start.step) yield start.step;
    if (start.action === 'stop') return;
    for (;;) {
      await ctx.freezeInbox(state);
      const iteration = yield* ctx.runIteration(state);
      if (iteration.action === 'stop') return;
    }
  } catch (error) {
    await ctx.stopTurn(state, ctx.isCancelled() ? 'cancelled' : 'error');
    throw error;
  } finally {
    await ctx.stopTurn(state);
  }
}
