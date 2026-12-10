# Phase 0 Kickoff：可重复验证的开发基础设施

> 状态：设计已批准，可进入执行
> 日期：2026-12-09
> 输入：根目录 [`kickoff.md`](../../kickoff.md)（第三轮外部依赖选型）
> 定位：本文档是交给执行 Agent 的工程契约，不是产品需求文档
>
> 执行状态（2026-12-10）：Wave A 本地骨架已完成（A1 / A3 / A5 部分 / A6 代码）。
> 公开仓库（A2）已创建；CI 已实跑：server-ci 绿，**P0-01 通过**（macos-15-arm64 / Xcode 16.4 / XcodeGen 2.49.0）；**P0-02 通过**（iLoader 2.4.3 / iPhone 16 Pro / iOS 27.3 beta；覆盖安装数据保留）。
> **P0-08 通过**（本地 + ECS/WireGuard 热点 + ECS 全栈）：DSH + Aurabot 已迁到 ECS 常驻，经 OneBot v11 WS 完成私有文本双向消息，未登录 QQ。
> **P0-09 / P0-10 通过**（本地 + ECS 全栈文本链路）：purpose 定时主动消息可达；客户端重连、gateway 重启、Aurabot 停机补发、双中断恢复均无重复/丢失。
> **ECS 全栈已部署**：gateway + DSH + Aurabot 均 systemd enabled，gateway 只绑 `10.66.66.1:18080`；**P0-11 通过**（gateway ≈ 62 MiB，DSH+Aurabot ≈ 276 MiB，2C2G 可跑；完整 build 需 4 GB 或在本地构建）；**P0-06 部分通过**（iPhone 蜂窝 HTTP/握手；WS 待 App 或 `/test-ws`；校园以太网封 WireGuard）。
> 正式产品方向：全部常驻 ECS 24/7，本地只做开发/验证。客户端接入改为 **公网 8443 自签 TLS + 证书固定 + 客户端证书无感鉴权**（ADR-005/006，取代 ADR-000 的 WireGuard 方案与手填 token），WireGuard 降为开发/备用；**P0-03 通过**（日志/截图/崩溃导出；锁屏时截图为全黑，需先亮屏）；**P0-04 通过**（真机 UI 树/点击/输入/发送：`Hello` seq 30 → bot seq 31）；**P0-12 收口**（gitleaks 55 commits 0 命中、npm audit 0、依赖已冻结、Dependency Graph 已启用；仅 SideStore 续签结论随 P0-05）；**24h soak 未执行**，以 ECS 6h 有界观测替代；**P0-05 进行中**（SideStore 0.7.0 已安装；它不管理 iLoader 装的 App，需用 SideStore 重装 MyChat 后手动刷新）；**P0-07 失败并降级**（用户拒绝 Bark，改为前台/存活期本地通知；离线通知红项，阻塞 Phase 1 的离线提醒）；**P0-06 通过**（真机蜂窝经公网 8443 完成 App 端到端，mTLS + 证书固定，无 VPN、无 token）。
> 证据见 `acceptance/wave-a-local.md`、`acceptance/P0-01.md`、`acceptance/P0-02.md`、`acceptance/P0-06.md`、`acceptance/P0-08.md`、`acceptance/P0-09.md`、`acceptance/P0-10.md`、`acceptance/P0-11.md`、`acceptance/dsh-p1-patches.md`、`../infra/ecs/DEPLOY.md`。

---

## 0. 一句话

Phase 0 不交付聊天产品。它交付一套**能重复证明外部依赖确实可用**、并已用**最小垂直切片跑通协议**的工程基础设施。产品开发从 Phase 1 开始。

---

## 1. 出口标准（Exit Criteria）

Phase 0 只有同时满足以下六条才算结束：

1. **P0-01 ~ P0-12 全部有验收记录**：通过，或明确失败并记录原因与降级方案。不允许「没测」。
2. **两段式垂直切片可复现**：CLI 段（本机环回）+ 真机段（iPhone 蜂窝 → ECS）。若某一段因外部依赖标红，允许用已记录的降级版本（如 stub bot）复现，并在记录中明确标注降级。
3. **CI 全绿**：服务端 typecheck + test 在 Windows 与 Linux 均通过；iOS 构建产出可下载的未签名 IPA artifact。
4. **依赖清单完成**：`docs/phase-0/dependencies.md` 记录来源、版本/commit、许可证、信任级别、锁定位置。
5. **高权限工具审查完成**：Aurabot 插件、iLoader、SideStore、iphone-cli、LocalDevVPN 有单独审查记录。
6. **仓库无 secret**：gitleaks（或等价扫描）通过；Apple 凭据、设备配对文件、运行数据从未进入 git。

**红项规则**：某条 P0 失败时，验收记录必须同时写明「降级方案 / 换方案 / 阻塞哪些 Phase 1 功能」，不能只写失败原因。红项不等于 Phase 0 自动失败，但对应功能不得声称可用。

| 红项 | 直接阻塞 |
|---|---|
| P0-01 / P0-02 | 真机客户端交付 |
| P0-03 / P0-04 | Agent 自动化回归、真机诊断 |
| P0-05 | 7 天后的真机持续可用性（需人工重签） |
| P0-06 | 真机蜂窝访问 |
| P0-07 | 离线通知 |
| P0-08 | AI 陪伴核心（最大阻塞） |
| P0-09 | 主动行为 |
| P0-10 | 消息可靠性；Phase 1 不得开工 |
| P0-11 | 资源结论；影响是否迁 DSH |
| P0-12 | 不得发布或继续扩大依赖面 |

---

## 2. 非目标

以下内容**不属于 Phase 0**，出现即视为范围膨胀：

- 完整聊天产品、会话列表、联系人多选、群聊。
- 富媒体（图片、语音、文件）、表情包、语音合成。
- 情绪系统、人格调优、长期记忆策略的产品化。
- Aurabot 全部 QQ 平台功能迁移（QQ 空间、群管理、好友关系等）。
- 自动续签的工程承诺（只验证手动刷新）。
- 自建 NAT 穿透、自建 APNs、自建推送链路。
- 修改 DSH 内核，或自行实现 Agent Runtime。
- 实现完整 OneBot v11 规范或 QQ 协议模拟器。
- 数据库服务化（Redis/PostgreSQL）、容器编排（K8s）。

