# 自动更新与发布说明

## 独立工作流

- **Publish validated GitHub Pages**（`deploy-pages.yml`）：main 的网页/测试/发布配置变更直接验证已提交快照并发布。不访问外部采集来源。定时采集成功提交新数据后显式调用同一个发布流程；GITHUB_TOKEN 的 push 不会自动触发另一个 push 工作流。
- **Refresh radar data**（`update-site.yml`）：定时、手动及采集代码/配置变更时检查到期组。普通 UI 和文档修改不启动全网采集。独立串行；采集期间 main 变更时不覆盖新数据，下一次触发补采。
- PR 的静态、Chromium、WebKit 验证独立运行，取消已被新提交替代的验证；一批修改合成一次提交后开 PR。只有明确浏览器崩溃或断开才允许一次新上下文重试，断言、运行时异常和普通超时仍是失败。

## 调度与新鲜度目标（北京时间）

GitHub cron 尽力而为，不承诺准点；每个定时触发按快照时间检查各组，漏跑可由下一次触发补采。修改采集配置也检查超期组，并强制实际执行模型事务（即使快照仍新鲜），普通 UI/文档变更不触发采集。手动范围保持兼容。

| 组 | 目标 |
| --- | --- |
| 模型、AIHOT 精选 | 约 30 分钟 |
| 两份日报 | 北京时间 08:05/08:15、10:05/10:15 优先，按刊期独立补采 |
| 榜单及资源 | 约 6 小时 |
| 维护 | 约 24 小时 |

GitHub 主调度为每小时 05、35 分，另有北京时间 08:15/25、10:15/25 日报检查；Cloudflare 独立每小时 02、17、32、47 分检查到期状态。资源和维护按真实快照年龄决定，不另设固定采集时刻。快照缺失、无效、未来时间触发补采。社媒粉丝仍由本机任务每天 21:00 尝试更新；不伪造数据或快照时间。

## 手动操作

Actions → Publish validated GitHub Pages → Run workflow → main：仅重新验证和发布。
Actions → Refresh radar data → Run workflow → main：`due`（仅到期且可重试组）、`all`、`models`、`resources`、`maintenance`；旧 `deploy-only` 范围转调独立发布流程。

## 故障和通知

- 已提交的有效快照始终可用于独立网页发布。真实代码、数据结构、共享引用、发布权限错误仍阻止相关流程，不能以忽略测试制造成功。
- AIHOT 精选有限重试；两份日报独立、原子写入。失败保留旧快照和日期，记录 warning；`site/data/collection-health.json` 记录三条简报来源的尝试、最后成功及连续失败次数，第三次连续失败在 Actions 摘要和日志中记录一次持续故障 warning，不将可降级信源异常伪装成整个工作流失败，也不触发失败邮件；后续同一事件不重复升级告警，成功恢复后重新计数。跳过不计失败。其他采集器的内部信源警告仍见相应状态文件；未知脚本异常不隐藏。
- 官方信源 403、超时、零匹配应独立记录；零匹配不代表网络失败。模型发现不自动认定新版本首发。链接可达不代表报名开放，粉丝快照不代表独立受众。
- 数据先验证再提交；禁止 force push。并发 main 更新时放弃本轮过时结果，后续补采；权限等非并发推送失败必须报告。
- 发布包以运行 ID 与重试序号命名，上传后有限轮询 Actions API，确认唯一同名包、未过期且 ID 与本次上传一致，再交给 Pages；旧尝试的同名默认包不参与新发布。调用方只在发布任务增加 Actions 只读权限。元数据持续不可见仍明确失败，不伪造成功。遇到旧版同名包冲突，应启动新的独立发布，不重复重跑旧流程。
- 部署通过 Pages 环境后可读取线上 `deploy-revision.json` 确认实际发布的 commit。只通过 PR 测试不等于已经部署；定时准点和外部来源可用性不可保证。

## 提交门禁

本地推送先运行下面的验证，再完成 Chromium 与 WebKit 检查，最后集中提交。GitHub API 维护则提交隔离 PR，由 GitHub 完整验证确切候选版本，检查通过后才合并。不得将尚未运行或未完成的检查声称为通过，不用连续远端提交调试，不修改真实故障报警策略来掩盖失败。验证不代表定时调度按计划触发；漏跑和数据新鲜度另查。

## 本地验证

```sh
python3 -m unittest discover -s tests -v
node --test tests/test_overview.mjs tests/test_scheduler_worker.mjs tests/test_deploy_verified_pages.cjs
python3 scripts/plan_refresh.py --event schedule --output /tmp/radar-refresh-plan.txt
python3 scripts/collect_models.py --dry-run --report /tmp/radar-source-probe.json
```

浏览器测试使用 CI 同版本 Playwright 1.56.1；在仓库根目录安装隔离依赖并启动静态服务：

```sh
npm install --prefix /tmp/radar-browser --no-save --package-lock=false playwright@1.56.1
/tmp/radar-browser/node_modules/.bin/playwright install chromium webkit
python3 -m http.server 8765 --bind 127.0.0.1 --directory site
```

另一个终端执行：

```sh
RADAR_BROWSER_DEPS=/tmp/radar-browser RADAR_SCREENSHOTS=/tmp/radar-chromium RADAR_BROWSER_ENGINE=chromium node tests/test_browser_visual.mjs
RADAR_BROWSER_DEPS=/tmp/radar-browser RADAR_SCREENSHOTS=/tmp/radar-webkit RADAR_BROWSER_ENGINE=webkit node tests/test_browser_visual.mjs
```

- [独立发布](../.github/workflows/deploy-pages.yml)
- [生产采集](../.github/workflows/update-site.yml)
- [PR 验证](../.github/workflows/validate-radar.yml)
- [浏览器验收](../.github/workflows/browser-visual.yml)
- [社媒采集](social-monitor-data-guide.md)


## 日报刊期优先

AIHOT 08:05、橘鸦 10:05（北京时间）起进入当天刊期判定；额外计划触发 08:15/25、10:15/25 只采集到期日报；常规定时继续补采其他过期组。以当天刊期而非单纯抓取时间决定到期；当天刊期成功即停止重复抓取，尚未出现且距上次成功抓取约十分钟则再次检查。日报优先于慢速资源采集。GitHub cron 可能漏跑，尚不承诺准点，需要实际观测。

## 回归测试时间基准

Node 页面测试默认使用发布清单 windowEnd 对应北京时间当日末尾作为确定性测试时钟，具体时间边界用显式夹具覆盖。增加快照过期 60 天后的合法空状态测试；不修改生产时钟或数据更新时间。此项不代表全部动态数量断言和外部调度问题已解决。

## P0 采集可靠性与独立补偿

