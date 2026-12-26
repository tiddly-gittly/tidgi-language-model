import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const directory = resolve(process.cwd(), 'src/tidgi-language-model');
const read = (name: string) => readFileSync(resolve(directory, name), 'utf8');

describe('TidGi Language Model MemeLoop integration contract', () => {
  it('declares the board as an MJS workflow using the main Persona tree and tool guides', async () => {
    const fields = read('../../examples/board/Workflow.mjs.meta');
    expect(fields).toMatch(/^tags: \$:\/tags\/AI\/Workflow\r?$/m);
    expect(fields).toMatch(/^ai-workflow: mjs@1\r?$/m);
    expect(fields).not.toMatch(/^loop-id:/m);
    const path = '../../examples/board/Workflow.mjs';
    const workflow: unknown = await import(path);
    expect(workflow).toMatchObject({ capabilities: { inbox: true, promptTemplate: ['persona', 'toolGuides'] } });
  });

  it.each(['cancelled', 'error'])('reports an interrupted board turn as %s before cleanup', async reason => {
    const path = '../../examples/board/Workflow.mjs';
    const failure = new Error('Interrupted');
    const state = {};
    const context = {
      input: {},
      createState: () => state,
      startTurn: async () => ({ action: 'continue' }),
      freezeInbox: vi.fn(),
      isCancelled: () => reason === 'cancelled',
      stopTurn: vi.fn(),
      runIteration: () => {
        throw failure;
      },
    };
    const { default: run } = await import(path) as { default: (ctx: typeof context) => AsyncGenerator };
    await expect(run(context).next()).rejects.toBe(failure);
    expect(context.freezeInbox).toHaveBeenCalledExactlyOnceWith(state);
    expect(context.stopTurn.mock.calls).toEqual([[state, reason], [state]]);
  });

  it('uses the asynchronous child tool list and never calls an absent board tool', async () => {
    const path = '../../examples/board/tools/Summary.mjs';
    const tools = { list: vi.fn().mockResolvedValue([]), call: vi.fn() };
    const { default: summarize } = await import(path) as { default: (context: { input: object; tools: typeof tools }) => Promise<unknown> };
    await expect(summarize({ input: {}, tools })).rejects.toThrow('Pass the cards array');
    expect(tools.call).not.toHaveBeenCalled();
    const cards = [{ id: 'map', status: 'doing' }];
    tools.list.mockResolvedValue([{ name: 'board_list' }]);
    tools.call.mockResolvedValue({ cards });
    await expect(summarize({ input: {}, tools })).resolves.toEqual({ total: 1, todo: 0, doing: 1, done: 0 });
    expect(tools.call).toHaveBeenCalledExactlyOnceWith('board_list', {});
    await expect(summarize({ input: { cards: [] }, tools })).resolves.toEqual({ total: 0, todo: 0, doing: 0, done: 0 });
    expect(tools.list).toHaveBeenCalledTimes(2);
    expect(tools.call).toHaveBeenCalledOnce();
  });

  it('upgrades the existing plugin identity in place', () => {
    const manifest = JSON.parse(read('plugin.info')) as Record<string, unknown>;
    expect(manifest.title).toBe('$:/plugins/linonetwo/tidgi-language-model');
    const project = JSON.parse(read('../../package.json')) as Record<string, unknown>;
    expect(manifest.version).toBe('0.6.0');
    expect(project.version).toBe(manifest.version);
    expect(manifest.list).toBe('readme SidebarTab');
    expect(read('tiddlywiki-ui/SidebarTab.tid')).toContain('title: $:/plugins/linonetwo/tidgi-language-model/SidebarTab');
  });

  it('mounts the same shared widget in the full view and narrow sidebar tab', () => {
    expect(read('chat-view.tid')).toContain('<$memeloopAgentChat mode="full" />');
    expect(read('tiddlywiki-ui/SidebarTab.tid')).toContain('<$memeloopAgentChat mode="sidebar" />');
    const widget = read('components.tsx');
    const boundChat = read('boundChat.tsx');
    expect(widget).toContain('AgentSessionProvider');
    expect(widget).toContain('ConversationTimelineWindowController');
    expect(widget).toContain('DEFAULT_RESIDENT_MESSAGE_LIMIT');
    expect(widget).toContain('DEFAULT_RESIDENT_CONTENT_BYTE_LIMIT');
    expect(widget).toContain('key={target.conversationId}');
    expect(widget).not.toContain('AgentChatShell');
    expect(boundChat).toContain('AgentChatShell');
    expect(boundChat).toContain('useAgentSessionChatAdapter');
  });

  it('does not regress to the former unbounded plugin-owned pager', () => {
    const source = `${read('components.tsx')}\n${read('boundChat.tsx')}`;
    for (
      const forbidden of [
        'INITIAL_PAGE_SIZE',
        'PAGE_SIZE = 100',
        'RESIDENT_LIMIT = 240',
        'limit: 99',
        'limit: 100',
        'getAgentMessagePage(',
        'boundedResidentMessages(',
      ]
    ) expect(source).not.toContain(forbidden);
  });

  it('declares container-query narrow layout and atomic TiddlyWiki drops', () => {
    const styles = read('styles.tid');
    expect(styles).toContain('container-type: inline-size');
    expect(styles).toContain('@container memeloop-chat');
    expect(styles).toMatch(/\.memeloop-tw-chat--sidebar\s*{[^}]*max-width:\s*30rem/s);
    expect(styles).toMatch(/@media[^{]*\(pointer: coarse\)[^{]*\{.*?\.MuiIconButton-root\s*\{[^}]*min-height:\s*44px/s);
    expect(styles).toMatch(/\.memeloop-tw-chat\s*{[^}]*flex-direction:\s*column/s);
    expect(read('components.tsx')).toContain('dir={direction}');
    expect(read('boundChat.tsx')).toContain('onAttachmentsSelect={selectAttachments}');
    expect(read('boundChat.tsx')).toContain('resolveDroppedWikiTiddlers={drop => resolveTiddlyWikiDrop');
    expect(read('dropPayload.ts')).toContain('rejects the whole');
  });

  it('composes shared major Agent features through a replaceable host boundary', () => {
    const widget = read('components.tsx');
    const boundChat = read('boundChat.tsx');
    expect(boundChat).toContain('createFileAttachmentSource');
    expect(widget).toContain('createWikiAgentConversationClient');
    expect(widget).toContain('createWikiAgentInstanceClient');
    expect(widget).toContain('hostAdapter: injectedHostAdapter');
    expect(boundChat).toContain('extractAgentRunError');
    expect(boundChat).toContain('onErrorAction');
    const host = read('hostAdapter.ts');
    expect(host).toContain('export interface WikiAgentHostAdapter');
    expect(host).toContain('definition: AgentDefinition');
    expect(host).toContain('selection: AgentModelConfig');
    expect(host).toContain('getModelConfig');
    expect(host).toContain('listProviderAccounts');
    expect(host).toContain('getProviderCatalog');
    expect(host).not.toContain('WikiAgentModelOption');
    expect(host).not.toContain('getModelSelection');
    expect(host).toContain('Promise<AgentSessionTarget>');
    expect(boundChat).toContain('mapFile: createFileAttachmentSource');
    expect(host).toContain('MAX_AGENT_DEFINITIONS = 128');
    expect(host).toContain('MAX_MODEL_OPTIONS = 512');
  });

  it('propagates Wiki language direction and palette mode into the shared UI theme', () => {
    const widget = read('components.tsx');
    expect(widget).toContain('ThemeProvider');
    expect(widget).toContain("getTiddlerText('$:/language'");
    expect(widget).toContain("getTiddlerText('$:/palette'");
    expect(widget).toContain("palette?.fields['color-scheme']");
    expect(widget).toContain('dir={direction}');
    expect(widget).toContain('refresh(changedTiddlers');
    expect(widget).toContain('this.refreshSelf()');
  });

  it('declares the external React singleton contract used by tw-react', () => {
    const manifest = JSON.parse(read('plugin.info')) as Record<string, unknown>;
    expect(manifest['Modern.TiddlyDev#ExternalModules']).toBe('react react-dom react/jsx-runtime react-dom/client');
  });
});
