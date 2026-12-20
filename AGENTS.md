# Project Instructions

## Goal

Maintain a personal AI product-design and creator radar focused on trustworthy relevant model and competitor updates, creative workflows, reusable public-source projects, and evidence-linked product opportunity hypotheses. The user should consume information, not perform recurring fact correction, missing-release discovery, or engineering maintenance. P1 data reliability takes precedence; P2 remains frozen until explicitly reopened.

## Product research charter

Follow [Renoise Agent 产品研究纲领](docs/renoise-agent-research.md) as the product-value constraint: prioritize creative quality, efficiency, controllability and product differentiation over information volume. Convert relevant evidence into user pain, reusable Agent skills/workflows or feature hypotheses and reproducible minimum tests. Distinguish research hypotheses, observed competitor facts, internal product status and actual test results; never assert unmeasured improvement. No new collection or architecture merely to increase counts.

Model research must retain explicit official capability limits and modes (native resolution versus upscaling, duration, spatial/camera/reference controls, native audio, editing/understanding and tool execution), including creative LLM capabilities. Meaningful inference cost and efficiency are relevant product signals, but subscription promotions remain excluded; compare cost per accepted output under equivalent quality and settings. Never infer support or actual cost from a keyword, an advertisement, or a benchmark alone.

Follow the [unified P0 delivery plan](docs/renoise-agent-research.md) for current product research work. Product P0 starts with verifiable evidence, executable Agent research and overseas campaign deadlines, then actual production validation; preserve existing reliability gates and frozen P2. Campaign milestone dates are planning deadlines only, not observed completion or authorized company activity.

## Directory conventions

- Start with the [engineering handoff map](docs/engineering-handoff.md) for current entry points, data ownership and the execution graph; update it when these boundaries change.

- `site/index.html` is the single website entry point; `site/assets/` contains published assets.
- `site/data/` is the single live data directory. Keep the canonical model registry at `site/data/models.json`.
- `archive/` contains read-only historical pages, datasets, research, and completed engineering notes; current code must not depend on archived files.
- `scripts/` contains Python collectors and builders; `tests/` contains their unit tests; `config/` contains source configuration; `.github/workflows/` contains automation.
- Project Skills live under `.agents/skills/<short-name>/`.

## Consumer publication gate

The public reading workbench must not act as a manual review inbox. Recent releases, verified announcements, company histories, search entries, and account/contest discovery views must share evidence-based publication eligibility. Keep unresolved raw observations, conflicting dates, review tasks and automatic repair in the existing pipeline and audit datasets; never mark an unresolved row verified to remove a negative label. Known fields missing from an otherwise verified catalog identity remain honestly unknown. Legacy pending routes fall back to confirmed views. Single-source rule (user decision 2026-12-20): a vendor's own approved official source with an explicit release or launch headline (including "Introducing/Announcing/Meet <numbered model>") and a structured publisher date confirms a release on its own in `collect_verify_model_releases.reconcile` (`verificationMethod: automatic-single-official`, `evidenceType: official-release`, shown as 「官方单源」); a later independent official article upgrades it to `automatic-dual-official`. Stage words, partner listings, conflicting dates and identity collisions still stay pending. The public reader shows no unverified aggregator leads; aggregator headlines alone never confirm. Test injected/unreviewed rows, search, counts, and old links; do not add a second data store or suppress production failures.

## Naming and data rules

- Use stable kebab-case IDs for model and source records.
- Keep public source URLs and model/version facts tied to official vendor pages or official repositories.
- Follow [`docs/model-data-contract.md`](docs/model-data-contract.md) for cross-module IDs, provenance, and generated release views.
- State model-weight access and license limits per specific model; do not generalize a family's license.
- Preserve user-authored data and existing uncommitted changes. Do not commit temporary files, caches, credentials, or personal configuration.
- Before collecting or editing social account snapshots, read [`docs/social-monitor-data-guide.md`](docs/social-monitor-data-guide.md); it defines the rules for `site/data/social-accounts.json`.

## Verification