- 采集组使用 `scripts/run_collection_batch.py`：模型源、发布清单和发展史作为一项事务；资源、榜单、AIPick、社媒趋势各自独立；维护检查各自独立。超时、子进程失败、JSON 损坏、文件丢失或核心数组结构变化回滚对应事务，其他事务继续。无法恢复的事务错误写入阻断标记，禁止持久化。原有结构、Python、Node 和证据校验仍是强制门禁。
- 批次故障记录在 collection-health.json，连续第三次才生成新的真实持续故障通知，恢复后计数归零；原有可选简报告警规则不变。不把普通无新内容视为失败。
- checkedAt 是尝试时间，lastSuccessfulCheckAt 是最近至少一个模型信源成功读取的时间，lastCompleteCheckAt 是全部请求成功的时间（不代表全网事实完整）。全源失败保留原始更新快照；分组到期检查采用实际成功时间。资源组同时检查 Maomu、统一榜单、AIPick、社媒趋势；维护组检查模型测评。
- `workflow_dispatch` 新增 `scope=due`，按真实快照到期规划，不强行重抓全部。
- 备用调度必须来自 GitHub Cron 之外。已提供 `scripts/refresh_watchdog.py`，在有 GitHub CLI 授权的持续在线机器每 15 分钟运行。检测已有运行、40 分钟冷却期及各组快照，固定同一 main SHA 读取，只有确实到期才调度 `scope=due`。API 异常不发起采集。先执行 `python3 scripts/refresh_watchdog.py --dry-run` 验证，再接入本机 launchd 或独立外部调度器。凭据留在 gh 的安全存储；不得写入仓库。脚本存在不代表已安装或持续在线，必须实际验证。
- 当前状态：Cloudflare 备用调度已经安装并完成首次生产补采；Mac 备用脚本保留但不建议并行启动。持续故障恢复、长期稳定性仍需验证。GitHub 平台的定时触发仍非实时 SLA。

## 生产实跑门禁

采集代码、配置或采集工作流合入 main 后，模型事务不再受快照冷却期阻挡。必须检查生产 Actions 中模型事务实际执行、数据校验、持久化结果和发布结果；绿色但跳过采集的运行不能作为实跑验收。其他采集组仍按原刷新规划；GitHub 定时漏跑仍须独立调度器补偿。

## P1 官方信源与自动核验

模型事务顺序为采集 → 严格双源核验 → 上新派生视图 → 厂商发展史。新增智谱官方模型发布日志及 Meta AI 官方博客；Niji 英文博客作为第三种官方访问入口之一（不保证 GitHub runner 可访问）。GLM 日志为模型可用性发现，不能单独证实正式首发。只有明确官方双站点结构化发布日期与发布标题一致的最近记录才自动入库；不满足条件保留候选，不使用付费 LLM。独立备用调度已通过 Cloudflare 授权部署；本段描述的是采集与证据规则，不表示全量信源已核验。

## 有效采集率（P1）

- 智谱使用原生 Markdown 日期/型号段落（不从正文提及推测版本）；Midjourney 与 Niji 在原入口受限或零匹配时可降级至官方版本说明，候选仅为 model-card，不能自动提升为正式首发。原入口、每次尝试的错误与匹配数量、实际入口、primaryDegraded 均保留。
- model-monitor-status.json 的 effectiveCoverage 分别记录可访问源、当前实际匹配模型家族的源、去重有效端点、当前有匹配的规范家族、近30天有日期候选家族和缺失家族。零匹配不等于网络故障；旧数据保留不计入当次有效覆盖。近30天候选数不等于已核验发布事件召回率，后者需要独立真值样本。
- 仅明确配置 fallbackOnZeroMatch 的信源才在空结果后尝试备用入口，其他保持原行为。不同格式的备用入口可以配置独立解析器；禁止尝试绕过登录或访问控制。

- 当公开版本 HTML 仍无法读取时，尝试官方帮助中心公开文章 JSON API，仅解析文章正文，禁止使用页面 updated_at 作为模型发布日。Qwen 首页零匹配时可使用官方 Qwen3.8 仓库 News；ElevenLabs 开发日志增加原生 Markdown 明确日期及型号标题解析。以上均保留候选性质。日志逐项输出异常入口和匹配数量，便于追查真实失败位置。

## 真实发布事件召回审计（P1）

固定首批八个官方公告样本见 config/release-recall-benchmark.json（独立查阅官方页面，非随机、非全量）。按公告事件而不是型号行计数，严格要求官方文章 URL、规范家族、全部目标型号标题模式、精确日期；本轮命中和仅历史保留分开，目录已确认与自动采集召回分开。冲突、缺日期、身份错误、漏采逐事件追踪；另设三个负样本。样本不反向注入采集数据、不写模型事实。每次模型事务生成 site/data/release-recall-status.json；缺漏报告不会阻止已有健康快照提交。

有限几个官方目录启用最多五篇文章详情复核，限配置的 HTTPS 官方主机；文章明确日期纠正列表误提取的候选日期并保留旧日期。不自动认定首发，article-explicit-date 不属于双源正式核验证据类型。教程、评测不再进入发布候选及新增发展史，既有人工历史节点不删除。Anthropic 增加官方模型公告分类。PR 源诊断可用 collect_release_recall.py --probe /tmp/radar-source-probe.json --dry-run 对照样本。

## 跨平台信源发现（P1）

新增 ElevenLabs、Qwen 官方 RSS；快手公司新闻、Z.ai 官方博客作为额外第一方入口。跨平台发现独立事务读取开源项目生成的 GitHub Raw RSS（Alan Turing Institute、Olshansk）、LLM World、LLM Releases、RSSHub 公共实例，以及 Hugging Face 四个官方组织的公开模型列表；不需要 Token、账号或自建服务器。外部来源单独输出 site/data/cross-platform-discovery.json，记录线索、来源、时间语义、官方原文 URL（严格主机/路径允许列表）、错误及首次/最近发现时间；官方仓库创建时间不等于模型首发时间。辅助源故障不阻止官方模型事务；不将外部 RSS、HF 上传直接写入权威模型库、正式发布或历史。后续可基于线索中的官方原文进一步核验，绝不以外部新闻或生成日期直接晋级。RSSHub 公共实例仅为可选项，失败保留记录。未部署 RSSHub/RSS-Bridge 容器；无需额外付费服务。

## 情报闭环与故障隔离（P1）

