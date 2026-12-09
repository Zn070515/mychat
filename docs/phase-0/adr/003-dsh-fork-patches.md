# ADR-003: 允许在用户 fork 上做最小 DSH 内核补丁

- 状态：accepted
- 日期：2026-12-09
- 取代：Kickoff §3「不碰 DSH 内核」与 §12 执行规则第 2 条的绝对禁止

## 背景

DDH（DeepSeek Harness）最新版仍存在与 24/7 陪伴直接相关的缺陷。只读 review 确认了四个缺口：429 Retry-After 上限丢失、whitespace-only 回复不触发 EMPTY_RESPONSE、companion 压缩摘要为英文工程模板、context-overflow 保留 0 尾部。用户决定不立即更换 AI 核心，而是在自己的 fork 上做最小补丁。

## 决策

允许在 `Zn070515/deepseek-harness` 上做**最小、可测试、可追踪上游**的补丁，范围严格限制为：

1. `llm-retry` + `llm/retry-policy`：恢复 `maxProviderRetryAfterMs`（默认 300s），处理 429 Retry-After。
2. `llm-deepseek`（必要时 `llm-pi-ai`）：whitespace-only 输出判为 `EMPTY_RESPONSE`。
3. `compaction-basic`：新增 `summarizationInstruction` 与 `overflowRetainTokens` 配置；Aurabot 预设使用中文陪伴 checkpoint、`retainRatio: 0.15`、`overflowRetainTokens: 8000`。

不在本 ADR 范围内：

- 修改 session 事件格式（`series` header 去重）——需要单独 ADR。
- 重构 agent loop、插件生命周期、沙箱。
- 改变默认重试策略、默认压缩阈值以外的行为。
- 发布到 npm 或提交上游 PR（除非另行确认）。

## 约束

- 每个补丁独立 commit，带单元测试；不夹带无关重构。
- 不改变现有默认行为；新配置项默认值保持向后兼容。
- 补丁必须能在上游新版本上 rebase；定期同步上游并重跑目标包测试。
- 补丁只用于本地/自托管部署；不在公开仓库发布 DSH 二进制或闭源分发。
- 若上游已修复同类问题，优先采用上游实现并删除本地补丁。

## 后果

- Kickoff 的「不碰内核」改为「允许 ADR-003 范围内的最小补丁」。
- 需要维护一张补丁清单（commit / 目标文件 / 上游状态），随 DSH 升级复审。
- 若 P0-08 + 24h soak 仍达不到 kill criteria，触发 Plan B（gateway + Node 伴聊服务），而不是继续扩大内核改动。
