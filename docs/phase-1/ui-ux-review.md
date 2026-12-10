# MyChat iOS UI/UX 评审与优化方案

> 状态：Wave A 已落地第一版（2026-12-10，尚未在 Mac 上编译/真机验证）
> 日期：2026-12-10
> 范围：`apps/ios`（SwiftUI，deployment target iOS 17.0）
> 关联：`docs/phase-1/BACKLOG.md` 1D「角色形象与界面打磨」、1A「消息状态可见」
> 说明：本项目当前只有 iOS 客户端与 gateway，没有 Web 前端；「前端美观度」在这里等价于 SwiftUI 视觉与交互质量。
>
> 视觉体系参考 `ArtFlow` 的两层 token（`docs/artflow-plus/frontend-design-direction.md`、
> `docs/archive/v2/specs/2026-11-12-design-token-system-design.md`）：8 级字号、8 级间距、
> 5 级圆角、发型线而非阴影、强色只给主操作。落地文件：
> `apps/ios/Sources/Design/MCTheme.swift`、`Sources/Models/ChatRow.swift`、
> `Sources/Views/{BrandAvatar,TypingIndicator}.swift`、重写后的 `ContentView.swift`。
> 待验证项见文末「实施状态」。

## 0. 结论摘要（按性价比排序）

| # | 问题 | 影响 | 成本 |
|---|---|---|---|
| 1 | 白字配 `Color.teal` 气泡，对比度约 1.9–2.6:1 | 正文不可读，明确违反 WCAG AA | 改 2 个 Color token |
| 2 | 发送按钮可点区域只有约 30pt | 低于 44pt 最小命中区，移动中易误触 | 1 行 `.frame` |
| 3 | 任何新消息都强制滚到底，用户上翻读历史会被拽回 | 读长消息时体验最差的一类干扰 | 引入「是否在底部」判断 |
| 4 | 失败重试是「重试全部」而非「重试这一条」（`GatewayClient.swift:103`） | 一条坏消息拖累整个队列，用户无法取舍 | 小改队列 API |
| 5 | 错误文案直接透出 `localizedDescription` / `HTTP 500` | 英文技术串、无行动指引 | 加 `SendFailure` 映射 |
| 6 | 消息无分组、无日期分隔、无发送状态 | 像 demo，不像可长期使用的 IM | 中等 |
| 7 | 机器人侧无头像/形象/在线感，输入中无指示 | 陪伴产品的「在场感」缺失（1D 目标） | 中等 |
| 8 | 深色模式下机器人气泡（`systemBackground`）与分组背景几乎同色 | 气泡边界消失，层级塌陷 | 换语义色 |
| 9 | 前台且正在看会话时仍弹本地通知 | 打断阅读，信任感下降 | 加可见性判断 |
| 10 | 无 VoiceOver 消息播报、气泡未合并、无 Reduce Motion 分支 | 无障碍不达标（1D 出口标准） | 中等 |

一句话方向：**先把「可读性 + 不打断 + 状态可见」做对，再做品牌与动效**。当前的实现骨架（`safeAreaInset` 放输入栏、`defaultScrollAnchor(.bottom)`、乐观发送、持久化待发队列）方向是对的，问题集中在视觉 token 和交互细节。

---

## 1. 现状盘点（代码级）

`ContentView.swift` 目前是一个单会话聊天页：

- 结构：`NavigationStack` → `ScrollView` + `LazyVStack`；输入栏用 `.safeAreaInset(edge: .bottom)`。
- 滚动：`.defaultScrollAnchor(.bottom)` + 三个 `onChange` 强制 `scrollTo`。
- 气泡：`Color(.systemBackground)`（机器人）/ `Color.teal`（自己），圆角统一 16，白字。
- 时间：间隔 > 300s 插一条纯文本分隔。
- 待发：`PendingMessage` 行，`ProgressView` 或红色感叹号；点感叹号调用 `retryPending()`。
- 顶部：标题 + 4 种连接状态的圆点文字。
- 错误：`client.lastError` 以 `.caption2` 红字贴在输入栏下方。
- 空态：图标 + 一行字，`padding(.top, 120)`，位于滚动内容内部。

