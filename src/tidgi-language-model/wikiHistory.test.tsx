import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WikiAgentDesktopHost } from './hostEnvironment';
import { WikiHistory } from './wikiHistory';

function page(id: string, title: string) {
  return {
    reset: false,
    revision: 'rev',
    items: [{ conversationId: id, title }],
    hasMoreBefore: false,
    hasMoreAfter: false,
    total: 1,
  };
}

describe('WikiHistory', () => {
  let root: Root;
  let container: HTMLDivElement;
  const onOpen = vi.fn();
  const service = {
    getAgentMetadata: vi.fn(),
    createAgent: vi.fn(),
    getAgents: vi.fn(),
    getAgentConversationListPage: vi.fn(),
    deleteAgent: vi.fn(),
    restoreConversation: vi.fn(),
    purgeConversation: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(1, 1, 30, 30));
    window.service = {
      deviceNetwork: { getLocalIdentity: vi.fn().mockResolvedValue({ peerId: 'local' }) },
      agentInstance: service,
    } as unknown as WikiAgentDesktopHost;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(<WikiHistory conversationId='current' onOpen={onOpen} language='en' />);
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    window.service = {};
    window.observables = {};
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function click(label: string) {
    const button = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"]'))
      .find(element => element.getAttribute('aria-label') === label || element.textContent === label);
    expect(button, label).toBeDefined();
    await act(async () => {
      button!.click();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
  }

  it('only creates a conversation on request and keeps the current definition', async () => {
    service.getAgentMetadata.mockResolvedValue({ agentDefId: 'custom' });
    service.createAgent.mockResolvedValue({ id: 'created' });
    expect(service.createAgent).not.toHaveBeenCalled();
    await click('New chat');
    expect(service.getAgentMetadata).toHaveBeenCalledWith('current');
    expect(service.createAgent).toHaveBeenCalledExactlyOnceWith('custom');
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('created');
    expect(service.getAgentConversationListPage).not.toHaveBeenCalled();
  });

  it('pages with the local peer and revision, then recovers from an invalidated cursor', async () => {
    service.getAgentConversationListPage
      .mockResolvedValueOnce({ ...page('current', 'Current'), endCursor: 'end', hasMoreBefore: true })
      .mockResolvedValueOnce({ reset: true, revision: 'next' })
      .mockResolvedValueOnce(page('older', 'Recovered'));
    await click('Chat history');
    expect(document.querySelector('[aria-current="true"]')?.textContent).toBe('Current');
    await click('Older');
    const options = { limit: 20, maxBytes: 256 * 1024, query: { scope: 'active' } };
    expect(service.getAgentConversationListPage).toHaveBeenNthCalledWith(2, 'local', { ...options, beforeCursor: 'end', expectedRevision: 'rev' });
    expect(service.getAgentConversationListPage).toHaveBeenNthCalledWith(3, 'local', options);
    await click('Recovered');
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('older');
  });

  it('searches persisted names, moves a match to trash and restores it without opening it', async () => {
    service.getAgentConversationListPage.mockResolvedValue(page('current', 'Current'));
    service.getAgents.mockResolvedValue([{ id: 'notes', name: 'Notes' }]);
    await click('Chat history');
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' Notes ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(service.getAgents).toHaveBeenCalledWith(1, 20, { closed: false, searchName: 'Notes' });
    await click('Move to trash: Notes');
    expect(service.deleteAgent).toHaveBeenCalledExactlyOnceWith('notes');
    await click('Trash');
    expect(service.getAgents).toHaveBeenCalledWith(1, 20, { closed: true, searchName: 'Notes' });
    await click('Restore: Notes');
    expect(service.restoreConversation).toHaveBeenCalledExactlyOnceWith('notes');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('leaves the trashed current conversation and unsubscribes when the panel closes', async () => {
    const unsubscribe = vi.fn();
    const subscribe = vi.fn(() => ({ unsubscribe }));
    window.observables = {
      agentInstance: { subscribeToConversationListUpdates: () => ({ subscribe }) },
    } as unknown as typeof window.observables;
    service.getAgentConversationListPage.mockResolvedValue(page('current', 'Current'));
    service.getAgents.mockResolvedValue([{ id: 'other' }]);
    await click('Chat history');
    expect(subscribe).toHaveBeenCalledOnce();
    await click('Move to trash: Current');
    expect(service.deleteAgent).toHaveBeenCalledExactlyOnceWith('current');
    expect(service.getAgents).toHaveBeenCalledExactlyOnceWith(1, 1, { closed: false });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('other');
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('only purges a trashed chat after explicit confirmation naming that chat', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    service.getAgentConversationListPage.mockResolvedValue(page('old', 'Old notes'));
    await click('Chat history');
    expect(document.querySelector('[aria-label^="Delete permanently"]')).toBeNull();
    await click('Trash');
    await click('Delete permanently: Old notes');
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Old notes'));
    expect(service.purgeConversation).not.toHaveBeenCalled();
    await click('Delete permanently: Old notes');
    expect(service.purgeConversation).toHaveBeenCalledExactlyOnceWith('old');
    expect(service.restoreConversation).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });
});
