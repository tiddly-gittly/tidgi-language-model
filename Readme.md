# TidGi Language Model for TiddlyWiki

`$:/plugins/linonetwo/tidgi-language-model` brings the shared MemeLoop React chat
surface to TiddlyWiki and TidGi Desktop through `tw-react`.

Chat alongside your notes in the sidebar or open a full conversation. Both views
follow the wiki's language, text direction and light/dark palette. You can search
chat history by title, restore chats from the trash and page through the message
timeline.

See the [0.6.0 upgrade notes / 版本升级说明](CHANGELOG.md) before upgrading
the plugin or a custom Wiki workflow.

![A field guide conversation with a Wikitext checklist, links to notes, and model, workspace, workflow and device selectors](screenshots/wiki-chat.png)

## Use

Install the plugin with its required `$:/plugins/linonetwo/tw-react` dependency,
then open **MemeLoop Agent** or the **MemeLoop** sidebar tab. To embed chat in
another tiddler, transclude `{{MemeLoop Agent}}` or bind the widget to a specific
conversation:

```tid
<$memeloopAgentChat agentId="your-agent-instance-id" mode="full" />
```

Use `mode="sidebar"` for a compact view. Without `agentId`, the widget uses the
first conversation in the current tiddler's `memeloop-relatedChats` list, then
falls back to an active conversation or creates one. Set `tiddler="Field Notes"`
to read that list from another tiddler.

The **MemeLoop** tab uses TiddlyWiki's `$:/tags/SideBar` and sits after
**Recent**. In TidGi's **AI Agent** settings, change **Model selector style** to
**Wheel picker** to combine the selectors into one button below the message. Open it
to scroll a wheel or search the field above it. Both Wiki views follow this
preference immediately, including while you are typing.

### Where does “This device” run?

In TidGi Desktop, **This device** means the MemeLoop runtime in the Electron
main process. The Wiki sends a request and displays updates. Once Desktop has
accepted the request, you can switch sidebar tabs and return to the same chat.
**Stop** targets the current run and leaves queued follow-ups in place.

| Work | Where it runs |
| --- | --- |
| Workflow execution, model requests and conversation storage | TidGi Desktop main process |
| Tool scripts and client MJS tools | A worker launched by Desktop |
| Wiki modules and Wiki-side actions | The workspace's Wiki worker |
| Page actions, such as opening a tiddler | The workspace's Wiki view |

Desktop keeps background Wiki views active. Putting the whole workspace to
sleep closes its Wiki worker and view. Keep the workspace awake for tasks that
need either of them. A paired execution device runs the workflow, but a tool
may still depend on its originating Wiki.

Drag one or more tiddlers into the composer to attach the whole selection to the
next message. Browser files are streamed in bounded chunks to the Desktop
attachment store before a run is prepared.

The host bridge is intentionally narrow: it requires TidGi Desktop's
`window.service.agentInstance`, agent definitions, provider APIs, and the
corresponding observables. In a plain browser wiki, the widget displays a
localized configuration error rather than attempting a missing privileged call.

## Choosing a workflow

![The real TiddlyWiki view with the model picker open and a Survey notes link in the chat header](screenshots/wiki-picker.png)

With local execution, the **Workflow** picker offers compatible Desktop
definitions and `$:/tags/AI/Workflow` declarations from the primary Wiki
saved for the conversation. Choosing a different Desktop definition switches
the assistant. Choosing a Wiki script keeps the current assistant, prompt,
tools and history.

The picker appears only if the host supports switching, the current definition
is eligible and at least one distinct alternative exists. Wait for any running
response to finish before switching. A remote device can report its workflow's
send modes and composer actions, but the wiki does not switch remote workflows.

The [picnic board example](examples/board/README.md) includes bilingual setup
instructions. Stop a test folder Wiki, copy `examples/board` to its `plugins/board`
directory with all `.meta` files, restart and refresh. Open
`$:/plugins/linonetwo/board/readme`. Bind a saved conversation to this workspace,
review **Picnic board / 野餐看板** in Workflow, then ask for `board_list`.

The [workflow](examples/board/Workflow.mjs) and its [fields](examples/board/Workflow.mjs.meta)
form one shadow tiddler. Tag the declaration `$:/tags/AI/Workflow` and set
`ai-workflow: mjs@1`. The declaration can instead point `entry` at another
source tiddler. Discovery reads fields, not executable TW modules. Review the
source before approving it. Consent covers that conversation, workspace and
snapshot; an active pinned turn keeps its version. If the source or origin
changes, select the new version or restore the base workflow. The `permissions`
field is descriptive, not an authorization mechanism.

