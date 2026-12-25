import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDesktopWikiAgentHostAdapter } from './hostAdapter';
import { getWikiAgentLabels } from './labels';
import { buildConversationDeepLink } from './relatedChats';
import { RelatedChats } from './relatedChatsView';

describe('related conversation host navigation', () => {
  let element: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.service = {};
    element = document.createElement('div');
    document.body.append(element);
    root = createRoot(element);
  });
  afterEach(async () => {
    await act(async () => {
      await Promise.resolve();
      root.unmount();
    });
    element.remove();
    window.service = {};
    window.observables = {};
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the default label separate from the selection and refreshes renamed chats without a session', async () => {
    vi.useFakeTimers();
    const unsubscribe = vi.fn();
    let notify: () => void;
    window.observables = {
      agentInstance: { subscribeToConversationListUpdates: () => ({ subscribe: (fn: () => void) => { notify = fn; return { unsubscribe }; } }) },
    } as unknown as typeof window.observables;
    const getConversationTitle = vi.fn(async (id: string) => id);
    const adapter = { ...createDesktopWikiAgentHostAdapter(), getConversationTitle };
    await act(async () => {
      root.render(<RelatedChats conversationIds={['a', 'b']} currentId='b' hostAdapter={adapter} labels={getWikiAgentLabels('en')} />);
    });
    expect(element.querySelector('a')?.textContent).toContain('Default');
    expect(element.querySelector('[aria-current]')?.textContent).toBe('b');
    getConversationTitle.mockImplementation(async id => `Updated ${id}`);
    await act(async () => {
      notify();
      notify();
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(getConversationTitle).toHaveBeenCalledTimes(4);
    expect(element.querySelector('[aria-current]')?.textContent).toBe('Updated b');
    act(() => { root.render(null); });
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('shows every link with the first default, without opening anything on render', async () => {
    const openDeepLink = vi.fn().mockResolvedValue(undefined);
    window.service = { deepLink: { openDeepLink } };
    const adapter = createDesktopWikiAgentHostAdapter();
    // Navigation remains available before any AI/model service has started.
    expect(adapter.isReady()).toBe(false);
    await act(async () => {
      await Promise.resolve();
      root.render(<RelatedChats conversationIds={['first', 'two words', '三']} hostAdapter={adapter} labels={getWikiAgentLabels('en')} />);
    });
    const links = element.querySelectorAll('a');
    expect(links).toHaveLength(3);
    expect(links[0].getAttribute('aria-current')).toBe('true');
    expect(links[1].hasAttribute('aria-current')).toBe(false);
    expect(openDeepLink).not.toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
      links[1].click();
    });
    expect(openDeepLink).toHaveBeenCalledExactlyOnceWith(buildConversationDeepLink('two words'));
  });

  it('honors the Desktop test scheme and surfaces navigation rejection', async () => {
    const openDeepLink = vi.fn().mockRejectedValue(new Error('missing conversation'));
    window.service = { context: { get: vi.fn().mockResolvedValue(true) }, deepLink: { openDeepLink } };
    await act(async () => {
      await Promise.resolve();
      root.render(<RelatedChats conversationIds={['missing']} hostAdapter={createDesktopWikiAgentHostAdapter()} labels={getWikiAgentLabels('zh-Hans')} />);
    });
    await act(async () => {
      await Promise.resolve();
      element.querySelector('a')!.click();
    });
    expect(openDeepLink).toHaveBeenCalledWith(buildConversationDeepLink('missing', 'tidgi-test'));
    expect(element.querySelector('[role="alert"]')?.textContent).toBe('无法打开此会话。');
  });

  it('provides ordinary host deep links without Desktop services and updates on field changes', async () => {
    const adapter = createDesktopWikiAgentHostAdapter();
    expect(adapter.openConversation).toBeUndefined();
    await act(async () => {
      await Promise.resolve();
      root.render(<RelatedChats conversationIds={['old']} hostAdapter={adapter} labels={getWikiAgentLabels('en')} />);
    });
    expect(element.querySelector('a')?.getAttribute('href')).toBe(buildConversationDeepLink('old'));
    await act(async () => {
      await Promise.resolve();
      root.render(<RelatedChats conversationIds={['new', 'other']} hostAdapter={adapter} labels={getWikiAgentLabels('en')} />);
    });
    expect(element.querySelector('a')?.getAttribute('href')).toBe(buildConversationDeepLink('new'));
    expect(element.querySelectorAll('a')).toHaveLength(2);
    await act(async () => {
      await Promise.resolve();
      root.render(<RelatedChats conversationIds={[]} hostAdapter={adapter} labels={getWikiAgentLabels('en')} />);
    });
    expect(element.querySelector('nav')).toBeNull();
  });
  it('uses persisted conversation names with a readable fallback, without creating or resolving chat sessions', async () => {
    const adapter = createDesktopWikiAgentHostAdapter();
    const getConversationTitle = vi.fn(async (id: string) => id === 'uuid-one' ? 'Research notes' : undefined);
    const resolveAgentTarget = vi.fn();
    const createAgent = vi.fn();
    await act(async () => {
      await Promise.resolve();
      root.render(
        <RelatedChats
          conversationIds={['uuid-one', 'uuid-two']}
          hostAdapter={{ ...adapter, getConversationTitle, resolveAgentTarget, createAgent }}
          labels={getWikiAgentLabels('en')}
        />,
      );
    });
    const links = element.querySelectorAll('a');
    expect(links[0].textContent).toContain('Research notes');
    expect(links[1].textContent).toBe('Conversation 2');
    expect(element.textContent).not.toContain('uuid-');
    expect(links[0].getAttribute('href')).toBe(buildConversationDeepLink('uuid-one'));
    expect(resolveAgentTarget).not.toHaveBeenCalled();
    expect(createAgent).not.toHaveBeenCalled();
  });
});
