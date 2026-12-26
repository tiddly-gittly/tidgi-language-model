// Run after building the plugin: node scripts/preview-wiki.mjs
// Only the Desktop IPC boundary is simulated. TW boots and renders the archive in Chrome.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(path, 'utf8');
const output = join(root, 'screenshots');

async function wikiHtml() {
  const tw = require('tiddlywiki').TiddlyWiki();
  // Never auto-load a wiki from the caller's current directory.
  tw.boot.argv = [join(root, 'scripts'), '--version'];
  await new Promise(resolve => tw.boot.boot(resolve));
  const wiki = tw.wiki;
  const add = (title, text, fields = {}) => wiki.addTiddler({ title, text, ...fields });
  for (const theme of ['vanilla', 'snowwhite']) {
    wiki.addTiddler(tw.loadPluginFolder(join(tw.boot.corePath, '..', 'themes', 'tiddlywiki', theme)));
  }
  add('$:/theme', '$:/themes/tiddlywiki/snowwhite');
  add('$:/SiteTitle', 'Field Notes');
  add('$:/DefaultTiddlers', '[[MemeLoop Agent]]');
  add('$:/state/sidebar', 'no');
  add('$:/themes/tiddlywiki/vanilla/metrics/storywidth', '1120px');
  add('$:/info/tidgi/workspaceID', 'field');
  add('$:/info/tidgi/workspaceName', 'Field Notes');
  add('Shorebird survey', 'Low tide is at 08:40. Observe from the boardwalk and record flock sizes.');
  add('Estuary map', 'North hide, boardwalk and salt marsh.');
  add('Survey link', '<span data-chat=<<conversationId>>><$link to="Shorebird survey">Survey notes ↗</$link></span>', { tags: ['$:/tags/AI/UI/ChatHeader'] });

  // The npm distribution contains tw-react's widget and hooks, but not its React libraries.
  const library = (title, path) => add(title, read(path), { type: 'application/javascript', 'module-type': 'library' });
  const twReact = dirname(require.resolve('tw-react'));
  for (const file of ['index.js', 'widget.js']) library(`$:/plugins/linonetwo/tw-react/${file}`, join(twReact, file));
  const dom = require.resolve('react-dom');
  const react = dirname(require.resolve('react'));
  library('react', join(react, 'cjs/react.production.min.js'));
  library('react/jsx-runtime', join(react, 'cjs/react-jsx-runtime.production.min.js'));
  library('react-dom', join(dirname(dom), 'cjs/react-dom.production.min.js'));
  library('scheduler', join(dirname(createRequire(dom).resolve('scheduler')), 'cjs/scheduler.production.min.js'));
  add('react-dom/client', 'module.exports = require("react-dom");', { type: 'application/javascript', 'module-type': 'library' });
  wiki.addTiddler(JSON.parse(read(join(root, 'dist/$__plugins_linonetwo_tidgi-language-model.json'))));
  return wiki.renderTiddler('text/plain', '$:/core/save/all');
}

