# MyChat Phase 1–2 架构设计：RTOS 式协调内核与陪伴系统

> 状态：设计提案（2026-12-10），待确认后拆 ADR
> 基线：`main@23f7895`；Aurabot `aureth-labs/dsh-aurabot-qq@18a2f68`（只读核对，未联调）
> 关联：`docs/phase-1/KICKOFF.md`、`docs/phase-1/BACKLOG.md`、`docs/phase-1/ui-ux-review.md`、
> `docs/phase-0/aurabot-onebot-surface.md`、ADR-005/006
>
> **证据等级**（全文标注）：
> **A** = 本仓库已实现或有实测记录；**B** = 上游源码/文档已核对但未联调；
> **C** = 本设计的建议或外部资料，尚未验证。
>
> 本文不是路线图承诺。参数、预算、优先级与接口形状都需要在 Wave 中实测后回写。

---

## 0. 一句话

MyChat 不是「能和大肥鱼聊天的 IM」，而是**跑在 2C2G ECS 上的协调内核**：它保证消息与任务在受限资源下有界、可恢复、可观测，并把 Aurabot 已经具备的人格、情绪、记忆与自主行为**投影**到 iOS；推理与人格始终属于 DSH + Aurabot。

---

## 1. 设计结论（先给判断）

1. **ECS 负责协调，不负责推理。** Gateway/DSH/Aurabot/队列/缓存/存储常驻；LLM、TTS、ASR、视觉、生图、Embedding 一律外部 Provider，默认关闭（C）。**[A/B]**
2. **引入 SQLite 持久化任务队列**，不引入 Redis/Kafka/RabbitMQ。优先级 P0–P4，租约 + 看门狗 + 指数退避（C）。
3. **HTTP/WS 处理器只做「落库 + 入队」**，绝不在请求路径里等模型或外部 API（C）。
4. **投递语义采用 at-least-once + 消费端幂等**，不宣称 exactly-once；「WS 写入成功」不等于「Aurabot 已处理」（A 现状中的关键缺陷）。
5. **Outbox 状态必须拆层**：`transport_accepted` / `runtime_accepted` / `runtime_replied` 三个事实分开记录（A/C）。
6. **Companion Bridge 是 Aurabot 模块**，不是新内核；先只读投影，再受控写入；禁止直接改 Aurabot 运行中的数据文件（B/C）。
7. **能力协商是产品基础设施**：`GET /v1/capabilities` 返回 `available/disabled/unconfigured/degraded/unsupported/transport_only`，iOS 按能力渲染，而不是写死按钮（C）。
8. **协议 v1 采用「信封 + 消息段」**，引用回复不是媒体类型；旧 v0 客户端必须继续可读纯文本（C）。
9. **媒体拆成四种能力**：传输、生成、理解、播放。ECS 不跑模型，不等于不能发图片/语音（C）。
10. **iOS 是终端不是 Runtime**：不承诺后台常驻、APNs 或被杀后即时通知；受限的是通知交付，不是大肥鱼的自主活动（A/C）。

---

## 2. 现状基线（A）

| 组件 | 已实现 | 关键缺口 |
|---|---|---|
| `messages` 表 | `seq/id/client_msg_id/bot_message_id` 唯一约束，WAL，`synchronous=NORMAL` | `type` 仅允许 `text` |
| `outbox` 表 | `pending/sent/failed`、`attempts`、`next_at` | flusher 每秒扫 50 条；**`markOutboxRetry` 未被调用**，失败即 `break`，`attempts` 永远为 0 |
| 投递判定 | `onebot.broadcast()` 返回写入的 socket 数，>0 即 `sent` | 只代表「写进了 WS 缓冲区」，没有 Aurabot 应用层 ACK |
| `inbox` 表 | 表与 `markInbox/hasInbox` 已存在 | **src 中无调用点**；入站去重目前依赖 Aurabot 自身的 60s `message_id` 去重 |
| 客户端 WS | `after` 游标、2000 条回放上限、20s ping | 无客户端级游标持久化、无缺口检测 |
| HTTP 回填 | iOS 最多 50 页、每页 200 | 部分失败时是否推进游标缺测试 |
| 协议 | `v0`，纯文本，`MAX_TEXT_LENGTH=4000` | 无事件信封、无消息段、无附件 |
| 事件 | 仅 `message.created` | 无 `turn.*`、`delivery.*`、`mood.*` 等 |
| 任务/缓存/能力 | 无 | 全部新增 |
| Aurabot 调用面 | 仅 `get_login_info`、`send_private_msg`（OneBot） | 人格/记忆/情绪/目的未延伸到客户端 |
| iOS | SwiftData 消息 + 持久化待发队列 + UI | 四空间信息架构、媒体、能力渲染 |