---

## 3. 硬约束

| 约束 | 含义 | 违反示例 |
|---|---|---|
| 零新增固定成本 | 只用免费额度与已有设备 | 购买 macOS 云主机、私有仓库 CI 分钟 |
| Windows 开发 | 日常开发在 Windows 11 完成 | 要求本地装 Xcode |
| iPhone 原生体验 | 客户端是 SwiftUI 原生 App | 用 PWA 替代原生客户端 |
| 复用成熟项目 | 不自研 Agent Runtime / 推送 / VPN | 自己写 LLM loop、自己实现 APNs |
| 公开源码、私有数据 | 公开仓库只放代码 | 提交聊天记录、API key、配对文件 |
| 不登录 QQ | Aurabot 走私有 OneBot 网关 | 用 NapCat 登录真实 QQ 账号 |
| DSH 只做最小补丁 | Aurabot 以插件方式接入；内核补丁仅限 ADR-003 范围 | 重构 DSH 核心循环、改 session 格式 |
| 供应链可追溯 | 锁定来源与版本，审查高权限工具 | 直接 `npm i` 未锁定版本 |

---

## 4. 系统架构与协议

### 4.1 组件与部署

```
┌─────────────────────────┐
│ iPhone / CLI 客户端      │  SwiftUI + SwiftData + URLSessionWebSocketTask
│                         │  （CLI 为 Node/TS，切片第一段使用）
└───────────┬─────────────┘
            │ HTTP + WS（Bearer token；WireGuard 提供加密）
            │ 经 WireGuard 私有网络
┌───────────▼─────────────┐
│ 阿里云 ECS 2C2G/3Mbps    │  Fastify HTTP + ws + better-sqlite3
│ gateway                 │  OneBot 兼容网关 + Bark 通知适配
│                         │  systemd 单进程
└───────────┬─────────────┘
            │ OneBot v11 正向 WebSocket（Universal；HTTP RPC 可选）
            │ 经 WireGuard 私有网络
┌───────────▼─────────────┐
│ 主力 Windows 电脑        │  DeepSeek Harness
│ DSH + Aurabot 插件       │  人格 / 记忆 / 情绪 / 主动行为 / 语音
└─────────────────────────┘
            │
            └── HTTPS ──> Bark（Finb/bark-server 或官方服务）──> APNs
```

- 原有 ArtFlow 服务器不参与本系统。
- Phase 0 先在本机把 gateway 与 Aurabot 放在同一台 Windows 上走 `127.0.0.1`，验证协议后再把 gateway 部署到 ECS。**协议故障与网络故障必须分开排查。**
- DSH + Aurabot 是否最终迁到 ECS 属于部署优化，不影响本阶段协议设计。
- **传输决策（Phase 0）**：客户端与 gateway 之间使用 `http://` / `ws://`，由 WireGuard 提供加密与网络隔离，不额外做 TLS。理由：自签证书 + ATS 例外会引入与 Phase 0 目标无关的复杂度；公网 TLS/域名属于 Phase 1。
- **ATS 方案**：在 WireGuard 配置中给 ECS 分配一个内部 DNS 名（如 `gateway.mychat.internal`），iOS 只对该域名做 ATS 最小例外（`NSExceptionAllowsInsecureHTTPLoads`），不使用 IP 直连。Release 构建**不得**使用 `NSAllowsArbitraryLoads`；例外方案在 D1 前以 ADR 记录并说明移除条件。

### 4.2 数据流

**上行（用户 → 大肥鱼）**

```
客户端 POST /v1/messages（带 client_msg_id）
  → gateway 幂等写入 messages + outbox
  → gateway 将消息合成为 OneBot `message` 事件
  → 通过正向 WS 推送给 Aurabot
  → Aurabot 处理（人格/记忆/情绪）
```

**下行（大肥鱼 → 用户）**

```
Aurabot 调用 send_private_msg（或等价 API）
  → gateway 写入 messages + inbox（按 OneBot message_id 去重）
  → gateway 通过 WS 推送 message.created 给在线客户端
  → 客户端不在线时：写 Bark 通知（默认不含正文）
```

**主动消息**

```
Aurabot 主动触发（定时/情绪/事件）
  → 同样走 send_private_msg → gateway → 客户端
  → 与用户消息共用同一持久化与推送链路
```

### 4.3 客户端协议 v0（契约来源：`packages/protocol`）

协议契约 = **JSON Schema + 共享 fixtures**。TS 与 Swift 各自实现，CI 用同一组 fixtures 做兼容性测试；Phase 0 不做代码生成，避免引入额外工具链。

仅定义 Phase 0 需要的字段，后续演进走 ADR。

| 接口 | 方法/路径 | 说明 |
|---|---|---|
| 发送 | `POST /v1/messages` | body: `{client_msg_id, conversation_id, type:"text", text}`；按 `client_msg_id` 幂等 |
| 历史 | `GET /v1/messages?after=<seq>&limit=50` | 返回 `{messages, next_cursor}` |
| 实时 | `WS /v1/stream?after=<seq>` | 推送 `message.created`；支持断线按 seq 续传 |
| 健康 | `GET /healthz` | 不进业务鉴权，仅本机/WireGuard 内可达 |

**消息对象（v0）**

```ts
type Message = {
  id: string;              // 服务端生成，稳定唯一
  seq: number;             // SQLite 自增，单调递增，用于游标
  conversation_id: string; // Phase 0 固定单会话
  direction: "in" | "out"; // 相对 bot：in=用户→bot, out=bot→用户
  sender: "user" | "bot";
  type: "text";
  text: string;
  client_msg_id?: string;  // 上行幂等键
  bot_message_id?: string; // OneBot message_id，下行去重键
  created_at: string;      // ISO 8601
};
```

