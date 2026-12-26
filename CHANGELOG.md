# TidGi Language Model

## 0.6.0

### 中文

**升级前请注意：** 此版本需要支持原生 Persona 的 TidGi Desktop。仍在使用旧版宿主的用户请先保留插件 0.5.0。插件沿用原有 ID，仍依赖 `tw-react`，不会自动转换旧配置。

- 在 Wiki 中编辑和预览 Persona 的主提示词树、命名树和设置。未修改的内容继续继承默认值；清空一棵树只会清空该树，不影响其他树。
- 保存时不再将对象键的重排误判为冲突。提示词节点的顺序仍然重要。
- 工作流输入独立保存，空字符串、`false` 和 `0` 不会被默认值覆盖。编辑提示词不会改变宿主授予的工具权限。保存前若工作流或提示词已变更，请重新打开编辑器核对。
- **工作流作者需要更新声明：** 为 `$:/tags/AI/Workflow` 条目设置 `ai-workflow: mjs@1`，移除 `loop-id`。MJS 的 `capabilities.promptTemplate` 用 `persona` 代替 `profile` 表示主树，命名树使用 `persona:<slot>`。参见[野餐看板示例](examples/board/README.md)，其中汇总工具也已改为等待异步工具列表。

### English

**Before upgrading:** This version requires TidGi Desktop with native Persona support. Keep plugin 0.5.0 until your host is ready. The plugin ID and `tw-react` requirement are unchanged. The plugin does not migrate older configurations.

- Edit and preview the main Persona prompt tree, named trees and settings in the Wiki. Untouched values follow the defaults. Clearing a tree leaves its siblings intact.
- Saving no longer reports a conflict when storage reorders object keys. Prompt node order still matters.
- Workflow inputs are saved separately. Empty strings, `false` and `0` remain explicit overrides. Prompt edits cannot change host tool permissions. If the workflow or prompts change while you edit, reopen the editor to review them before saving.
- **Workflow authors:** Set `ai-workflow: mjs@1` on `$:/tags/AI/Workflow` declarations and remove `loop-id`. In MJS `capabilities.promptTemplate`, replace `profile` with `persona` for the main tree and use `persona:<slot>` for named trees. The [picnic board example](examples/board/README.md) also shows how to await the child tool list before calling a tool.
