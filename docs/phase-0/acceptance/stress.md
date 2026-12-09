# Gateway 压测记录

> 状态：**通过**（本机，gateway-only）
> 日期：2026-12-09
> 脚本：`infra/scripts/stress-gateway.mjs`

## 环境

- Windows 11 Pro for Workstations，9950X / 大内存（本机）
- Node 26.4.0
- 独立 gateway 实例：`127.0.0.1:18081`，独立临时 SQLite DB
- **未连接 Aurabot/OneBot 客户端**，因此 outbox 预期全部 pending；Aurabot 在线时的补发由 P0-10 验证
- 客户端 WS 历史重放已改为分页（每页 200，最多 2000），并新增 250 条重放回归测试

## 命令

```powershell
cd C:\Users\16275\Desktop\MyChat
node infra/scripts/stress-gateway.mjs
$env:STRESS_TOTAL='2000'; $env:STRESS_CONCURRENCY='50'; node infra/scripts/stress-gateway.mjs
```

## 结果

### 500 条 / 25 并发

```json
{
  "total": 500,
  "concurrency": 25,
  "ok": 500,
  "conflicts": 0,
  "errors": 0,
  "elapsedSeconds": 0.145,
  "throughputPerSecond": 3450.1,
  "p50Ms": 6.2,
  "p95Ms": 10.7,
  "p99Ms": 12.4,
  "historyMessages": 500,
  "replayedOverWs": 500,
  "replayMs": 8.2,
  "uniqueClientIds": 500,
  "seqStrictlyIncreasing": true,
  "outboxPending": 500,
  "dbBytes": 143360,
  "gatewayRssMb": 88.7
}
```

### 2000 条 / 50 并发

```json
{
  "total": 2000,
  "concurrency": 50,
  "ok": 2000,
  "conflicts": 0,
  "errors": 0,
  "elapsedSeconds": 0.463,
  "throughputPerSecond": 4322.3,
  "p50Ms": 11.5,
  "p95Ms": 16.7,
  "p99Ms": 22,
  "historyMessages": 2000,
  "replayedOverWs": 2000,
  "replayMs": 20.6,
  "uniqueClientIds": 2000,
  "seqStrictlyIncreasing": true,
  "outboxPending": 2000,
  "dbBytes": 569344,
  "gatewayRssMb": 97.2
}
```

## 结论

- 500/2000 条全部 200，0 冲突、0 错误；`client_msg_id` 唯一，`seq` 严格递增。
- HTTP 写入吞吐本机约 **3.4k–4.3k msg/s**，p95 11–17ms。
- 历史分页正确；WS 重放 500/2000 条分别 8.2/20.6ms。
- 单条消息（含 outbox）约占 **285 bytes**；2000 条约 0.57MB。
- Gateway RSS 88.7–97.2MB；无 OOM。
- outbox pending = 总条数，符合「无 OneBot 客户端时保持待发」的预期；P0-10 已验证 Aurabot 在线后补发并转 `sent`。

## 限制

- 本机硬件远强于 2C2G ECS；这是 gateway 的上界基线，不是 ECS 实测值。
- 没有 Aurabot/模型调用；端到端时延由模型主导，P0-08/09/10 已记录真实回复。
- 2000 条是 WS 重放上限；更多历史需通过 HTTP 分页拉取。