**语义约定**

- `POST /v1/messages` 返回 `{message}`；同一 `client_msg_id` 重复提交时返回已存在的消息，且**不重复向 Aurabot 推送事件**。
- `POST` 成功仅表示消息已持久化并入 outbox；Aurabot 暂时不可用不改变响应，由 outbox 有上限重试。投递状态 Phase 0 不暴露给客户端。
- `seq` 是全局单调递增游标，不按会话分组；客户端只依赖 `seq > after` 续传，不假设连续整数。
- `GET /v1/messages` 的 `after` 省略等价于 `0`；`limit` 默认 50，最大 200。
- `conversation_id` 在 Phase 0 固定为 `"main"`；多会话属于 Phase 1。
- `WS /v1/stream` 不带 `after` 时只推送新消息；带 `after` 时先补发 `seq > after` 的历史，再进入实时推送。
- `created_at` 一律使用 UTC 的 ISO 8601 字符串。
- 错误统一为 `{ "error": { "code": string, "message": string } }`；Phase 0 客户端协议只定义 `UNAUTHORIZED`、`INVALID_REQUEST`、`CONFLICT_REPLAY`（同一 `client_msg_id` 但内容不同）、`INTERNAL`。上游 OneBot 的错误走它自己的 `status/retcode`，不混进客户端错误码。
- HTTP 状态映射：成功 200；`INVALID_REQUEST` 400；`UNAUTHORIZED` 401；`CONFLICT_REPLAY` 409；`INTERNAL` 500。`client_msg_id` 完全相同则返回 200 + 已存在消息。
- 输入限制：请求体上限 16 KB；`text` 上限 4000 字符；超限返回 400，不做截断。
- `/test-ws` 只在开发/验收环境启用，生产关闭；页面不内嵌 token。

**鉴权与传输**

- `Authorization: Bearer <GATEWAY_TOKEN>`；`X-Device-Id: <device_id>`。
- Phase 0 使用单 token + device_id，不做多用户/多租户；`X-Device-Id` 仅用于区分设备，不作为安全边界。
- token 只从环境变量读取；日志中脱敏；**不得出现在命令行参数**（进程列表可见）。
- 客户端与 gateway 之间必须走 WireGuard 私网。绑定地址：本机阶段只绑 `127.0.0.1`，ECS 阶段只绑 `wg0`；任何阶段都不绑 `0.0.0.0`，`/healthz` 同样如此。
- iOS 端只对 gateway 内部域名做最小 ATS 例外；禁止在 Release 配置中使用 `NSAllowsArbitraryLoads`。

### 4.4 OneBot 边界（关键约束）

- **方向（B1 已确认）**：Aurabot 作为 OneBot v11 正向 WebSocket 客户端连接 gateway，gateway 扮演「OneBot 实现端」：gateway 推送事件，Aurabot 调用 action。依据：`src/onebot/client.js` 的 `createOneBotClient` 与 `gateway: 'onebot'` 配置。
- **WS-only 可行**：Aurabot 的 `httpUrl` 为空时，action 调用自动走 WS。Phase 0 先实现 **WS Universal（事件推送 + action 请求/响应）**；HTTP RPC 只作兼容补充，不是必需。详见 `docs/phase-0/aurabot-onebot-surface.md` 与 ADR-002。
- **只实现被调用的子集**：`docs/phase-0/aurabot-onebot-surface.md` 已按 commit `18a2f68` 扫描，列出实际调用位置与 Phase 0 范围。最小集是 `get_login_info` + `send_private_msg` + 私有文本事件。
- **事件字段合成**：gateway 需按 OneBot v11 合成 `self_id`、`user_id`、`message_id`、`raw_message` 等字段；Phase 0 使用虚构固定值（如 `self_id=10000`、`user_id=10001`），写入 fixtures，不使用真实 QQ 号。
- **API 返回结构**：按 OneBot v11 返回 `status / retcode / data`；`send_private_msg` 返回 `message_id`，gateway 用它做下行去重。
- **OneBot 鉴权**：OneBot 侧使用独立 access token（环境变量），与客户端 `GATEWAY_TOKEN` 分离；按 OneBot v11 的 `Authorization: Bearer` / `access_token` 方式校验；Aurabot 配置同一 token；日志脱敏。
- **不实现完整 QQ 模拟器**，不连接腾讯服务器，不登录 QQ。
- 未扫描到的 API 一律返回受控错误（`retcode` + 可读 message），不允许静默成功。
- OneBot 端口只绑定 WireGuard 地址或 `127.0.0.1`，绝不 `0.0.0.0` 暴露公网。

### 4.5 通知边界（Bark）

- 首版使用现有 Bark 服务测试；正式使用再评估 ECS 自托管 `Finb/bark-server`。
- 默认通知文案固定为：`大肥鱼给你发来了一条新消息。`
- 是否携带正文由环境变量控制，**默认关闭**；不得把完整聊天记录交给外部通知服务。
- 「客户端离线」的判据：该 `device_id` 当前没有活跃 WS 连接。Phase 0 只有一个设备。
- 通知做最小防抖：同一设备 10 秒内最多一条 (可配置)；防抖不是安全控制，只避免刷屏。
- Bark key 只从环境变量读取，不进入仓库或日志。
- 通知失败不得阻塞消息持久化与 WS 推送；最多重试 2 次，仍失败则丢弃并记日志。

### 4.6 存储约定

- **路径**：开发 `./data/mychat.db`（gitignored）；生产 `/var/lib/mychat/mychat.db`（`0600`，属主 `mychat`）。
- **PRAGMA**：`journal_mode=WAL`、`busy_timeout=5000`、`foreign_keys=ON`、`synchronous=NORMAL`。
- **迁移**：用 `PRAGMA user_version` 顺序迁移；任一迁移失败即拒绝启动，不留半迁移状态。
- **表**：
  - `messages`：`seq INTEGER PRIMARY KEY AUTOINCREMENT`、`client_msg_id UNIQUE`、`bot_message_id UNIQUE`。
  - `outbox`：状态机 `pending / sent / failed` + 重试计数 + 最后错误；重试时复用同一合成 OneBot `message_id`，便于 Aurabot 侧去重；最多重试 5 次（指数退避），超限标 `failed`。
  - `inbox`：OneBot 事件去重键 + 处理状态。
