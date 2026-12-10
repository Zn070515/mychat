# Companion Bridge 只读联调记录（2026-12-10）

> 状态：只读 spike 完成；未修改 Aurabot，未重启服务，未调用任何写接口
> 环境：ECS `vps-2c2g`（2 vCPU / 1.7 GiB），DSH Host `127.0.0.1:18090`
> Aurabot：`dsh-aurabot-qq` 1.3.2，安装于 DSH profile 的 `node_modules`
> 关联：`docs/phase-2/ARCHITECTURE.md` §8、`docs/phase-0/aurabot-onebot-surface.md`
>
> 本文只记录**字段形状与行为**，不记录聊天、记忆、日记或人格正文。

## 1. 方法

- 通过 SSH 在 ECS 本机对 `http://127.0.0.1:18090/aurabot/api/*` 发只读 GET。
- 只读取 JSON 的顶层结构与计数，不落盘、不转发。
- 全程未调用 `POST`，未触发 `purpose/fire`、`memory/delete`、`diary/run` 等写接口。
- 未修改 `/opt/dsh-aurabot-qq`，未重启 `dsh.service`。

## 2. 已验证的 HTTP 面（A：运行态实测）

| 端点 | 结果 | 顶层字段 | 用途判断 |
|---|---|---|---|
| `/aurabot/api/purpose/status` | 200 | `ok, status{day, countToday, dailyMax, lastRunAt, lastOutcome, lastPurpose, lastEmotion, goals[]}` | 小窝/自主行为状态 |
| `/aurabot/api/mood/emotions` | 200 | `ok, items[{key,label,icon,valence,arousal,value}], vector, at, top` | 当前情绪向量 |
| `/aurabot/api/mood/state` | 200，但 `{ok:false, moduleOff:true}` | — | **不可用**，不要接 |
| `/aurabot/api/memories?limit=N` | 200 | `ok, items[], total, hasMore, stats{factTiers,count,vectorReady,vectorMode,...}` | 记忆列表 + 统计 |
| `/aurabot/api/insights?limit=N` | 200 | `ok, items[{key,name,list[{id,text,at}]}], styles` | 关于某人的印象/相处经验 |
| `/aurabot/api/memory/timeline?limit=N` | 200 | `ok, list[], total, hasMore, facets{chats,platforms}` | 共同时间线 |
| `/aurabot/api/persona/overview` | 200 | `ok, list[{qq,name,interactions,lastActive,closeness,tags,groups,isOwner,...}]` | 人物墙（主人/互动） |
| `/aurabot/api/persona/graph` | 200 | `ok, nodes[], links[]` | 关系图 |
| `/aurabot/api/purpose/preview` | 未调用 | — | 零副作用但含提示词正文，暂不采 |

结论：**情绪、记忆、人物、目的状态都能通过现有回环 HTTP 只读拿到**，不需要先改 Aurabot。

## 3. 需要模块才能拿到的能力（B）

### 3.1 人格身份

- `api.core.personas.current()` / `list()` / `read(id)` / `look(sessionId)` 是**进程内 API**，没有对应的 HTTP 路由。
- 运行态确认：`purpose`、`imagegen` 模块都直接调用 `api.core.personas.current()`。
- 人格正文落在 `plugins-data/aurabot/personas/dafeiyu.md`（3.9 KB）；**Bridge 不应直接读这个文件**，应由模块调用 `personas.current()` 投影，避免绕过人格版本/作用域。
- **探针模块实测**（`mychat-probe`，热加载，未重启）：`personas.current()` 返回 1465 字符；
  `personas.look()` 当前为空（`appearance` 0、无图、无参考图）。人格正文可读，外观接口可用但无数据。

### 3.2 投递确认与活动事件（已实测）

探针在一条真实私聊消息上捕获到 5 个事件：

| 事件 | 关键字段 | 能否用于 ACK |
|---|---|---|
| `chat/log`（入站） | `chatId, t, who, uid, text, mid, interaction, originId` | **能**：`mid` 就是 Gateway 的 `seq` |
| `activity`（入站） | `chatId, kind:'in', userId, nickname, text, direct, owner` | 否，无消息 id |
| `reply/items` | `items[{kind}], meta{chatId,text,userText}` | 可作「本轮已生成回复」信号 |
| `chat/log`（出站） | `chatId, t, who, text` | 无消息 id |
| `activity`（出站） | `chatId, kind:'out', reply, userText` | 无消息 id |

**关键验证**：Gateway SQLite 最新入站为 `seq=37 / text length=12`；同一时刻 Aurabot
`chat/log` 的 `mid='37'`、`textLength=12`。两者一一对应，说明：

- `runtime_state=accepted` 可以**精确**按 `mid → outbox.seq` 标记，不需要模糊匹配。
- `originId` 在实时事件里存在（长度 35，前缀 `["in`），但**不写入 chatlog**；`mid` 才是可落盘的稳定关联键。
- 出站事件没有 `mid`，所以 `runtime_state=replied` 只能按「同一会话最近一条 accepted 的入站 + 出站事件」近似；需要超时与单调性保护。

## 4. 安全发现（重要）

