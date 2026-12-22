# 每日机会卡（阶段 2）

每张卡先摆事实和信号：上了什么新模型、亮点是什么（附证据）、哪些竞品已经接入、Renoise 是否已接入。然后附一句「可考虑」的功能建议，做什么由用户自己定。

- 脚本：`scripts/build_opportunities.py`。在 Actions 的 `update-site.yml` 里，排在语义摘要之后运行，`continue-on-error`，超时 2 分钟，失败不影响采集。输出 `site/data/opportunities.json`（schema `opportunities/v1`，最多 30 张卡）。
- 输入（都是已有数据，不新增抓取）：
  - `model-releases-30d.json` 最近 7 天的已核实发布（`items`）、已核实阶段（`verifiedStages`），以及 `pending` 中按 `single_source_reading` 规则放行的「官方单源·待复核」条目；
  - `platformIntegrations` 与 `app-updates.json` 事件：看 Renoise 是否已接入、竞品是否已接入或已上线同类功能；
  - `config/feature-studios.json`：先按模型族匹配功能，匹配不到时按模型类别匹配；`config/focus-topics.json` 用于判断主题是否命中。
- 亮点（`capability_hooks`）：只取发布摘要里明确写到的能力，作为事实展示：
  - 单次时长 ≥40 秒、原生音频、可按时间点安排镜头、动漫、延长 / 编辑镜头、口型同步、3D / 世界模型；
  - 测试、预览、部分开放的能力标注「测试中」；
  - `feature-studios.json` 的 `modelHints` 记录有证据的外部信号，比如 Kling 4.5 Preview 是 Higgsfield Arena 动画榜第一，会附证据链接。
  - 亮点用来给相关方向排序，并生成一句「可考虑：…」的建议（比如 60 秒 → 一键出一分钟视频，动漫榜第一 + 45 秒 → 一键出 45 秒有声动漫）。没有亮点时按类别给建议。建议只是参考，做什么由用户定；不写功能预设和做法步骤。
- 每张卡包含：模型、日期、核验状态、官方链接、最多 3 个相关方向（含画布 / 剪辑台 / MCP，仅作参考）、一句话机会说明（亮点 + 已接入的竞品 + Renoise 状态）、一句「可考虑」的建议、三个分数和信号链接。
- 三个分数（各 0–3 分）：
  - 相关度：模型类别权重，加上主题命中；
  - 上手：Renoise 已接入此版本 3 分，已接入同系列 2 分，未接入 0 分；
  - 竞品：竞品已接入或已上线 3 分，只有同类功能对标 1 分。
  - 排序：先按最近 3 天，再按总分，再按日期。
- Gemini（可选）：沿用 `RADAR_SUMMARY_*` 配置，只做一件事：官方摘要不是中文时，压成一句中文「模型能做什么」（`summaryZh`）。每次运行最多 6 条，每天最多尝试 3 次，已采纳的复用。校验规则：中文 10–90 字，不能出现原文没有的数字，不能带链接，不能提 Renoise 或功能建议。不改事实、分数和链接。
- 展示：`site/opportunities.html`（独立预算 ≤120 KiB，「模型上新」底部有入口）。按类别筛选，可按机会分或日期排序；每张卡显示核实标签、亮点、中文摘要、「可考虑」、Renoise 状态与链接、已接入竞品与链接、亮点证据、相关方向和官方来源。兼容旧数据的 `idea` 字段。

## 竞品趋势（2026-12-20 新增）
- 用户提出：TapNow「From Code to Video」、LibTV「代码成片」这类多家竞品同期上线的同类功能，本身就是机会。
- `feature_trends`：在 `app-updates.json` 的事件里，只用竞品官方渠道（`claimType` 以 first-party 开头、链接为 https）。主题按 `config/feature-studios.json` 的 `trends` 匹配（代码成片 / 动效、动漫工作室、短剧 / 漫剧、Agent / MCP）。近 30 天至少 2 家竞品上线才生成卡片；每家取最近一条。
- 卡片内容：几家竞品、最近日期、「可考虑」一句建议、Renoise 是否有同类记录（Renoise 官方插件 / 更新）、每家竞品的上线链接。按「Renoise 尚无」优先，其次按竞品家数和日期排序。
- 第三方报道不计入（例如 LibTV 代码成片的公众号转述），没有官方记录的功能不显示。

## Renoise 差距表（2026-12-22 新增）
- 回答一个问题：别家有的，我们有没有。只用公开信息，因为网站和仓库都是公开的；不放内部计划、Linear 内容和业务数据。
- `scripts/renoise_catalog.py` 每次采集读取 Renoise 官网模型页、功能页和公开插件仓库的模型选用说明，写入 `site/data/renoise-catalog.json`。某页读取失败时保留上次结果，不会把「有」变成「没有」。`firstSeen` 只记录首次读取之后新出现的条目。
- `scripts/build_opportunities.py` 据此写 `site/data/renoise-gap.json`：
  - `models`：近 30 天发布的视频、图片、音频、3D 模型。不含实时对话和转写模型；竞品只算官方记录，每家取最早一条；模型厂商自己不算接入方。
  - `features`：近 30 天至少 2 家竞品在做的同类功能（规则在 `config/feature-studios.json` 的 `trends`）；`renoisePattern` 用来匹配 Renoise 的公开功能页。
- Renoise 状态：`version` 已有这一版；`family` 有同系列、没看到这一版；`page` 有相关功能页，深度是否相当由人判断；`none` 没看到。「没看到」不等于产品里一定没有。
- 只有接入记录或首次读取后新出现的页面才有 Renoise 日期，才计算「晚几天」；插件说明里提到某模型只证明有，不当作上线日期。
- 竞品趋势和差距表读同一份官方记录（`official_records`）：采集事件加人工核对过的观察，后者只收品牌自己网站上的页面，媒体报道不算。
- 机会卡和竞品趋势使用同一份判断。展示：`site/opportunities.html` 顶部的完整表格，今日速览的「Renoise 差距」。
