# 24h Soak · DSH + Aurabot + Gateway

> 状态：24h 未执行（用户关机）；脚本已用 2 次 1 分钟间隔探测验证
> 日期：2026-12-09

## 目标

验证长时间运行时：

- 无崩溃/OOM；DSH Host RSS 稳定在合理范围（< 4GB）。
- Gateway 与 Aurabot 的日志/DB 增长可接受。
- 周期性私聊探测始终能收到回复。
- outbox 不长期堆积；重连后能清空。

## 运行方式

前置：Gateway 与 DSH Host 已启动，PID 文件在 `%TEMP%\mychat-gateway.pid` / `%TEMP%\mychat-dsh.pid`。

```powershell
cd C:\Users\16275\Desktop\MyChat
powershell -NoProfile -File infra\scripts\soak.ps1 -Hours 24 -IntervalMinutes 30
```

采样写入 `%TEMP%\mychat-soak\soak.csv`，列：

```text
timestamp,gateway_rss_mb,dsh_rss_mb,gateway_cpu_s,dsh_cpu_s,db_mb,db_messages,outbox_pending,aurabot_log_kb,send_ok
```

## 短 soak 验证（2026-12-09）

`-Hours 0.02 -IntervalMinutes 1`，两次探测：

| timestamp | gateway_rss_mb | dsh_rss_mb | db_messages | outbox_pending | send_ok |
|---|---|---|---|---|---|
| 2026-12-09T23:46:44 | 62.3 | 226.7 | 15 | 0 | 1 |
| 2026-12-09T23:47:44 | 62.9 | 230.8 | 17 | 0 | 1 |

结论：两次探针都收到回复，outbox 无堆积；RSS 略升，但样本太短，不能替代 24h 结论。

## 通过标准

- `send_ok` 全部为 1（或失败有明确原因且可恢复）。
- DSH RSS 不持续增长到 4GB 以上。
- 24h 内无进程退出；如退出，记录时间与日志。
- `outbox_pending` 在每次探测后回到 0（Aurabot 在线时）。
- DB/日志增长可解释；无重复 `client_msg_id` / `bot_message_id`。

## 注意

- 每个探测会触发一次真实模型调用；30 分钟间隔约 48 次/天，按 deepseek-flash 计费。
- 探针只发文本；Aurabot 的语音/表情包已关闭。
- 如果 DSH Host 或 Gateway 重启，PID 文件需要更新；否则采样列会为空。
- 结果 CSV 在本地临时目录，不入库；如含敏感信息不要提交。

## 结果

24h soak **未执行**（用户需要关机）。短 soak 脚本验证通过；正式 24h 结果待后续运行。