结构化辅助数据优先采用开放许可的 LLM World JSON（CC BY 4.0，数据源与许可证随线索保留），只读取事件明确关联的一手链接。辅助源连续失败指数退避，保留上次成功和实际尝试时间。辅助发现、官方原文恢复、派生上新、召回审计组成独立事务；失败不回滚已经成功的官方采集事务。每轮最多核验 12 个允许列表中的官方文章 URL，禁止跨站跳转，严格匹配文章标题、唯一模型家族及明确发布日期；日期冲突、教程、合作案例和未知身份不升级。成功观测保留来源、线索 ID、首次核验日期与最近核验时间，重试失败不伪造成功时间。恢复候选只进入待复核流，不写正式 releaseEvidence，不把外部发布日期、仓库创建日或文章发布日期自动等同首发。样本审计另计直接采集与原文恢复联合命中，避免把缓存当本轮抓取。刷新计划纳入新增快照，缺失快照会触发补跑。本阶段的历史实施未部署外部调度器；目前 Cloudflare 已独立部署，RSSHub 仍只使用可选公共实例。

## 已有简报与官方候选共享补证（P1）

AIHOT 精选、AIHOT 日报、橘鸦早报和现有官方候选索引直接读取仓库快照，不重复下载。仅模型类条目进入线索池；保留原始链接、报道日期/期号日期、实际快照观测时间及来源。只在标题明确包含规范模型名时提供翻译辅助提示，不按相似度猜型号；未经允许列表确认的社媒、仓库、媒体链接保留为未核验线索。将精选采集置于模型事务之前；仅简报更新时也独立运行补证事务。每轮预留最多四个重试位置，避免新线索长期挤占待补查文章。只有原文读取临时失败才保留历史成功观测；成功读取却发现日期/身份冲突时撤回旧候选。弱列表日期通过同一文章 URL、家族、标题与唯一明确文章日期更正派生视图，原始 model-updates.json 及人工已审历史/正式模型证据不改写；结构化来源日期冲突仍须审计。新增补证事务独立健康监测。

## 调度恢复与独立看门狗（P0）

根据 GitHub 官方故障排查，修改停滞的 cron 表达式可重新激活调度；新的每小时 :05/:35 统一到期扫描及 08:15/25、10:15/25 日报重试减少重叠。每次实际采集经完整数据校验后生成 scheduler-health.json（由现有 plan_refresh 计算下一次到期时间），随数据原子提交；心跳不是全部来源成功声明。`ops/cloudflare-watchdog` 已正式部署，15 分钟检查，超期才触发 `scope=due`；仅显式 `DRY_RUN=false` 启用写请求，只读 API 故障不触发，令牌只存 Cloudflare Secret。首次端到端运行已成功，长期稳定性仍需观察。详见[调度器说明](../ops/cloudflare-watchdog/README.md)。

## 日期一致性、历史误报与 Sitemap（P0）

可灵官方文章保留 UTC 原始时间戳，依据已核对的完整博客入口将文章日历日按北京时间显示；该政策不推断首发阶段，也不覆盖人工正式证据。历史原文观测同样参与弱日期纠正，避免 Suno 旧模型与 Seedance 旧文章因无日期或列表错位重复进入近期。旧观测迁移要求唯一官方家族、完全一致的文章 URL 和标准化标题。直接采集召回改用实际本轮入站观察（含来源和日期），不再把缓存 lastSeenAt 当正确日期的新采集。厂商历史只去除完全相同的未审核自动节点，保留人工证据和实质日期冲突。Sitemap 只读取允许列表官方文章 URL；lastmod 仅用于排序、永远不是发布时间；限制子 sitemap、候选数和请求大小，另增加已发现的 ElevenLabs 公开归档 RSS。禁止将基准测试 URL 注入发现链。

## 新身份登记与独立审查

新增 isitsota 发布索引及其公开详情 JSON（CC BY 4.0，保存署名），每两小时最多读取八个相关模型详情，只采纳允许列表内官方链接作为线索。将型号提示用于匹配官方 H1；不引入第三方发布时间或榜单结论。model-intake.json 自动暂存有官方文章日期的未分类型号或新版本，不虚构类别/许可/首发日期。正式入库仍要求两个不同官方文章（排除 www 镜像与相同路径）、原始当次结构化日期和完全明确的发布标题；扩大少数安全数字版本格式。system-audit.json 在生产验证后生成，单独统计结构性错误、证据缺口、实际信源覆盖、样本召回和过期模块，错误阻止新快照；非阻塞缺口不会伪装成全部通过。
## 提交前门禁与派生视图一致性（P0）

- 安装 Python 3.12、Node 22 和 actionlint（例如 macOS `brew install actionlint`；CI 固定 v1.7.7）。执行 `python3 scripts/preflight.py`，检查 Python 语法、JSON、Actions YAML/表达式、独立 Shell 脚本、发布快照一致性、Python/Node 测试、引用/证据/系统审计及刷新计划。浏览器与在线信源探测仍独立执行，不降低验证标准。
- 修改发布源数据或派生逻辑后运行 `python3 scripts/preflight.py --repair-digest`；以已有 windowEnd 重建，不前移采集窗口、不重写内容一致的快照。写入采用同目录原子替换，生成失败时保留原文件。审查所有差异后一次提交。生产采集在最终引用关联后、测试前再次对齐派生视图，真正的数据损坏仍阻断发布。
- 本地执行 `python3 scripts/preflight.py --install-hook` 注册版本化 pre-push hook；若已有自定义 hook 则拒绝覆盖。它验证即将推送的提交快照，不受未提交工作区内容干扰。该 hook 需要每个 clone 安装，GitHub API 写入不经过 hook；仓库管理员还须为 main 配置合适的合并门禁（同时保留已校验的自动数据提交路径）。不要声称未设置的分支保护已生效。
- PR 使用 Python 路径分类替代易损坏的内嵌 grep 正则，统一检测模型采集、核验、派生视图与创作机会变更；网络探测仍按需运行。PR 验证新增 actionlint 和派生视图前置检查；不关闭邮件、不跳过既有测试。

## P0 第二阶段：发布对账与事故重试去重

- Pages 产物现在记录 commit 和 siteTree（已提交 site/ 的 Git 树哈希）；发布前读取公开部署标记，仅内容完全相同时跳过重复上传和部署，明确手动强制发布仍可执行。代码/文档提交导致 commit 改变但 siteTree 不变不再重复部署。旧版合法标记缺少 siteTree 或标记返回 404 时允许补发；网络失败、403、429、无效 JSON 不能被当作过期证据。
- 正式采集没有新提交时也进行发布对账：确认线上 siteTree 落后才触发发布，避免上次发布失败且本轮无新增数据时永远不补发。正常有新数据的发布路径保持；公开标记查询失败不阻塞已验证数据提交，也不报告已同步。GitHub Pages CDN 传播延迟可能导致短时重复尝试，实际部署锁保留。
- 同一个 Actions run ID 的重复失败不增加同一来源连续失败计数；最近 20 个失败 run ID 用于去重，成功恢复重置记录。第三个独立失败仍告警，不抑制真实持续事故。
- 自动发布对账和告警去重已合入；Cloudflare 独立 cron 已部署并成功补采。main 分支保护及本机 hook 仍需相应权限启用。