已经做对、不要退化的点：

- `safeAreaInset` 放输入栏（研究结论明确优于 `VStack` 兄弟布局，键盘弹出不会重置滚动位置）。
- `.defaultScrollAnchor(.bottom)`（键盘/尺寸变化时保持底部锚定）。
- 发送是乐观 UI：先落库 `PendingMessage` 再 flush，失败保留队首（1A 已修）。
- 文本用 `.body` 等语义字号，未硬编码 `system(size:)`（除图标）。

---

## 2. 视觉系统（Design Tokens）

### 2.1 颜色：先修可读性

现状 `bubble()` 用 `Color.teal` + `Color.white`。iOS 系统 teal 浅色约 `#00C3D0`，白字对比度约 **1.9:1**；即便是常见快照值 `#30B0C7`，也只有约 **2.6:1**。正文需要 **4.5:1**（大字 3:1）。Apple 自己的 Messages 绿气泡（2.17:1）也属于历史遗留问题，不构成可照抄的先例。

两个可选方向，二选一：

| 方案 | 气泡底色（浅色） | 文字 | 说明 |
|---|---|---|---|
| A. 深青底 + 白字（推荐） | `#0A6E76`，白字约 6.0:1 | `.white` | 品牌感强，深浅模式都好处理 |
| B. 亮青底 + 深字 | `#7FE3EA` 附近，深字约 9:1 | `#0B2B2E` | 更轻盈，但弱化「我发出的」主体感 |

配套 token（放 `Assets.xcassets` 的颜色集，避免代码里散落 hex）：

```
Accent/Brand           浅 #0A6E76   深 #4FD1DA   // 用于按钮、链接、强调
Bubble/Outgoing        浅 #0A6E76   深 #0F6B73   // 白字
Bubble/Incoming        浅 #FFFFFF   深 #26262A   // 文字用 label
Chat/Background        浅 systemGroupedBackground  深 #0C0C0E（不要纯黑）
```

深色模式规则：不要用纯黑底 + 纯白字（halation）；用 off-black（`#0C0C0E`–`#121212`）配 `#E6E6E6` 级别的文字。系统语义色会自动处理高对比度，但自定义 token 要在 Increase Contrast 下复查。

机器人气泡在深色模式下必须与背景拉开层次：现在 `systemBackground`（约 `#000`）压在 `systemGroupedBackground`（约 `#1C1C1E`）上，边界几乎不可见。改用 `secondarySystemGroupedBackground`，或加 0.5pt `Color(.separator)` 描边。

### 2.2 字体

保持系统语义字号，补两处：

- 气泡正文 `.body`（17pt）+ `.lineSpacing(2)`；行高目标 1.25–1.4。
- 时间/状态从 `.caption2`（11pt）提到 `.caption`（12pt），11pt 在深色 + 低对比下几乎不可读。
- 错误提示不要用 `.caption2` + `.red`（`#FF3B30` 在浅色约 3.5:1，小字不达标）。改成图标用红、文字用 `.primary` 或 `.secondary`。

### 2.3 间距与圆角

8pt 网格，消息流用「组内 2–4pt / 组间 12–16pt」的两级节奏：

| 元素 | 值 |
|---|---|
| 气泡内边距 | 横 12–14，纵 8–10 |
| 气泡圆角 | 18（单行自然成胶囊；多行成卡片） |
| 同人连续气泡间距 | 2–3 |
| 不同人/不同组间距 | 12–16 |
| 时间分隔上下留白 | 各 20–24 |
| 气泡最大宽度 | 屏宽 75–80% |
| 输入框圆角 | 18–20 |
| 发送按钮命中区 | 44×44 |

现在所有气泡固定 16 圆角、统一间距 6，缺少分组节奏，长对话读起来是一堵墙。

### 2.4 层次与材质

