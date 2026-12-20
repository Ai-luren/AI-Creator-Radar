# 官方单源·待复核（新模型当天可读）

问题：自动核验要求两个不同官方站点、日期一致（`collect_verify_model_releases.reconcile`）。只有厂商自己一篇发布文时，条目会停在 `pending`。Midjourney V9（12-10 已采到）、Nano Banana 3（12-09 已采到）就是这样，一直等到 12-16 才上站。

做法（2026-12-20 用户确认）：
- `scripts/single_source_reading.py` 从 `model-releases-30d.json` 的 `pending` 里挑出可以当天阅读的条目：
  - 官方来源，https 链接，有发布方日期（不能只有发现日期）；
  - `release` 标题要有明确发布措辞（Introducing / Announcing / Meet / 发布 / 推出 / 上线 / 开源 / 版本号开头 / is now available）；
  - `model-card` 标题只接受纯型号名（含数字、无英文虚词）。
- 输出的行仍是 `verificationStatus: pending`，加 `readingLabel: 官方单源·待复核`。不计入正式发布数，不写历史，不改 `models.json`。第二个官方源出现、自动核验通过后，正式条目会取代它。
- 不放行的例子：「MiniMax M4 上线后，超 60 家企业接入」（报道性标题）、「Forge V2.0: … Behind MiniMax M4」（技术文）、「GLM-5.4 Is Live in AutoClaw」（伙伴上架），以及没有发布方日期的条目。
- 展示位置：雷达页和创作者页的体积预算都已用满，所以先由阶段 2 的机会卡和阶段 3 的 `opportunities.html` 读取展示，不挤占现有页面。
- 规则写在 AGENTS.md「Legacy pending routes…」之后的例外条款里。