1. **回环接口无鉴权**：`/aurabot/api/mood/emotions`、`/memories`、`/persona/overview`、`/purpose/status` 在 127.0.0.1 上直接返回 200，无需 token。
2. **写接口同样在回环暴露**：源码中存在 `/memory/delete`、`/memory/update`、`/purpose/fire`、`/diary/run` 等 POST 路由。任何能在这台 ECS 上运行的本地进程都可以调用它们。
3. **公网未暴露**：`infra/nginx/mychat-gateway.conf` 只把 `/v1/` 代理到 `10.66.66.1:18080`；`18090` 只绑 `127.0.0.1`（P0-12 扫描记录一致）。
4. **结论**：
   - 现有风险面是「本机进程」，不是公网。
   - Bridge **绝不能**把 `/aurabot/api/*` 整段反代到公网；只能提供白名单端点，并在 Gateway 侧加独立 token。
   - 管理类写接口要么继续走模块的 `{ access: 'panel' }`，要么由 Bridge 明确列出，不做通用代理。
   - journald 里的 DSH 管理 token 仍是已知 carry-over（P0-12）。

## 5. 架构影响

### 5.1 Bridge v0 可以「零改动」起步

Gateway 侧只读代理：

```text
GET /v1/companion/persona-overview  -> /aurabot/api/persona/overview
GET /v1/companion/persona-graph     -> /aurabot/api/persona/graph
GET /v1/companion/mood              -> /aurabot/api/mood/emotions
GET /v1/companion/memories          -> /aurabot/api/memories
GET /v1/companion/insights          -> /aurabot/api/insights
GET /v1/companion/timeline          -> /aurabot/api/memory/timeline
GET /v1/companion/purpose           -> /aurabot/api/purpose/status
```

规则：

- 只允许白名单路径与查询参数（`limit` 设上限）。
- Gateway 加 60s TTL 缓存与 32 MiB 上限；人格/情绪变更时失效。
- 不代理 `POST`；写能力等 C2。
- Aurabot 不可达时返回 `503` 并置能力 `degraded`，不阻塞聊天。

### 5.2 必须写模块的部分

| 能力 | 原因 | 影响 |
|---|---|---|
| 人格正文/外观 | 只有进程内 `personas.*` | 首个需要改 Aurabot 侧的功能 |
| 投递确认 | 只有 `chat/log`/`activity` 事件 | Wave A 的 `runtime_state` 依赖它 |
| 日记私有出口 | 现依赖 QQ 空间 | 需要替换发布口 |
| 多模态输入 | `receiveOwnerMessage` | 需要验证 `originId` 关联 |

写模块意味着修改 `/opt/dsh-aurabot-qq` 的已安装源码并重启 `dsh.service`。**这一步需要单独确认**，并且应先做最小模块（只读 persona + 事件日志），不要一次接入所有能力。

## 5.3 探针模块的安装事实

- 用户模块放 `<plugins-data>/aurabot/modules/<id>/index.mjs`，约 3–6 秒自动加载，**不需要重启 dsh**。
- 首次安装时出现过一次 `EACCES`：loader 在文件创建后、`chown` 前扫描到目录，快照目录建失败。
  修正所有权后 `touch index.mjs` 触发重载即可；错误会缓存在 loader 里，不改文件不会重试。
- 探针只返回长度/字段名，不返回任何聊天、记忆或人格正文；仓库内副本见
  `integrations/aurabot-mychat/probe/index.mjs`。

## 6. 未验证项

- 出站 `reply/items` / `chat/log` 与「哪一条入站」的精确关联（目前只能按会话最近一条 + 时间窗）。
- 多段回复（text/voice/sticker 混合）时 `reply/items` 的次数与顺序。
- `activity` / `chat/log` / `reply/items` 的事件形状与 `message_id` 关联语义（需要模块）。
- `receiveOwnerMessage` 的 image/wav 路径与 `originId` 不落盘的实际影响。
- `mood/state` 为何 `moduleOff`（是否仅面板路由被关，还是模块状态异常）——当前改用 `/mood/emotions`，不影响只读。
- 2C2G 下同时开 Gateway 缓存与 DSH 的内存余量（需 soak）。

## 7. 下一步（串行）

1. **Gateway 只读代理（不改 Aurabot）**：7 个白名单端点 + 能力投影 + 缓存 + 503 降级。
2. **最小 Aurabot 模块**（需确认）：`personas.current()` 投影 + 事件记录到文件，用于验证 ACK。
3. **ADR-012/014**：Bridge 边界与能力协商。

## 8. 部署结果（2026-12-10 21:23）

- ECS 仓库从 `phase-0/wave-a` 切到 `main`（`448b9d3`）；原 clone 的 fetch refspec 只指向已删除分支，先改为全量 refspec。
- 数据库备份：`/var/lib/mychat/backups/mychat-20261210-212322.db`。
- `gateway.service` 重启成功，`/healthz` 200，`PRAGMA user_version = 2`；ECS 上 32 个 gateway 用例全绿。
- `/v1/capabilities`：`companion.{memory,mood,autonomy} = available`。
- `/v1/companion/mood`：200，10 个情绪项，带向量。
- ACK 实测：`POST /v1/delivery/ack {seq:37,state:"accepted"}` → outbox `sent | accepted`。
- `mychat-bridge` 模块热加载成功；`mychat-probe` 已从线上移除（`moduleOff`），apex 不需要重启 dsh。