- 浅色下机器人气泡加极轻阴影（y=1, blur=2, 黑 4%）即可，不要重投影。
- 深色下用「提亮 1 级背景」+ 描边，不要用阴影。
- Liquid Glass 只用于导航层/控制层（导航栏、输入栏、菜单），**绝不**做气泡、列表卡片或玻璃叠玻璃。

---

## 3. 消息流

### 3.1 分组与分隔

需要一个 `MessagePresentation` 层（纯函数，便于测试），输出每条消息的：

- `isFirstInRun` / `isLastInRun`（同一发送者、间隔 < 5 分钟）
- `showsDaySeparator`（跨天时插入「今天 / 昨天 / 12月9日」）
- `showsTime`（首条或间隔 > 5 分钟，保留现有 300s 规则）
- 圆角：run 内相邻角从 18 收成 6–8（「咬合角」），视觉上形成一组。

时间分隔建议做成胶囊（`tertiarySystemFill` 60% + `.caption`），比裸文字更像成品。

### 3.2 气泡细节

- 尾巴：可以不做（2026 的趋势是去尾巴、更圆）。如果做，只给 run 的最后一条，圆角组合 14/14/4/14。
- 选中与复制：保留 `.textSelection(.enabled)`，再加 `.contextMenu { Button("复制") ... }`；长按菜单是聊天场景的肌肉记忆。
- 状态：发送中 / 已发送 / 失败三态显示在**最后一条**自己消息的下方右侧，用 10–11pt + 图标，不要每条都挂。
- 机器人身份：加 24–28pt 圆形头像（占位也要有），头像只出现在 run 第一条，并与气泡底部对齐。这是 1D「角色形象」的最小成本实现。

### 3.3 发送失败

现状：整行 0.7 透明度表示待发，失败时 0.5；点红色感叹号重试**全部**失败消息，并把所有 failed 改回 sending（`GatewayClient.swift:103-115`）。

建议：

- `retry(clientMsgId:)` 单条重试；长按失败气泡可「重新发送 / 删除」。
- 失败态不要靠降透明度（会连带文字对比度），改用 1pt `Color(.systemRed)` 描边 + 右下角小感叹号。
- 失败文案按原因映射，而不是 `error.localizedDescription`：

| 情况 | 文案 | 动作 |
|---|---|---|
| `URLError.notConnectedToInternet` / `networkConnectionLost` | 网络不可用，消息已保存 | 自动重试（已有），无需弹窗 |
| 超时 | 网络较慢，正在重试 | 可选「立即重试」 |
| HTTP 4xx | 网关拒绝了这条消息 | 「重试」+ 可删除 |
| HTTP 5xx | 服务暂时不可用 | 退避重试 |
| 证书/身份失败 | 设备凭据失效，请重新安装配置 | 不自动重试，避免死循环 |

同时修一个状态矛盾：HTTP 发送失败时 `state` 仍是 `.connected`，顶部显示「已连接」，底部却红字失败。应把「连接状态」和「发送健康」分开：健康时状态条收敛为一个安静的绿点（甚至只在异常时出现），异常时展开成 banner。

---

## 4. 输入区（Composer）

- **命中区**：发送按钮 30pt 图标 → `.frame(width: 44, height: 44)`，图标保持 30。
- **禁用态**：目前空白时仍显示 teal 箭头（只是 disabled），建议用 `.tertiaryLabel` 并在有内容时以 `.snappy` 弹入品牌色，减少视觉噪音。
- **发送反馈**：`.sensoryFeedback(.impact(weight: .light), trigger: sentCount)`；失败用 `.error`。不要每次点击都触发。
- **草稿**：内存里的 `draft` 在切后台后被系统回收会丢；用 `@SceneStorage("composer.draft")` 持久化。
- **键盘**：已有 `.scrollDismissesKeyboard(.interactively)` 和 `submitLabel(.send)`；补 `.onSubmit { send() }` 让回车真的能发（现在只设了 label，没有 action）。
- **整页点击收键盘**：`.contentShape(Rectangle()) + .onTapGesture` 挂在 ScrollView 上会吞掉气泡的点击/菜单手势，建议移除，靠交互式下滑收键盘即可。
- **iOS 26**：用 `if #available(iOS 26, *)` 把输入栏换成 `.safeAreaBar(edge: .bottom)`，自动获得 scroll edge effect；iOS 17–25 维持 `safeAreaInset`。不要在输入栏自己叠一层 `.glassEffect()`（会和系统材质叠成双层玻璃）。

