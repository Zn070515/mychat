# ADR-010：用 SQLite 持久化任务队列替代外部消息中间件

- 状态：Proposed（Wave B 实施）
- 日期：2026-12-10
- 关联：`docs/phase-2/ARCHITECTURE.md` §5

## 背景

ECS 固定 2 vCPU / 2 GiB。媒体、主动行为、记忆整理等任务不能都塞进 HTTP 请求或
WebSocket 处理路径；需要持久化、重试、租约与优先级。引入 Redis/Kafka/RabbitMQ
会额外占用内存与运维面，且当前只有一个进程、一个 SQLite 库。

## 决策

在现有 SQLite 中新增 `jobs` 表，实现最小可用的持久化队列：

- 优先级 P0–P4，严格优先级 + 老化；
- `leased` + `lease_until` + worker 心跳，过期自动回收；
- `idempotency_key` 唯一，重复入队返回已有任务；
- 指数退避 + `max_attempts`，超限进 `dead`；
- 每任务有 `deadline` 与取消语义；
- 首版 worker 与 Gateway 同进程，协作式并发；P0 走独立循环。

只实现 MyChat 需要的领取、回收、重试、取消，不做通用调度框架。

## 后果

- 正面：零新增依赖；事务与现有消息共用 WAL；重启可恢复；易于测试。
- 负面：单写者；长事务会阻塞 P0，需要强制短事务与批量上限；不能跨机扩展。
- 约束：事务 <10ms；绝不在事务内做网络/文件 IO；备份用 `VACUUM INTO`。

## 备选

- BullMQ + Redis：多一个常驻服务与内存占用，当前规模不需要。
- 内存队列：重启丢任务，不可接受。
- 直接把任务写在 `outbox`：职责混淆，重试语义不同。

## 验收

领取后崩溃可回收、租约过期、重试耗尽、幂等键冲突、P0 不被 P3 阻塞，
以及 24h soak 下的队列年龄与 RSS。