- **备份**：生产每日用 SQLite `.backup` 或 `VACUUM INTO` 到同机独立目录，保留 7 天。
- **单实例**：启动时对 DB 同目录的 `.lock` 文件加排他锁；第二个进程拒绝启动，避免两个 gateway 同时抢 OneBot 连接与写库。
- **日志**：默认不记录消息正文与 token；需要排查时只在本地临时开启，并在验收记录中注明。

---

## 5. 仓库与工程基线

### 5.1 目录结构

```
MyChat/
├── apps/
│   ├── gateway/            # Fastify + ws + better-sqlite3
│   │   ├── src/
│   │   │   ├── http/       # 客户端 HTTP API
│   │   │   ├── ws/         # 客户端 WS 推送
│   │   │   ├── onebot/     # OneBot v11 实现端子集
│   │   │   ├── store/      # SQLite + outbox/inbox
│   │   │   └── notify/     # Bark 适配
│   │   └── test/
│   └── ios/                # SwiftUI App
│       ├── project.yml     # XcodeGen
│       └── Sources/
├── packages/
│   └── protocol/           # JSON Schema + 共享 fixtures + TS 类型
│       ├── schema/
│       ├── fixtures/
│       └── src/
├── tools/
│   └── cli/                # 切片第一段客户端
├── infra/
│   ├── wireguard/          # 配置模板，不含密钥
│   ├── systemd/            # gateway.service 模板
│   └── scripts/            # 部署与验证脚本
├── docs/
│   └── phase-0/
│       ├── KICKOFF.md
│       ├── dependencies.md
│       ├── acceptance/
│       └── adr/
├── .github/
│   ├── workflows/
│   └── dependabot.yml
├── .gitignore
├── .env.example
└── README.md
```

### 5.2 工具链与版本策略

| 组件 | 策略 |
|---|---|
| Node.js | 24 LTS；`.nvmrc` + `package.json#engines` 固定大版本 |
| 包管理 | npm workspaces（Node 自带，不额外引入 pnpm） |
| TypeScript | 严格模式；`tsc` 编译到 `dist`，测试用 Node 内置 `--test` |
| better-sqlite3 | 固定版本；Windows 与 Linux 都要跑测试 |
| XcodeGen | 版本固定在 CI 与本地文档中；**Windows 不生成工程，CI 生成** |
| Pulse | SPM 固定版本（`Package.resolved` 提交） |
| GitHub Actions | 全部固定到完整 commit SHA；Dependabot 负责升级 PR |

**版本冻结规则**：第三轮调研给出的版本号只是候选。**只有 P0 实测通过后才写入 `dependencies.md` 并冻结**；在此之前文档中标注「候选」。

**本机运行时例外**：Wave A 允许在本机更高版本 Node 上搭骨架；CI 与 `.nvmrc` 仍固定 24。该例外记录在 `adr/001-local-node-runtime.md`，Node 24 实测通过前不得把 24 标为「已冻结」。

**与 DSH 的运行时隔离**：DSH 使用它自己的 Node 版本与依赖树，gateway 使用 Node 24 + 独立 `node_modules`；两者不共享运行时，也不互相 `npm link`。同机并行不构成版本冲突，但验收记录要分别写明各自版本。

### 5.3 CI 策略

**`server-ci.yml`**

- 矩阵：`ubuntu-latest` + `windows-latest`。
- 步骤：`npm ci` → `npm run typecheck` → `npm test`。
- 附加 job：gitleaks 扫描（与平台矩阵无关）。
- 触发：`apps/gateway/**`、`packages/**`、`tools/cli/**`、workflow 自身。

**`ios-build.yml`**

- Runner：优先实测调研所述 `xcode-27`；不可用则退到 `macos-15` 或 `macos-26`，并记录实际 runner 与 Xcode 版本。
- 步骤：安装固定版本 XcodeGen → `xcodegen generate` → 在 iOS Simulator 跑至少一条 XCTest → `xcodebuild -sdk iphoneos -configuration Release CODE_SIGNING_ALLOWED=NO build` → 打包 `Payload/*.app` 为未签名 `.ipa` → 上传 artifact，`retention-days: 1`。
- 测试：`xcodebuild test -destination 'platform=iOS Simulator,name=iPhone 16'`；XCUITest 在 Phase 0 只要求一条冒烟用例。
- 触发：仅 `apps/ios/**`、`packages/protocol/**`、workflow 自身。
- `concurrency`：同分支新构建自动取消旧构建。
- **禁止**在 Actions 中保存 Apple Account 登录凭证、证书私钥或设备配对文件。
- **iOS 迭代闭环**：Windows 上编辑代码 → push → Actions 构建 → 下载 IPA → iLoader 安装真机。Windows 本地不做 Swift 编译。

**`dependency-review.yml`**

- 在 PR 上启用依赖审查；Dependabot 开启。
- `.github/dependabot.yml` 覆盖 npm 与 GitHub Actions；Actions 升级保留版本注释，便于 SHA 更新与审查。

### 5.4 提交与文档纪律

- 一次逻辑变更一个 commit；提交信息用 `feat|fix|ci|docs|test|chore(scope): summary`。
- 每个 P0 门槛完成后，先更新 `acceptance/P0-XX.md`，再提交。
- ADR 只追加：`docs/phase-0/adr/NNN-*.md`；被取代的旧 ADR 只在标题标注，不改正文。
- 使用 `git add -A` 前必须确认 `.gitignore` 已生效；首次提交前必须完成 secret 规则。

---

## 6. 工作分解（Wave A ~ E）

### Wave A · 工程基线（不依赖任何外部服务）