### Prompts, tools and model routes

The **viewing Wiki** provides UI slots. The **conversation workspace** provides
execution extensions. The widget's `tiddler` attribute does not change that binding.

The editor shows the Persona's `contributions` with the conversation's overrides.
An absent tree inherits its default; `[]` explicitly clears that tree. In MJS,
`capabilities.promptTemplate` lists `persona` for the main tree (`prompts`),
`persona:<slot>` for a named tree (`promptTrees[slot]`) and `toolGuides` for
tool guidance. Include `persona` exactly once. Editing a tree does not grant
tool access: `toolPolicy` and `workflowInputs` belong to the host, outside the Persona.

- [Prompt entries](examples/board/prompts/) use ordinary tiddlers from the
  [TW5 #9378 proposal](https://github.com/TiddlyWiki/TiddlyWiki5/issues/9378).
  `$:/tags/AI/Prompt/Describe` introduces the plugin, `DataSource` publishes a
  `filter`, and `Actions` can contain WikiText action widgets. TW's shadow source
  identifies the plugin, not a title prefix or a `plugin` field.
- In script mode, `await tools.search('wiki')` or `await tools.list()` returns
  summaries. `await tools.describe(name)` gives the full description and available
  `parameters`. If the host offers `wiki_plugin_guide`, call it like any other
  tool with `{ operation: 'browse' }`, then use a returned `source` to browse
  that branch. Searching and reading do not run queries or actions. See the
  [board walkthrough](examples/board/README.md) for the exact calls.
- The [JavaScript reader](examples/board/tools/list.js) and its
  [`.js.meta` fields](examples/board/tools/list.js.meta) form **one** tiddler.
  Set `type: application/javascript`, `module-type: ai-tool`, `tags: $:/tags/AI/Tool`,
  `name`, `description`, `language` and an object JSON Schema string in `parameters`.
  TW registers the module at boot. The host calls `exports.execute` after approval.
  Use a host that supports this format; do not add a second declaration pointing
  to the module.
- Desktop also supports [tool declarations](examples/board/tools/) with
  `kind: action` or `kind: mjs`. An action runs fixed WikiText and an optional plain-text result template
  in the Wiki process by default. With `location: client`, both run in the
  bound Wiki view after approval, revision checks and argument validation.
  Try `board_highlight({"id":"map"})` for a temporary ★ on the live board.
  A stale or missing view fails the call.
  `mjs` also uses `client` but runs self-contained source in a Desktop
  script worker, not the browser. Only supplied child tools are callable.
  Pass `{cards}` from `board_list` to `board_summary` when child tools are absent.
  The standalone worker is not a security sandbox.
- `$:/tags/AI/Provider` describes an OpenAI-compatible route as strict JSON:
  `plugin`, `id`, `name`, `baseUrl` and `models` with `modelId`, `wireModelId`
  and `apiMode` (`chat-completions` or `responses`). Choose a matching local
  account in the Desktop consent dialog. Never put keys in a tiddler. Bindings
  are workspace- and route-specific. Model forwarding is authorized per
  conversation, not advertised globally. Only its selected, locally paired
  and authorized executor can use the owner's selected model for a running,
  uncancelled turn requested by the owner. Keys stay on the host.
  The board does not install a provider.

## Arrange the chat layout

Set `layout="PicnicLayout"` on `<$memeloopAgentChat/>` or put `PicnicLayout`
in `$:/config/AI/UI/Layout` as a Wiki default. An explicit attribute wins;
`layout=""` uses the standard shell. Create a WikiText tiddler:

```tid
title: PicnicLayout

<$memeloop.header/>

[[Open live board|$:/plugins/linonetwo/board/readme]]

<$memeloop.messages/>

<$memeloop.composer/>
```

Use each region once. Missing or repeated regions fall back to the normal
order. A layout receives `conversationId` and arranges the existing React
session; do not embed another chat widget inside it.

## Customize chat with Wiki slots

Create a tiddler with the tag `$:/tags/AI/UI/` followed by one of the names
below. For example, use `$:/tags/AI/UI/ChatHeader` for a header link. The
plugin reads non-draft tiddlers and shadows in tag order. Use `list-before` or
`list-after` to position an entry relative to another tiddler.

Every slot receives `conversationId`. Message slots and both filters also
receive `messageId`, `turnId` and `messageRole`. Read a variable in Wikitext
with `<<conversationId>>` or in a filter with `[<conversationId>]`.

| Tag suffix | What the tagged tiddler does |
| --- | --- |
| `ChatHeader` | Renders in the header's action area. |
| `ConversationMenu` | Adds content to the header's conversation menu popover. |
| `Settings` | Adds content to the conversation settings popover. |
| `ChatToolbar` | Renders before the built-in composer controls. |
| `ChatEmpty` | Supplies content for an empty conversation. |
| `MessageHeader` | Renders above a message body. |
| `MessageActions` | Renders directly after the message body. |
| `MessageFooter` | Renders after the message actions. |
| `ComposerActions` | Adds an action to the attachment menu. Its text runs as a Wiki action string with `draft`; `caption` and `description` label the action. |
| `ComposerSelectors` | Renders after the built-in selectors. |
| `ComposerFooter` | Renders in the chat footer. |
| `MessageBodyFilter` | Selects a replacement template for a non-streaming message. Also receives `messageText`. |
| `ToolResultFilter` | Matches the exact `tool` field. Receives `toolName`, `toolCallId` (empty if unknown) and `toolResult` (JSON payload or an empty string). |

Display templates can set `widget` to the name of a registered TW widget.
WikiText refreshes with the Wiki. Restart after changing JS modules.

### Examples

Each block below is a separate `.tid` file. In the wiki editor, put the lines
above the blank line in the corresponding fields and the rest in the body.

**Header link** — the slot shown in both previews:

```tid
title: Survey link
tags: $:/tags/AI/UI/ChatHeader

<span data-chat=<<conversationId>>><$link to="Shorebird survey">Survey notes ↗</$link></span>
```

**Composer action** — save the current draft to a temporary tiddler without
sending it. This replaces the previous capture:

```tid
title: Capture draft
tags: $:/tags/AI/UI/ComposerActions
caption: Save draft

<$action-setfield $tiddler="$:/temp/ChatDraft" text=<<draft>> source=<<conversationId>>/>
```

**Template filters** — put a filter in the tagged tiddler, not the template
itself. The plugin tries filters in order and uses the first one whose first
result names an existing tiddler. If none matches, the normal renderer stays
in place. This example displays completed assistant messages as literal text:

```tid
title: Choose assistant body
tags: $:/tags/AI/UI/MessageBodyFilter

[<messageRole>match[assistant]then[Plain answer]]
```

```tid
title: Plain answer

<$text text=<<messageText>>/>
```

For the sample's `board_list`, use a matching `tool` field and a separate
template. The worker returns `{result:{cards}}`; MemeLoop projects the inner
object into `toolResult`. The [bundled template](examples/board/ui/Result.tid)
renders that snapshot rather than rereading live cards.

```tid
title: Choose board result
tags: $:/tags/AI/UI/ToolResultFilter
tool: board_list

[<toolResult>jsontype[cards]match[array]then[Board result]]
```

```tid
title: Board result

<$text text=<<toolResult>>/>
```

Use `<$text>` for untrusted message or tool data so it is displayed literally
instead of being interpreted as Wikitext.

## Development

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run lint
pnpm run test:unit
pnpm run test:tw
pnpm run build
```

Run `pnpm run dev` for the local wiki. The production plugin JSON is written
to `dist/`. Run the preview script below for the browser smoke test.

### Reproduce the previews

With the project dependencies and Google Chrome installed, run this from the
repository root after `pnpm run build`. To use an existing Chromium headless
shell instead, set `WIKI_PREVIEW_CHROMIUM` to its executable path. If the plugin
archive already exists in `dist/`, no rebuild is needed.

```sh
node scripts/preview-wiki.mjs
```

The [preview script](scripts/preview-wiki.mjs) boots a real TiddlyWiki in
headless Chrome using Playwright, the compiled plugin archive, `tw-react` and
the project's React runtime. It supplies synthetic Desktop services and sample
messages, so no live model, account or personal browser profile is needed.
It writes `screenshots/wiki-chat.png` and `screenshots/wiki-picker.png`, then
checks model selection, chat history, an isolated named-tree override in the
Persona editor and navigation through the header slot.