function installSampleHost() {
  const id = 'field-trip';
  const models = ['GPT-4.1', 'GPT-4.1 mini', 'GPT-4o'];
  const account = {
    providerId: 'openai', enabled: true,
    models: models.map(modelId => ({ modelId, wireModelId: modelId })),
    catalogProvider: { name: 'OpenAI', models: models.map(name => ({ id: name, name, temperature: true })) },
  };
  const agent = {
    id, name: 'Field guide', agentDefId: 'research', status: { state: 'completed' },
    modelConfig: { providerId: 'openai', modelId: models[0] }, workflowInputs: { topic: '' },
    toolPolicy: { disabledTools: ['shell'] },
  };
  const messages = [
    'Use my survey notes to plan a morning at the estuary. When should we arrive?',
    'Low tide is at 08:40. Arrive at the north hide by 08:00 so you can watch shorebirds move onto the exposed mudflats.',
    'Can you turn that into a short field checklist?',
    "''Morning field checklist''\n\n* 08:00 — Set up the scope at the north hide.\n* 08:20 — Count each flock from the boardwalk.\n* 08:40 — Record the tide, weather and any disturbance.\n\nSee [[Shorebird survey]] and [[Estuary map]] for the route.",
  ].map((content, index) => ({
    conversationId: id, messageId: `m${index}`, turnId: `m${index - index % 2}`, role: index % 2 ? 'assistant' : 'user',
    content, timestamp: Date.UTC(2026, 4, 18, 9, 12 + index), lamportClock: index + 1, originNodeId: 'local', originSequence: index + 1,
  }));
  const page = { reset: false, revision: '1', hasMoreBefore: false, hasMoreAfter: false };
  const observable = { subscribe: () => ({ unsubscribe() {} }) };
  window.observables = {
    agentInstance: { subscribeToAgentUpdates: () => observable, subscribeToConversationUpdates: () => observable, subscribeToConversationListUpdates: () => observable },
    agentDefinition: { workflowChanged$: observable }, deviceNetwork: { devices$: observable },
  };
  window.service = {
    context: { get: async () => true }, deepLink: {}, agentBrowser: {},
    native: { log: async (level, message, data) => console.error(level, message, data?.error?.stack || data) },
    preference: { get: async () => 'dropdowns' },
    workspace: { getWorkspacesAsList: async () => [{ id: 'field', name: 'Field Notes', wikiFolderLocation: 'field' }, { id: 'library', name: 'Library', wikiFolderLocation: 'library' }] },
    deviceNetwork: {
      getLocalIdentity: async () => ({ peerId: 'local', deviceName: 'Laptop' }),
      listDevices: async () => [{ peerId: 'studio', displayName: 'Studio', trusted: true, capabilities: { agentLoop: true } }],
      listSharedModelAccounts: async () => [],
    },
    externalAPI: {
      getProviderAccounts: async () => [account], getProviderCatalog: async () => ({ catalog: { providers: [] } }),
      getAIConfig: async () => ({ default: agent.modelConfig }),
    },
    agentDefinition: {
      getAgentDef: async () => ({
        id: 'research', name: 'Research', description: 'A field guide for survey notes.',
        workflow: { kind: 'builtin', id: 'builtin:agent-tool-loop/default' },
        contributions: {
          prompts: [{ id: 'system', role: 'system', text: 'Use the survey notes.' }],
          promptTrees: { rules: [{ id: 'system', role: 'system', text: 'Stay on the boardwalk.' }] },
        },
      }),
      getWorkflowChoices: async () => [
        { definitionId: 'research', key: 'research', assistant: 'Research' },
        { definitionId: 'writing', key: 'writing', assistant: 'Writing' },
      ],
    },
    agentInstance: {
      getAgents: async () => [agent], getAgentMetadata: async () => agent, updateAgent: async (_, changes) => Object.assign(agent, changes),
      getPersonaContributionsSchema: async () => {
        const tree = { type: 'array', items: { $ref: '#/definitions/prompt' } };
        return {
          type: 'object', additionalProperties: false,
          definitions: { prompt: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, children: tree } } },
          properties: { prompts: tree, promptTrees: { type: 'object', additionalProperties: tree }, settings: { type: 'object' } },
        };
      },
      getConversationWorkspace: async () => 'field', getConversationWorkflowCapabilities: async () => ({}),
      getAgentConversationListPage: async () => ({ ...page, total: 1, items: [{ conversationId: id, title: agent.name }] }),
      getAgentMessagePage: async () => ({ ...page, conversationId: id, items: messages }),
      getAgentConversationTimelinePage: async () => ({
        ...page, totalMessages: messages.length, totalEntries: messages.length, totalTurns: 2, startEntryIndex: 0, endEntryIndex: messages.length - 1,
        items: messages.map((message, index) => ({
          ...message, kind: 'message', actorId: message.role, actorLabel: message.role, preview: message.content.slice(0, 64),
          entryId: message.messageId, entryIndex: index, cursor: `cursor${index}`, turnIndex: Math.floor(index / 2), messageIndex: index,
        })),
      }),
    },
  };
}