## P0 独立调度正式验收及故障退避

- 北京时间 2026-11-27 03:03:59 首次 Cloudflare 正式 workflow_dispatch，scope=due，运行 45880790691 的采集、数据持久化和 Pages 发布均成功；03:05:41 心跳确认真实补采。长期稳定性仍需观察。
- 自动到期规划仅对明确记录 degraded 的单一采集组实施有限退避：第一次失败后 15 分钟、第二次及以后 30 分钟。正常或独立其他组不受影响；显式手动范围及采集代码变更时的强制模型实跑不受阻。失败不改写快照日期，缺失或损坏健康记录不抑制补采。
- 心跳保留原始 due（数据是否到期）与 eligible（当前能否重试）以及 retryAfter；下一次调度根据实际可执行组计算，保持既有 30 分钟上界。既有第三次持续故障告警仍保留。
- Mac 备用脚本读取同一提交的健康记录以使用同一退避策略，但不建议与已经启用的 Cloudflare 重复部署。

## 日常维护与故障定位

正常使用无需打开 Cloudflare 或保持 Mac 开机（社媒粉丝本机自动化除外）。GitHub Token 到期前替换运行时 Secret；不能使用构建环境变量。运行失败先比较日志时间与部署版本，再查 Secret、API 返回、采集事务、main 提交和线上 siteTree。不要把历史红色事件误认为新部署失败；不要为清除历史日志而关闭报警。线上心跳不可用不代表所有数据已丢失。保留最近有效快照。

## P1 源站硬故障与证据待审清单

- HTTP 403/404 的单个官方入口按 60/120/240/480 分钟退避；其他入口及可用备用源仍照常读取。延期记录保留原实际检查时间和错误，不能计作本轮匹配。显式 dry-run 或来源配置变化重新探测。智谱研究目录 404 时可使用 Z.ai AutoClaw 模型分类作为可用性候选，禁止自动认定首发；Niji 仍遵守访问限制，不伪造抓取成功。
- Niji 索引保留真实文章标题用于独立发布日期核对；智谱研究文章支持紧邻标题的明确 Research 日期，仍保留冲突拒绝规则。修订解析器可重新核对此前身份/日期未解析候选。
- system-audit.json 的 releaseEvidenceReview 输出实际正式证据缺口逐条记录，视频与图像优先，保持现有身份和原链接；不自动填充日期、清空待审或降低双源门槛。

## P2 退役代码隔离与文档门禁

- 旧版综合 RSS/Atom 新闻采集器及其配套配置、测试移入 `archive/legacy-news/collector-v1/`，保持原始 Git blob 不变，不删除历史证据。该脚本写入已退役的新闻文件，不能被现行调度或页面重新引用。
- 新增仓库卫生回归：检查退役文件未回到运行目录、活动采集脚本及工作流不引用退役入口、现行 Markdown 相对文件链接可解析。历史归档内部旧链接不作为现行门禁。资源、榜单和历史数据仍按原语义保留；不能仅依据文件体积或暂时未在页面加载就认定可以删除。

## P0 生产故障复盘（2026-11-27 上午）

04:47 GitHub 写入网络超时、08:02 日报跨日空分类误触发测试、09:02 Pages REST 已看到上传产物但内部名称查询返回 0。修复：同一已验证数据提交做有限网络重试并核对远端 SHA，禁止强推；动态内容展示测试使用同日与跨日固定样本；Pages 使用官方 REST 端点直接提交已验证的 artifact ID，创建请求不自动重试，状态读取有限重试。AIHOT 304 保留 fetchedAt 及原内容、checkedAt 仅表示成功重新验证；到期规划采用有效的 checkedAt。主分支权限和 Mac hook 独立验收。

## 2026-11-27 基础分支保护

GitHub Ruleset Protect main（28207187）已确认 Active，目标为默认分支，禁止删除和非快进推送；未启用强制 PR 或状态检查，不阻断已校验的自动数据提交。用户报告本机 Codex 已执行 hook 安装命令，独立读取本机 Git 配置仍受远程额度限制。不要把基础保护描述为完整强制 PR 门禁。


2026-11-27 本机 Codex 已报告安全同步、core.hooksPath=.githooks、用户级 actionlint 1.7.7 持久安装，以及普通终端、完整 preflight 和实际 pre-push hook 均通过。此项依据用户提供的本机执行记录确认，未独立远程复读。保留原有未跟踪 .command 文件。

## P1 GitHub-first 与独立信息质量审计

- 工程维护以 GitHub 为主；API 写入仅进入隔离 PR，确切提交的 Python/Node、静态门禁、Chromium/WebKit 全部通过后方可合并。Mac 21:00 本地社媒采集作为独立输入，不是云端工程门禁。继续保留本地 pre-push hook；不因远程额度而停摆云端维护，不绕过测试，不以连续试错提交替代根因诊断。
- 新增智谱国内研究索引（英文/中文入口）及原文允许路径，候选仍按 model-card 处理；域名/语言差异不自动视为两条独立首发证据。国内研究公告日期和国际站/产品服务开放日期必须分开核验。ElevenLabs 更新日志允许明确日期下的完整型号标题含 Medical 后缀，不由较短型号推断变体。
- 系统审计增加外部线索覆盖清单：不再只统计进入官方 URL 恢复队列的线索，也记录没有允许的官方原文、等待探测、探测失败和获得文章日期证据的线索；保留来源、日期语义、首次发现和当前缺口。第三方报道不是首发真值。现有固定 URL 召回指标保持原口径。该审计只诊断，不自动改写正式事实或宣称未知遗漏已解决。详见 #43。

## P1 事件驱动对账第一阶段

模型及简报恢复批次增加独立本地计算事务 `collect_event_reconciliation.py`；复用现有回滚和持久化机制，缺少对账快照纳入 models 到期计划。PR 在线诊断运行 dry-run，不写模型数据；系统审计显示对账摘要。原有固定样本召回保持原口径。该层不增加网络请求、Token 或本地 Mac 依赖；由 GitHub 现有调度和 Cloudflare 看门狗持续运行。新架构先影子运行，正式数据库仍由原有证据门禁保护。详见 [模型数据契约](model-data-contract.md)。

## P1 产品状态独立事务

`collect_product_state.py` 在模型及简报恢复批次独立运行，复用事务保护；各目录至少间隔60分钟，失败退避，保留旧基线及真实 lastSuccessAt。PR 只读诊断保存产品状态报告，生产快照由原有 GitHub 单写者持久化，系统审计列出真实成功源/基线数。该阶段以语言/图像目录试点，视频、音频厂商独立结构化接口尚未覆盖，不宣称全厂商召回。

