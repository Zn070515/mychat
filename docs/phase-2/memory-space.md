# iOS 记忆空间：只读投影 v1

> 状态：Implemented（2026-12-10，iOS 只读）
> 关联：`docs/phase-2/ARCHITECTURE.md` §8/§12、`docs/phase-2/bridge-spike-2026-12-10.md`
> 代码：`apps/ios/Sources/Companion/`、`apps/ios/Sources/Views/MemoryView.swift`

## 1. 研究结论

从 Day One、Apple Photos Memories、SoulLink、Luminora、Murmur、Sakana My Fish
等产品与设计评审里收敛出的四条：

1. **按关系组织，不按数据库表组织。** 分「关于你 / 最近记住的 / 一起走过 / 人物」，
   而不是「facts / insights / timeline」这类实现名词。
2. **用关系语言，不展示 XP。** 亲密度不显示数值，显示「刚认识 / 渐渐熟悉 / 很熟了 /
   很重要的人」。
3. **记忆是索引，不是日志。** 时间线给日期与一句摘要，不做无限长的流水；卡片密度要低，
   避免每段一张卡。
4. **少而可信。** 空态写成「她还在慢慢认识你」，不写「暂无数据」；每个入口都能回到
   「这是大肥鱼记住的」。

## 2. 页面结构

```text
记忆
├── Header        我们的故事 / 更新于 HH:mm · 由大肥鱼维护
├── 关于你        insights（每个对象一张卡，最多 6 条）
├── 最近记住的    memories（单容器 + 发丝线分隔）
├── 一起走过      timeline（圆点 + 日期 + 一句摘要）
├── 人物          persona-overview 两列卡片
└── 尾注          记忆由大肥鱼维护，这里只做展示
```

交互：

- 下拉刷新强制重新拉取；`task` 首次加载。
- 30 秒内存 TTL，只用于切 Tab 时避免重复请求。
- 加载中：三块安静的骨架，不做扫光动画。
- 部分失败：保留已取到的区块，顶部一条弱提示。
- 全部失败：一张卡说明原因 + 重试按钮。
- Dynamic Type 使用语义字号；点击目标 ≥44pt；空态文案不依赖颜色。

## 3. 数据映射（只读）

| 区块 | Gateway 端点 | Aurabot 来源 |
|---|---|---|
| 关于你 | `/v1/companion/insights` | `memory.insights` |
| 最近记住的 | `/v1/companion/memories` | `memory.list` |
| 一起走过 | `/v1/companion/timeline` | `memory.timeline` |
| 人物 | `/v1/companion/persona-overview` | `memory.personaOverview` |
| （预留）情绪 | `/v1/companion/mood` | `mood.state` |

解码对字段名做了容错（`text/content/fact`、`at/createdAt/time`、字符串或数字时间戳），
因为 Aurabot 的条目结构可能随版本演进；缺字段时降级为占位文案，而不是整页失败。

## 4. 后端权威规则

1. **Aurabot 是唯一权威**；Gateway 只做白名单只读投影，60 秒 TTL。
2. **iOS 不持久化记忆内容**，不写入 SwiftData，不做本地合并或去重。
3. iOS 只缓存 30 秒用于切 Tab；下拉刷新与首次进入都直接读投影。
4. 所有时间戳来自服务端；客户端不生成「记忆时间」。
5. 记忆的修改/删除不在 v1：等 C2 的受控写接口、审计与确认流程。

## 5. 与聊天页的关系

- `RootView` 用 TabView 承载「聊天 / 记忆」；聊天的 WS 在切到记忆页时保持连接，
  但 `isConversationVisible=false`，通知恢复正常展示。
- 记忆页不触发任何写操作，不会影响发送队列或投递状态。

## 6. 后续

- 条目详情：展示来源消息、可解释性（为什么想起这件事）。
- C2：置顶、修正、删除；删除后缓存立即失效。
- 共同时间线的「一年前的今天」回看。
- 小窝：情绪向量与 purpose 状态（只读）复用同一投影模式。

## 7. 参考

- Day One 设计评审：<https://ixd.prattsi.org/2026/09/design-critique-day-one-iphone-app/>
- 记忆时间线研究（PhotoClock）：<https://clab.iat.sfu.ca/pubs/Chen-Memory-DIS2023.pdf>
- 日记/记忆页面设计提案：<https://github.com/doublew6/riji-agent/blob/f09d2c14e2f9dd8f3151c821e5208acf89d02fd6/docs/design/ios-pages-2026-10-14/proposal.md>
- 投影权威原则：<https://github.com/OmniNode-ai/knowledge_base/blob/cb724907605ed9a1c6ba1b574168153080a0d2a7/pivots/PIVOT-0002-dashboard-authority-collapse.md>
- 后端权威 + 本地投影：<https://www.strv.com/blog/two-writes-for-every-tap-optimistic-ui-in-offline-first-apps>
