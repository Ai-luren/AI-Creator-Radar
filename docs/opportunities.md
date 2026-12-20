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
- 展示：阶段 3 的 `site/opportunities.html`（独立预算 ≤120 KiB）。