**结论**：Phase 0 的 Gateway 是「一条正确的窄路」，不是可扩展的底座。Wave A 先补齐可靠性语义，Wave B 再加运行基础设施。

---

## 3. RTOS 心智模型

借用实时操作系统的调度与资源观，而不是其实现。

| RTOS 概念 | MyChat 对应 | 硬规则 |
|---|---|---|
| Task | Job（`job_type` + payload） | 每个 Job 有 deadline、attempts、idempotency_key |
| Priority | P0 交互 → P4 维护 | 严格优先级 + 老化，禁止 P3/P4 饿死 |
| ISR 上半部 | HTTP/WS handler | 只做校验、落库、入队；≤ 50ms |
| ISR 下半部 | Worker | 所有网络/模型/文件工作在这里 |
| Scheduler | 单进程协作式调度器 | Node 单线程：任何 >10ms 的同步 CPU 工作都是 bug |
| Preemption | `await` 点 + AbortSignal | 长任务必须可取消；每步检查 deadline |
| Critical section | SQLite 事务 / 每会话串行队列 | 事务 <10ms；禁止在事务里 `await` |
| Priority inversion | 维护任务持有写锁挡住 P0 | 短事务、WAL、批量写入让路 |
| Semaphore | Provider 并发上限 | 每个 Provider 独立配额 |
| Queue | 持久化 job 表 | 有界深度 + 背压，不无限堆积 |
| Watchdog | 租约过期 + 服务心跳 + systemd | 任何 lease 都必须能被回收 |
| Memory pool | 缓冲/缓存/媒体配额 | 单请求、单文件、单队列都有上限 |
| Idle task | 队列空闲时跑维护 | 备份、清理、压缩只在低负载做 |

再借三种工程理念：

- **控制面 / 数据面分离**：能力、配置、人格是控制面（低频、可缓存）；消息与任务是数据面（高频、必须可靠）。
- **Actor / 串行邮箱**：同一 `conversation_id` 的回合串行处理，避免两轮回复交叉。
- **Bulkhead + 熔断**：Provider 失败只影响对应能力，不拖垮聊天主链路。

---

## 4. 系统分层与信任边界

```text
┌──────────── iOS（终端）────────────┐
│ Chat · Home · Memory · Settings    │
│ SwiftData 队列 / 媒体缓存 / 动画    │
└──────────────┬─────────────────────┘
               │ HTTPS + WSS + mTLS（证书固定）
┌──────────────▼─────────────────────┐
│ nginx（TLS 终止、限流、mTLS 校验）  │
└──────────────┬─────────────────────┘
┌──────────────▼─────────────────────┐
│ MyChat Gateway（协调内核）          │
│ messaging · delivery · jobs · cache │
│ events · media · capabilities       │
│ companion proxy · security · store  │
└───────┬──────────────────┬──────────┘
        │ OneBot v11 WS    │ 回环 HTTP（模块 token）
┌───────▼────────┐  ┌──────▼──────────────┐
│ OneBot 适配层   │  │ Companion Bridge     │
│（已有，最小面） │  │（Aurabot 模块）      │
└───────┬────────┘  └──────┬──────────────┘
        └────────┬─────────┘
        ┌────────▼─────────────────────┐
        │ DSH + Aurabot（AI 主体）      │
        │ 人格 · 记忆 · 情绪 · 目的引擎  │
        └────────┬─────────────────────┘
                 │ 出站 HTTPS（默认关闭）
        ┌────────▼─────────────────────┐
        │ 外部 Provider：LLM/TTS/ASR/…  │
        └──────────────────────────────┘
```

信任规则：

- iOS ↔ Gateway：mTLS + 证书固定；Gateway token 只作为第二道闸（A）。
- Gateway ↔ Aurabot：只走回环；Companion 模块 token 独立于 OneBot token（C）。
- Provider：只出站；密钥只放 ECS 环境变量/凭据文件，绝不进仓库与日志（C）。
- **禁止** Gateway 直接写 Aurabot 的 JSON 状态文件；读写都走模块接口（B/C）。

---

## 5. 运行模型：任务、优先级、看门狗

### 5.1 任务分级