---

## 5. 状态与反馈

### 5.1 滚动

现状：`onChange(messages.count)` 与 `onChange(pending.count)` 无条件滚到底。用户上翻读历史时，机器人一条主动消息就会把人拽回去。

改法（iOS 17 可用）：

- 维护 `@State private var isAtBottom = true`，在最后一条消息上挂 `onAppear/onDisappear` 或用 `GeometryReader` 读偏移。
- 仅在 `isAtBottom` 时自动滚到底；否则在右下角显示「↓ 新消息」胶囊按钮，点击才滚。
- 改完后可以移除大部分 `onChange` 强滚逻辑；`.defaultScrollAnchor(.bottom)` 已负责键盘与尺寸变化。
- 不要在 `LazyVStack` 上装 `scrollPosition` binding 去驱动键盘行为（实测键盘抖动），iOS 17 用 id 滚动即可。

### 5.2 输入中指示器

`GatewayClient` 目前没有「对方正在输入」事件。两条路：

1. 协议层让 Aurabot 发 `typing` 事件（正确做法，Phase 1 协议 v1 里加）。
2. 过渡方案：本地在「消息已发出、等首条回复」时显示三点动画，收到即消失。

实现注意：

- `TimelineView(.animation(minimumInterval: 1/30, paused: reduceMotion))` 驱动三点，Reduce Motion 时静止。
- 不要用 `repeatForever` 的 `.animation`，切换场景后容易残留。
- 三点气泡与机器人头像对齐，高度与普通气泡一致，避免列表跳动。

### 5.3 通知

- 前台且会话可见时**不要**再弹 banner（`willPresent` 里判断 `scenePhase == .active`），否则用户看着消息又收到同一条通知。
- 加 `threadIdentifier = "main"` 让多条归组；`content.badge` 与未读数联动；点击通知回到会话（现在没有 delegate 的 `didReceive`）。
- 权限申请不要冷启动直接弹：先发一条本地说明（或首次发送成功后）再请求。P0-07 已知限制要在设置页/首次启动明示「App 被杀后收不到通知」。

---

## 6. 空态与错误态

- 空态现在在 `LazyVStack` 内部 + `padding(.top, 120)`：会随滚动移动，且在 iPad/横屏上位置漂移。应移出列表，用 `GeometryReader` 或直接居中到可视区。
- 空态文案「还没有消息，打个招呼吧」是合格的；补一条身份提示（「大肥鱼 在线」或「消息会保存在这台设备上」），给第一次使用的人一个动作预期。
- 区分三种空：**首次使用**（邀请发送）、**加载失败**（说明 + 重试）、**正在补齐历史**（骨架/进度，而不是空白）。目前 `backfillHistory` 最多拉 50 页，期间界面完全空白。
- 错误态：一条可关闭的 banner 贴在列表顶部，包含「发生了什么 + 一个动作」，不要只在输入栏底下留一行小字。

---

## 7. 动效

- 基础：iOS 26 上裸 `withAnimation` 就是 `.smooth` 弹簧；显式指定时用 `.smooth(duration:)`（布局/出现）、`.snappy(duration:)`（按钮/开关）、`.bouncy`（仅庆祝类）。不要再用 `.easeOut(duration: 0.2)` 这种旧写法做通用过渡。
- 新消息插入：`.transition(.asymmetric(insertion: .opacity.combined(with: .scale(0.96, anchor: .bottom)), removal: .opacity))`，`.smooth(duration: 0.22)`。
- 发送按钮：按下 `.scaleEffect(0.92)` + 轻触感；成功后图标短暂变勾再复原（可选）。
- 所有自定义动效都要有 Reduce Motion 分支：交叉淡入（0.15s）或直接瞬时。
- 不要给滚动本身加自定义动画；系统滚动交给系统。

