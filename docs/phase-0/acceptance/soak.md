# 24h Soak · DSH + Aurabot + Gateway

> 状态：24h 未执行（用户关机）；脚本已用 2 次 1 分钟间隔探测验证；**ECS 6h 连续运行观测通过**（2026-12-10）
> 日期：2026-12-09（脚本）/ 2026-12-10（ECS 观测）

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

## ECS 连续运行观测（2026-12-10）

用户无法保持 Windows 开机 24h，正式产品已迁 ECS，因此改为观测 ECS 常驻进程的连续运行状态。

命令：

```powershell
ssh vps-2c2g "systemctl show gateway dsh -p NRestarts -p ActiveEnterTimestamp -p MemoryCurrent -p MemoryPeak;
  sudo journalctl -u gateway -u dsh --since '-6h' -p warning --no-pager | tail -20"
```

原始输出：

```text
NRestarts=0
MemoryCurrent=38555648
MemoryPeak=39092224
ActiveEnterTimestamp=Thu 2026-12-10 12:52:19 CST

NRestarts=0
MemoryCurrent=290390016
MemoryPeak=358117376
ActiveEnterTimestamp=Thu 2026-12-10 12:59:40 CST

--- warnings/errors in 6h ---
-- No entries --
```

观测结果（截至 2026-12-10 18:44 CST，约 5h45m）：

| 项 | gateway | DSH + Aurabot |
|---|---|---|
| 运行时长 | 5h51m | 5h44m |
| NRestarts | 0 | 0 |
| 当前 RSS | 36.7 MB | 276.9 MB |
| 峰值 RSS | 37.2 MB | 341.5 MB |
| 6h 内 warning/error | 无 | 无 |
| 消息 | 21 条，`max(seq)=21`，outbox 探测时 0 堆积 | 同左 |

期间 Aurabot 主动消息在 13:14 / 15:31 / 17:43 正常落库（seq 19/20/21），说明链路未停滞。

结论：**6h 有界观测通过**；这不是 24h soak，不能替代 24h 的结论（尤其是长时间模型调用后的内存曲线）。正式 24h 观测可继续在同一 ECS 上累积，无需用户开机。

## 结果

24h soak **未执行**（用户需要关机），以 **ECS 6h 有界观测**替代并记录；短 soak 脚本验证通过。正式 24h 结果待后续运行。