## P1 自动寻源试点

恢复事务运行 `collect_source_search.py`，每轮最多一次公开 GDELT DOC 查询，至少间隔30分钟、同一型号成功查询后24小时再试；403/429打开服务级退避至少6小时，遵守返回的数字 Retry-After（上限24小时），不切换代理或规避限制。索引失败保留已有链接和真实成功时间，不能使原始采集停止。系统审计显示可查询任务、实际尝试、真实索引成功和候选计数。CI 仅只读探测，不改变现有正式发布规则；GDELT 是否可用由实际 runner 验证，不能以试点代码存在宣称补证成功。来源：[GDELT DOC 2.0](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/)。

GDELT 实测（PR #46 首次诊断）返回 429，已确认退避生效但无候选。自动寻源因此增加零网络的既有证据上下文关联，保持索引、历史证据与正式事实指标分离。历史/产品上下文不是本轮新增独立证据；索引长期不可用仍是待解决的覆盖缺口，不计为成功寻源。

## P1 事件声明判定

`collect_event_claims.py` 作为独立无网络事务加入模型/恢复批次，接入到期计划、系统审计及 CI 原始探测数据；保存正式、公告、开放阶段、未明阶段等有明确文字依据的声明。真实事实与文章日期严格区分；同一原文多渠道不增加独立证据数，冲突不覆盖历史。新增测试包括整域失联、错误变体、伪造合并日期、重复渠道与日期冲突。原始固定召回保持原口径；正式晋级/纠错仍须另行设计和实证。

## P1 独立覆盖样本试点