| ID | 任务 | 产出 | 门槛 |
|---|---|---|---|
| A1 | 初始化 git 仓库、目录骨架、`.gitignore`、`.env.example`、README、项目 `CLAUDE.md`/`AGENTS.md`（指向本 Kickoff 与硬约束） | 可构建的空壳 | — |
| A2 | 创建公开 GitHub 仓库、分支保护（人工确认） | 远程仓库 | P0-12 起步 |
| A3 | 锁定 Node 24、npm workspaces、TS 严格模式、better-sqlite3 | 可编译骨架 | — |
| A4 | 三个 CI workflow + Actions SHA 固定 | CI 绿 | P0-01 前置 |
| A5 | 验收模板、依赖清单骨架、gitleaks（CI job 或本地脚本） | 文档与扫描 | P0-12 起步 |
| A6 | 一个最小 SwiftUI「Hello」工程 + XcodeGen + CI 出 IPA | 可下载 artifact | P0-01 |

**退出条件**：A6 的 artifact 能下载并解压；服务端 CI 在 Windows/Linux 均绿。

### Wave B · 本机环回切片

| ID | 任务 | 产出 | 门槛 |
|---|---|---|---|
| B1 | 固定 commit 克隆 Aurabot，扫描 OneBot 调用面 | `aurabot-onebot-surface.md` | P0-08 前置、P0-12 |
| B2 | 定义 `packages/protocol` JSON Schema、共享 fixtures、TS 类型与错误码 | schema + fixtures + 类型 | — |
| B3 | 实现 OneBot 实现端子集（WS Universal 优先；HTTP RPC 可选） | `apps/gateway/src/onebot` | P0-08 |
| B4 | SQLite 存储：WAL/busy_timeout/user_version、outbox/inbox、幂等与去重测试 | `store/` + 测试 | P0-10 |
| B5 | CLI 客户端：发送、历史、WS 续传；发送失败重试复用 `client_msg_id` | `tools/cli` | P0-08/10 |
| B6 | 客户端 HTTP + WS 接口、鉴权、Fastify JSON Schema 校验、体大小限制、心跳与重连、`/test-ws` 最小测试页 | `http/` + `ws/` | P0-08/10 |
| B7 | 本机环回联调脚本与记录 | `infra/scripts/demo-stage1.*` | 切片第一段 |
| B8 | 主动消息与断线/重启/重连测试 | 测试与记录 | P0-09/10 |

**退出条件**：CLI 发「你好」→ Aurabot 回复 → CLI 收到；主动消息可达；kill 进程后按 seq 续传，无重复、无丢失。

### Wave C · ECS + 网络 + 通知

| ID | 任务 | 产出 | 门槛 |
|---|---|---|---|
| C1 | ECS 部署 WireGuard 中心节点（密钥不入库、防火墙只开 UDP + SSH）；Windows 与 iPhone 入网 | 可 ping 通的私网 | P0-06 |
| C2 | gateway systemd 部署：只绑 wg0、`After=wg-quick@wg0`、独立用户、0600 env、NoNewPrivileges、日志轮转、备份 timer | 线上单进程 | P0-11 |
| C3 | Bark 适配器（默认不含正文） | `notify/` | P0-07 |
| C4 | iPhone 蜂窝网络访问 gateway（HTTP + WS） | 验收记录 | P0-06 |
| C5 | 资源采样：内存、CPU、磁盘、出网带宽 | `acceptance/P0-11.md` | P0-11 |

**退出条件**：iPhone 关闭 Wi-Fi 后仍能访问 gateway；MyChat 未运行时 Bark 可达；资源数据完整。

### Wave D · iOS 真机（D1/D2 可与 C 并行；D6 依赖 C 完成）

| ID | 任务 | 产出 | 门槛 |
|---|---|---|---|
| D1 | SwiftUI 单会话界面、SwiftData、WS 客户端（应用层 15s 心跳 / 指数退避重连 / 游标）、发送失败按 `client_msg_id` 重试、以服务端 `seq` 为准去重、Pulse（仅 Debug）、ATS 最小例外、fixtures 兼容测试；token 存 Keychain（首次启动输入），主机/端口用 gitignored `.xcconfig`；iOS 17+；前后台切换按游标重连 | `apps/ios` | — |
| D2 | CI 出未签名 IPA（固定 derivedDataPath 定位 `.app`） | artifact | P0-01 |
| D3 | iLoader 签名安装、覆盖安装数据保留 | 记录 | P0-02 |
| D4 | SideStore + LocalDevVPN 手动续签 | 记录 | P0-05 |
| D5 | pymobiledevice3 日志/截图/崩溃 + iphone-cli UI 树/点击/输入 | 记录 | P0-03/04 |
| D6 | 真机端到端：收、发、Bark | 记录 | 切片第二段 |

**退出条件**：真机在蜂窝网络下完成一次双向文本；MyChat 未运行时收到 Bark；诊断与 Agent 操作各有一次成功记录。

### Wave E · 供应链复核与收尾

| ID | 任务 | 产出 | 门槛 |
|---|---|---|---|
| E1 | 完成 `dependencies.md` 全部条目与版本冻结 | 清单 | P0-12 |
| E2 | 高权限工具审查（Aurabot / iLoader / SideStore / iphone-cli / LocalDevVPN） | 审查记录 | P0-12 |
| E3 | 暴露面检查：OneBot、DSH 管理面、gateway 端口 | 检查表 | P0-12 |
| E4 | gitleaks 历史扫描 + 最终报告 | 报告 | 出口标准 |

---

## 7. 验收门槛执行手册

每条记录写入 `docs/phase-0/acceptance/P0-XX.md`，模板见 `_template.md`。记录必须包含**原始命令与原始输出**，不接受「已验证」。

### P0-01 · 官方构建链

- **前置**：A2 公开仓库；A6 的最小 iOS 工程已推送。
- **步骤**：推送触发 `ios-build.yml`；下载 artifact；解压校验 `.ipa` 内存在 `Payload/*.app`。
- **通过**：Actions 成功；artifact 可下载；记录 runner 标签、Xcode 版本、构建耗时。
- **注意**：若 `xcode-27` 标签不可用，记录实际标签，并以实测为准，不照抄调研假设。

