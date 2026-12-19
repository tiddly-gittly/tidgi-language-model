import type { ConversationBindingPort, ConversationBindingTarget } from '@memeloop/react-ui/chat/core';
import { getWikiAgentHost, type WikiWorkspace } from './hostEnvironment';

type BindingAction = 'add' | 'first' | 'remove';
type BindingWorkspace = WikiWorkspace & { workspaceType?: 'folder' | 'html'; readOnlyMode?: boolean };
type WikiOperations = {
  'wiki-search-note-titles': { args: [string, number]; result: string[] };
  'wiki-chat-bound-notes': { args: [string]; result: { tiddlerTitle: string; isDefault: boolean }[] };
  'wiki-related-chats': { args: [string, { action: BindingAction; conversationId: string }]; result: string[] };
};
type WikiOperation = <K extends keyof WikiOperations>(
  channel: K,
  workspaceId: string,
  parameters: WikiOperations[K]['args'],
) => Promise<WikiOperations[K]['result'] | undefined>;

interface BindingHost {
  workspace?: { get(id: string): Promise<BindingWorkspace | undefined> };
  wiki?: { wikiOperationInServer: WikiOperation; wikiOperationInBrowser: WikiOperation };
  preference?: {
    get(key: 'mainAgentConversationId'): Promise<string | undefined>;
    set(key: 'mainAgentConversationId', id: string): Promise<void>;
  };
}

function currentWikiId() {
  return typeof $tw === 'undefined' ? '' : $tw.wiki.getTiddlerText('$:/info/tidgi/workspaceID', '');
}

/** Only the embedding Wiki is eligible. Never search or wake another workspace. */
export function createWikiConversationBindings(conversationId: string, refresh: () => void): ConversationBindingPort {
  const host = getWikiAgentHost() as BindingHost | undefined;
  const workspaceId = currentWikiId();
  function checkConversation(id: string) {
    if (!id || id !== conversationId) throw new Error('wiki_binding_conversation_changed');
  }
  async function workspace(id: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (!id || id !== workspaceId || currentWikiId() !== id) throw new Error('wiki_binding_workspace_changed');
    const item = await host?.workspace?.get(id);
    signal?.throwIfAborted();
    if (item?.id !== id || currentWikiId() !== id || !('wikiFolderLocation' in item) || item.isSubWiki || item.readOnlyMode) return;
    if (item.workspaceType !== 'folder' && item.workspaceType !== 'html') return;
    return item;
  }
  async function invoke<K extends keyof WikiOperations>(item: BindingWorkspace, channel: K, parameters: WikiOperations[K]['args']) {
    if (!host?.wiki || currentWikiId() !== item.id) throw new Error('wiki_binding_unavailable');
    const result = item.workspaceType === 'html'
      ? await host.wiki.wikiOperationInBrowser(channel, item.id, parameters)
      : await host.wiki.wikiOperationInServer(channel, item.id, parameters);
    if (currentWikiId() !== item.id) throw new Error('wiki_binding_workspace_changed');
    return result;
  }
  async function change(id: string, target: ConversationBindingTarget, action: BindingAction) {
    checkConversation(id);
    const item = await workspace(target.workspaceId);
    if (!item || !target.tiddlerTitle) throw new Error('wiki_binding_unavailable');
    const result = await invoke(item, 'wiki-related-chats', [target.tiddlerTitle, { action, conversationId }]);
    if (!result) throw new Error('wiki_binding_failed');
    refresh();
  }
  return {
    async listWorkspaces(options) {
      if (!workspaceId) return [];
      const item = await workspace(workspaceId, options?.signal);
      return item ? [{ workspaceId, workspaceName: item.name }] : [];
    },
    async listBindings(id, chatId, options) {
      checkConversation(chatId);
      const item = await workspace(id, options?.signal);
      if (!item) throw new Error('wiki_binding_unavailable');
      const entries = await invoke(item, 'wiki-chat-bound-notes', [conversationId]);
      options?.signal?.throwIfAborted();
      return (entries ?? []).map(({ tiddlerTitle, isDefault }) => ({ tiddlerTitle, isDefault, workspaceId, workspaceName: item.name }));
    },
    async searchTiddlers(id, query, options) {
      const item = await workspace(id, options?.signal);
      if (!item) throw new Error('wiki_binding_unavailable');
      const titles = await invoke(item, 'wiki-search-note-titles', [query, 30]);
      options?.signal?.throwIfAborted();
      return titles ?? [];
    },
    addBinding: (id, target) => change(id, target, 'add'),
    setTiddlerDefault: (id, target) => change(id, target, 'first'),
    removeBinding: (id, target) => change(id, target, 'remove'),
    async isDeviceDefault(id, options) {
      checkConversation(id);
      options?.signal?.throwIfAborted();
      if (!host?.preference) throw new Error('wiki_preference_unavailable');
      const current = await host.preference.get('mainAgentConversationId');
      options?.signal?.throwIfAborted();
      return current === id;
    },
    async setDeviceDefault(id, enabled) {
      checkConversation(id);
      if (!host?.preference) throw new Error('wiki_preference_unavailable');
      if (!enabled && await host.preference.get('mainAgentConversationId') !== id) return;
      await host.preference.set('mainAgentConversationId', enabled ? id : '');
      refresh();
    },
  };
}