- GitHub is the canonical engineering and validation environment. A local clone and its pre-push hook remain useful but are not prerequisites for GitHub-only maintenance. The Mac's 21:00 local collection task is a separate input; do not require Desktop Commander or an always-online Mac for cloud collection, engineering validation, or publication.
- For a local Git push, required offline gate: `python3 scripts/preflight.py` before pushing. For API-based changes, batch-reviewed changes into an isolated PR branch; require the exact revision's full GitHub validation and Chromium/WebKit checks before merging. Never write unvalidated engineering changes directly to main. A failed candidate remains isolated; do not repeatedly push speculative fixes as a substitute for diagnosis. If canonical input or digest logic changed, run `python3 scripts/preflight.py --repair-digest`, review the generated diff and commit all related files atomically. A consistent snapshot must not have its window or timestamp rewritten just to pass checks.
- Install the repository pre-push hook once per clone (`python3 scripts/preflight.py --install-hook`), with actionlint on PATH. The hook checks the exact commit rather than uncommitted local files. API-based writers bypass local hooks and must validate their complete candidate tree using the GitHub PR checks when local execution is unavailable; distinguish pre-merge checks from actual production collection. Do not bypass the hook to force an invalid push.

- Validate edited JSON with `python3 -m json.tool <file>`.
- Run `python3 -m unittest discover -s tests -v` for collector or data-path changes.
- Run `python3 scripts/collect_models.py --dry-run` to inspect official model-source collection without writing data.
- After model collection, run `python3 scripts/build_model_release_digest.py`, `python3 scripts/link_model_records.py`, and `python3 scripts/validate_model_links.py` to regenerate the 30-day view and verify shared references.

- For UI changes, use the four primary categories in this order: video, image, llm, audio; keep contextual audio subcategories and canonical source category values separate. Formal-release counts exclude service stages and pending records. Keep tutorials and cases last in navigation.
- Before merging, require the applicable Python and Node suites, reference checks, and both browser engines on the exact candidate revision. Batch coherent changes into one PR commit where practical. Use GitHub logs and artifacts for failure diagnosis; never suppress real failures or disable notification workflows. Report the actual execution environment and distinguish passed, skipped, and pending checks.
- Test date-dependent rendering against controlled time or the actual snapshot; legitimate empty states must not fail.
- Update README, DESIGN and affected guides together. Archive superseded documentation verbatim; remove only proven unused code/assets. Preserve compatibility routes, source datasets and evidence.
- Before changing collection schedules, follow [`docs/automation-runbook.md`](docs/automation-runbook.md); preserve actual snapshot timestamps and test missed-run recovery.
- For UI changes, follow [`DESIGN.md`](DESIGN.md) and verify both Chromium and WebKit responsive layouts.

## Cleanup

- Do not delete user-authored or historical data. Move confirmed retired material into `archive/` and keep a short explanation of its status.
- Keep generated caches and local settings out of Git.

## Production operations

- GitHub Actions is the only production data writer. Cloudflare Worker `ai-creator-radar` is the deployed independent watchdog, configured in `ops/cloudflare-watchdog/wrangler.toml`; keep the 15-minute cadence and do not edit dashboard schedules independently. The GitHub token belongs only in a runtime Secret. Rotate it before expiry; never log or commit it.
- Treat PR validation, cloud deployment, actual dispatch, persisted heartbeat and live Pages publication as separate gates. Record raw overdue state separately from retry eligibility. Do not hide a stale group or reduce real incident reporting to make checks green.
- Run `node --test tests/test_overview.mjs tests/test_scheduler_worker.mjs tests/test_deploy_verified_pages.cjs` and the Python suite for scheduler changes; a Node mock is not a Cloudflare runtime acceptance test. Do not enable both independent fallback schedulers simultaneously. Main protection and local hook installation must be verified separately; preserve the validated automated data-writer path.

- Keep retired broad-news code/config/tests under the historical archive, not the active collector directories. Run the repository hygiene tests with the normal Python suite; validate current documentation links and do not revive obsolete data outputs.

- P1 event reconciliation is a shadow layer: preserve historical evidence and real original verification times; distinguish article, lifecycle and canonical release facts. Related leads only prioritize existing probes; never invent a source or promote a reported date. Keep fixed benchmark metrics unchanged. See docs/model-data-contract.md.


## Source strategy

- Radar is a live intelligence reader, not a historical audit dashboard. First priority: accurate, timely model and competitor events from today and the previous two days; second: the rest of the latest 7 days. The 8–30 day window is a reading view: no routine independent index lookup, at most one previously untried official pointer when no recent probe is due. Older confirmed facts and evidence remain available as reference, not recurring hot-path network probes. Recent release views default to seven days in publication-date descending order; explicit older links and filters remain supported. Historical maintenance uses existing low-frequency or explicit maintenance scopes. Distinguish original publisher dates from index discovery and re-observation; never inflate current release counts or weaken source/date/stage verification. Prefer recent eligible work over stale retries under fixed budgets; retain unresolved state honestly. Do not add a scheduler or new architecture for this policy.