| 级别 | 任务 | 示例 | 目标时延 | 可降级 |
|---|---|---|---|---|
| P0 | 交互主链路 | 落库、WS 推送、投递确认 | p95 ≤ 50ms | 否 |
| P1 | 用户显式请求 | 图片上传/下载、TTS、生图、视觉理解 | 首字节 ≤ 2s，总 ≤ 60s | 可排队 |
| P2 | 自主行为 | Purpose tick 触发的消息、跟进 | 分钟级 | 可推迟 |
| P3 | 整理与归档 | 记忆整理、日记、摘要、压缩 | 小时级 | 可暂停 |
| P4 | 维护 | 备份、VACUUM、孤儿清理、日志轮转 | 天级 | 可暂停 |

**不要用队列重新调度 Aurabot 已有的 Purpose tick**（B：目的引擎自带 60s 心跳与闸门）。队列只承接跨服务、失败恢复、资源准入的任务。

### 5.2 Job 状态机

```text
queued ──claim──> leased ──run──> succeeded
  ▲                  │  │
  │                  │  └──fail──> retry_wait ──run_after──┐
  │                  │                                      │
  │                  └──lease expired──> queued（attempts+1）│
  │                                                         │
  └─────────────────────────────────────────────────────────┘
                         └──attempts >= max──> dead
任何状态 ──cancel──> cancelled
```

### 5.3 SQLite 任务表（C）

```sql
CREATE TABLE jobs (
  job_id          TEXT PRIMARY KEY,
  job_type        TEXT NOT NULL,
  priority        INTEGER NOT NULL,          -- 0=P0 ... 4=P4
  status          TEXT NOT NULL,             -- queued|leased|succeeded|retry_wait|dead|cancelled
  idempotency_key TEXT UNIQUE,
  payload         TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  max_attempts    INTEGER NOT NULL,
  run_after       INTEGER NOT NULL,          -- epoch ms
  lease_until     INTEGER,
  worker_id       TEXT,
  deadline        INTEGER,                   -- epoch ms
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  last_error      TEXT
);
CREATE INDEX idx_jobs_claim ON jobs(status, priority, run_after);
```

领取（`BEGIN IMMEDIATE`，单条原子更新）：

```sql
UPDATE jobs SET status='leased', worker_id=?, lease_until=?, updated_at=?
WHERE job_id = (
  SELECT job_id FROM jobs
  WHERE status IN ('queued','retry_wait') AND run_after <= ?
  ORDER BY priority ASC, run_after ASC
  LIMIT 1
) AND status IN ('queued','retry_wait')
RETURNING *;
```

规则：

- 租约 30s，心跳 10s；心跳失败由看门狗把 `leased` 收回 `queued`。
- 重试：`min(60s, 1s × 2^attempts) + jitter(0, 500ms)`；超过 `max_attempts` 进 `dead` 并告警。
- `idempotency_key` 冲突时返回已有 job，不重复执行。
- 同一 `conversation_id` 的 `chat.turn` 类任务串行（以会话 id 作为邮箱键）。
- 每个 Job 必须设置 `deadline`；超时由 Worker 主动取消（AbortController），不是等租约过期。

### 5.4 调度与公平

- 首版：单进程、每级一个 Worker 循环、协作式并发（P0 独立于 P1–P4）。
- 严格优先级会饿死低级别任务：当 P3/P4 等待超过 10 分钟，临时提升一级（aging）。
- Provider 并发：P1 每 Provider 1–2，媒体上传 2，其余 1。
- **优先级反转**：维护任务的大事务会阻塞 P0 写入。规则是：事务 <10ms、批量 ≤50 行、备份用 `VACUUM INTO` 的独立副本、绝不在事务内做网络/文件 IO。

### 5.5 看门狗

| 看门狗 | 触发 | 动作 |
|---|---|---|
| Job lease | `lease_until < now` | 回收为 `queued`，attempts+1 |
| Worker heartbeat | 30s 无心跳 | 标记 worker 失联，回收其租约 |
| OneBot WS | 20s ping 无 pong（A） | 断开重连；Outbox 保持 pending |
| Aurabot 模块 | 回环健康检查失败 | 能力置 `degraded`；只读接口 503 |
| 进程 | systemd `Restart=always` | 重启后从 SQLite 恢复队列 |
| 磁盘/内存 | 阈值 | 暂停 P3/P4，拒绝 P1 新任务 |

### 5.6 背压与降级阶梯

```text
正常 → 延迟 P3/P4 → 拒绝 P2（自主行为延后）
     → 暂停 P1 新任务（已排队继续）→ 只保 P0 → 503 + Retry-After
```

触发条件（建议初值，需实测）：P0 p95 > 500ms 持续 30s、job 队列 > 500、RSS > 预算 90%、磁盘 > 85%。

