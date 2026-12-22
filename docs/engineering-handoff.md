# 工程接手地图

面向第一次接手本仓库的工程师。不需要阅读历史聊天、PR 或阶段性整改报告。本文描述现行实现，不是目标架构；详细事实规则以对应数据契约和测试为准。

## 15 分钟建立全局认知

目标：帮助 AI 创作产品设计师发现可信的模型发布、竞品能力、创作热点和可复用技术，减少用户人工筛查。不是通用资讯站，也不是人工待审队列。

技术栈：Python 标准库采集和构建，原生 HTML/CSS/JavaScript（样式位于 site/radar.css），Git 中持久化 JSON，GitHub Actions 验证和 GitHub Pages 发布。Cloudflare 只补充调度；本机社媒快照是独立输入。无常驻业务后端；本地服务额外提供只读查询代理，线上静态页面不依赖它。

从仓库根目录执行：

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory site
# 或本地增强版（可访问只读查询代理）
python3 scripts/serve_local.py --port 8080 --no-open
```

二选一，访问 http://127.0.0.1:8080/。Python 3.10+；完整验证以 CI 的 Python 3.12、Node 22、actionlint 1.7.7 为准。浏览器测试见 [运行手册](automation-runbook.md)。

## 从入口向下读，而非从文件列表开始

| 问题 | 第一入口 | 下一级 |
| --- | --- | --- |
| 页面和导航如何工作 | `site/radar-core.js` 的 state、路由、dataFiles、viewData、currentDataKeys；`site/radar-ui.js` 的通用展示组件；`site/radar-shell.js` 的 render、事件与导航，`site/radar-search.js` 的全局搜索，`site/radar-start.js` 的唯一启动入口（index.html 仅页面骨架及资源顺序）；近期上新 `site/radar-releases.js`、模型库 `site/radar-models.js`、能力榜单 `site/radar-rankings.js` | 概览与简报 `site/radar-overview.js`、创作资源 `site/radar-resources.js`、社媒 `site/radar-social.js`；情报入口 `site/creator-intel.js`，竞品与功能矩阵 `site/creator-competitors.js`，创作案例 `site/creator-creative.js`，创新 `site/creator-innovation.js`，历史 `site/creator-history.js`，共享阅读 `site/creator-reading.js` |
| 采集何时运行 | `.github/workflows/update-site.yml` | `scripts/plan_refresh.py`（到期判断）、`scripts/run_collection_batch.py`（顺序/事务/时间预算） |
| 模型发布怎样成为事实 | `scripts/model_observation_normalization.py`（候选标准化）→ `scripts/model_release_evidence.py`（证据准入）→ `scripts/collect_verify_model_releases.py`（核验编排及受控持久化） | [模型数据契约](model-data-contract.md)、`scripts/build_model_release_digest.py` |
| 竞品更新怎样进入页面 | `config/app-update-sources.json` |  `scripts/collect_app_updates.py`（编排）/ `scripts/product_update_parsers.py`（纯解析）→ `app-updates.json` → `creator-competitors.js` |
| 数据怎样持久化并上线 | `.github/workflows/update-site.yml` | `validate_snapshot.py`、`persist_data.sh`、`deploy-pages.yml` |
| 如何定位失败 | Actions 对应运行、`site/data/collection-health.json`、`scheduler-health.json` | [运行手册](automation-runbook.md) |

## 当前执行链路（不是理想化单向流水线）

1. Actions 触发；plan_refresh 根据持久化时间与退避决定到期组。AIHOT 精选、AIPick 和两份日报独立采集。
2. models 事务先执行 collect_models → collect_verify_model_releases → build_model_release_digest → collect_chronicle_updates → collect_release_recall。官方采集保留候选信息，不直接把自动发现写成权威发布；核验器才有受控目录写入权。
3. RECOVERY 事务执行 collect_cross_platform → collect_source_search → collect_resolve_model_leads → collect_model_intake → build_model_release_digest → collect_chronicle_updates → collect_release_recall。source_search 读取已有对账和产品状态，存在跨轮次反馈。若 models 未到期但 AIHOT 精选或任一日报成功，工作流可单独运行 recovery 组；当前条件不含 AIPick 单独成功。
4. models/recovery 的后续独立事务依次处理 app_updates、product_state、independent_audit、event_claims、event_reconciliation。历史维护事务另含 historical_evidence 和 event_reconciliation。事务失败恢复数据目录及排名基线，回滚失败阻断持久化；保留有效旧快照。
5. resources 和 maintenance 是独立组。前者更新创作资源和榜单，后者检查链接、发现创作机会和处理历史证据。
6. 事务之后，工作流执行跨模块模型引用链接、简报健康记录、app_updates --coverage-only、可选语义摘要、最终发布摘要一致性修复。注意：这几步并不都在 run_collection_batch 的事务内。
7. 通过载荷预算、快照验证后，生成系统审计和调度心跳，持久化数据。独立 Pages 发布工作流发布经过验证的精确 artifact；在线 deploy-revision.json 用于确认发布版本。无数据变化时也检查是否存在未发布的提交。

因此，不能因为 build_model_release_digest、collect_chronicle_updates、collect_release_recall 在不同事务中重复出现，就认定它们是可删除冗余：先验证每个阶段的输入变化与最终发布语义。

## 数据所有权索引

下列名称均位于 `site/data/`（除特别注明）。类别是维护视角，不要求迁移路径。主写入方负责业务内容；跨模块引用和后置摘要可修改自己负责的字段，不能覆盖事实。人工维护或历史保留项不代表存在自动生产者。

| 数据文件 | 类别 | 主写入方 / 维护职责 |
| --- | --- | --- |
| `models.json` | 权威 | 人工核验维护、collect_verify_model_releases 受控写入 |
| `model-updates.json` | 观察 | collect_models；link_model_records 补精确引用 |
| `model-monitor-state.json` | 运行 | collect_models，条件请求缓存 |
| `model-monitor-status.json` | 运行 | collect_models，成功/失败/覆盖 |
| `model-releases-30d.json` | 派生 | build_model_release_digest；preflight 可确定性修复 |
| `model-release-verification-status.json` | 运行 | collect_verify_model_releases |
| `release-recall-status.json` | 审计 | collect_release_recall |
| `cross-platform-discovery.json` | 观察 | collect_cross_platform |
| `source-search.json` | 观察/运行 | collect_source_search |
| `lead-resolution.json` | 观察 | collect_resolve_model_leads |
| `model-intake.json` | 待核验 | collect_model_intake |
| `event-claims.json` | 证据 | collect_event_claims |
| `event-reconciliation.json` | 证据/待核验 | collect_event_reconciliation |
| `product-state.json` | 观察 | collect_product_state，公开目录差分不是发布证据 |
| `independent-coverage.json` | 审计 | collect_independent_audit |
| `historical-evidence.json` | 证据/待核验 | collect_historical_evidence |
| `topics.json` | 历史事实/派生 | 人工维护历史及 collect_chronicle_updates；link_model_records 补引用 |
| `chronicle-updates-status.json` | 运行 | collect_chronicle_updates |
| `app-updates.json` | 观察/派生/运行 | collect_app_updates（事件、信源、覆盖）；collect_semantic_summaries（摘要、分析、热点、待摘要证据） |
| `aihot-items.json` | 原始精选 | collect_aihot；link_model_records 补引用 |
| `aihot-daily.json` | 原始简报 | collect_briefings aihot；link_model_records 补引用 |
| `juya-daily.json` | 原始简报 | collect_briefings juya；link_model_records 补引用 |
| `juya-week.json` | 原始简报 | collect_briefings juya；近 7 期，缺的日期从官方刊页补 |
| `aipick-data.json` | 原始精选 | collect_aipick |
| `feed-items.json` | 观察 | collect_resources；link_model_records 补引用 |
| `awesome-repos.json` | 观察/研究 | collect_resources |
| `resource-sources.json` | 派生 | collect_resources，源配置在 config/resource-sources.json |
| `resource-status.json` | 运行 | collect_resources |
| `model-capabilities.json` | 研究资料 | 维护者依据官方规格核实 |
| `model-practice.json` | 研究资料 | 维护者 |
| `tutorials.json` | 研究资料 | 维护者 |
| `creator-prompts.json` | 创作资料 | 维护者 |
| `model-resource-status.json` | 运行 | check_model_resources |
| `reference-rankings.json` | 原榜快照 | collect_rankings |
| `maomu-rankings.json` | 原榜快照 | collect_maomu_rankings |
| `leaderboard-reference-snapshots.json` | 参考输入 | 维护者核实原始榜单快照 |
| `unified-rankings.json` | 派生 | build_unified_rankings；ranking_identity 由 link_model_records 调用补引用 |
| `rankings.json` | 保留资料 | 旧榜单资料；不作为当前主榜直接输入 |
| `ranking-sources.json` | 保留资料 | 榜单来源说明 |
| `creator-contests.json` | 创作资料 | 维护者核验比赛和计划 |
| `creator-link-status.json` | 运行 | check_creator_links |
| `creator-opportunity-discovery.json` | 观察 | collect_creator_opportunities |
| `social-accounts.json` | 官方账号快照 | 本机/授权维护者；link_model_records 补引用 |
| `social-platforms.json` | 工具目录 | 维护者；link_model_records 补引用（名称是历史遗留） |
| `collection-health.json` | 运行 | collection_health |
| `scheduler-health.json` | 运行 | scheduler_manifest |
| `system-audit.json` | 审计 | audit_radar_system --write |
| `news-today.json` | 历史保留 | 不参与现行简报/全局检索，删除前核查外部引用 |

线上生成的 deploy-revision.json 不属于提交快照。历史排名试算可能另写 config/unified-ranking-baseline.json，属于事务回滚范围。人工维护项的更细历史写入来源不在本次索引证明范围，修改前以调用者和 Git 历史为准。

## 页面数据与修改定位

当前稳定路由 ID 与可见名称并非一一同名；不要直接重命名 URL。

| 路由 ID | 主职责 |
| --- | --- |
| overview | 首页，默认仅请求 release、monitor、selected、aihot、juya 五个快照 |
| today | 近期上新；apps 模式额外读取产品更新 |
| models | 模型库、模型详情、规格及相关榜单 |
| rankings | 能力榜单 |
| feeds | 行业简报、竞品、厂商、热点、创作案例、创新研究、矩阵等子页 |
| topics | 厂商发展史及产品更新 |
| social | 官方社媒 |
| platforms | 创作工具；opensource 模式加载开源数据 |
| opportunities | 创作机会 |
| practice | 案例与教程 |

具体延迟加载依赖看 currentDataKeys；全局搜索与模型详情可额外加载数据。旧 evaluations 路由兼容映射到 today。当前独立开源创新侧栏尚不是此基线的事实，不在本文虚构新路由。

## 术语与不可破坏的边界

- 观察 / candidate / lead：发现了可能相关的信息；不是已经核验的发布事实。intake 保存未确认型号；resolution 关联具体候选和来源。
- claim：来源声称的事件；evidence：可复查的证据；reconciliation：对账与待核验任务；recall：固定样本覆盖评估，不是产品召回。
- 正式发布、官方公告、产品可见性、首次观察时间和服务阶段不可互相代替；版本必须用 family + version ID，不能猜日期。
- 近期产品情报优先 AIHOT/AIPick 精选及原始链接，必要时官方补证，广域搜索最后。403/429 有限重试；保留旧快照及真实时间。
- 摘要与产品分析只解释已获得证据，不是发布证明。人工审核摘要唯一维护源为 config/reviewed-product-summaries.json；后端直接读 JSON，浏览器同步加载由 scripts/build_reviewed_product_summaries.py 生成的 site/reviewed-product-summaries.js。修改 JSON 后重新生成，preflight 检查两者一致；不得手工改生成文件。
- 榜单原始名次、来源和评测任务不因派生计算改变；历史试算仍在生成器内，不要将其当现行主榜。
- 线上读者不承担人工核验，待审记录不能为了填满页面变成已确认。
- archive 不是运行输入；禁止删除未经证明无用的历史或用户数据。

## 三个典型维护任务

**新增模型信源：** 看 config/model-sources.json、collect_models.py 的解析器和 source 覆盖语义。先执行 `python3 scripts/collect_models.py --dry-run --report /tmp/radar-model-probe.json`；单源诊断必须带 --dry-run。核查日期、候选类型、来源以及未改变权威目录。相关测试：test_model_collector.py、test_source_reliability.py、test_auto_release_verification.py。

**新增竞品或更新解析器：** 看 config/app-update-sources.json；复用已有类型优先。运行 `python3 scripts/collect_app_updates.py --dry-run --report /tmp/radar-product-probe.json`，检查来源、证据类型、旧快照保留。相关测试：test_app_updates.py、test_semantic_summaries.py、test_intelligence_loop.py。页面读取入口为 appUpdates，不新建平行事实源。

**修改页面：** 从 viewData/currentDataKeys 找数据，从 render 找路由，再读对应页面函数。保持旧 URL、稳定 ID、延迟加载及证据门禁。运行 Node 测试与真实 Chromium/WebKit 验证。不要为了拆文件先迁移框架。

## 提交和故障定位

- 本地 `python3 scripts/preflight.py`；API 写入走隔离 PR，完整验证和 Chromium/WebKit 均通过才合并。
- 信源失败先区分请求失败、零匹配、正常退避、过期数据；不要重写时间制造新鲜度。
- 数据没上线先查采集事务、快照验证、持久化、Pages artifact、在线 revision，不能只看 PR 状态。
- 详细规则按需查 [模型数据契约](model-data-contract.md)、[竞品采集指南](first-party-app-updates.md)、[运行手册](automation-runbook.md)、[设计系统](../DESIGN.md)、[维护文档索引](README.md)。

## 下一次简化的边界

纯解析已移入 product_update_parsers，模型接入追踪移入 product_model_watch，信源覆盖与补证规则移入 product_source_coverage；事件构造与历史状态合并移入 product_observation_state；collect_app_updates 保留网络访问、退避、采集编排及快照写入，保持 CLI、配置、JSON 输出和所有门禁不变；再处理前端全局依赖。以固定输入和时间下的旧新输出等价、测试通过以及故障定位更直接为验收依据。不把抽象层数量、文件减少或重命名当成成果。模型核验和调度重构另开变更，不与竞品解析器拆分混做。

### 前端接手验收

页面脚本按 index.html 声明的顺序加载，radar-start.js 最后执行。全局搜索读取既有视图及快照，不创建平行事实源。浏览器依赖仍使用兼容 classic script 全局接口；这是有意保留的迁移边界，不声称已完成 ES Module 化。测试覆盖十个公开路由、单次启动、按需加载和请求去重，正式发布仍要求 validate、Chromium、WebKit 全通过。

### 模型事实链路职责

发现：collect_models 负责编排信源访问、硬超时和观测快照；model_source_parsers 负责 HTML、RSS、JSON-LD、Markdown 纯解析；model_source_policy 负责条件缓存准入、403/429 退避和 Retry-After 规则；标准化：model_observation_normalization 保持候选身份、URL、日期及合并规则；核验：model_release_evidence 提供双源证据准入和历史证明验证，collect_verify_model_releases 负责对账及权威目录受控写入；存储：沿用 models.json 和证据账本；发布：build_model_release_digest、collect_chronicle_updates 仅投影。现阶段保持 CLI、导入兼容、现有事务顺序和回滚；不新建平行事实库。

条件 RSS 缓存版本由采集器、纯解析器、标准化及请求策略四个文件共同计算；任何依赖变更均使旧解析结果失效。实际请求、文章探测、备用地址及隔离子进程暂保留在 collect_models，原超时与回滚门禁不变。

### 跨周期证据与事件对账边界

`model_release_ledger.py` 负责当前候选证据分组、存量证明指纹检查、跨周期复用与冲突隔离，仅返回核验输入，不修改权威目录。`collect_verify_model_releases.py` 仍是自动双源确认及受控写入入口。`event_reconciliation_evidence.py` 负责影子证据投影、历史证据与日期冲突；`collect_event_reconciliation.py` 负责待核验任务状态、来源查询关联和运行快照。两套账本语义不同：影子证据不能直接作为自动确认授权。model intake 直接依赖证据名称规则，不再依赖核验器入口。原有 schema、稳定 ID、时间戳及任务保留策略不变。

### 快照 IO 与生产事务

公共 JSON 读取、原子替换集中在 `scripts/snapshot_io.py`；旧 `collect_models` 导出兼容保留。核验、候选暂存、事件对账、召回与系统审计直接使用快照 IO，不再为了读写文件导入完整采集器。`run_collection_batch.py` 保留现有独立事务、时间预算、数据目录备份、回滚与发布阻断。models 和 recovery 均运行派生快照构建是有意的事务边界：第二事务失败时第一事务已验证结果仍可保留；未验证等价前不直接去掉重复构建。其他采集模块的专用 IO 尚未统一，不扩大迁移范围。

### 可选 Gemini 产品分析恢复

产品分析仍只使用已核实的近期能力说明，不改变事实库。每日正常最多一次、最多6条；只有网络超时、网络/IO 或 HTTP 5xx 且零接受结果，才允许至少4小时后的第二次调用，恢复批次最多2条。限流、认证、权限、模型配置、无效内容、旧版无可验证尝试时间的失败不触发恢复。每日最多两次产品分析，不增加调度，保持原45秒单请求超时和摘要步骤2分钟门禁。成功分析仍由既有输入绑定、能力验证和缓存规则约束。此为有限恢复机制，不保证上游可达或永久免费额度。

### 首页研究任务真实样本回归

首页仍仅读取五个轻量快照，优先展示一项实验，其他近期官方记录折叠但可独立展开任务单。根据实际 2026-11-30 研究快照扩充图像4K输出选项及音视频联合生成/局部编辑两类显式能力匹配；不将超分或普通视频4K替代图像分辨率验证。Gemini 产品分析负向控制同步覆盖实际措辞与联合生成任务。规则任务标注非AI、待实测，不推断内部已实现、不伪造测试数据，不新增API请求或数据文件。回归固定真实四条官方能力描述，避免只在人工简化句子上通过。

### AIHOT 正常空刊与解析故障分离

2026-11-30 官方日报明确为无重大事件的完整刊期，旧采集器将 0 条内容视作故障，生产连续失败 17 次。仅在日报文章存在真实刊期、明确空刊标题、正文确认、完刊标记且无子条目时接受空刊，保存真实 `items: []` 与 `editionStatus: publisher-confirmed-empty`，不填充虚假新闻。首页最新刊期识别和日报空状态同步支持该标记。既有单条完整刊期验证、旧刊回退防护、正常网络退避保持不变。测试使用依据官方 11月30日公开页面构造的最小结构样本，而非声称已取得完整 HTML。实际生产是否恢复需部署后核验。

### Seed Audio 1.5 漏报专项

2026-11-30 20:30（北京时间）官方首页采集到项目卡与中文正式发布文章，但缺少版本正则、规范名称带空格不符合 watch 白名单，且接入追踪仅接受核实版本。增加 Seed Audio 名称/版本识别，并允许该已知厂商、精确型号、有日期的官方正式发布文章待核验线索启动原有定向查询。待核验 watch 使用独立临时身份，不进入正式发布/模型版本库；核实版本优先去重。近期上新单独突出该类官方线索，正式统计不改变。B站账号已登记但快照 11月28日且仅4条帖子，未核实 Seed Audio 1.5 原帖；不以导航入口或第三方报道冒充官方帖子。尚需真实采集验证与厂商接入证据核查。

### 直采官方文章进入版本候选队列

Seed Audio 1.5 已有官方文章明确日期但直接采集未进入 model-intake，原入口只接收跨平台 resolver 输出。复用已配置官方信源、文章域名、逐条观测时间及精确数值型号规则，把直接采集的明确发布文章纳入现有候选队列。候选日期不等于正式发布日期，不改变双官方源确认门槛。自动双官方源已核验版本同样可开启既有接入追踪，查询预算不变。未增加采集请求、数据文件或调度。

### 定向接入查询摘要召回

真实 2026-11-30 AIHOT/AIPick 选中条目标题没有即梦，摘要明确描述 Seed Audio 1.5 已上线即梦。定向查询在保留标题命中规则基础上，允许同句精确型号及显式已接入措辞形成品牌线索计数；拒绝未来、否定和不同型号等负向样本。只保存计数，不复制摘要或原文，不视为正式接入证据。仅模型 watch 分类器版本升至3，按已有冷却正常重读，不增加查询预算。

### 版本候选、接入专项与最新快照闭环

真实 2026-11-30 16:32 UTC AIPick 已有 LibTV Seed Audio 1.5 抖音原文，专项查询仍在冷却且候选版本不出现在已核实模型的响应追踪区。将已核验直采文章候选（同一 proof ID、URL、版本身份、文章日期）推广到既有专项查询白名单，不放宽正式版本核验。最终覆盖重建直接从已读取的近12小时选中快照补充近7天活跃模型线索，去重、独立记录提供方及报道日期；不改变查询次数、成功时间、官方接入日期或正式统计。待核验模型响应可单独展示，标记官方公告待核验。回归使用实际 LibTV 原文链接和多模型候选负向控制。