`collect_independent_audit.py` 独立事务，每个厂商最多50条、最少6小时间隔，公共接口无需推理 Token；超时或失败保留真实历史结果，退避至下一次允许尝试。只读 CI 保存样本报告，正式事务持久化冻结初次覆盖状态。未匹配仓库通过对账控制器进入寻源任务（下一轮），不反向改写初次分母/结果。公开 API 来源：[Hugging Face Hub search](https://huggingface.co/docs/huggingface_hub/guides/search)。当前只验证三厂商开源仓库观察，不代表全部厂商动态发布召回；后续需独立闭源发布观察和人工抽样真值。

正式发布验证器使用持久双源证明：不要求两个独立原文同时在线，但必须至少一条本轮真实合格原始观察；旧证据需符合来源配置和日期范围。生产原事务仍同步规范库、近期发布视图和发展史，任何失败回滚。CI 验证跨轮成功、失联无新证明、源配置修改、原文后续冲突及账本篡改，不将缺失证据自动填为已有日期。

独立仓库审计对未匹配生成类样本每轮最多读取3份公开模型卡，成功后7天复查，故障按同一服务退避。只读真实模型卡，不下载权重、不执行仓库代码、不消耗推理Token；仅明确已匹配父模型的辅助组件可从待识别队列单独分类，其他候选继续保留原始审计缺口。

## P1 收敛验收（不替代正式发布门禁）

`system-audit.json.p1Readiness` 汇总原固定文章样本、两条可用性声明、独立仓库样本、当前官方源真实成功时间、批次事故及持久任务年龄/重试计划。原始文章召回、同阶段事件召回、独立事实准确率、2小时发现 SLA、可恢复事故自动修复率为不同指标；当前未建立可验证分母的指标明确 `not-measured`，不把缓存、仓库身份、公告日或目录可用性冒充通过。历史待审可以留存，不以全部补齐为工程就绪条件。审计发生在生产持久化与部署之前，不能证明自身已发布或开启七天计时；实际生产部署和跨轮连续观察仍须独立验证。此版本只用于暴露剩余验收阻塞，不改变既有采集/发布门禁。


## P1 跨渠道故障域治理

借鉴 AIHOT 六类信源适配器与云架构熔断/隔舱：官方网页采集按同主机、同入口路径族隔离故障，语言变体共享403/429冷却；独立 JSON API 仍可访问。429 不立即重试，遵守 Retry-After。原文恢复每个故障域同一波最多一个实际请求；403/429后取消该域剩余请求并把预算转给其他域，保持12次实际请求上限、原有新任务/重试分配与四并发。404仍是单URL故障。持久化真实故障观察、截止时间和跳过URL；跳过不刷新旧证据或计为成功。既有简报中直接发现的X/微信公众号原文链接进入同型号寻源上下文，未验证作者及原文，不算正式事实，不增加请求或公开转载。现有AIHOT使用规则不变，不新增付费接口、代理绕行或大模型Token。参考：https://github.com/KKKKhazix/AIHOT/blob/main/docs/sources.md 和 https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker 。验收需真实runner请求及持久化；原固定样本、同阶段匹配和独立事实审计仍独立。


## P1 独立社媒索引补证

新增独立于 Launch Archive 的日索引适配器（https://www.advanceintelligence.ai/archive）；只针对真实跨平台未解决线索的报道日，每轮最多一份日索引及一条官方 X oEmbed 请求（另有 robots 检查）。六小时冷却，失败指数退避，原始线索和历史证据不变。只有允许的官方账号、精确型号和正文声明才能进入相应事件声明账本。索引仅保存原始出处链接与线索ID，不复制索引标题或正文；robots 不可读或禁止则停止。GLM公告与Niji服务上线不是同一发布阶段；不变更固定文章召回和事实真值。网页手工验证可定位 GLM 原帖，但新适配器需 CI 与生产实证确认真实可读性。


## P1 同阶段事件级召回

系统审计新增独立八事件匹配器，逐项比较不变的原文章真值、自动文章观察及已验证的同阶段官方声明；不能将两个不同样本的总数直接相加。原文章召回仍独立保存，审计输出每条命中方法、替代证据ID、缺失项与冲突。新基准仅审计读取，不给生产采集喂入样本URL。完整CI、生产持久化、最终线上版本独立核验分开执行。


## AIHOT 定向寻源（不扩展公开新闻副本）

AIHOT v1 已公开支持 `mode=all&category=ai-models&window=7d&q=<精确型号>&limit=20`，无需密钥。当前精选/日报仍按原用途，不以全量同步替代本站。自动寻源优先复用已有线索；优先允许一个近期已知型号的 AIHOT 定向查询，AIPick 在主渠道未找到原文或失败时补漏，GDELT 作为末级广域发现，每次总外部搜索不超过1次、AIHOT 全局30分钟与单型号24小时成功间隔。发送 gzip、ETag，遵守 Retry-After，不轮换身份。最多保留2个符合既有官方域名规则的原始链接、规范本地型号名称和出处指针；不存储新接口的标题、摘要、报道日、原始响应，不公开批量复制。原文仍由现有解析器独立核验。无实际候选、失败、304分别记录；不将索引时间算发布证据。现有公开展示授权范围如不明确，应另外确认，不扩大公开再分发。参考 https://aihot.news/agent?tab=api 、https://aihot.news/openapi-v1.json 、https://aihot.news/terms 。

AIPick 的 `/api/v1/items` 同样支持模型分类与关键词；实际已公开采集抖音话题/热点、TikTok、X 创作者和公众号，定位为创作内容补漏，不将两个聚合器计作两个独立原文。AIPick 复用 AIHOT 开源框架，不据此推断完整信源集合独立或全部复制。按原始URL去重；AIPick来源指针必须属于 aipick.news，禁止错标AIHOT。两者共享单次搜索预算、独立退避，未核验指针不晋级；公开转载/批量再分发须取得相应授权。参考 https://aipick.news/about 、https://aipick.news/agent?tab=api 、https://aipick.news/terms 。

## 个人竞品与热点阅读

`serve_local.py` 新增 localhost-only `/__local/creator-intel`，仅访问 AIHOT/AIPick 固定公开 API，用户主动读取，双源独立状态，十分钟内存缓存、ETag、Retry-After、失败退避与响应大小限制；不修改 Mac 21:00 任务、不新建云端写入或公开原始数据副本。公开页读取原有 AIPick 快照并跳转上游。个人/组织内部免费使用和公开镜像授权边界遵守 https://aihot.news/terms ，AIPick 同样不假设公开转载授权。

Higgsfield 官方 Changelog 使用现有产品观察批次，30分钟最小检查间隔，不新增定时器；公开 robots 检查不通过时停止，保留原证据与入口。仅保存明确日期、标题、厂商日志分类，过滤价格/促销，首轮基线不冒充今天上新；模型接入不算厂商首发。实际 runner 是否可读、更新覆盖与延迟须单独验收。

Flova/TapNow 使用同一日期+标题日志适配器，固定公开域名及 robots 检查，最小间隔分别30/120分钟；不增加新定时器或任务组。TapNow 日志截至公开页面 2026-10-13，仍需其他渠道；LibTV 为 navigation-only，不能计作成功采集。每条仅存原厂标题、日期、分类和必要版本号，正文只用于识别，未宣称全量覆盖。真实 runner、持久化及延迟验收独立进行。

聚合优先门禁：Higgsfield、Flova、TapNow、LibTV 分别用 AIHOT/AIPick 原有定向查询适配器（7天、最多30条、每轮一次请求、25分钟全局间隔、8小时单目标间隔、独立供应商退避）。仅存精选且标题明确品牌与产品动作的两类数量，无正文再分发。两个供应商均有12小时内实际尝试才判断缺口；某类无匹配时官方日志以6小时最小间隔补缺。全部缺口未测量时暂缓，不伪造成功；失败、旧证据、原始日志日期保持。品牌分类启发式不是事件级完整性；官方事实证据仍独立。LibTV 入口仅导航。

聚合查询轮转改为每轮最多两次、每家最多一次，供应商独立25分钟冷却、目标12小时；未尝试优先，同批按重点品牌优先级；扩大既有关注品牌清单。原全局字段为兼容诊断，单请求配置仍原语义。个人阅读以用户点击触发直接 HTTPS 跨域读取精选和热点，不走新增公开代理，不持久化，内存缓存/限额/错误退避；AIHOT 明确支持浏览器跨域，AIPick 实际 CORS 待验证，失败保留可用记录和原站入口。遵守 https://aihot.news/terms 及 AIPick 上游规则。实际 CI、生产持久化和线上真实跨域验收独立。

AIPick 实际快照发现公众号 HTTP 原链和含代表帖的热点合集；读取端按严格微信文章域/路径规范化，区分合集与原帖，不为热榜重复计数。真实跨域仍需独立验证。

实际平台覆盖：复用已有 app-updates collector 与 AIHOT/AIPick 快照，无新增外部请求、无新数据文件。7天选中原文以域名及规范链接去重；48小时热点来源名称仅记提及；源快照超过12小时标旧。17类平台均显示，未观察不等于不可访问。厂商查询显示实际尝试时刻、原始结果数与选中功能/接入计数，未知不填零。用生产快照而非目录或测试夹具验收。

实际覆盖统计排除主页、个人资料页、站内导航、未解析短链和事件合集代表帖。新增路径格式先用真实快照核验并增加正负样本；不以域名命中替代内容级链接识别。

生产采集在全部上游快照写入、事务回滚检查之后，以 `collect_app_updates.py --coverage-only` 重算信源覆盖，再进入测试与持久化。该步骤只读本地快照，不请求外部服务，不消耗定向查询预算，不更改产品探测时间。避免模型批次先于 AIPick 资源批次导致的同轮统计滞后。

采集性能：生产基线 #83 run 46091347324 全链 324 秒，官方模型采集约 203 秒。逐脚本记录实际墙钟耗时，官方模型记录各源耗时、探测请求与复用次数。仅同轮相同规范 URL 与完全相同文章标题共用文章日期探测；失败不跨请求保留、不跨运行缓存、不扩大并发数或修改退避。跳过非模型标题的整页日期搜索。以生产实际耗时、原有覆盖与负样本共同验收，不保证固定 SLA，不将源名重复视为独立证据。

#84 首轮生产 run 46092193040 全链 98 秒，模型事务批次 22 秒（此前 225 秒），官方源成功 44/46、匹配家族 48（此前 44）、事件召回 6/8、日期冲突 0。新关键路径为全站精确模型关联 24 秒；复用单次运行的已编译目录匹配索引，保持原始 Unicode 边界、别名顺序、兄弟版本排除和历史显式关联规则。以真实生产计时与等价回归验证效果，不修改调度或网络限额。

依赖感知并行验收：#86 生产 run 46093055695 全链 84 秒，模型事务 17 秒，Python/JS 等验收约 9 秒。仅在采集与派生完成后，将现有四个验收门禁分成 Python 单测、隔离快照的页面渲染和模型/证据只读审计两路；任一路失败均阻断持久化/发布。保留发布侧对实际提交版本的复核，不并行写入 site/data，不增加上游请求。生产真实耗时与原有门禁通过才算有效优化。

历史证据网络补查随现有低频 `maintenance` 组（1430 分钟到期阈值）执行，与后续事件对账同一事务；`models` / `recovery` 仍对账但只读持久化历史证据。历史证据过期或缺失不触发高频模型刷新，维护异常仍使用既有事故记录及退避机制。无需新工作流或修改本机采集。

### 产品联合传播发现

复用 AIHOT/AIPick 已保存的精选原文与热点专题；明确品牌和功能名、近三天两条不同原文（去掉跟踪参数）或一个具有至少两个来源标签的上游专题可触发已有官方产品探测。来源标签不代表独立作者或合作关系；不将上游数量与本地原文数相加。只在原已有允许列表的产品日志/公开产品表面探测，不新增端点、查询次数、调度或 Token；尊重原冷却和熔断。该信号只解除聚合覆盖造成的跳过，成功读取时间晚于信号即停止本次专项触发。正式发布事实、日期和旧功能宣传保持独立；未确认关系不登记为合作。网页端使用既有数据和个人阅读缓存，不复制上游专题正文。

传播信源学习：仅从已保存、近7天有发布时刻的精选原帖提取命名产品/已核实创作模型事件与公开账号路径或上游归属名称。按账号/来源标签和不同事件键去重，保留最近30个日历日、最多300条事件关联和60个候选。抖音等热点/搜索标签不算作者；公众号主体标识只存哈希，YouTube 等名称未核实不伪造主页；跨平台身份不自动合并。候选按不同事件数量排序，不代表合作或独立媒体数量，不自动订阅，不新增请求/采集任务，不保存新的原文内容。仅有生产快照才能验证候选是否真实出现。

页面载荷门禁：`node tests/check_payload_budget.mjs` 共用 HTML 320 KiB 与首页五份 JSON 512 KiB 的上限（JSON 上限 2026-12-22 由 256 KiB 调高，用来放下近 7 天全部精选），由本地静态预检和浏览器安装前检查调用；真实双浏览器测试仍执行同一门禁。通过 GitHub API 修改时本机 Hook 不生效，提交前至少计算完整候选 UTF-8 字节及同一基线五份首页快照，无法完整离线运行时如实标记。此次仅迁移厂商历史渲染函数到已有公共脚本，保持页面请求数量和行为不变。


历史证据回归：生产采集会在合并后将配置中的 reviewedObservations 写入快照，旧快照测试不能覆盖未来投影。单元测试需注入候选配置并检查历史、计数、近期动态与全局搜索的一致性；只有索引、未直连复核的社媒资料单独展示，不计已核验历史，不进入全局已核验事件搜索。原浏览器断言保持不变。


生产数据持久化前与 Pages 发布前执行同一页面载荷门禁；产品动态、竞品动态与发展史共享已核对中文释义，模型发布沿用规范模型证据。尚缺可靠中文资料时明确说明，不编造功能，不改变证据等级。

### 创作平台中文摘要补证（2026-11-29）

新增 18 条 Renoise 插件版本摘要、1 条 LibTV 插件摘要及 1 条 Higgsfield MAGI-2 接入摘要；绑定现有事件的信源、日期、完整标题和原始 URL，不改变已采集日期或核验等级。Renoise 的摘要来源为官方提交说明（非网页端实测）：
- [1.33.3](https://github.com/renoise-ai/renoise-plugins-official/commit/f6f84b504fc05fdb08fc0c821efc820ee80dae1d)
- [1.33.2](https://github.com/renoise-ai/renoise-plugins-official/commit/86a6476a86831809c06a27fa7df995ff0543cb5d)
- [1.33.1](https://github.com/renoise-ai/renoise-plugins-official/commit/e0f7741951d04a17a7c517a3a7123319e2d613e2)
- [1.33.0](https://github.com/renoise-ai/renoise-plugins-official/commit/75ad546ae9b4475db362cd09ebafc358c7a36f80)
- [1.32.0](https://github.com/renoise-ai/renoise-plugins-official/commit/0f42d8062661dbdacb381dfdf2f1c90eaf086500)
- [1.31.1](https://github.com/renoise-ai/renoise-plugins-official/commit/fca63e0e9a39c6b8b8fcfddf5edd7f47010b0709)
- [1.31.0](https://github.com/renoise-ai/renoise-plugins-official/commit/9b6f4799a2f59c2f8b563ae740e96e9d05cafd8c)
- [1.30.0](https://github.com/renoise-ai/renoise-plugins-official/commit/20a2f2b436a8ff8aae9e58853d317b026de424a2)
- [1.29.0](https://github.com/renoise-ai/renoise-plugins-official/commit/7f13736f79de3621ce439de943ecfe1c844b7a32)
- [1.28.0](https://github.com/renoise-ai/renoise-plugins-official/commit/0cdafdcbc005cd86e8048f114212ef3ccf4e8a9e)
- [1.27.0](https://github.com/renoise-ai/renoise-plugins-official/commit/42fbbd864996b5e318ef6cb7637e590bc14bb04d)
- [1.26.0](https://github.com/renoise-ai/renoise-plugins-official/commit/5fd486eab2f3bd7a2fc115ad08d87bc803d110a8)
- [1.25.0](https://github.com/renoise-ai/renoise-plugins-official/commit/f431047c887cd8ec1e259b91e1117ca95a8f933b)
- [1.24.0](https://github.com/renoise-ai/renoise-plugins-official/commit/0541118399414394422f3d47b5981a62f8c08a6b)
- [1.23.0](https://github.com/renoise-ai/renoise-plugins-official/commit/c3d34b4584695f1c24417222610ad7720098419d)
- [1.22.0](https://github.com/renoise-ai/renoise-plugins-official/commit/e74dece8e73f6b7c6312e15e136520cfa5d48e3a)
- [1.21.0](https://github.com/renoise-ai/renoise-plugins-official/commit/7489d142d23b49f2a058e6a9f24902bf10959494)
- [1.20.0](https://github.com/renoise-ai/renoise-plugins-official/commit/a22b3b27f50d816737277e161ae1bf0430e78f9d)
- [LibTV 1.1.0](https://github.com/liblib-ai/marketplace/commit/742d09d219629b74322226145d957734df9dd8a9)
- [Higgsfield 更新日志](https://higgsfield.ai/creator-hub/changelog) 与已有 [MAGI-2 官方模型公告](https://sand.ai/blog/magi-2/)；原生模型规格不等于平台开放参数。

2026-11-29 补充近30天中文能力释义：逐条对齐 [Higgsfield 更新日志](https://higgsfield.ai/creator-hub/changelog)、[Flova 更新日志](https://www.flova.ai/en/docs/changelog/)、[Mangaka 产品说明](https://higgsfield.ai/blog/higgsfield-introduces-mangaka)、[GPU Harness 官方介绍](https://higgsfield.ai/blog/higgsfield-gpu-harness)。日期仍取已有事件；功能说明为发布时证据，不表示当前实测开放。仅对精确来源、日期、标题及 URL 匹配生效。

补充 [Higgsfield Skills 官方合并记录](https://github.com/higgsfield-ai/skills/pull/17)；对近30天固定快照的77条官方有日期事件完成逐条摘要绑定，覆盖仅指已收录记录，不代表事件召回率。

历史补证：复核 [Higgsfield 历史日志](https://higgsfield.ai/creator-hub/changelog) 与 [Flova 历史日志](https://www.flova.ai/en/docs/changelog/) 中已入库的15条旧事件，绑定原日期及原链接。新增严格匹配的分辨率、语言、上传上限中文事实规则；不对陌生功能名猜测、不把英文标题通用翻译冒充完整功能摘要。全局搜索、发展史过滤与近期产品更新过滤均索引中文释义。TapNow 原站本轮无法读取，不据此补造旧功能说明。


### Optional semantic product summaries (2026-11-29)

Recent official dated product changelog and approved plugin release evidence can be passed through a runner-temporary queue, not committed as raw source text. The optional Gemini REST adapter is disabled by default. To opt in, configure the GitHub Actions repository secret `RADAR_SUMMARY_API_KEY` and repository variables `RADAR_SUMMARY_ENABLED=true` and `RADAR_SUMMARY_MODEL` with a currently available model on a free-tier project (confirm pricing and billing before enabling). No search/tools, one request per China calendar day, at most eight recent events, no retry loop. A missing credential, quota, malformed result or network failure never blocks collection; summaries retain original event identity and links. Output checks bind literal evidence and reject unsupported numbers, but do not prove semantic correctness. The first rollout is product updates, not a replacement for canonical model-release evidence. The daily cap is persisted in app-updates.json on successful snapshot publication; failed persistence cannot guarantee an account-wide quota. Do not enable a paid project without approval.

The shared semantic request now also handles verified model releases whose canonical Chinese capability description is missing or generic and whose exact official source contains substantive evidence. The generated reading annotation is stored separately, validated against the source fingerprint and projected into the release digest without changing canonical facts. Already reviewed product records and substantive canonical Chinese model summaries do not consume inference quota. CI reports seven-day coverage by reviewed, rule, semantic and evidence-missing buckets even when the provider is disabled; these counts are not independent fact accuracy or event recall. Product evidence is runner-temporary, so a source skipped by normal cooldown or aggregate coverage may need a later successful normal reread; no extra historical crawl is triggered.

### Optional product design hypotheses

With the same configured Gemini provider, the existing semantic collection step can make one additional request per China calendar day for up to six recent first-party competitor events with substantive Chinese capability descriptions. Results are explicitly labeled hypotheses, not facts, and are shown in expandable competitor rows only when the exact event and displayed description still match. Cache is pruned to the current seven-day window. No private Renoise information, account data or extra source fetching is used. No retries, separate daily budget from factual summaries, and provider errors do not block collection. Keep the Google project on free tier. This is not a verified product recommendation or independent evidence of technical feasibility.

Product analysis schema v2 explicitly identifies Renoise as the AI creative platform, not the unrelated music tracker. Legacy v1 suggestions are not displayed and are invalidated automatically; one corrective batch may run on the migration day even if v1 already ran. Subsequent days retain one request per day. This is a scope/identity guard, not proof of semantic relevance; independently review generated suggestions.

### AI hot-event reading digest

The optional Gemini step can make one further daily request for at most 16 current three-calendar-day selected articles and persisted hot stories from AIHOT/AIPick. Output is a separate reading projection (at most six groups), never used to verify facts, change upstream rankings, merge canonical events, or add source counts. Exact current member identity, URL, title and description must still match to display. Unknown IDs, conflicting explicit lifecycle stages, unsupported numbers, and duplicate memberships are rejected; semantic equivalence still requires independent review. This brings the ordinary total to at most three requests/day; the v2 product analysis migration can make one additional corrective request. No new source fetching; AIHOT's live browser-only hot board is not persisted by this change.

Provider diagnostics: persist only bounded error codes (HTTP quota/rate limit, forbidden, authentication, unknown model, server error, timeout, invalid JSON, no candidate, or incomplete output). Never persist raw response bodies or secrets. Request JSON MIME output with a bounded 6000-token response budget. No additional retry or increased daily request count. An unavailable response from an earlier version cannot retrospectively be classified; a normal eligible request is required to produce the diagnostic.

Hot digest v2: the first real output included distinct events merged as themes. Legacy v1 groups are hidden immediately when v2 is deployed. New multi-member groups require identical source URL or normalized title, in addition to the existing stage guards, and each summary must explicitly attribute claims to upstream reports. This is conservative identity deduplication plus AI reading summaries, not a demonstrated general semantic clustering engine. No extra migration request on the same day.

P0 daily reading projection: the existing 30-day release digest carries at most four recent official competitor events with substantive Chinese descriptions, ordered by date with brand diversity. This projection is separate from model release counts; the home page keeps its existing five requests and does not load the full app-updates snapshot. Expired projections are hidden. No extra Gemini request, no speculative product analysis in this projection.

### Durable pending semantic evidence (P0)

The existing app snapshot now retains at most 24 exact recent official capability-note inputs for seven calendar days, only if complete notes are at most 600 characters and no reviewed/offline/semantic summary exists. The snapshot is public: only short public official change notes are eligible; long notes stay ephemeral, no private account data or raw web pages. Old entries are invalidated on hash, identity, title, URL or date change and removed after successful summary or expiry. Collector cooldown and one daily inference cap are unchanged. The same-cycle temporary queue remains available for longer notes; if a long note misses its inference window, a later normal source reread is still needed. This is a bounded retry queue, not unlimited archival storage.

P0 daily experiment: the homepage may show one bounded, explicitly hypothetical test derived from its recent official capability reading projection. Initial supported patterns are explicit multimodal routing, image resolution, and editable dialogue translation. A task includes fixed inputs, baseline/candidate comparison, measurable outcomes and official link; unsupported patterns abstain. This uses no extra request or inference, does not assert Renoise internal availability, and does not execute the experiment. Homepage reading-path tests verify direct visibility and five-request budget, not real user reading time. Higgsfield Seedream 5.5 4K summary now preserves its announcement-time US availability limitation.

Product analysis v3 adds conservative capability-specific checks for image resolution vs unsupported upscaling, editable dialogue translation, and multimodal routing tests. Only known rejection codes are persisted, not invalid model text. v2 cached output is no longer displayed; a v2 attempt on the same China calendar day consumes that day's normal budget. This reduces observed error patterns but is not general semantic verification. The evidence-linked homepage experiment remains independently available even when AI output is rejected.

The daily overview experiment also provides a collapsed, copyable research handoff using the existing clipboard handler. It contains the exact official evidence URL, fixed input, comparison, measurable checks and suggested deliverables. It is not an automatically created task. No extra requests, stored personal data or inference.
