# 官方单源（新模型当天上站）

问题：自动核验要求两个不同官方站点、日期一致（`collect_verify_model_releases.reconcile`）。只有厂商自己一篇发布文时，条目一直停在待核验：
- Midjourney V9 12-10 已采到、Nano Banana 3 12-09 已采到，都拖到 12-16；
- GPT-Live-1.2 12-18 已采到 OpenAI 官方原文，「模型上新」却只显示聚合站的「未核实」线索。

做法（2026-12-20 用户确认：厂商官方发布即算核实）：
- `scripts/single_source_reading.py` 从待核验里挑出：
  - 官方来源，https 链接，有发布方日期（不能只有发现日期）；
  - `release` 标题要有明确发布措辞（Introducing / Announcing / Meet / 发布 / 推出 / 上线 / 开源 / 版本号开头 / is now available）；
  - `model-card` 只接受纯型号名（含数字、无英文虚词）。
- `build_model_release_digest.py` 把这些条目写进 `items`：`evidenceType: official-single-source`，`verificationMethod: automatic-single-official`，同时从 `pending` 移除。下面三种情况跳过：
  - 同一模型族同一天已有核实条目；
  - `models.json` 已有同名版本（以目录日期为准）；
  - 已有核实过的服务阶段（避免把服务上线当成首发）。
- 「模型上新」卡片显示「官方单源」标签，`access` 写明「第二个独立官方来源尚未出现」。
- 不写入 `models.json`，聚合站标题单独出现永远不算核实。
- `validate_model_links.py` 对单源条目单独校验：模型族必须存在，版本号不能和目录里已有的版本重名，`verificationMethod` 必须是 `automatic-single-official`。
- 不放行的例子：「MiniMax M4 上线后，超 60 家企业接入」（报道性标题）、Forge V2.0 技术文、「GLM-5.4 Is Live in AutoClaw」（伙伴上架），以及没有发布方日期的条目。