### 5.7 时延预算（目标，非实测）

| 路径 | 目标 |
|---|---|
| iOS 点击发送 → 本地落库 | ≤ 100ms |
| `POST /v1/messages` → SQLite commit | p95 ≤ 50ms |
| 落库 → WS 广播（在线设备） | p95 ≤ 50ms |
| 入队 → Worker 领取 | p95 ≤ 1s |
| HTTP 回填 200 条 | p95 ≤ 5s |

---

## 6. 事件与消息事务

### 6.1 事件信封（C）

```json
{
  "event_id": "evt_01...",
  "type": "message.created",
  "durability": "persistent",
  "cursor": 123,
  "occurred_at": "2026-12-10T12:00:00.000Z",
  "payload": { }
}
```

- `persistent`：消息、记忆变更、媒体就绪、投递确认——断线必须可补偿。
- `transient`：输入中、活动动画、短时状态——只走在线广播，不回放。

事件类型建议：`message.created/updated`、`delivery.accepted/failed`、`turn.started/completed/failed`、`persona.updated`、`mood.updated`、`memory.created/updated/deleted`、`media.ready/failed`、`activity.started/completed`、`job.updated`、`runtime.status_changed`。

### 6.2 投递语义

- **at-least-once**：允许重复，消费端必须幂等。
- **顺序**：同一 `conversation_id` 内按 `seq` 单调；跨会话不承诺。
- **游标**：客户端保存最后已应用的 `seq`；缺口用 HTTP 回填补齐，不推进到缺口之前。
- **幂等键**：入站用 `client_msg_id`（A 已实现），出站用 `bot_message_id`（A 已实现），事件用 `event_id`（C）。
- **禁止**：把 WebSocket 写入成功、HTTP 202、模型开始生成任意一个当成「已完成」。

### 6.3 消息事务的七个阶段（A/C）

| 阶段 | 事实 | 记录位置 | UI |
|---|---|---|---|
| S0 | iOS 本地已保存 | SwiftData `PendingMessage` | 发送中 |
| S1 | Gateway 已持久化 | `messages` + `outbox.pending` | 已发送（本地确认） |
| S2 | Aurabot 已接收 | `outbox.runtime_accepted` | 已送达 |
| S3 | 回合开始 | `turn.started` | 正在输入 |
| S4 | 回合完成 | `turn.completed` / `reply/items` | 已回复 |
| S5 | 回复已落库 | `messages`（bot） | 已收到 |
| S6 | iOS 已同步 | 客户端 `seq` | 已同步 |

现状只区分 S1/S5，而且 S2 被 `broadcast()` 冒充。Wave A 必须先拆出 `transport_accepted` 与 `runtime_accepted` 两列。

### 6.4 ACK 设计

- **通道 A（已验证）**：Bridge 模块订阅 `chat/log`；入站记录的 `mid` 等于 Gateway 的 `seq`
  （2026-12-10 实测 `37/37`），可精确标记 `runtime_state=accepted`。出站事件没有 `mid`，
  `replied` 只能按「同会话最近一条 accepted + 时间窗」近似，并配超时。
- **通道 B（过渡）**：OneBot 事件发出后，若在 T 秒内看到同一会话的 `turn.started`，视为已接收；否则标记 `unconfirmed`，不自动重发，交给用户重试。
- **禁止**：把 `send_private_msg` 的返回值当作入站消息已被处理的证明——它只证明 bot 的出站消息被 gateway 接收。

### 6.5 同步与缺口

- WS 回放上限 2000（A）；超出的部分由 iOS 用 `after` 分页补齐（A：最多 50 页）。
- 回填失败不得推进本地最大 `seq`；部分成功后只推进到连续段末尾。
- 同步期间的新消息走实时通道，按 `seq` 去重。
- 建议 Gateway 记录每个设备的 `last_ack_seq`（C），用于服务端判断补发范围，但客户端游标仍是主依据。

---

## 7. 数据、缓存与媒体存储

### 7.1 权威数据

| 数据 | 唯一权威 | 说明 |
|---|---|---|
| 消息 | Gateway SQLite | 客户端是副本 |
| 投递状态 | Gateway SQLite | 不由缓存决定 |
| 人格/记忆/情绪 | Aurabot（模块状态） | Gateway 只存投影 |
| 任务 | Gateway SQLite `jobs` | |
| 媒体文件 | ECS 文件系统 + `media` 表 | 内容哈希命名 |
| 客户端草稿/缓存 | SwiftData + 文件 | 可丢，可重建 |

### 7.2 缓存分层

