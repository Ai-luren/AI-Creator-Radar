# 主题标签层（focus topics）

用途：给模型和竞品事件打上「和用户正在做的工作有关」的标签，供每日机会卡排序和竞品拆解分组使用。标签只说明相关，不说明能力已核实。

- 配置：`config/focus-topics.json`
  - `topics`：subtitle（字幕）、ai-edit（AI 剪辑流程）、timeline-canvas（时间线/画布）、packaging（包装与特效）、skill（Skill/插件）、multiview（多视图/角色一致）、style（画风）。
  - `sourceSurfaces`：把现有信源标成 `skill-market`（skill 市场）、`editor`（剪辑器）、`tool-page`（工具页）。skill 市场的事件默认带 `skill` 标签，剪辑器的事件默认带 `ai-edit` 标签。
- 代码：`scripts/focus_topics.py`（纯函数，只用标准库）。`tag_event(event, config)` 返回 `{"focusTopics": [...], "sourceSurface": ...}`，不修改事件，也不写入数据文件。
- 关键词规则：英文关键词按整词匹配（`style` 不会匹配到 `restyle`）；中文关键词按子串匹配。宽泛的英文词（例如单独的 `agent`）不收，避免噪声。
- 改标签：只改配置。测试 `tests/test_focus_topics.py` 会检查 `sourceSurfaces` 引用的信源存在、没有停用，标签 ID 唯一。
