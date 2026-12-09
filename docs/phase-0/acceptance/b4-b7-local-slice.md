# B4-B7 · 本地切片验收记录

> 状态：本地通过（stub Aurabot）；真实 Aurabot/DSH 与真机未验证
> 日期：2026-12-09

## 范围

- B4：SQLite 存储、WAL、busy_timeout、user_version、outbox/inbox、单实例锁。
- B6：客户端 HTTP API（`POST/GET /v1/messages`）、客户端 WS（`/v1/stream`）、鉴权、分页、历史重放。
- B7：可重放的 stage-1 环回脚本 `infra/scripts/demo-stage1.mjs`。

## 测试

命令：

```powershell
npm run typecheck
npm test
```

结果：

```text
protocol: 2 passed
gateway:  21 passed
total:    23 passed, 0 failed
```

覆盖：

- 存储：`client_msg_id` 幂等、冲突 409、`bot_message_id` 幂等、seq 分页、outbox 状态、WAL、user_version、单实例锁。
- API：未授权 401、重复 POST 只入队一次、不同内容 409、历史分页、超长文本 400。
- WS：连接后收到 `message.created`、`after=0` 重放历史、错误 token 拒绝。
- OneBot：`get_login_info`、`send_private_msg`、未知 action 1404、错误 token 拒绝。
- outbox：无 OneBot 客户端时保持 pending；有客户端时发送一次并标 sent。

## Stage-1 环回

命令：

```powershell
npm run demo:stage1
```

原始输出：

```text
[gateway] gateway listening on http://127.0.0.1:18081
[gateway] onebot ws on ws://127.0.0.1:18081/onebot/v11/ws
client ws on ws://127.0.0.1:18081/v1/stream
[gateway] [onebot] outbound seq=2 to 10001 (5 chars)
PASS: client -> gateway -> stub Aurabot -> gateway -> client
```

该脚本自己启动 gateway、连接 stub Aurabot 与客户端 WS，验证：

1. 客户端 POST 入站消息。
2. outbox 把 OneBot `message` 事件推给 stub Aurabot。
3. stub Aurabot 调 `send_private_msg` 回复。
4. gateway 持久化下行消息并推给客户端 WS。

## 未验证

| 项 | 原因 | 下一步 |
|---|---|---|
| 真实 Aurabot | 需要 DSH + Aurabot 配置与模型 | P0-08 |
| 真实 iPhone | Wave D | P0-01/02/06/07 |
| ECS / WireGuard | Wave C | P0-06/11 |
| 进程重启后的自动补发 | 当前 outbox 只在进程内轮询 | P0-10 用真实进程 kill/重启验证 |
| 半开 WS 的丢消息 | OneBot 事件无应用层 ack | Phase 0 记录为已知限制；Phase 1 评估 |

## 结论

本地协议链路与持久化已打通，可作为 P0-08 的前置。真实 Aurabot、真机与 ECS 仍未验证，不得提前标为通过。