| 层 | 实现 | 内容 | 失效 |
|---|---|---|---|
| L1 | Gateway 内存 LRU（≤32MiB） | 能力清单、人格摘要、状态投影 | TTL/事件 |
| L2 | SQLite 投影表 | 最近状态、同步游标、任务结果 | 写入时更新 |
| L3 | ECS 文件系统 | 图片、头像、表情、生成物 | 内容哈希，长期 |
| L4 | iOS SwiftData/文件 | 消息、媒体、记忆摘要 | 版本/容量 |

规则：缓存永远是投影，不是第二权威；记忆/人格的编辑必须先落 Aurabot，再失效缓存。

### 7.3 媒体存储

- 路径：`media/<sha256 前两位>/<sha256>.<ext>`；`media` 表记录 `id/hash/mime/size/width/height/duration_ms/owner/created_at`。
- 配额 2GiB 起步；超限先拒绝 P1，不删用户数据；孤儿（无消息引用且 >7 天）由 P4 清理。
- 上传中断留下临时文件；启动时清理 `*.part`。
- 备份：SQLite 用 `VACUUM INTO`；媒体目录用增量同步；恢复演练必须同时校验消息引用完整性。

---

## 8. Companion Bridge

### 8.1 定位

把 Aurabot 已有的陪伴能力投影成 MyChat 的产品接口：

- 不重写人格/记忆/情绪/目的引擎（B）。
- 不直接把 Aurabot 管理面板暴露给公网。
- 不让 Gateway 直接读写 Aurabot 的 JSON 状态文件。

### 8.2 已核对的接口（B，锁定 commit `18a2f68`）

| 接口 | 能力 | 备注 |
|---|---|---|
| `api.core.personas.list/read/current` | 人格正文 | 只读优先 |
| `api.core.personas.look()` | 外观、参考图 | 图片为 Buffer |
| `api.use('memory')` / `api.lazy('memory')` | `recall/list/add/update/remove/contextFor` 等 | 写操作需逐项开放 |
| `api.use('mood')` | `state/label/effects/contextLine/nudge` | `nudge` 先不开放 |
| `purpose.state/status/preview/tick/fire` | 自主行为状态与触发 | `preview` 零副作用 |
| `api.core.hub.sessions/recentMessagesOf` | 会话与原话 | 只读 |
| `api.core.hub.receiveOwnerMessage` | 外部主人输入（text/image/wav） | 仅已有会话；`originId` 不落盘 |
| `api.on('activity'/'chat/log'/'reply/items')` | 活动、流水、拆条回复 | ACK 与 UI 的数据源 |
| `api.route()` | 模块 HTTP 接口 | 管理接口可用 `access:'panel'` |
| `api.tool()` | Agent 工具 | 需权限白名单 |
| `api.every()` | 周期任务 | 不要复制 Purpose tick |
| `personaMemoryBridge` | 原生记忆桥接 | **`state: preview`**，不能当稳定 CRUD |

> 2026-12-10 只读联调已确认：情绪（`/mood/emotions`）、记忆（`/memories`、`/insights`、
> `/memory/timeline`）、人物（`/persona/overview`、`/persona/graph`）、目的
> （`/purpose/status`）可直接通过回环 HTTP 读取；`/mood/state` 当前 `moduleOff`。
> 人格正文与投递事件只有进程内 API，必须由模块投影。细节与安全发现见
> `docs/phase-2/bridge-spike-2026-12-10.md`。

### 8.3 模块形态

```text
integrations/aurabot-mychat/
├── index.mjs          # setup：注册 route/events/tool
├── capability.mjs     # 能力快照
├── persona.mjs        # 人格投影
├── memory.mjs         # 记忆只读/受控写
├── mood.mjs           # 情绪投影
├── purpose.mjs        # 目的状态、手动触发
├── activity.mjs       # 活动/回合事件
├── diary.mjs          # 私有日记（替代 QQ 空间出口）
└── delivery.mjs       # 投递确认
```

模块通过回环 HTTP 暴露 `/aurabot/api/ext/mychat/*`，Gateway 以独立 token 访问；模块只做参数校验与调用转发，不复制业务规则。

### 8.4 分阶段开放

| 阶段 | 接口 | 规则 |
|---|---|---|
| C1 只读 | persona、mood、activity、memory 查询、purpose status | 无副作用；可缓存 15–60s |
| C2 受控写 | persona 编辑、memory 删除/修正、autonomy 开关、purpose fire | 显式确认、审计日志、速率限制 |
| C3 多模态 | `receiveOwnerMessage` 的 image/wav | 仅主人会话；先做兼容性验证 |

