# ADR-005: 公网 IP + 自签 TLS 取代 WireGuard 作为客户端接入

- 状态：accepted
- 日期：2026-12-10
- 取代：ADR-000（Phase 0 客户端传输使用 WireGuard 内 HTTP/WS）

## 背景

WireGuard 要求每次使用 App 前先打开 VPN，用户明确拒绝这个体验。Phase 0 的「少一条证书链」收益不足以抵消日常使用成本。用户选择零新增成本的公网 IP + 自签 TLS 方案，而不是购买域名或继续用 VPN。

约束：

- 阿里云大陆 ECS 用域名走 80/443 涉及 ICP 备案；本方案不使用域名。
- 项目规则原本禁止 gateway 绑定 `0.0.0.0`；本 ADR 只允许 **TLS 终止层** 监听公网，gateway 本身仍只绑 `10.66.66.1:18080`。
- 不能为了跑通放宽鉴权，也不能把 OneBot 管理面暴露到公网。

## 决策

- ECS 上用 **nginx 1.24.0** 监听 `0.0.0.0:8443`，TLS 1.2/1.3，自签证书（SAN：`IP:8.136.232.112`、`IP:10.66.66.1`，有效期 397 天，带 `serverAuth` EKU；按 ATS 对证书有效期的限制收紧）。
- nginx 只反代两个客户端入口到 `http://10.66.66.1:18080`：
  - `/v1/`（HTTP + WebSocket upgrade）
  - `/healthz`
  - 其余路径（含 `/onebot/`）一律 404。
- Aurabot 继续走 `ws://10.66.66.1:18080/onebot/v11/ws`，不经过 nginx，不暴露公网。
- iOS App 使用 `https://8.136.232.112:8443` 与 `wss://.../v1/stream`；信任锚是随包内置的 `gateway.cer`（DER），由 `PinnedSessionDelegate` 对叶子证书做字节比对，不依赖系统信任链。
- 访问 token 已从测试值轮换为 32 字节随机值（64 hex），`GATEWAY_TOKEN` 与 `ONEBOT_ACCESS_TOKEN` 分离。
- nginx 对 `/v1/` 与 `/healthz` 做 `60r/m`、burst 20 的限速；请求体上限 20 KB。

## 后果

- 优点：App 打开即用，不需要 VPN；不触发备案；不需要域名；TLS 与 pinning 提供传输加密和服务器身份校验。
- 代价：证书 10 年后过期，重新生成会要求 App 同步更新内置证书；公网 8443 对所有扫描器可见；自签证书无法被系统信任，只适用于本 App。
- 风险：token 是唯一业务鉴权，泄露即可读写消息；限速只能减缓暴力尝试。轮换 token 需要同时更新 Aurabot 配置与 App 输入。
- 明确保留：gateway 仍只绑 `10.66.66.1`；OneBot、DSH 管理面（`127.0.0.1:18090`）不经过 nginx。
- 移除条件：Phase 1 若启用域名 + CA 证书（或 Cloudflare Tunnel），删除自签证书与 pinning，并新增 ADR 取代本决策。

## 验证

- ECS 本机 `curl -k https://127.0.0.1:8443/healthz` → `{"status":"ok","protocol":"v0"}`；`/onebot/v11/ws` → 404。
- 公网 `https://8.136.232.112:8443/healthz` 需安全组放行 TCP 8443 后验证，结果写入 P0-06。
- App 端到端（HTTPS + WSS + token）在 P0-06 / 切片第二段验证；完成前不得声称真机可用。