- Optimize effective event coverage, not HTTP success or source count. When an endpoint is denied, empty or repeatedly unproductive, prefer genuinely independent permitted alternatives and reuse existing aggregated clues before writing new scrapers.
- Use AIHOT and other aggregators for discovery, not canonical release truth. Respect their published access and reuse rules; do not mirror or bulk redistribute. Prefer targeted queries, original publisher links, conditional requests and bounded retry; independently validate model identity, date and stage.
- Before adding a collector or audit layer, compare a configuration change, a reused adapter, and simpler cross-domain approaches. Measure unique verified contribution, latency and request/maintenance cost; remove only demonstrably redundant routes, preserve evidence and negative controls. Do not repeatedly repair one blocked URL when an equivalent publisher source works.

- Enforce the discovery order: (1) reuse existing AIHOT and AIPick selected snapshots and original links, then bounded targeted aggregate queries when needed; AI观潮 and Juya are complementary curated RSS/daily discovery sources. (2) For an observed recent coverage or evidence gap, use direct first-party announcements, changelogs, native feeds, official repositories/model cards or public official APIs; verify an already supplied publisher link directly rather than searching for it again. (3) Only when these routes cannot resolve an important recent gap, use bounded general search or permitted HTML scraping. Ordinary aggregate cooldown is not a coverage gap; a 403/429 is a reason to back off, not escalate scraping. No broad crawler, duplicated fetch, or historical re-query to increase raw coverage. Existing periodic primary model feeds and independent audit controls must not be silently disabled: demonstrate recent contribution/coverage and actual fallback behavior before narrowing them. Discovery order does not change the requirement for original publisher evidence of identity, date and stage. Shared framework or a repeated original URL never constitutes an independent confirmation. Reuse one adapter and shared budget rather than duplicate collectors. Free public reading APIs do not authorize wholesale public redistribution; keep new aggregator use bounded to original links and separately verified facts.

- Prioritize AI product design and video creation intelligence for aggregation competitors: model integration, feature and workflow changes, new product forms and creative capabilities; exclude price/credit/discount-only updates. Use first-party changelogs and New drops as direct sources, not only social coverage; distinguish upstream vendor model releases from downstream platform adoption. Reuse AIHOT and AIPick as primary discovery; preserve original story links and independent provider ranks, do not equate discussion metrics or editorial picks with post views. Keep creator news separate from canonical model facts; no bulk public mirror without permission.

- Extend first-party product sources through the shared app-update adapter and configured brand roles. A navigation-only source or stale changelog is a coverage gap, not successful monitoring. Preserve original calendar days, first observations, distinct model integration and product update types; avoid duplicate data stores and new scheduling groups.

- Prefer AIHOT + AIPick selected information first for competitor research; run direct changelog probes only for observed coverage gaps, preserve existing evidence and separate feature versus model-integration signals. A brand mention or a positive sample is not proof of exhaustive coverage. Avoid duplicate crawling and prioritize product design relevance over raw source volume.

- Prioritize unattempted monitored brand/provider pairs with bounded independent request budgets. Personal direct-browser selected reading is not a public data mirror or proxy; verify real CORS, keep fallback links and never certify unsupported providers.

- For the 17 user-selected platforms, report actual recent distinct original-link contributions from existing AIHOT/AIPick selected snapshots, separately from hot-topic source-name mentions and unobserved platforms. Do not mistake directories, counts-only queries or source labels for direct platform access. WeChat search is discovery; Grokipedia is reference. No new platform crawlers without a demonstrated gap.

## Acceptance and recurring-defect prevention

