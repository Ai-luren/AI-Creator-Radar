# 每日机会卡（阶段 2）

每张卡回答一个问题：这个新模型，能让 Renoise 做出哪个可以卖的功能？

- 脚本：`scripts/build_opportunities.py`。在 Actions 的 `update-site.yml` 里，排在语义摘要之后运行，`continue-on-error`，超时 2 分钟，失败不影响采集。输出 `site/data/opportunities.json`（schema `opportunities/v1`，最多 30 张卡）。
- 输入（都是已有数据，不新增抓取）：
  - `model-releases-30d.json` 最近 7 天的已核实发布（`items`）、已核实阶段（`verifiedStages`），以及 `pending` 中按 `single_source_reading` 规则放行的「官方单源·待复核」条目；
  - `platformIntegrations` 与 `app-updates.json` 事件：看 Renoise 是否已接入、竞品是否已接入或已上线同类功能；
  - `config/feature-studios.json`：先按模型族匹配功能，匹配不到时按模型类别匹配；`config/focus-topics.json` 用于判断主题是否命中。
- 能力钩子（`capability_hooks`）：从发布摘要里抓模型最突出、可以卖的能力，并决定排第一的功能和点子：
  - 单次时长 ≥40 秒 → 一键出 N 秒 / 一分钟视频；
  - 原生音频 → 有声短片一次成片；时间戳 / 多镜头 → 剧本直接变分镜成片；
  - 动漫 → Anime 工作室；延长 / 编辑 → 剪辑台续拍；口型 → 数字人口播；3D / 世界模型 → 虚拟片场；
  - 测试、预览、部分开放的能力带「测试中」；
  - `feature-studios.json` 的 `modelHints` 记录人工判断，比如 Kling 4.5 Preview 是 Higgsfield Arena 动画榜第一，提示会附证据链接；
  - 没有命中任何能力时，按类别兜底：音乐 → 配乐/MV，语音 → 配音口播，图片 → 设定图，LLM → 剧本分镜。
- Anime 工作室带 `presets`：类型、11 种画风（对应 Renoise 已有的画风 skill）、可调参数、做法步骤。对标 Higgsfield Anime Studio（3–45 秒 1080p，31 种画风）。
- 每张卡包含：模型、日期、核验状态、官方链接、最多 3 个候选功能（含走画布 / 剪辑台 / MCP）、一句话点子、三个分数和信号链接。
- 三个分数（各 0–3 分）：
  - 相关度：模型类别权重，加上主题命中；
  - 上手：Renoise 已接入此版本 3 分，已接入同系列 2 分，未接入 0 分；
  - 竞品：竞品已接入或已上线 3 分，只有同类功能对标 1 分。
  - 排序：先按最近 3 天，再按总分，再按日期。
- Gemini（可选）：沿用 `RADAR_SUMMARY_*` 配置。每次运行最多改写 6 张卡的一句话点子，每天最多尝试 3 次，已采纳的点子会复用。输出要通过校验，否则保留规则生成的点子：
  - 只能选卡片自带的候选功能；
  - 中文，15–80 字；
  - 不能出现原文没有的数字；
  - 不能带链接，不能有注入语句。
  - Gemini 不改事实、分数和链接。
- 展示：阶段 3 的 `site/opportunities.html`（独立预算 ≤120 KiB）。