const html = await wikiHtml();
const executablePath = process.env.WIKI_PREVIEW_CHROMIUM;
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : { channel: 'chrome' }) });
try {
  const page = await browser.newPage({ viewport: { width: 1250, height: 960 }, deviceScaleFactor: 2, timezoneId: 'UTC', locale: 'en-US', reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 500));
    if (message.type() === 'warning') console.warn(message.text().slice(0, 500));
  });
  page.on('dialog', async dialog => {
    errors.push(dialog.message().slice(0, 500));
    await dialog.dismiss();
  });
  await page.route('**/*', route => route.request().url() === 'http://localhost/' ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
  await page.addInitScript(installSampleHost);
  await page.goto('http://localhost/');
  page.setDefaultTimeout(6000);
  const chat = page.locator('.memeloop-tw-chat--full');
  try {
    await chat.frameLocator('iframe[data-testid="rendered-message"]').last().getByText('Morning field checklist').waitFor();
    const slot = chat.locator('.memeloop-tw-slot [data-chat="field-trip"]').getByText('Survey notes ↗');
    await slot.waitFor();
    const picker = chat.getByTestId('model-selector-button');
    await chat.getByTestId('conversation-workflow-select').waitFor();
    assert.equal(await chat.getByTestId('message-bubble').count(), 4);
    assert.deepEqual(await chat.getByRole('combobox').evaluateAll(fields => fields.map(field => field.value)), ['GPT-4.1', 'Field Notes', 'Research', 'This device']);
    await page.evaluate(() => document.fonts.ready);
    mkdirSync(output, { recursive: true });
    await chat.screenshot({ path: join(output, 'wiki-chat.png') });
    await picker.click();
    await page.getByRole('option').first().waitFor();
    assert.deepEqual(await page.getByRole('option').allTextContents(), ['GPT-4.1', 'GPT-4.1 mini', 'GPT-4o']);
    await page.screenshot({ path: join(output, 'wiki-picker.png') });
    await page.getByRole('option', { name: 'GPT-4.1 mini', exact: true }).click();
    await page.waitForFunction(async () => (await window.service.agentInstance.getAgentMetadata()).modelConfig.modelId === 'GPT-4.1 mini');
    await chat.getByRole('button', { name: 'Chat history' }).click();
    const history = page.getByRole('dialog', { name: 'Chat history' });
    await history.getByText('Field guide', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await history.waitFor({ state: 'hidden' });
    await chat.getByTestId('agent-attach-button').click();
    await page.getByTestId('prompt-edit-action').click();
    const editor = page.getByRole('dialog', { name: 'Edit prompts' });
    const rules = editor.locator('[data-prompt-slot="rules"]');
    await rules.getByRole('button', { name: 'Delete subtree' }).click();
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await editor.waitFor({ state: 'hidden' });
    const saved = await page.evaluate(() => window.service.agentInstance.getAgentMetadata());
    assert.deepEqual(saved.contributions, { promptTrees: { rules: [] } });
    assert.deepEqual(saved.toolPolicy, { disabledTools: ['shell'] });
    assert.deepEqual(saved.workflowInputs, { topic: '' });
    await slot.click();
    await page.locator('.tc-tiddler-frame[data-tiddler-title="Shorebird survey"]').waitFor();
    assert.deepEqual(errors, []);
    console.log('Verified four messages, four selectors, model selection, chat history, isolated Persona edits, slot context and tiddler navigation.');
  } catch (error) {
    console.error(errors);
    console.error((await page.locator('body').innerText()).slice(0, 1000));
    console.error(await page.locator('[data-testid]').evaluateAll(nodes => nodes.map(node => node.dataset.testid).slice(0, 45)));
    throw error;
  }
} finally {
  await browser.close();
}
