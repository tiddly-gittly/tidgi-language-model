import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWikiConversationBindings } from './wikiConversationBindings';

const target = { workspaceId: 'here', tiddlerTitle: 'Note' };
function setup(workspaceType = 'folder') {
  const wikiId = vi.fn().mockReturnValue('here');
  vi.stubGlobal('$tw', { wiki: { getTiddlerText: wikiId } });
  const workspace = { id: 'here', name: 'This wiki', wikiFolderLocation: 'wiki', workspaceType };
  const get = vi.fn().mockResolvedValue(workspace);
  const server = vi.fn().mockResolvedValue([]);
  const browser = vi.fn().mockResolvedValue([]);
  const preference = { get: vi.fn().mockResolvedValue('different'), set: vi.fn().mockResolvedValue(undefined) };
  Object.assign(window.service, {
    workspace: { get }, wiki: { wikiOperationInServer: server, wikiOperationInBrowser: browser }, preference,
  });
  const refresh = vi.fn();
  return { port: createWikiConversationBindings('chat', refresh), refresh, wikiId, get, server, browser, workspace, preference };
}

afterEach(() => {
  window.service = {};
  vi.unstubAllGlobals();
});

describe('Wiki conversation bindings', () => {
  it.each(['folder', 'html'])('uses only the current %s wiki and the conversation ID', async workspaceType => {
    const { port, refresh, server, browser } = setup(workspaceType);
    const operation = workspaceType === 'html' ? browser : server;
    operation.mockResolvedValueOnce(['Note']).mockResolvedValueOnce([{ tiddlerTitle: 'Note', isDefault: true }]);
    await expect(port.listWorkspaces()).resolves.toEqual([{ workspaceId: 'here', workspaceName: 'This wiki' }]);
    await expect(port.searchTiddlers('here', 'No')).resolves.toEqual(['Note']);
    await expect(port.listBindings('here', 'chat')).resolves.toEqual([{ ...target, workspaceName: 'This wiki', isDefault: true }]);
    await port.addBinding('chat', target);
    await port.setTiddlerDefault('chat', target);
    await port.removeBinding('chat', target);
    expect(operation.mock.calls).toEqual([
      ['wiki-search-note-titles', 'here', ['No', 30]],
      ['wiki-chat-bound-notes', 'here', ['chat']],
      ...['add', 'first', 'remove'].map(action => ['wiki-related-chats', 'here', ['Note', { action, conversationId: 'chat' }]]),
    ]);
    expect(workspaceType === 'html' ? server : browser).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('rejects other conversations, workspaces, stale scope, read-only and aborted operations', async () => {
    const { port, get, workspace, server, wikiId, refresh } = setup();
    await expect(port.addBinding('another', target)).rejects.toThrow();
    await expect(port.searchTiddlers('elsewhere', '')).rejects.toThrow();
    await expect(port.listBindings('here', 'chat', { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
    get.mockResolvedValue({ ...workspace, readOnlyMode: true });
    await expect(port.listWorkspaces()).resolves.toEqual([]);
    await expect(port.removeBinding('chat', target)).rejects.toThrow();
    get.mockResolvedValue({ ...workspace, isSubWiki: true });
    await expect(port.listWorkspaces()).resolves.toEqual([]);
    wikiId.mockReturnValue('changed');
    await expect(port.listBindings('here', 'chat')).rejects.toThrow();
    expect(server).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not clear another conversation’s device default', async () => {
    const { port, preference } = setup();
    await port.setDeviceDefault('chat', false);
    expect(preference.set).not.toHaveBeenCalled();
    await port.setDeviceDefault('chat', true);
    expect(preference.set).toHaveBeenCalledExactlyOnceWith('mainAgentConversationId', 'chat');
  });
});
