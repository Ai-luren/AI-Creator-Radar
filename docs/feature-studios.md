# 可售卖功能清单（feature studios）

目标：每出一个新模型（图片、视频、音频、大语言模型），能很快回答它能串进 Renoise 的哪个可售卖功能，比如一键短片、Anime 工作室、代码成片。做法参考 Higgsfield 把新模型包装成 Studio 的方式。

- 配置：`config/feature-studios.json`，每个功能包含：
  - `pitch`：一句话卖点；
  - `surfaces`：走画布（canvas）、Cutting Room 剪辑台（cutting-room）还是 MCP / 外部 Agent（mcp）；
  - `chain`：按步骤列出用到的模型类别、候选模型族（ID 取自 `site/data/models.json`）和 Renoise 已有的 skill（ID 取自 Renoise skills 的 `/INDEX.md`）；
  - `competitorRefs`：竞品同类功能的官方或报道链接，以及观察日期；
  - `focusTopics`：对应 `config/focus-topics.json` 的标签。
- 代码：`scripts/feature_studios.py`。`validate` 检查模型族、标签、链接和日期；`studios_for_model(doc, family_id)` 给出新模型能用在哪些功能里，留给阶段 2 的机会卡使用。
- 边界：候选模型族只说明「可以考虑」，不代表 Renoise 已接入或实测过。竞品条目只记事实和链接。
- 当前 10 个功能：一键短片、一键剧本/分镜、短剧/漫剧工作室、Anime 工作室、代码成片/动效工作室、营销/广告工作室、电影镜头/3D 虚拟片场、Agent 剪辑台、数字人口播、Skill/MCP 生态。