---

## 8. 无障碍

1D 出口标准要求「深色模式、大字体、空态/错误态回归通过」，目前基本没做：

- **VoiceOver**：每个气泡 `.accessibilityElement(children: .combine)`，label 组合「大肥鱼，14:32，消息内容」；新消息用 `AccessibilityNotification.Announcement(...).post()` 播报一次（不要逐字播报流式内容）。
- **Dynamic Type**：所有自定义内边距、头像尺寸、气泡圆角用 `@ScaledMetric(relativeTo: .body)`；AX 字号下头像移到气泡上方，横向不再挤占 56pt。现在 `Spacer(minLength: 56)` 在 AX5 下会把气泡压成一条竖线。
- **命中区**：发送按钮、重试图标、滚动到底按钮都要 44pt。
- **对比度**：见 2.1；同时检查「连接中」的橙色（`.orange` on white ≈ 2:1）——不要用小字。
- **Reduce Motion / Reduce Transparency / Increase Contrast**：三个开关都要手动过一遍，Liquid Glass 引入后尤其重要。
- **状态点的可访问名**：`Circle` 布局元素本身是装饰，要 `.accessibilityHidden(true)` 并给整行一个 label，否则 VoiceOver 会读「圆形」。

---

## 9. Liquid Glass 采用路线

deployment target 是 17，不能直接全量上 iOS 26 API。路线：

1. **不动**现有视觉骨架，先保证 iOS 17–25 好看（占多数测试设备）。
2. 用 `if #available(iOS 26.0, *)` 有条件启用：
   - 输入栏 `safeAreaBar(edge: .bottom)`，去自定义背景；
   - 导航栏标题区域去掉自定义背景，交给系统 scroll edge effect；
   - 主操作（发送）可用 `.buttonStyle(.glassProminent)`，但不要给气泡上玻璃。
3. 遵循「玻璃只属于导航/控制层」：不要玻璃列表、玻璃卡片、玻璃叠玻璃；同屏玻璃元素用 `GlassEffectContainer` 合并。
4. 在 Reduce Transparency 下复查：系统会自动变磨砂，但自定义半透明色不会。
5. 现有 `UILaunchScreen: {}` 是空白启动屏，默认白底，深色模式启动会闪白；补一个与聊天背景同色的启动背景（`UILaunchScreen` 的 `UIColorName`）。

---

## 10. 性能与感知

- **首屏**：冷启动先渲染本地 SwiftData 消息（已经是），`backfillHistory` 期间不要让列表空着——显示骨架或直接显示上次缓存。
- **列表**：`ForEach(Array(messages.enumerated()))` 每次渲染都会建数组；改为预计算 `[MessageRowModel]`（分组、时间、圆角都在里面），每个 body 只读 model，5k 条消息下差异明显。
- **稳定 ID**：`seq` 已是稳定唯一 id，保持；不要用 index。
- **滚动**：不要读绝对 offset 做状态判断（LazyVStack 的 offset 是估算值），用「最后一条是否可见」。
- **长历史**：目前只向上补齐到 50 页，缺「加载更早」入口；Phase 1 加一个顶部下拉/按钮。
- **图片（1B）**：缩略图先占位定高，避免加载后列表跳动（CLS 式抖动）；详情页再拉原图。

---

## 11. 实施路线图

### Wave A · 可读性与不打断（1–2 天，建议本周）

1. 颜色 token：气泡改深青底白字（或亮青底深字），深色模式气泡换 `secondarySystemGroupedBackground` + 描边。
2. 发送按钮 44pt 命中区；补 `.onSubmit`。
3. 错误文案映射 + `lastError` 在连接恢复时清空。
4. 单条重试（`retry(clientMsgId:)`）+ 失败态不再靠透明度。
5. 滚动：只在底部时自动跟随；加「↓ 新消息」按钮。
6. 移除 ScrollView 上的吞手势 `onTapGesture`。
7. 空态移出列表并居中。
8. 发送成功/失败触感反馈。

