# ADR-008: 为自签网关地址增加精确 ATS 例外

- 状态：accepted
- 日期：2026-12-10
- 关联：ADR-005/007（自签 TLS、证书锚点固定）、ADR-004（IP 直连）

## 背景

真机日志（iOS 27.3）显示：

```text
Trust evaluate failure: [leaf AnchorTrusted]
System Trust Evaluation yielded status(-9802)
ATS failed system trust
Connection 6: system TLS Trust evaluation failed(-9802)
Cancelled during verify block
```

在自签证书场景下，ATS 会在 URLSession delegate 介入之前做一次系统信任评估；自签根不在系统信任库里，于是连接在 delegate 的证书固定逻辑之前就被拒绝（`-9802` / `-1200`）。仅靠 `URLSessionDelegate` 覆盖 server trust 不足以绕过 ATS。

ADR-004 当时判断「公网 HTTPS 不需要 ATS 例外」，该判断在真机上不成立。

## 决策

- 只对两个已知主机放宽 ATS：
  - `8.136.232.112`（公网 TLS 入口）
  - `10.66.66.1`（WireGuard 内的同一 nginx 入口）
  - 键：`NSExceptionAllowsInsecureHTTPLoads = true`
- 保留 `NSAllowsLocalNetworking = true`；**不使用** `NSAllowsArbitraryLoads`。
- 不放宽任何其它域名/IP。
- 服务器身份仍由 `PinnedSessionDelegate` 校验：内置 DER 作为唯一锚点评估，失败再回退到叶子字节比对。ATS 例外只解除系统的先决拦截，不替代固定校验。

## 后果

- 优点：自签证书在真机上可用；例外范围精确到两个 IP；固定校验仍然生效。
- 代价：这两个主机的 ATS 检查被关闭（包括明文 HTTP）；如果 delegate 逻辑被改坏，连接会失败而不是回退到系统信任。
- 风险：App 内的明文 HTTP 到这两个 IP 不会被 ATS 拦截；实现上 App 只构造 https/wss，仍由代码约束。
- 移除条件：改用公共 CA 证书（域名 + Cloudflare Tunnel/Caddy）后删除这两个例外，恢复系统信任链。

## 验证

- 真机安装注入证书的 IPA 后，HTTPS/WSS 建立成功；日志中不再出现 `ATS failed system trust`。
- 无客户端证书访问 `/v1/` 仍 403；`/healthz` 200。
- 结果写入 P0-06 / P0-04。