### 8.5 安全

- 回环绑定 + 独立 bearer token（systemd 环境变量）。
- 端点白名单，**不提供通用 Aurabot API 代理**。
- 写操作记录 `actor=owner`、时间、前后摘要；不记录完整记忆正文到日志。
- 任何接口失败都返回结构化的 `provider` 错误，由 Gateway 映射成能力状态。

---

## 9. 能力协商

`GET /v1/capabilities`（C）：

```json
{
  "version": 1,
  "generated_at": "2026-12-10T12:00:00Z",
  "capabilities": {
    "chat.text": "available",
    "chat.image": "available",
    "chat.voice": "transport_only",
    "ai.vision": "unconfigured",
    "ai.tts": "disabled",
    "ai.asr": "disabled",
    "ai.image_generation": "disabled",
    "companion.memory": "available",
    "companion.mood": "available",
    "companion.autonomy": "available",
    "notification.remote": "unsupported"
  }
}
```

- 六种状态：`available / disabled / unconfigured / degraded / unsupported / transport_only`。
- 客户端规则：`disabled/unconfigured/unsupported` 隐藏入口；`degraded` 显示但置灰并说明；`transport_only` 只显示「发送/播放」，不显示「理解/合成」。
- 缓存 60s；人格/Provider 变更时主动失效。
- Provider Registry 只统一描述能力、超时、并发、费用上限与错误类型，**不是第二套模型接入体系**。

---

## 10. 协议 v1

### 10.1 信封 + 消息段（C）

```json
{
  "id": "msg_01...",
  "seq": 123,
  "conversation_id": "main",
  "sender": "bot",
  "direction": "out",
  "created_at": "2026-12-10T12:00:00.000Z",
  "segments": [
    { "kind": "text", "text": "给你看看今天的照片。" },
    { "kind": "image", "attachment_id": "att_01", "width": 1280, "height": 960 }
  ],
  "reply_to": null,
  "turn_id": "turn_01"
}
```

- `reply_to`、`turn_id` 是消息元数据，不是 `type`。
- 兼容 v0：保留 `type:"text"` 与 `text` 作为纯文本投影；含媒体的消息用 `text:"[图片]"` 之类的降级文案，旧客户端不崩。
- 附件鉴权：一次性 token 或短期签名 URL；上传/下载都校验 `conversation_id` 与设备身份。
- 限制：图片 ≤2MB（压缩后）、语音 ≤60s/2MB、单消息 ≤8 段、总字节 ≤8MB（初值）。

### 10.2 迁移

- `messages` 增列 `segments TEXT`、`turn_id TEXT`、`reply_to TEXT`；`type` 的 CHECK 扩为 `text|mixed`。
- 新字段可空；旧行回填为单 text 段。
- Gateway 先写新列，再更新 v0 投影；回滚时旧客户端仍读 `text`。

---

## 11. 媒体流水线

| 能力 | iOS | ECS | 是否依赖模型 |
|---|---|---|---|
| 传输 | 选择/压缩/上传/下载/缓存 | 存储、鉴权、消息引用 | 否 |
| 播放 | AVFoundation / 图片解码 | 无 | 否 |
| 理解 | 可选设备转写 | 调外部 ASR/视觉 API | 是（可选） |
| 生成 | 展示 | 调外部 TTS/生图 API | 是（可选） |

规则：

- **语音消息 ≠ TTS**。录音、编码、播放全部在 iPhone；ECS 只存文件。没有 ASR 时录音仍可发送/播放，只是大肥鱼不理解内容。
- 上传：先 `POST /v1/media` 拿附件 id，再 `POST /v1/messages` 引用；或单请求 multipart（二选一，首版选两步，便于重试与断点续传）。
- 下载：列表只拉缩略图（≤200KB），点开才拉原图；`Range` 支持断点。
- 3 Mbps 预算：2MB ≈ 5.3s（100%）/7s（75%）；10MB ≈ 27s/36s。因此聊天流里禁止自动下载原图。
- 生成类任务走 P1；失败保留原消息，发 `media.failed`，不阻塞聊天。
- 孤儿附件：P4 清理；先软删，7 天后物理删。

---

## 12. iOS 架构

### 12.1 四个空间

| 空间 | 职责 | 首版 |
|---|---|---|
| Chat | 消息、媒体、引用、搜索 | 已有 |
| Home（小窝） | 角色形象、生活状态、日记、互动 | Wave E |
| Memory | 关于你、共同经历、最近记忆、管理 | Wave C/E |
| Settings | 人格、自主行为、媒体能力、连接与诊断 | Wave B/E |

