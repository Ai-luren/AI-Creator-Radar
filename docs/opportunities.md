# 今日机会与差距表

## 今日机会（2026-12-22 重做）
每张卡只说三件事：发生了什么、Renoise 有没有、一句「可考虑」。做什么由用户定，不写功能细节。

- 脚本：`scripts/build_opportunities.py`，在 `update-site.yml` 里排在场景方案和 Renoise 目录之后，`continue-on-error`。不联网、不调用语言模型。没有 Renoise 目录时不更新，避免把「有」写成「没有」。
- 输出：`site/data/opportunities.json`（schema `opportunities/v2`）：`picks` 是今天的最多 3 张，`cards` 是全部，`history` 记录每张从哪天开始放在最上面。
- 四种来源：
  - `gap`：竞品已上线，Renoise 没看到这一版；
  - `feature`：近 30 天至少 2 家竞品在做的同类功能（`config/feature-studios.json` 的 `trends`）；
  - `package`：Renoise 有这个模型，竞品近 14 天把它做成了场景方案（首次读取时就存在的页面不算新动作）。同时列出 Renoise 对应场景的公开页面。采集读不到的（如 TapNow 首页 banner）由人看过官方页面后，写进 `config/app-update-sources.json` 的 `reviewedObservations`，用 `packaging` 注明模型和场景；
  - `early`：7 天内发布、跟踪的竞品还没人上。
- 加一个新的功能类别要改两处：`config/feature-studios.json` 的 `trends`（机会卡、差距表）和 `site/radar-overview.js` 的 `briefFeat`（首页「几家同时在做」）。
- 人工核对的记录如果对应一条官方发布视频，在 `config/app-update-sources.json` 的记录里写 `announcementUrl`，页面就不会把同一件事显示两次。
- 只看视频、图片、音频、3D。语言、编程、实时对话和转写模型不出卡。
- 排序分：没看到的比有同系列的高，竞品越多越高，越新越高。三张先取不同来源，不够再补；同一系列（如 FLUX 3.1 Image / Video）只占一张。
- 同一张连续放 3 天、竞品和 Renoise 状态都没变，就让位给下一张；有新竞品加入会重新计算。没有够格的就不凑数。
- 展示：今日速览最上面的「今日机会」；`site/opportunities.html` 依次是今日机会、差距表、其他机会。卡片里「发现」是本站首次看到的日期，不是上线日期。

## Renoise 差距表（2026-12-22 新增）
- 回答一个问题：别家有的，我们有没有。只用公开信息，因为网站和仓库都是公开的；不放内部计划、Linear 内容和业务数据。
- `scripts/renoise_catalog.py` 每次采集读取 Renoise 官网模型页、功能页和公开插件仓库的模型选用说明，写入 `site/data/renoise-catalog.json`。某页读取失败时保留上次结果，不会把「有」变成「没有」。`firstSeen` 只记录首次读取之后新出现的条目。
- `scripts/build_opportunities.py` 据此写 `site/data/renoise-gap.json`：
  - `models`：近 30 天发布的视频、图片、音频、3D 模型。不含实时对话和转写模型；竞品只算官方记录，每家取最早一条；模型厂商自己不算接入方。
  - `features`：近 30 天至少 2 家竞品在做的同类功能（规则在 `config/feature-studios.json` 的 `trends`）；`renoisePattern` 用来匹配 Renoise 的公开功能页。
- Renoise 状态：`version` 已有这一版；`family` 有同系列、没看到这一版；`page` 有相关功能页，深度是否相当由人判断；`none` 没看到。「没看到」不等于产品里一定没有。
- 只有接入记录或首次读取后新出现的页面才有 Renoise 日期，才计算「晚几天」；插件说明里提到某模型只证明有，不当作上线日期。
- 机会卡和差距表读同一份官方记录（`official_records`）：采集事件加人工核对过的观察，后者只收品牌自己网站上的页面，媒体报道不算。
- 展示：`site/opportunities.html` 的完整表格；今日速览列出没进「今日机会」的其他差距。

## 模型包装对照（2026-12-22 新增）
- 回答一个问题：同一个模型，竞品怎么讲给用户听，我们自己的页面讲了没有。
- `scripts/renoise_catalog.py` 从官网站点地图读工作室、功能页、指南和博客（只读英文版），记下标题、简介和一二级标题；站点地图里的日期没变就不重读。菜单和正文里顺带提到的模型不算。
- `scripts/build_opportunities.py` 写 `site/data/model-packaging.json`：近 30 天竞品指南、博客和人工核对过的工作室。竞品页面的标题、简介或工具清单里点名的模型才归到那个模型，没点名的归到「不提模型、只讲能做什么的」。
- Renoise 状态：`packaged` 有功能页、指南或教程在标题里主推它；`article` 只有评测、比较或介绍文章；`scene` 有同场景页面但标题里没提它；`none` 没看到。一页官网都没读到时不更新。
- 排序：模型已有但没看到专门包装的最前，其次是模型也没看到的，最后是已经在主推的。
- 展示：`site/opportunities.html#pack`，今日速览「竞品把模型用在哪」有入口。
