# ADR-012：Companion Bridge 作为 Aurabot 模块，先只读后受控写

- 状态：Accepted（只读 HTTP 代理与 ACK 模块已上线；写能力未开放）
- 日期：2026-12-10
- 关联：`docs/phase-2/ARCHITECTURE.md` §8；`docs/phase-2/bridge-spike-2026-12-10.md`

## 背景

Aurabot 已有人格、记忆、情绪、目的引擎与活动事件，但 MyChat 只用了 OneBot 的两个
action。把人格/记忆重新实现在 Gateway 会形成第二套权威；直接读 Aurabot 的 JSON
状态文件会绕过运行时作用域与版本。

## 决策

1. 新增 Aurabot 用户模块 `mychat-bridge`，只投影能力与投递事实：
   - 只读 HTTP 由 Gateway 白名单代理（mood/memories/insights/timeline/persona 概览与
     关系图/purpose status）；
   - `chat/log` 的 `mid` 用于 `accepted`，`reply/items`/出站事件用于 `replied`。
2. 先只读；写操作（人格编辑、记忆删除、autonomy 开关）留到 C2，逐项开放并审计。
3. **禁止**直接读写 Aurabot 数据文件；**禁止**把 `/aurabot/api/*` 整段反代到公网。
4. 模块热加载（数据目录 `modules/`），不需要修改上游源码或重启 dsh。

## 后果

- 正面：复用已有能力；升级 Aurabot 不会覆盖用户模块；风险面只在回环。
- 负面：模块路由在 127.0.0.1 无鉴权，任何本机进程可读/写；Bridge 必须白名单 +
  独立凭据，管理接口不得通用代理。
- 约束：`personaMemoryBridge` 仍是 `preview`；`receiveOwnerMessage` 的 `originId`
  不落盘；这两项不能作为稳定接口假设。

## 备选

- 在 Gateway 重写人格/记忆：形成双权威，否决。
- 只走 OneBot：能力覆盖不足，否决。
- 直接读状态文件：绕过作用域/版本，否决。

## 验收

客户端能看到真实人格/情绪/记忆；`accepted/replied` 与 Aurabot 事件一致；
写接口有审计；Aurabot 不可达时聊天主链路不受影响。
