import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSecureBrowserUuid, createWikiAgentInstanceClient } from './hostBindings';

it('requests only the Persona schema without forwarding a workflow source or selecting an executor', async () => {
  const previous = window.service;
  const getPersonaContributionsSchema = vi.fn().mockResolvedValue({ type: 'object' });
  try {
    window.service = {};
    Object.assign(window.service, { agentInstance: { getPersonaContributionsSchema } });
    const client = createWikiAgentInstanceClient();
    const workflow = { kind: 'source' as const, source: 'export default async function* run() {}' };
    await expect(client.getWorkflowSchema(workflow)).resolves.toEqual({ type: 'object' });
    await expect(client.getWorkflowSchema(workflow, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(getPersonaContributionsSchema).toHaveBeenCalledExactlyOnceWith();
  } finally {
    window.service = previous;
  }
});

describe('createSecureBrowserUuid', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fails closed instead of issuing a predictable all-zero id without Web Crypto', () => {
    vi.stubGlobal('crypto', undefined);

    expect(createSecureBrowserUuid).toThrow('secure_random_unavailable');
  });

  it('rejects an invalid entropy provider before it can emit an all-zero id', () => {
    vi.stubGlobal('crypto', { getRandomValues: () => undefined });

    expect(createSecureBrowserUuid).toThrow('secure_random_unavailable');
  });
});
