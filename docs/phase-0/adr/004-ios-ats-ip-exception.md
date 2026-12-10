# ADR-004: D1 使用 IP 直连 + 精确 ATS 例外，替代内部 DNS 名

- 状态：accepted
- 日期：2026-12-10
- 关联：ADR-000（Phase 0 传输使用 WireGuard 内 HTTP/WS）

## 背景

ADR-000 原计划给 ECS 配内部 DNS 名（如 `gateway.mychat.internal`），iOS 只对该域名做 ATS 例外。实际落地时：

- WireGuard 的 `AllowedIPs` 只覆盖 `10.66.66.0/24`，没有内网 DNS 服务器；让 iPhone 解析 `.internal` 需要额外配置 `DNS = 10.66.66.1` 并在 ECS 上跑 DNS 服务，属于 Phase 0 之外的基础设施。
- D1 的 `Config.xcconfig` 已经用 `API_HOST=10.66.66.1` 直连；IP 字面量在 ATS 例外中可写成精确主机，作用域比通配域名更小。
- 实测依据（Apple 文档）：iOS 17+ 不再默认放行 IP 地址，必须在 `NSExceptionDomains` 中显式列出 IP 或 CIDR；`NSAllowsLocalNetworking` 单独使用不足以放行裸 IP 的明文 HTTP。

## 决策

- D1 继续用 `http://10.66.66.1:18080` 与 `ws://10.66.66.1:18080/v1/stream` 直连，不引入内网 DNS。
- `Info.plist` 的 ATS 配置只包含：
  - `NSAllowsLocalNetworking = true`（本地网络兜底，不放宽公网）
  - `NSExceptionDomains.10.66.66.1.NSExceptionAllowsInsecureHTTPLoads = true`（只放行 gateway 的私有地址）
- 不使用 `NSAllowsArbitraryLoads`；不添加其他 IP/CIDR。
- WireGuard 仍负责传输加密与网络隔离；该例外只解除 ATS 对明文 HTTP 的拦截。

## 后果

- 优点：少一条 DNS 故障线；例外范围精确到单主机；`Config.xcconfig` 改主机时只需同步改一处。
- 代价：换 ECS 私有地址或改用域名时，必须同步更新 Info.plist 例外；这是有意的显式变更。
- 风险：若以后 iPhone 通过公网 HTTPS 访问，应删除该例外并新增 ADR 取代本决策（与 ADR-000 的移除条件一致）。
- 移除条件：Phase 1 完成公网 TLS/域名后，删除 `NSExceptionDomains` 中的 IP 条目。

## 验证

- 真机验证在 P0-06 / 切片第二段完成：iPhone 蜂窝 + WireGuard 下 App 能建立 WS 并收发文本。
- 在验证完成前，不把该配置写成「已在真机通过」。
