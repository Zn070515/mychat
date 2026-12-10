# Phase 0 联调 Runbook（ECS 全栈 + 真机）

> 当前架构：gateway + DSH + Aurabot 常驻 ECS；客户端经公网 `8443`（自签 TLS + mTLS，ADR-005/006/007/008）接入，不需要 WireGuard。
> 本文只写可复现的命令与预期输出；证据仍写入 `acceptance/`。

## 0. 前置

- ECS：`vps-2c2g`（SSH 别名），systemd `gateway` / `dsh` 为 `enabled/active`；nginx 监听 `0.0.0.0:8443`。
- 本地：Node 24（或仓库要求的版本）、`artifacts/tools/` 下的 pymobiledevice3 / iphone-cli。
- 客户端 IPA 必须由本地注入 `client.p12` 与 `gateway.cer`：

```powershell
.\infra\scripts\inject-client-identity.ps1 `
  -Ipa <ci-output>\MyChat-unsigned.ipa `
  -P12 artifacts\ecs\client.p12 `
  -GatewayCert artifacts\ecs\gateway.cer
```

## 1. 第一段：ECS 本机 CLI 环回

目的：不依赖手机与公网 TLS，验证 gateway ↔ DSH ↔ Aurabot 的协议链路。

```bash
ssh vps-2c2g
cd /opt/mychat
TOKEN=$(sudo grep '^GATEWAY_TOKEN=' /etc/mychat/gateway.env | cut -d= -f2-)
MYCHAT_BASE=http://10.66.66.1:18080 MYCHAT_TOKEN="$TOKEN" \
  node infra/scripts/p0-08-chat.mjs
```

预期：

```text
sent client_msg_id=...
bot[...]: <回复文本>
PASS: received 1 bot message(s)
```

注意：CLI 直连 gateway 的 18080 需要 Bearer；公网 App 走 8443，由 nginx 注入 Bearer，不需要 token。

## 2. 第二段：真机公网端到端

1. iLoader（或 SideStore）安装注入后的 IPA。
2. 打开 App：无需输入 token；状态应变为「已连接」。
3. 发送一条文本；ECS 上核对：

```bash
ssh vps-2c2g 'sudo -u mychat sqlite3 /var/lib/mychat/mychat.db \
  "select seq,direction,sender,substr(text,1,30) from messages order by seq desc limit 4;"'
```

预期看到一对 `in/user` 与 `out/bot`，seq 单调递增。

4. P0-04 自动化（可选）：

```powershell
iph launch com.zn070515.mychat.D2TXK36JCA
iph read --human
iph tap <输入框坐标>
iph tap <键盘按键坐标> ...
iph tap <发送按钮坐标>
iph screenshot -o artifacts\P0-04\latest.png
```

`iph type` 的剪贴板粘贴在 SwiftUI `TextField` 上不落值，必要时用屏幕键盘坐标点击（见 P0-04 记录）。

## 3. 故障排查

| 现象 | 检查 |
|---|---|
| App 显示 TLS 错误 | `journalctl -u nginx`；证书是否与注入的 `gateway.cer` 一致；`openssl s_client -connect 8.136.232.112:8443` |
| `/v1/` 403 | nginx 未收到客户端证书：确认 IPA 注入了 `client.p12`，且 bundle 内存在 |
| `/v1/` 401 | nginx 的 `/etc/mychat/nginx-auth.conf` 与 `gateway.env` 的 `GATEWAY_TOKEN` 不一致 |
| Aurabot 不回 | `systemctl status dsh`；`journalctl -u dsh -n 100`；`snowluma.wsToken` 与 `ONEBOT_ACCESS_TOKEN` 一致 |
| 重启后 App 连不上 | 证书/ token 轮换后需重新注入 IPA 并重装；见 ADR-007 |

## 4. 轮换清单

1. 重新签发证书（397 天、CA:TRUE、SAN 含公网 IP 与 10.66.66.1）。
2. 导出 DER → `artifacts/ecs/gateway.cer`。
3. 重新注入 IPA → 重装 App。
4. 轮换 `GATEWAY_TOKEN` / `ONEBOT_ACCESS_TOKEN`：更新 `gateway.env`、Aurabot `snowluma.wsToken`、`/etc/mychat/nginx-auth.conf`，重启 `gateway` 与 `dsh`。

## 5. 已知限制

- P0-07 只有前台/存活期本地通知；App 被杀或系统挂起后收不到（无 APNs）。
- `iph type` 粘贴在 SwiftUI `TextField` 上不生效，自动化需用屏幕键盘。
- iOS 27.3 beta 的 DDI 需要设备解锁后才能挂载。