### P0-02 · 签名安装

- **前置**：D2 产出的未签名 IPA（构建链与 P0-01 相同）；D1 中包含「写入一条本地测试数据」的构建；iLoader 与测试 iPhone。
- **步骤**：iLoader 用个人 Apple ID 签名安装 → 在 App 内写入一条本地测试数据 → 用同 bundle id 覆盖安装新 build → 确认数据仍在。
- **通过**：两次安装成功；覆盖安装后数据保留；记录 iLoader 版本、设备型号、iOS 版本。
- **注意**：免费账户描述文件 7 天有效；不承诺自动续签。

### P0-03 · 真机诊断

- **前置**：pymobiledevice3 安装；Apple 移动设备驱动；设备信任配对；iOS 17+ 需先建立 RSD tunnel（管理员权限）。
- **步骤**：用 pymobiledevice3 完成三项：读取系统/App 日志、抓取屏幕截图、列出并导出崩溃报告。具体子命令以 `--help` 实测为准，写入记录。
- **通过**：三项均成功，且证据文件路径可追溯。

### P0-04 · Agent 操作

- **前置**：iphone-cli 可用；设备已连接；Developer Disk Image 已挂载（具体方式以 iphone-cli 实测为准）。
- **步骤**：读取 Accessibility Tree → 定位 App 内输入框与发送按钮 → 点击输入框 → 输入文本 → 点击发送 → 用截图确认。
- **通过**：UI 树可读；点击与输入生效；至少完成一次「输入并发送」。
- **注意**：iphone-cli 是实验工具，失败不阻塞构建链，但必须记录失败现象。

### P0-05 · 续签

- **前置**：SideStore + LocalDevVPN；已安装的 App。先确认 SideStore 能识别并管理该 App（iLoader 安装的 App 可能不在 SideStore 管理列表；若不能，改走 SideStore 安装并记录实际路径）。
- **步骤**：记录当前描述文件到期时间 → 在 SideStore 手动刷新 → 再记录到期时间。
- **通过**：刷新后到期时间确实延长；记录 SideStore 版本与遇到的问题。
- **注意**：自动续签、快捷指令触发**不是**通过条件；后台自动续签现状写入「已知限制」。

### P0-06 · 网络

- **前置**：ECS、WireGuard 中心节点、Windows peer、iPhone peer。
- **步骤**：iPhone 关闭 Wi-Fi，仅蜂窝 → 用 Safari 访问 `http://gateway.mychat.internal/healthz` → 用 gateway 提供的最小测试页 `/test-ws` 建立一次 `ws://` 连接（App 尚未就绪时）→ App 就绪后再补一次真实 WS 消息。
- **通过**：蜂窝下 HTTP 与 WS 均成功；记录运营商、延迟、UDP 是否被限制。WS 的真实消息收发可在 D6 复验。
- **注意**：若 WireGuard 与 LocalDevVPN 冲突，记录切换步骤；可把 Tailscale 作为备用方案另行记录。

### P0-07 · 通知

- **前置**：Bark key、gateway Bark 适配器。
- **步骤**：分别在前台、后台、MyChat 被划掉、锁屏四种状态触发通知（Bark 是独立接收端，Phase 0 不依赖 MyChat 运行）。
- **通过**：MyChat 未运行与手机锁屏时能收到通知；默认文案不含聊天正文；通知失败不影响消息入库。
- **预期差异**：MyChat 在前台/后台且有活跃 WS 时不推 Bark 属设计行为，只验证消息到达；重点看未运行与锁屏两种状态。

### P0-08 · AI 接入

- **前置**：B1 扫描完成；DSH + Aurabot 在 Windows 可启动；gateway 本机运行。
- **步骤**：Aurabot 配置 `gateway: "onebot"`、`botQQ: "10000"`、`snowluma.wsUrl: "ws://127.0.0.1:<port>/onebot/v11/ws"`、`wsToken`；`httpUrl` 可留空。gateway 返回的 `get_login_info.user_id` 必须是 `10000`。→ CLI 发送一条文本 → 等待回复。全程不登录 QQ。
- **通过**：双向各一条文本成功；记录 Aurabot commit、DSH 版本、实际调用的 OneBot API 清单。
- **降级**：Aurabot 不可用或不支持该接入方式时，用 stub bot 验证 gateway，P0-08 标红，不阻塞其他门槛。

### P0-09 · 主动行为

- **前置**：P0-08 通过；Aurabot 主动消息配置可触发。
- **步骤**：在无用户输入的情况下触发一次主动消息（按 Aurabot 自身机制）。
- **通过**：客户端收到主动消息；记录触发条件与延迟。
- **降级**：若 Aurabot 主动行为在无 QQ 场景不可触发，记录根因并标红，不伪造。

### P0-10 · 生命周期

- **前置**：B4/B5/B6/B8 完成。
- **步骤**：依次执行——本机用 kill gateway/Aurabot 模拟中断，真机用飞行模式/断网 30 秒；恢复后客户端重连。
- **通过**：消息总数与内容一致；无重复 `client_msg_id` / `bot_message_id`；按 seq 续传无空洞；失败消息在 outbox 有明确状态（验收时直接查库）。
- **注意**：下行去重依赖 Aurabot 重试时复用同一 OneBot `message_id`；上行重试由 gateway 复用同一合成 `message_id`。若实测发现任一侧每次重试都生成新 ID，记录为已知限制，并在 Phase 1 评估应用层幂等。

### P0-11 · 资源测试

- **前置**：C2 部署完成。
- **步骤**：记录空载 10 分钟与用 CLI 脚本连续发送 100 条消息期间的内存、CPU、磁盘、出网带宽；记录 systemd 当前 `MemoryMax/CPUQuota`（未设置则写「未限制」），测量后再给建议值。
- **通过**：数据完整；给出 2C2G/3Mbps 下的余量结论；是否可再跑 DSH 只做观察，不作为本阶段结论。

