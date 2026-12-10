# 记忆空间前端评审（对照成熟产品）

> 日期：2026-12-10
> 范围：`apps/ios/Sources/Views/MemoryView.swift`、`RootView.swift`、`Companion/`
> 参考：Apple Photos（Memories / People）、Day One、Things 3、Linear、SoulLink、
> Luminora、My Fish
> 状态：评审结论已部分落到代码；未做的列在 §6

## 1. 现状：做对的

- **后端权威**：只渲染 Gateway 投影，不持久化、不本地合并、不生成时间。
- **关系语言**：亲密度映射为「刚认识 / 渐渐熟悉 / 很熟了 / 很重要的人」，不显示 XP。
- **分寸**：没有渐变、发光、玻璃叠玻璃；发丝线 + 暖纸底，符合陪伴产品的安静基调。
- **状态完整**：加载骨架、部分失败弱提示、全失败重试、空态文案，不是「暂无数据」。
- **可访问性起点**：语义字号、44pt 目标、装饰元素隐藏。

## 2. 对照成熟产品的差距

| 维度 | 成熟产品 | 我们原来的问题 | 处理 |
|---|---|---|---|
| 列表节奏 | Day One 用左侧日期列；Things 3 用标题 + 发丝线 | 日期埋在 chip 里，像设置页 | **改**：日期列（日号 + 月） |
| 时间线 | Apple Photos 按年/月分组，On This Day 粘性表头 | 一条平坦列表 | **改**：按年月分组 |
| 人物 | Apple Photos People 圆形头像网格 | 纯文字卡片，没有「人」的感觉 | **改**：首字圆形头像，主人置顶 |
| 首日体验 | Consumer Craft：不要让首日看到空首页；给一个 CTA | 全是「还没有…」 | **改**：统一空态 Hero + 「去和她说句话」 |
| 列表密度 | Things/Linear：结构靠排版，不靠卡片堆 | 每个区块都套卡片 | **改**：记忆列表去卡片，发丝线分隔 |
| 数据量 | 首屏取足够条目 | 每类 20 条 | **改**：50 条（Gateway 上限） |
| 键盘/Tab | 切走时应收起键盘 | 切到记忆页键盘可能残留 | **改**：聊天 `onDisappear` 失焦 |
| 详情 | 点条目有详情/来源 | 条目不可点 | 未做，需设计来源展示 |
| 搜索 | Photos/Things 都有搜索 | 无 | 未做，需后端 query 或明确「本地筛选」 |
| 分页 | 下拉/加载更多 | 固定 50 条 | 未做，端点暂无 cursor |
| 回看 | 「一年前的今天」 | 无 | 未做，需要服务端聚合 |
| 写作/编辑 | Day One 可写；Luminora 可改 | 只读 | 按计划留给 C2 受控写 |

## 3. 本轮已改

1. **日期列记忆列表**：左侧日号（serif）+ 月，右侧正文与标签；去掉外框卡片。
2. **时间线按月分组**：`2026年12月` 小标题，组内保留服务端顺序。
3. **人物卡头像**：首字圆形头像，主人排第一，其次按互动次数。
4. **首日空态 Hero**：鱼形标记 + 一句解释 + 「去和她说句话」，直接切回聊天 Tab。
5. **取数上限 50**：减少「明明有却看不到」。
6. **切 Tab 收键盘**：避免键盘悬在记忆页上；聊天输入聚焦时隐藏 Tab 栏，给输入区留出高度。
7. **可访问性**：记忆行/时间线行/人物卡合并朗读；日期不再被隐藏；头像与时间线圆点隐藏。
8. **重新进入刷新**：Tab 切回时按 30 秒 TTL 重新拉取，`.task` 只负责首屏。
9. **大字体适配**：人物网格改为 `adaptive`，AX 字号下自动变一列。
10. **截断诚实**：达到 50 条时显示「已显示最近 50 条」，不假装是全部。

## 4. 仍然值得做（下一轮）

| 优先级 | 项 | 说明 |
|---|---|---|
| P1 | 记忆详情 sheet | 展示全文、标签、来源（`source`/`via`）与日期；不出网络也能做 |
| P1 | 时间线「一年前的今天」 | 先客户端从已加载数据筛，标为本地回看；后续服务端聚合 |
| P1 | 搜索 | 先在已加载 50 条内做本地筛选，并明确提示范围 |
| P2 | 粘性分月表头 | 条目变多后再上 `pinnedViews`，现在会显得吵 |
| P2 | 骨架微光 | 当前静态骨架够用，避免无意义动画 |
| P2 | 人物详情 | 与人物墙共享数据，展示印象/互动来源 |
| P3 | 图片/表情记忆 | 等 Wave D 媒体与协议 v1 |

## 5. 后端权威的边界（保持不变）

- Aurabot 是唯一权威；Gateway 只读投影，60s TTL；iOS 30s 内存缓存。
- 分组、排序、关系语言是**表现层**，不改变数据。
- 任何编辑/删除必须走 C2 受控写；v1 不提供入口，避免「看起来能改，其实没保存」。

## 6. 参考

- Apple Photos Memories/People 设计：<https://www.macrumors.com/guide/ios-18-photos/>
- On This Day 的年分组与粘性表头：<https://www.macstories.net/tag/photos/>
- Day One 设计评审：<https://ixd.prattsi.org/2026/09/design-critique-day-one-iphone-app/>
- Things 3 字阶与留白：<https://www.aiwebstyle.com/styles/things-3.html>
- 首日空态与「模型化已填充状态」：<https://raw.githubusercontent.com/vasilyu1983/AI-Agents-public/refs/heads/main/frameworks/shared-skills/skills/software-ui-ux-design/references/consumer-craft-patterns.md>
- 后端权威 + 本地投影：<https://www.strv.com/blog/two-writes-for-every-tap-optimistic-ui-in-offline-first-apps>
