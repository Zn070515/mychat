# ADR-002: Phase 0 先实现 OneBot WS Universal

- 状态：accepted
- 日期：2026-12-09
- 依据：`docs/phase-0/aurabot-onebot-surface.md`（Aurabot commit `18a2f68`）

## 背景

Kickoff 原计划同时实现 OneBot HTTP RPC 与 WS。B1 扫描发现 Aurabot 的 `createOneBotClient` 在 `httpUrl` 为空时，所有 action 调用都走 WS；`gateway: "onebot"` 模式只读取用户填写的 `snowluma.httpUrl/wsUrl`，不会启动 SnowLuma。

## 决策

- Phase 0 先实现 **WS Universal**：一个 WS 端点同时承担
  - 服务端推送 `message` 事件；
  - 客户端发送 `{action, params, echo}`，服务端返回 `{status, retcode, data, echo}`。
- Aurabot 配置中 `snowluma.httpUrl` 留空；只填 `wsUrl` 与 `wsToken`。
- HTTP RPC（`POST /<action>` + Bearer）暂不实现；需要时再补，事件模型不变。

## 后果

- 优点：少一套传输、一套鉴权与一组错误映射；Phase 0 代码面更小。
- 代价：未验证 HTTP 兼容路径；若后续需要接其他 OneBot 实现或 Aurabot 配置强制 HTTP，需要补 ADR/实现。
- 风险：WS 连接同时承载事件与请求响应，心跳/重连必须可靠；已在 Kickoff 的 B6/D1 中要求应用层心跳与游标续传。
- 扩展条件：出现必须走 HTTP 的调用方，或 WS 吞吐成为瓶颈时，新增 HTTP RPC；不改变事件与消息模型。
