# Picnic board / 野餐看板

## Install and try it

Use a disposable **folder Wiki** in TidGi Desktop with the Wiki extension host
and TidGi Language Model chat installed. Stop the Wiki. Copy this entire
`examples/board` directory to `<wiki>/plugins/board`. The `plugins` directory
sits beside `tiddlers`. Check that `<wiki>/plugins/board/plugin.info` exists.
Keep the `.meta` sidecars. No build, package install or `tiddlywiki.info` edit
is needed for this local plugin. Restart the Wiki and reload its view.

1. Open `$:/plugins/linonetwo/board/readme`. You should see three fictional
   cards. Bind a saved conversation to that Wiki, choose **Picnic board / 野餐看板**
   in Workflow and review the source and permissions before approval. Use your
   configured model. Selecting the workflow does not run any tool.
2. Ask: “Call `board_list` and pass its cards to `board_summary`. Do not edit.”
   Expect `todo: 1, doing: 1, done: 1`. Review each tool when prompted.
3. Ask: “Set the map card to done with `board_set_status`, then list again.”
   Expect `map:done`, then `todo: 0, doing: 1, done: 2` on the next summary.
   The link on the result opens the current board; old results keep their snapshots.
4. Keep the live board open. Ask: “Highlight map with `board_highlight`.”
   Expect `map` and a ★ beside the map card. `tools/Highlight.tid` declares
   `kind: action`, `location: client`. The bound view runs the fixed action
   and reads `$:/temp/linonetwo/board/highlight` through its result template.
   Reload the view to clear the star. A missing or out-of-sync view fails
   without falling back to the server. `board_summary` runs in a script
   Worker, not in that view.

`Workflow.mjs.meta` declares `$:/tags/AI/Workflow` and `ai-workflow: mjs@1`.
The script requests the main Persona tree followed by tool guides through
`capabilities.promptTemplate: ['persona', 'toolGuides']`. It does not grant tools.

The plugin ID is `$:/plugins/linonetwo/board`. Pass it as `pluginTitle` to
`wiki_plugin_guide` to inspect the filter and instructions. `board_list({})`
returns `{result:{cards}}` at the worker boundary; the conversation sees
`{cards}`. Pass that object to `board_summary`. Its no-argument form calls
`board_list` only if the host supplies it via `ScriptTools`. The workflow
demonstrates the turn lifecycle, not the built-in goal or compaction settings.

Only `board_set_status` changes stored cards. It accepts `id` = `map`, `signs` or `water`,
and `status` = `todo`, `doing` or `done`. To reset, delete **only** your
local overrides of `$:/plugins/linonetwo/board/Card/<id>` while the plugin
is installed. To uninstall, switch workflows, stop the Wiki, move the
`plugins/board` folder outside the Wiki, then restart.

## 安装与试用

请使用一次性的 TidGi Desktop **文件夹 Wiki**，宿主需支持 Wiki 扩展，并装有
TidGi Language Model 聊天界面。先停止 Wiki，把整个 `examples/board` 文件夹
复制到 Wiki 根目录下的 `plugins/board`。检查路径为 `<wiki>/plugins/board/plugin.info`，
保留所有 `.meta` 配套文件。本地插件无需构建、安装依赖或修改 `tiddlywiki.info`。
重启 Wiki 并刷新视图。

1. 打开 `$:/plugins/linonetwo/board/readme`，应看到三张虚构卡片。把已保存的
   会话绑定到这个 Wiki，在「工作流」中选择「Picnic board / 野餐看板」。
   核对源码和权限后再授权。使用已配置的模型；仅切换工作流不会触发工具。
2. 发送「调用 `board_list`，将返回的 cards 传给 `board_summary`，不要修改」。
   按提示逐项确认工具。初始数量应为 `todo: 1, doing: 1, done: 1`。
3. 发送「用 `board_set_status` 把 map 调到 done，重新列出卡片并汇总」。
   预期返回 `map:done`，汇总为 `todo: 0, doing: 1, done: 2`。
   点击结果卡链接可打开当前看板，旧结果仍显示原快照。
4. 保持实时看板打开，发送「用 `board_highlight` 高亮 map」。
   预期返回 `map`，地图卡旁出现 ★。`tools/Highlight.tid` 声明
   `kind: action`、`location: client`，绑定视图执行固定动作，再用结果模板
   读取 `$:/temp/linonetwo/board/highlight`。刷新视图即可清除星标。
   视图缺失或版本不一致会报错，不回退到服务端。`board_summary` 在独立的
   脚本 Worker 中执行，不在这个视图里运行。

`Workflow.mjs.meta` 中的 `$:/tags/AI/Workflow` 声明条目必须设置 `ai-workflow: mjs@1`。
脚本通过 `capabilities.promptTemplate: ['persona', 'toolGuides']` 依次引入
Persona 主提示词树和工具指南；这不会授予工具权限。

把插件 ID `$:/plugins/linonetwo/board` 作为 `pluginTitle` 传给 `wiki_plugin_guide`，
即可读取过滤器和操作说明。`board_list({})` 的底层返回值为 `{result:{cards}}`，
会话看到的是 `{cards}`。把后者传给 `board_summary`。仅当宿主通过 `ScriptTools`
开放了 `board_list`，汇总工具才能省略参数并自行调用。示例演示回合生命周期，
不包含内置工作流的目标或压缩设置。

只有 `board_set_status` 修改持久卡片。`id` 限 `map`、`signs`、`water`，`status` 限
`todo`、`doing`、`done`。重置时保留插件，**仅删除**自己创建的
`$:/plugins/linonetwo/board/Card/<id>` 本地覆盖条目。卸载时先切回其他
工作流，停止 Wiki，将 `plugins/board` 移到 Wiki 之外，再重启。