- Before reopening a reported release miss or declaring P1 incomplete, pin current main and read `site/data/system-audit.json` via `python scripts/report_acceptance.py`. The authoritative same-stage metric is `p1Readiness.gates.sameStageEventRecall` (cross-check `sameStageRecall`), not `sampleRecall.endToEndDated` or `release-recall-status.json`. Article-only gaps with valid same-stage alternate proofs are not reopened as event misses. Preserve their separate source-health/repair status and never feed benchmark URLs to discovery. Other blocking gates remain independent; only an explicitly observed regression or a new coverage gap justifies reopening an accepted event.
- For recurring failures, use the [reliability acceptance skill](.agents/skills/reliability-acceptance/SKILL.md) and the [Nov 28 retrospective](docs/reliability-retrospective-2026-11-28.md). Distinguish browser access from actual production runner transport, parser and evidence outcomes. Do not infer the WAF/DNS cause without runner evidence; no access-control bypass or proxy rotation. Prefer independently permitted alternate publisher evidence, hard wall-clock deadlines for demonstrated long-tail sources and explicit preservation of old timestamps.
- Before changing a workflow or shared entrypoint, inspect all callers and structural tests, execute the actual production wrapper in PR CI, and prove equivalence/negative cases. Pin the exact head and current main; compare touched paths against concurrent PRs. Keep feature-specific operational notes in separate docs instead of appending competing sections to a shared file. Resolve shared-file conflicts on the PR branch, preserve both changes and rerun exact-revision CI and both browsers. Never force main or overwrite generated data.
- Every performance claim must name baseline/candidate run IDs, selected scopes, attempt type, critical-path and full wall time, source coverage/recall, and persistence/publication results. One favorable run is not a stable SLA. Prefer same-scope comparable repeated samples and show outliers; no extra production dispatch solely to obtain a flattering number. Only call a real regression fixed when the relevant gate and production evidence pass, and record the next unresolved action once rather than repeatedly reopening the same accepted work.

- Product design scope precedes date freshness: prioritize user-selected creative model vendors, important mainstream model capabilities and direct Renoise competitors. Non-core unknown models such as Ming-Image and NVIDIA research artifacts remain passive curated leads, not mandatory verification or closeout blockers; do not repeatedly seek their precise dates. Preserve fixed benchmarks and evidence gates. Open-source research is limited to image, video, audio, creative workflows, prompts/Skills and creative-product components. Reuse the existing resource collector and snapshots; no general technology trending, no automatically executed third-party code, no AI inference spend. Distinguish reviewed README/metadata, observed activity and product hypotheses; legal and security adoption decisions remain separate.

模型能力及 Agent 创作研究卡片提供可复制研发任务单，含固定输入、现有基线、工具契约、专项测试、质量/效率/成本验收、原始证据及最小可复现交付。仅浏览器本地复制，不创建外部工单；未实测不得声称已实现或效果提升。大语言模型兼顾创作决策、视频理解、剪辑规划、创意编程、网页/游戏及三维脚本，比较相同任务下实际可运行、可渲染和可交付结果；不把编码或推理能力直接视为原生图像/视频/三维生成能力。

- For auxiliary cross-platform and product probes, two consecutive source failures open a seven-day source-specific cooldown; respect longer Retry-After and preserve actual successful/failed timestamps. Daily briefing transport never immediately retries 403/429 or an HTTP response with Retry-After; transient failures permit at most one immediate retry. Retain real failures and use independently permitted alternatives. This does not alter primary model-source policy or the seven-day default reading window.

- All candidate HTML changes must be measured as UTF-8 bytes before any API commit; read the five overview snapshot sizes from the same base and check the existing 320/256 KiB budgets. Reuse `node tests/check_payload_budget.mjs` in local preflight and early CI; API writes cannot trigger local hooks, so do not claim full offline validation without executing it on the complete candidate. Preserve both browser checks and existing thresholds. If a candidate approaches the HTML budget, move cohesive rendering functions to the existing creator-intel.js, do not raise limits or add scripts to the runtime page. Second entry (user decision 2026-12-20): `site/opportunities.html` is a self-contained page (inline CSS/JS, no shared scripts) reading `site/data/opportunities.json`, with its own 120 KiB budget enforced by `check_payload_budget.mjs`; it shows only verified or vendor single-source releases and competitor feature trends (>=2 competitors on first-party channels within 30 days, `feature-studios.json` `trends`), facts first plus one optional suggestion, and never feature presets or unverified leads.

- When changing configured reviewed product evidence, preflight must exercise the next production projection by injecting the complete candidate configuration, then checking verified history, counts, recent releases and global search together. Index-only social research references remain separately labeled, not verified history or searchable verified events. Do not change a pending label to bypass a failing assertion.

- All domestic and overseas model and product reading surfaces must present substantive Chinese capability summaries without requiring expansion. Reuse exact canonical model evidence and source-bound reviewed paraphrases; unknown capabilities remain explicitly unknown. Never use release classification/date as a substitute for an explanation or infer platform limits from native model specs. Production collection and Pages use the same payload gate as PR validation.
