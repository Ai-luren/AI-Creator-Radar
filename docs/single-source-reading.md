# 官方单源核实（新模型当天上站）

问题：GPT-Live-1.2 在 12-18 就采到了 OpenAI 官方原文，「模型上新」却只显示聚合站的「最新线索 · 未经官方核实」。Midjourney V9、Nano Banana 3 也是采到后要等一周。原因有两条：
1. 自动核验（`collect_verify_model_releases.reconcile`）要求两个不同官方站点、日期一致；
2. 标题规则只认「X officially released / 正式发布 X」，不认厂商常用的「Introducing X」。

做法（2026-12-20 用户确认：厂商官方发布就算核实，前台不再出现「未核实」线索）：
- `model_release_evidence.launch_name`：在 `release_name` 的基础上，自动核验路径额外认「Introducing / Announcing / Meet / Say hello to <带版本号的模型名>」，可以带「with … / and …」或冒号后缀。事件分类仍然用 `release_name`，「Introducing」在那里还是算「宣布」。
- 摘要里出现阶段词仍要复核；唯一的例外是：发布句式标题的摘要里只出现「API」（例如「上线 ChatGPT 和 API」）。
- `reconcile`：
  - 只有一篇有效官方原文时也确认，记为 `verificationMethod: automatic-single-official`、`evidenceType: official-release`，状态「官方发布 · 自动单源核验」，由 Actions 写入 `models.json`；
  - 之后出现第二个独立官方来源、日期一致时，自动升级为 `automatic-dual-official`。
- 新版本名在已有规则（NEW_NAMES）之外，还接受这样的名字：以模型族英文名开头、带数字、最多 4 个词、不含介词和中文。所以「Lyria 4 in Google Flow Music」这类伙伴上架标题不会被确认。
- 预览 / 测试 / 灰度等阶段词、日期冲突、和目录里已有版本撞名、已有阶段记录，都照旧留在待核验。
- 前端：「模型上新」删除「最新线索 · 未经官方核实」区块；单源确认的条目显示「官方单源」标签。
- 用当前数据空跑：新确认 GPT-Live-1.2（OpenAI，12-18）一条，其余维持原状。

`single_source_reading.py`（#300）没有页面使用，已移到 `archive/retired-evidence-ledger/`。