现有 `ContentView` 拆为 `Features/Chat`、`Features/Home`、`Features/Memory`、`Features/Settings`；`Design` 保持 token 层。

### 12.2 发送状态机（客户端）

```text
editing → queued(S0) → sent(S1) → delivered(S2) → replied(S4) → synced(S6)
                 └── failed → editing（重试/删除）
```

- 草稿持久化；发送后清空输入（IME 失焦→清空→回焦，已修）。
- 断网时排队的消息显示「待发送」，恢复后按 FIFO 重发。
- 不以「看到一条 bot 消息」作为上一条消息完成的依据（可能多条回复或不回复）。

### 12.3 生命周期与通知

- 前台：WS 实时；后台：socket 停止（A）。
- 被杀后无 APNs：重开 App 用 HTTP 回填补齐；**明确告知**这是产品限制，不用保活/第三方推送绕过。
- 本地通知只在 App 存活时有意义；会话可见时不弹 banner（已实现）。
- 动画触发必须区分「真实系统状态」（回合、任务）与「角色模拟状态」（休息、在小窝），不得伪造真实事件。

### 12.4 角色动画（不做生成模型）

首版用 SwiftUI/Core Animation/SpriteKit：呼吸、眨眼、情绪表情、思考、说话、拍一拍反馈。触发源见 5.x/8.x 的真实事件；模拟状态明确标注。

---

## 13. 2C2G 资源治理

### 13.1 预算（规划值，非压测结果）

| 项 | 预算 |
|---|---|
| 系统与基础设施 | 400 MiB |
| Gateway + Queue + Cache | 180 MiB |
| DSH + Aurabot | 450 MiB |
| 其他任务与波动 | 170 MiB |
| 保留余量 | 540 MiB |
| 合计 | 1740 MiB |

### 13.2 运行约束

| 项 | 初值 |
|---|---|
| Agent 会话 | 同会话串行 |
| 后台模型任务 | 并发 1 |
| 媒体上传 | 并发 2 |
| Gateway 内存缓存 | 32 MiB |
| 图片 | ≤2 MB |
| 语音 | ≤60s / 2 MB |
| 媒体磁盘 | 2 GiB |
| SQLite | WAL，`busy_timeout=5000`，事务 <10ms |
| 进程 | 延续少量 systemd 服务 |

### 13.3 观测

最小指标集：P0 时延、job 队列深度/年龄、outbox pending 数、WS 连接数、Aurabot 回合时延、Provider 失败率、RSS、磁盘、SQLite 大小、租约回收次数。每 60s 采样，保留 7 天；P0/P1 异常写 journald 并计入健康检查。

---

## 14. 测试与故障注入

| 领域 | 必须覆盖 |
|---|---|
| 消息 | 连续发送、重复 `client_msg_id`、断网、崩溃、重连、2000 条回放边界 |
| 任务 | 领取后崩溃、租约过期、重试耗尽、取消、重复幂等键 |
| 调度 | P0 在 P3 大事务下不被阻塞（优先级反转）、低级别老化、队列满背压 |
| 事件 | 重复、乱序、长期离线、未知类型、瞬时事件不回放 |
| 能力 | Provider 关闭/未配置/运行中失败；客户端隐藏与降级 |
| 媒体 | 上传中断、损坏、超限、孤儿、缩略图缺失、Range |
| 陪伴 | 人格修改后缓存失效、记忆删除后不再召回、Purpose 重启不重复触发 |
| 资源 | 内存压力、Provider 限流、磁盘满、备份期间 P0 时延 |
| iOS | 前后台、杀 App、弱网、续签更新、IME 清空、上翻不被拽回 |
| 安全 | 错误证书、撤销凭据、未授权接口、越权访问他人会话 |

RTOS 式专项：

1. **租约过期**：kill Worker → 30s 内 job 被回收，attempts+1。
2. **优先级反转**：P3 备份 + P0 发送并发 → P0 p95 不超预算。
3. **看门狗**：OneBot 半开连接 → 20s 内判定并重连，outbox 不丢。
4. **背压**：制造 1000 个 P2 → P0 仍可用，P3 被暂停。
5. **时钟偏移**：`run_after`/`lease_until` 只用服务端时钟；客户端时间不参与调度。

每个 Wave 的验收必须包含故障注入结果，不以「CI 绿」代替。

---

## 15. 路线图

