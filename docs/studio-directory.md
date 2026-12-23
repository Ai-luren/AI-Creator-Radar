# 剪映和 CapCut 的工作室（2026-12-23 新增）
竞品功能页新增「有哪些工作室」，列出剪映和 CapCut 的工作室、剪辑 Agent、技能、插件和 AI 小工具，全局搜索也能找到。

- **人工核对的清单**：`config/app-update-sources.json` 里的 `studioDirectory`。逐个打开看过再写，`checkedOn` 是核对日期；`login: true` 表示登录后才能看到。
- **自动盯新增**：来源 `capcut-studio-nav` 每 12 小时读一次 CapCut 官网菜单（工作室、插件、可选模型），`jianying-model-hub` 每 6 小时读一次剪映 Hub 模型广场。首次读到的内容只作为底数，之后新出现的才算「新发现」。
- 官网不写上线日期，所以页面只写第一次看到的日期。
- 登录后才能看到的入口、剪映 Skill 广场里的单个技能不会自动更新，需要人工再看。