### P0-12 · 供应链

- **前置**：A5、E1、E2。
- **步骤**：核对 `dependencies.md` 全部条目；确认 Actions 均 pin SHA；运行 gitleaks；抽查测试夹具、日志与截图是否含真实聊天/个人信息；检查高权限工具审查记录；从公网扫描 ECS 端口（nmap 或在线端口检测）确认只开放 UDP 与 SSH。
- **通过**：无未知来源依赖；无 secret；高权限工具均有结论；OneBot/DSH 管理面不暴露公网。

---

## 8. 两段式垂直切片

切片是 P0-01/02/06/07/08/09/10 的**集成验收**，不新增第 13 条门槛。

### 8.1 第一段：CLI + 本机环回

**拓扑**：Windows 本机，gateway + DSH + Aurabot 全部 `127.0.0.1`。

**步骤**

1. 启动 DSH + Aurabot，按 B1 结论配置 OneBot 连接（默认 Aurabot 正连 `ws://127.0.0.1:<port>`）。
2. 启动 gateway，确认 `/healthz` 正常。
3. CLI 发送「你好」，记录发出的 `client_msg_id`。
4. 等待 Aurabot 回复，确认 CLI 收到 `message.created`。
5. 触发一次主动消息，确认 CLI 在无输入时收到。
6. kill gateway 30 秒后重启（本机环回下断网不影响 `127.0.0.1`），CLI 重连，确认历史与推送无重复、无丢失。

**通过**：以上 6 步全部有原始日志；提供一条命令或脚本可重放（`infra/scripts/demo-stage1.*`）。

### 8.2 第二段：真 iPhone + ECS + 蜂窝

**拓扑**：iPhone（蜂窝）→ WireGuard → ECS gateway → WireGuard → Windows Aurabot。

**步骤**

1. 从 D2 产出的未签名 IPA（与 P0-01 同一条构建链）取包，用 iLoader 安装到真机。
2. iPhone 关闭 Wi-Fi，仅蜂窝，确认 WireGuard 已连接。
3. App 内发送「你好」，确认 Aurabot 回复并显示。
4. 将 App 划掉，用 CLI 以另一个 `device_id` 发一条消息（或触发 Aurabot 主动消息）产生下行回复，确认锁屏 Bark 可见。
5. 断网/重连一次，确认消息不重复、不丢失。

**通过**：5 步全部有截图/日志；记录设备型号、iOS 版本、运营商、构建 commit。

---

## 9. 风险登记

| 风险 | 影响 | 触发信号 | 应对 |
|---|---|---|---|
| Aurabot 仓库不可用或 OneBot 调用面不符 | P0-08 失败 | clone/扫描失败；Aurabot 不支持外部网关 | 用 stub bot 验证 gateway；P0-08 标红；找替代插件需新 ADR |
| OneBot 连接方向与推断相反 | B3 返工 | 扫描发现 Aurabot 是服务端而非客户端 | 先产出角色映射，再调整连接方向与启动顺序；消息模型不变；记录 ADR |
| SideStore 无法管理 iLoader 安装的 App | P0-05 失败 | SideStore 列表中没有该 App | 改走 SideStore 安装；或改用 AltStore 类工具，需新评估 |
| pymobiledevice3 在 iOS 17+ 需要 RSD tunnel/管理员权限 | P0-03 受阻 | 设备可见但无法读取日志/截图 | 先单独验证 tunnel；失败则记录，改用设备端 Console/崩溃报告或其它子命令 |
| iOS ATS 拦截明文 HTTP | 真机无法连 gateway | 请求直接失败、无网络日志 | 只对 gateway 内部域名做最小例外；失败再评估自签 TLS + pinning |
| DSH + Aurabot 在 Windows 上资源/依赖问题 | 本机切片受阻 | 启动失败、内存溢出、Node 版本冲突 | 记录最小复现；必要时独立 venv/Node；不修改 DSH 内核 |
| GitHub Actions 免费额度/runner 标签变化 | P0-01 受阻 | workflow 失败、分钟数超限 | 公开仓库 + 路径过滤 + 取消旧构建；改用可用 runner 标签并记录 |
| SideStore 自动续签不稳 | 真机长期可用性 | 到期未续、快捷指令失败 | 只承诺手动刷新；把自动续签列为已知限制 |
| WireGuard 与 LocalDevVPN 冲突 | P0-06 受阻 | 同一时间只能启用一个 VPN | 分时切换并记录；Tailscale 作为备用网络另行评估 |
| iphone-cli 样本少 | P0-04 不稳定 | 无法连接、UI 树为空、点击无效 | 仅实验工具；失败不阻塞构建链，改用 pymobiledevice3 诊断 |
| ECS 所在地区网络/备案要求 | 公网服务不可用 | 端口被限制、备案要求 | Phase 0 不暴露公网业务端口，只开 WireGuard UDP 与 SSH；合规问题单独确认 |
| 公开仓库泄露运行数据 | 隐私事故 | secret 扫描告警 | `.gitignore` 先行；gitleaks；公开仓库只放源码 |

---

## 10. 供应链准入机制

| 约束 | 实现 |
|---|---|
| 来源可追溯 | 只从官方组织或已核实维护者仓库获取 |
| 版本可复现 | 锁定 Release / Git SHA / lockfile / `Package.resolved` |
| 构建可审计 | Actions 固定完整 commit SHA |
| 凭证隔离 | Apple Account、设备配对文件只在可信本地环境 |
| 依赖审计 | `npm audit`、Dependabot、Dependency Review |
| 权限最小化 | Aurabot 使用独立工作区与受限工具权限 |
| 更新控制 | 核心依赖通过兼容性测试后才升级 |
| 网络隔离 | OneBot、DSH 管理接口不直接暴露公网 |

**高权限工具清单**（必须单独审查并记录结论）：`aureth-labs/dsh-aurabot-qq`、`nab138/iloader`、`SideStore/SideStore`、`LocalDevVPN`、`HyunSeob/iphone-cli`。审查项：来源、许可证、发布渠道、可接触的凭证/工作区、已知问题、锁定版本。

