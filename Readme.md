# TidGi Language Model for TiddlyWiki

`$:/plugins/linonetwo/tidgi-language-model` brings the shared MemeLoop React chat
surface to TiddlyWiki and TidGi Desktop through `tw-react`.

Chat alongside your notes in the sidebar or open a full conversation. Both views
follow the wiki's language, text direction and light/dark palette. You can search
chat history by title, restore chats from the trash and page through the message
timeline.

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

Drag one or more tiddlers into the composer to attach the whole selection to the
next message. Browser files are streamed in bounded chunks to the Desktop
attachment store before a run is prepared.

The host bridge is intentionally narrow: it requires TidGi Desktop's
`window.service.agentInstance`, agent definitions, provider APIs, and the
corresponding observables. In a plain browser wiki, the widget displays a
localized configuration error rather than attempting a missing privileged call.

## Choosing a workflow

![The real TiddlyWiki view with the model picker open and a Survey notes link in the chat header](screenshots/wiki-picker.png)

**Available now:** When execution is local, the **Workflow** picker switches
the assistant bound to the current conversation without opening a Desktop tab.
Desktop lists saved definitions compatible with the selected workspace. These
can use a built-in loop or an approved source script. Definitions that differ
only in their prompt but use the same loop and script share one choice.

The picker appears only if the host supports switching, the current definition
is eligible and at least one distinct alternative exists. Wait for any running
response to finish before switching. A remote device can report its workflow's
send modes and composer actions, but the wiki does not switch remote workflows.

**Future work:** Discovering and loading native plugin `.mjs` modules from the
wiki is not supported. Adding a JavaScript tiddler or a UI slot does not register
a workflow. The picker uses bindings already saved in Desktop.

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
| `ChatToolbar` | Renders before the built-in composer controls. |
| `ChatEmpty` | Supplies content for an empty conversation. |
| `MessageHeader` | Renders above a message body. |
| `MessageActions` | Renders directly after the message body. |
| `MessageFooter` | Renders after the message actions. |
| `ComposerActions` | Adds an action to the attachment menu. Its text runs as a Wiki action string with `draft`; `caption` and `description` label the action. |
| `ComposerSelectors` | Renders after the built-in selectors. |
| `ComposerFooter` | Renders in the chat footer. |
| `MessageBodyFilter` | Selects a replacement template for a non-streaming message. Also receives `messageText`. |
| `ToolResultFilter` | Selects a template for a tool result. Set the `tool` field to the exact tool name. Also receives `toolName` and the JSON string `toolResult`. |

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

For a tool named `board`, use a matching `tool` field and a separate template:

```tid
title: Choose board result
tags: $:/tags/AI/UI/ToolResultFilter
tool: board

[<toolName>match[board]then[Board result]]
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
pnpm run build
```

Run `pnpm run dev` for the local wiki and `pnpm run test:playwright` for its
browser smoke tests. The production plugin JSON is written to `dist/`.

### Reproduce the previews

With the project dependencies and Google Chrome installed, run this from the
repository root after `pnpm run build`. If the plugin archive already exists
in `dist/`, no rebuild is needed.

```sh
node scripts/preview-wiki.mjs
```

The [preview script](scripts/preview-wiki.mjs) boots a real TiddlyWiki in
headless Chrome using Playwright, the compiled plugin archive, `tw-react` and
the project's React runtime. It supplies synthetic Desktop services and sample
messages, so no live model, account or personal browser profile is needed.
It writes `screenshots/wiki-chat.png` and `screenshots/wiki-picker.png`, then
checks model selection, chat history and navigation through the header slot.