验收：浅/深色下正文对比度 ≥ 4.5:1（Accessibility Inspector）；上翻历史时收到新消息不被拽回；断网发送失败后可只重试该条。

### Wave B · 像 IM 而不像 demo（3–5 天）

1. `MessagePresentation` 分组层 + 日期分隔 + 组内/组间间距 + 咬合圆角。
2. 机器人头像 + run 首条对齐；发送状态（最后一 条）显示。
3. 输入中指示器（先本地过渡，协议事件后接）。
4. 通知：前台不弹、分组、点击回会话、权限时机。
5. 无障碍：气泡合并、新消息播报、`@ScaledMetric`、AX 字号布局。
6. 长按复制菜单。

验收：AX5 字号下无截断、无竖排气泡；VoiceOver 能按「发送者—时间—内容」顺序读完一屏；深色模式气泡边界可见（截图对比）。

### Wave C · 品牌与质感（约 1 周）

1. 大肥鱼形象（头像/空态插画/在线态）与品牌色落地。
2. 动效统一为 iOS 26 弹簧预设 + Reduce Motion 分支。
3. 有条件采用 Liquid Glass（`safeAreaBar`、导航栏、`.glassProminent`）。
4. 启动屏配色、App 图标与产品名一致性。
5. 组件拆分：`MessageBubble` / `MessageList` / `Composer` / `StatusBanner`，每个都能 `#Preview` 单独看。

验收：1D 出口标准全部过；真机 60fps（5k 条消息滚动，Instruments）；三种无障碍开关 + 深色 + AX5 截图归档。

---

## 12. 回归清单（每次改 UI 都跑）

- [ ] 浅色 / 深色 / Increase Contrast 三套截图
- [ ] Dynamic Type 默认 / AX1 / AX5
- [ ] Reduce Motion 开 / 关
- [ ] VoiceOver 走完：进入会话 → 收到消息 → 发送失败 → 重试 → 滚动到底
- [ ] 键盘弹出/收起后滚动位置不跳
- [ ] 断网发送 → 恢复网络 → 自动补发且无重复
- [ ] 上翻历史时新消息不抢滚动
- [ ] 空库首启、无网络首启、补齐历史中三种首屏
- [ ] 5k 条消息滚动帧率
- [ ] Accessibility Inspector Audit 无 error 级问题

---

## 13. 明确不做

- 不做玻璃气泡 / 玻璃卡片（违反 Liquid Glass 使用层级）。
- 不为了「好看」引入自定义字体（破坏 Dynamic Type 与中文字重）。
- 不在 iOS 17 基线上升 deployment target 来换 API；用 `#available` 分支。
- 不做流式 token 逐字动效（P0 范围内 Aurabot 不是流式；且逐字播报对 VoiceOver 有害）。
- 不在本轮改协议（typing 事件放协议 v1，与 1B 一起走）。

---

## 14. 参考

- Apple WWDC25「Build a SwiftUI app with the new design」与「Adopting Liquid Glass」：<https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass>
- SwiftUI `ScrollEdgeEffectStyle` / `safeAreaBar`：<https://developer.apple.com/documentation/swiftui/scrolledgeeffectstyle>
- SwiftUI `defaultScrollAnchor(_:for:)`：<https://developer.apple.com/documentation/swiftui/view/defaultscrollanchor(_:for:)>
- Apple「Playing haptic feedback in your app」：<https://developer.apple.com/documentation/ApplePencil/playing-haptic-feedback-in-your-app>
- Chat UI 设计（UXPin, 2026）：<https://www.uxpin.com/studio/blog/chat-user-interface-design/>
- AI 对话界面模式（2025–2026）：<https://github.com/vasilyu1983/AI-Agents-public/blob/main/frameworks/shared-skills/skills/software-ui-ux-design/references/ai-automation-ux.md>
- 消息气泡规格与 iMessage 细节：<https://github.com/mainplane-ai/mainplane/blob/main/pkg/design/components/message-bubble/spec.md>
- Apple Messages 对比度分析：<https://techreport.ngo/design-ux/apple-messages-color-contrast/>
- WhatsApp 2026 iOS 气泡改版：<https://www.macrumors.com/2026/07/28/whatsapp-redesigned-message-bubbles-ios/>
- 空态设计（SAP Fiori）：<https://www.sap.com/design-system/fiori-design-ios/v25-11/components/feedback/illustrated-message/usage>
- 感知性能与骨架屏阈值：<https://github.com/aiocean/claude-plugins/blob/main/plugins/aio-design-system/skills/aio-uiux/references/13-performance-ux/01-perceived-performance.md>
- SwiftUI 无障碍（气泡合并 / 播报）：<https://github.com/aiskillstore/marketplace/blob/main/skills/avdlee/swiftui-expert-skill/references/accessibility-patterns.md>

