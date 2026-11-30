# 第三轮独立事实抽检（2026-11-30）

冻结快照：`6e1e9905c29abecebbc93be18675e19ec206c7d7` 的 `site/data/model-releases-30d.json`（37 条记录）。以首轮和第二轮未逐条审过的九个型号记录为补充样本；不是预注册、随机或代表性抽样。实际直接读取厂商模型卡、发布文章和更新日志，不使用本站采集输出作为真值。9 个版本记录对应 7 个发布事件组，部分是以前审核过的同批型号，因此不宣称新增 9 个独立事件。仅判定精确型号、日期和已公开阶段；未验证每项技术参数、地区覆盖、API 实际调用或全球首次可用时间。

| 固定记录 ID | 原快照日期 / 类型 | 直接原文和复核 | 判定 |
|---|---|---|---|
| tencent-hy-mt-hy-mt3-1-8b-20261124 | 2026-11-24 / official-model-card | [腾讯型号发布说明](https://huggingface.co/tencent/Hy-MT3-7B) 的 News 与 Model Links 分别列出日期和 1.8B 权重型号。 | 一致 |
| tencent-hy-mt-hy-mt3-30b-a3b-20261124 | 2026-11-24 / official-model-card | [腾讯型号发布说明](https://huggingface.co/tencent/Hy-MT3-7B) 同批列出 30B-A3B，Hugging Face 与 ModelScope 权重开放。 | 一致 |
| gpt-gpt-6-2-chat-20261123 | 2026-11-23 / official-model-card | [系统卡](https://deploymentsafety.openai.com/gpt-6-2-chatgpt/preparedness-assessment) 日期与 [ChatGPT 官方更新日志](https://help.openai.com/he-il/articles/6825453-chatgpt-release-notes) 一致；聊天版本开始向指定付费用户逐步开放，与 11月17日 Work/Codex 预览分开。 | 一致 |
| ovhcloud-olala-olala-v1-0-summarise-20261119 | 2026-11-19 / official-model-card | [独立型号模型卡](https://huggingface.co/OVHaiLLM/Olala-v1.0-summarise) License 表明确该日及 open weights；仅核实型号、日期及开放权重阶段，未另验托管 API。 | 一致 |
| google-gemini-4-neon-20261118-gemini-4-neon | 2026-11-18 / official-model-card | [模型卡](https://deepmind.google/models/model-cards/gemini-4-neon/) 发布日期与 [发布公告](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/) 的当日逐步开放一致。不同服务与订阅资格不能混同。 | 一致 |
| sensenova-loop-loop-9b-20261117 | 2026-11-17 / official-release | [商汤官方公告](https://www.sensetime.com/cn/news/sensenova-loop-9b-20261118-1059) 页面正文明确 11月17日正式版发布，权重与代码开放；URL 内日期字样不是正文日期。 | 一致 |
| official-eleven-scribe-v3-20261109 | 2026-11-09 / official-release | [ElevenLabs 官方日志](https://elevenlabs.io/docs/changelog/2026/11/9) 确认录制音频转写型号当日 API 可用，不把后续博客日期当作首次 API 可用。 | 一致 |
| official-eleven-scribe-v3-live-20261109 | 2026-11-09 / official-release | [同一官方日志](https://elevenlabs.io/docs/changelog/2026/11/9) 确认实时转写型号同期可用，非医疗版本。 | 一致 |
| gpt-image-gpt-image-2-6-sunburst-20261104 | 2026-11-04 / official-release | [OpenAI 原文](https://openai.com/index/introducing-images-2-6/) 同日明确 Sunburst API 可用；与 Flare 同一发布事件，独立版本核查不重复计算事件。 | 一致 |

九个版本记录在上述有限范围内均一致，无确认错误。七个事件组非独立随机样本，不将 9/9 与旧审核简单相加，也不改写首轮机器可读样本及 P1 门禁。另复查第二轮 Ling-3.2-air：官方模型卡与 11月23日提交历史仍支持型号与仓库活动，但创建/上传与公众开放不能等同；维持原未决判定。未尝试重复访问被拒的 X 原帖。

## 生产验收快照

`system-audit.json` 在 2026-11-30 08:50:22 UTC：结构错误 0，同阶段事件召回 8/8（原文 6/8），45/46 官方模型信源两小时内有成功记录；竞品本轮成功读取 3，新增实质近期记录 0。SenseNova U1.6 已进入专项队列但尚无成功查询记录。AIHOT 定向查询成功，AIPick 定向查询出现单次超时，保留退避。Gemini 产品分析仍为旧版 5 请求 0 接受超时状态。不能据此判定后续恢复成功。

外部正式站点与系统审计 JSON 的访问检查未成功，不能认证 Pages 部署或页面可用性。及时性、独立样本代表性和生产发布门禁继续保留。此次只补充事实审查记录，不改变运行代码、权威模型数据、调度或 CI 策略。
