# ADR-011：投递采用 at-least-once + 幂等，不承诺 exactly-once

- 状态：Accepted（2026-12-10）
- 日期：2026-12-10
- 关联：`docs/phase-2/ARCHITECTURE.md` §6；`apps/gateway/src/store/db.ts`

## 背景

链路包含 iOS 本地队列、Gateway SQLite、OneBot WS、Aurabot 回合处理。任何一端都
可能崩溃或超时，而 Aurabot 自身有 60 秒事件去重与自己的 outbox。把「WS 写入成功」
当成「消息已完成」会导致丢消息或错误状态。

## 决策

1. 语义为 **at-least-once**：允许重复，消费端必须幂等。
2. 入站以 `client_msg_id` 唯一（Gateway 已实现），出站以 `bot_message_id` 唯一。
3. 投递事实分三层记录：
   - `transport_state`：写进 OneBot WS；
   - `runtime_state=accepted`：Aurabot `chat/log.mid` 等于 Gateway `seq`；
   - `runtime_state=replied`：同会话最近一条 accepted 之后的出站事件（10 分钟窗口）。
4. 不宣称 exactly-once；客户端 UI 用「已发送/已送达/已回复」区分事实。

## 后果

- 正面：崩溃与重连下不丢；状态诚实；可从数据库审计。
- 负面：可能出现重复投递，依赖 Aurabot 的 `mid`/去重与 Gateway 的唯一键。
- 约束：禁止用「收到一条 bot 消息」判断某条入站已完成（可能多条回复或不回复）。

## 备选

- 端到端 ACK + 严格一次：需要 Aurabot 持久化 originId 与事务协议，成本高且当前
  上游不支持。
- 只做 transport ACK：会让 UI 把「写进 socket」误显示为「已送达」。

## 验收

重复 `client_msg_id`、断网重连、杀 Gateway/DSH、长期离线后，消息不丢不重复，
`transport/runtime` 状态与真实事件一致。