---

## 15. 实施状态（2026-12-10）

### 已落地（Wave A 第一版）

- **Token 层**：`Sources/Design/MCTheme.swift`，间距 2/4/8/12/16/24/32，圆角 8/12/18/6，
  动效 `.smooth(0.18/0.24)`；语义色只有一套，浅色 parchment / 深色 ink。
- **对比度**：发出气泡改为深青底白字（浅色 `#0E6B73`，约 6.2:1；深色 `#0F5E66` 配
  `#F2FBFA`，约 7:1）。系统 teal + 白字的 1.9–2.6:1 组合已移除。
- **消息流**：`Sources/Models/ChatRow.swift` 负责分组、日期/时间分隔、咬合圆角；
  连续同人在 5 分钟内成组，跨天插入「今天/昨天/M月d日」。
- **滚动**：底部哨兵 + `isAtBottom`；用户上翻时新消息不再强制拽回，改为输入栏上方的
  「新消息 / 回到底部」胶囊。移除了会吞手势的整页 `onTapGesture`。
- **输入区**：发送按钮 44×44；`.onSubmit(send)`；草稿用 `@SceneStorage` 跨启动保留；
  聚焦时描边变强调色；发送/失败分别有 `.sensoryFeedback`。
- **状态**：连接正常时导航栏只留一个绿点，异常才显示文字；发送失败文案按
  `URLError`/HTTP 映射成中文并给出行动，原始 `localizedDescription` 不再外露。
- **失败恢复**：失败气泡可单条重试（队列 FIFO，从最早失败开始），长按可删除队首，
  避免一条坏消息堵住后续发送。
- **在场感**：机器人头像（鱼形占位）、待回复时的三点输入指示（`TimelineView` +
  Reduce Motion 静止）。
- **通知**：会话可见时前台不弹 banner；通知加 `threadIdentifier`。
- **启动屏**：`LaunchBackground` 颜色集 + `UILaunchScreen.UIColorName`，深色启动不再闪白。
- **无障碍**：每个气泡合并为一个焦点单元并带「发送者—时间—内容」标签；新机器人消息在
  VoiceOver 开启且前台时播报一次；装饰性图标 `accessibilityHidden`。

### 尚未做

- iOS 26 条件式 Liquid Glass（`safeAreaBar` / `.glassProminent`）与 scroll edge effect。
- 协议层 `typing` 事件；当前指示器是本地 45s 启发式。
- 通知点击回到会话、权限说明页、角标清理。
- AX 字号下头像改到气泡上方（当前固定 28pt 槽位，AX5 仍可能偏挤）。
- 5k 条消息的 rows 缓存（当前每次 body 计算 O(n)）。
- **编译、XCTest、真机截图均未执行**（开发机是 Windows，无 Xcode）。

### 在 Mac 上的验证命令

```powershell
npm run typecheck   # 与 iOS 无关，确认没有连带破坏
cd apps/ios
xcodegen generate
xcodebuild test -project MyChat.xcodeproj -scheme MyChat \
  -destination "platform=iOS Simulator,name=iPhone 16,OS=18.5" \
  CODE_SIGNING_ALLOWED=NO
```

真机再补：浅/深色、AX1/AX5、Reduce Motion、VoiceOver、断网重发、上翻历史不被拽回。