---

## 11. 执行顺序与里程碑

```
A ──> B ──> C ──> D6
│     │     │
│     └─────┴──> 切片第一段（B 末）
│
├──> D1/D2（可与 B/C 并行）
│
└──> E（在 C/D 证据齐全后收口）
```

| 里程碑 | 内容 | 判定 |
|---|---|---|
| M0 | 仓库 + CI + 最小 IPA | P0-01 通过 |
| M1 | 本机环回双向 + 主动 + 生命周期 | P0-08/09/10 通过；切片第一段 |
| M2 | ECS + WireGuard + Bark | P0-06/07/11 通过 |
| M3 | 真机安装 + 端到端 | P0-02/03/04/05 通过；切片第二段 |
| M4 | 依赖冻结 + 供应链收口 | P0-12 通过；出口标准全满足 |

**Phase 1 门禁**：只有 P0-08/09/10 通过且切片第一段可复现，才启动产品开发；P0-01/02/06/07 可在 Phase 1 并行补齐，但不得对外声称真机可用。

---

## 12. 执行规则（给 Agent）

1. **一次只推进一个 Wave 内的任务**；每个任务结束立即更新对应验收记录。
2. **DSH 内核只做 ADR-003 范围内的最小补丁**；Aurabot 只作为插件接入，不重构核心循环。
3. **不实现未被 Aurabot 调用的 OneBot 端点**；未知调用返回受控错误。
4. **凭证隔离**：服务端 / Bark / WireGuard 凭证只从环境变量读取；iOS token 存 Keychain（首次输入），主机/端口用 gitignored `.xcconfig`；不写入源码、日志、测试夹具、README。
5. **失败先记录再降级**；不静默改需求、不伪造通过。
6. **版本只在实测通过后冻结**；文档中的候选版本不得当成结论。
7. **不把外部项目宣传当事实**；一切以本机实测与源码为准。
8. 需要人工确认的动作（创建公开仓库、修改 ECS 安全组、签名安装、Apple 登录）先停下询问，不擅自执行。
9. **停止条件**：Aurabot 需要登录 QQ 才能工作、或需要绕过平台风控时，立即停止并上报，不自行变通。
10. **PII 边界**：测试夹具、日志、截图使用虚构数据；不把真实聊天记录、设备标识、个人信息提交进公开仓库。
11. **证据边界**：日志脱敏后入库；含个人信息或设备标识的截图只本地保存并在验收记录中写路径，不提交。

---

## 附录 A · 依赖白名单

| 类别 | 项目 | 状态 |
|---|---|---|
| AI 核心 | `deepseek-ai/deepseek-harness` | 正式采用 |
| AI 插件 | `aureth-labs/dsh-aurabot-qq` | 集成验证后采用 |
| 协议 | `botuniverse/onebot-11` | 协议标准 |
| iOS | `swiftlang/swift`、SwiftUI、SwiftData | 正式采用 |
| iOS 工程 | `yonaskolb/XcodeGen` | 正式采用 |
| iOS 调试 | `kean/Pulse` | 调试依赖 |
| 构建 | GitHub Actions / Xcode | 正式采用 |
| 真机诊断 | `doronz88/pymobiledevice3` | 正式采用 |
| Agent 操作 | `HyunSeob/iphone-cli` | 真机验证后采用 |
| 签名安装 | `nab138/iloader` | 正式采用 |
| 续签 | `SideStore/SideStore` + LocalDevVPN | 续签工具 |
| 后端 | Node.js 24 LTS、TypeScript、Fastify、ws、better-sqlite3 | 正式采用 |
| 网络 | WireGuard | 网络验证后采用 |
| 通知 | `Finb/Bark`；`Finb/bark-server` | 采用 / 可选自托管 |
| 备用 | `saya-ch/dsh-mobile`、`n8n-io/n8n`、Tailscale、`xtool-org/xtool` | 非必要依赖 |

**明确不纳入首版**：Slipway、XWinCode、SideTap、WebDriverAgent、Appium、NapCat、SnowLuma、Flutter、React Native，以及未经验证的第三方 IPA 构建模板。

---

## 附录 B · 需人工确认或提供的事项

| 事项 | 说明 | 何时需要 |
|---|---|---|
| 公开 GitHub 仓库 | 所有者、仓库名、是否公开源码 | Wave A / A2 |
| 许可证 | MIT / 其它 / 暂不授权 | Wave A / A2 |
| Apple ID | 仅用于本地 iLoader 签名；绝不进 CI | Wave D / D3 |
| ECS 访问 | 公网 IP、SSH、安全组 UDP 端口 | Wave C / C1 |
| 测试 iPhone | 型号、iOS 版本、配对方式 | Wave D / D3-D5 |
| WireGuard 客户端 | 是否允许在 iPhone 与 Windows 安装 | Wave C / C1 |
| 网络合规 | ECS 所在地对 UDP/自建网络的要求 | Wave C / C1 |
| Bark key | 测试用 key，或是否自托管 | Wave C / C3 |
| Bundle ID | iOS App 唯一标识；覆盖安装依赖它保持不变 | Wave D / D1 |
| DeepSeek API Key | DSH 已有；确认可用与额度 | Wave B / B1 |
| 内部 DNS 名 | WireGuard 内 gateway 主机名（如 `gateway.mychat.internal`） | Wave C / C1 |

---

## 附录 C · 与第三轮调研的差异

- 调研建议「先建设可重复验证的开发基础设施」；本文档把它具体化为 Wave A-E 与 12 条门槛。
- 调研中的版本号、runner 标签、Aurabot 能力均视为**候选事实**；只有 P0 实测通过后才冻结。
- 本文档新增「两段式垂直切片」作为集成验收，但不新增第 13 条门槛。
- 本文档明确：Aurabot 不可用时用 stub bot 验证 gateway，P0-08 如实标红，不阻塞其他门槛。