| Wave | 目标 | 内容 | 依赖 | 退出标准 |
|---|---|---|---|---|
| A | 可靠通信内核 | 拆 transport/runtime 状态、outbox 重试与退避、inbox 去重、游标缺口、故障注入 | 无 | 五类故障场景消息不丢不重，状态可见 |
| B | 运行基础设施 | SQLite job queue、缓存、事件信封、能力 API、资源预算、诊断、备份 | A | P0 时延达标；队列可恢复；能力接口可用 |
| C | Companion Bridge | 模块骨架、只读投影（人格/情绪/记忆/目的/活动）、受控写、ACK | B | 客户端能看到真实人格/情绪/记忆；写操作有审计 |
| D | 富媒体 IM | 协议 v1、图片、表情、引用、语音传输、缩略图/缓存 | B | 图片与语音端到端可用；v0 客户端不崩 |
| E | 拟人化产品 | 四空间、小窝、生活状态、日记、记忆空间、互动 | C+D | 日常使用一周无阻塞缺陷 |
| F | 长期运行 | 24–72h soak、备份恢复、凭据轮换、续签、真机回归 | A–E | 资源曲线与恢复演练通过 |
| Phase 2 | 外部 AI 能力 | TTS/ASR/视觉/生图/Embedding，默认关闭 | C/F | 能力开关与降级可验证 |

C 与 D 可在协议 v1 稳定后并行；E 不等待所有媒体能力。

---

## 16. 需要补的 ADR

1. **ADR-010**：SQLite 持久化任务队列，而非 Redis/BullMQ。
2. **ADR-011**：at-least-once + 幂等，拒绝 exactly-once 表述。
3. **ADR-012**：Companion Bridge 作为 Aurabot 模块，只读优先。
4. **ADR-013**：协议 v1 信封 + 消息段，保留 v0 纯文本投影。
5. **ADR-014**：Provider Registry 默认关闭、能力协商驱动 UI。
6. **ADR-015**：iOS 不引入后台保活/第三方推送；离线通知限制明示。

---

## 17. 开放问题与验证清单

| 问题 | 影响 | 验证方式 |
|---|---|---|
| `receiveOwnerMessage` 的 `originId` 不落盘，能否用于可靠 ACK | 高 | 模块联调：发消息→订阅 `chat/log`/`activity` 是否可关联 |
| `personaMemoryBridge` 仍为 `preview` | 高 | 只做只读；写操作另行评估 |
| Aurabot 出站多段（text/voice/sticker）与 gateway `send_private_msg` 的段映射 | 高 | 用真实回复抓包 |
| Purpose `tick` 的 `nextFireAt` 重启语义 | 中 | 杀进程重启观察是否补发 |
| 2C2G 下 SQLite + 媒体 + DSH 的实际 RSS | 高 | 24h soak |
| 3 Mbps 下缩略图策略是否够用 | 中 | 真机弱网测试 |
| 旧 IPA 与协议 v1 的兼容窗口 | 中 | 用旧包连新 Gateway |
| 证书轮换期间 mTLS 的滚动策略 | 高 | 双证书灰度 |

---

## 18. 与现有文档的修订点

1. **语音不一致**：KICKOFF 把语音列为目标，BACKLOG 又写「语音暂缓」。修订为：**传输层做，理解/合成条件启用**。
2. **BACKLOG 过时**：持久化客户端队列、HTTP 回填、消息失败重试已经实现；状态应更新。
3. **`type` 枚举**：不再把 `reply` 放进 `Message.type`；改用 `reply_to` 元数据。
4. **Phase 1 出口标准**：增加「至少一次 + 幂等」「能力协商」「P0 时延预算」「故障注入记录」。
5. **Phase 0 的 OneBot 面保持最小**；新增能力走 Companion 模块，不扩 OneBot 伪装。

---

## 19. 参考

- Aurabot Module API（锁定 commit）：<https://github.com/aureth-labs/dsh-aurabot-qq/blob/18a2f68f895d1181b11141731941523460db6ef5/src/modules/API.md>
- Purpose Engine API：<https://github.com/aureth-labs/dsh-aurabot-qq/blob/18a2f68f895d1181b11141731941523460db6ef5/docs/PURPOSE_MODULE_API.md>
- 本仓库 OneBot 调用面：`docs/phase-0/aurabot-onebot-surface.md`
- 本仓库可靠性/UI 基线：`docs/phase-1/BACKLOG.md`、`docs/phase-1/ui-ux-review.md`
- Bridge 只读联调记录：`docs/phase-2/bridge-spike-2026-12-10.md`
- 现有实现：`apps/gateway/src/store/db.ts`、`outbox.ts`、`clientWs.ts`、`onebot/ws.ts`
