# ADR-000: Phase 0 客户端传输使用 WireGuard 内 HTTP/WS（已被 ADR-005 取代）

- 状态：accepted
- 日期：2026-12-09

## 背景

客户端与 gateway 之间需要实时双向文本。最终形态需要公网可达，但 Phase 0 的目标是验证协议、Aurabot 接入与真机链路，不是建 TLS 基础设施。自签证书 + iOS ATS 例外会引入与当前目标无关的复杂度。

## 决策

- Phase 0 在 WireGuard 私有网络内使用 `http://` 与 `ws://`，由 WireGuard 提供加密与网络隔离。
- 给 ECS 配内部 DNS 名（如 `gateway.mychat.internal`），iOS 只对该域名做最小 ATS 例外（`NSExceptionAllowsInsecureHTTPLoads`），不使用 IP 直连，不使用 `NSAllowsArbitraryLoads`。
- gateway 绑定地址：本机阶段 `127.0.0.1`，ECS 阶段 `wg0`；任何阶段都不绑 `0.0.0.0`。
- 公网 TLS、域名、证书轮换属于 Phase 1，不在本 ADR 范围内。

## 后果

- 优点：Phase 0 少一条证书/信任链故障线；传输安全由 WireGuard 承担。
- 代价：客户端与 gateway 必须同时加入 WireGuard；未入网设备无法访问。
- 风险：iOS ATS 例外需要随域名变化维护；Phase 1 引入 TLS 时要移除该例外。
- 移除条件：Phase 1 完成 TLS 终止与域名配置后，新增 ADR 取代本决策，并删除 ATS 例外。
