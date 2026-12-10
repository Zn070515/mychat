# ECS 部署（Phase 0）

> 目标：在阿里云 2C2G Ubuntu 24.04 上跑 `gateway`，通过 WireGuard 只暴露给私有网络。
> 本文不记录任何私钥、token 或真实地址；客户端配置在设备本地生成。

## 0. 前置

- ECS：Ubuntu 24.04，2 vCPU / 2 GB，公网 IP `<ECS_PUBLIC_IP>`。
- 安全组入方向：**TCP 22**（SSH）、**TCP 8443**（公网 TLS，ADR-005）、**UDP 51820**（WireGuard，开发/备用）；出方向允许 UDP 51820。
- **不要关联网络 ACL**，除非你同时放行 TCP 22 与 UDP 51820 的入/出方向。实测：关联 ACL 后只放行 UDP 51820 会把 SSH 一起挡掉；被锁时用控制台 Workbench/VNC 恢复。
- 文中 token 是占位符；Phase 0 用的测试 token 不要带到生产。

## 1. 安装系统依赖

```bash
apt-get update
apt-get install -y wireguard sqlite3 curl ca-certificates build-essential python3 xz-utils
```

Node 24（npmmirror 镜像）：

```bash
NODE_VER=v24.24.0
curl -fsSLO "https://npmmirror.com/mirrors/node/${NODE_VER}/node-${NODE_VER}-linux-x64.tar.xz"
tar -xJf "node-${NODE_VER}-linux-x64.tar.xz" -C /opt
ln -sf "/opt/node-${NODE_VER}-linux-x64/bin/node" /usr/local/bin/node
ln -sf "/opt/node-${NODE_VER}-linux-x64/bin/npm" /usr/local/bin/npm
node -v   # v24.24.0
npm -v
```

## 2. 用户与目录

```bash
useradd --system --create-home --home-dir /var/lib/mychat --shell /usr/sbin/nologin mychat
install -d -o mychat -g mychat /var/lib/mychat
install -d /opt/mychat /etc/mychat
```

## 3. 代码与构建

```bash
git clone https://github.com/Zn070515/mychat.git /opt/mychat
cd /opt/mychat
npm ci
npm run typecheck
npm test
npm run build
```

## 4. WireGuard 中心节点

在 ECS 上生成服务端密钥（不要复制到仓库）：

```bash
umask 077
wg genkey > /etc/wireguard/server.key
wg pubkey < /etc/wireguard/server.key > /etc/wireguard/server.pub
```

`/etc/wireguard/wg0.conf`：

```ini
[Interface]
Address = 10.66.66.1/24
ListenPort = 51820
PrivateKey = <SERVER_PRIVATE_KEY>
SaveConfig = false

[Peer]
# Windows
PublicKey = <WINDOWS_PUBLIC_KEY>
AllowedIPs = 10.66.66.2/32

[Peer]
# iPhone
PublicKey = <IPHONE_PUBLIC_KEY>
AllowedIPs = 10.66.66.3/32
```

启动：

```bash
chmod 600 /etc/wireguard/wg0.conf
systemctl enable --now wg-quick@wg0
wg show
```

客户端：**每台设备本地生成私钥**，只把公钥加到上面的 `[Peer]`。模板见 `infra/wireguard/client.conf.example`。客户端 `AllowedIPs` 只写 `10.66.66.0/24`，不要全量代理；`PersistentKeepalive = 25` 便于 NAT 后保持。

## 5. Gateway 环境与 systemd

`/etc/mychat/gateway.env`：

```ini
GATEWAY_HOST=10.66.66.1
PORT=18080
GATEWAY_TOKEN=<GATEWAY_TOKEN>
ONEBOT_ACCESS_TOKEN=<ONEBOT_ACCESS_TOKEN>
MYCHAT_DB_PATH=/var/lib/mychat/mychat.db
```

```bash
install -m 0644 /opt/mychat/infra/systemd/gateway.service /etc/systemd/system/gateway.service
systemctl daemon-reload
systemctl enable --now gateway
systemctl status gateway --no-pager
```

`gateway.service` 只绑 `10.66.66.1`，不要改 `0.0.0.0`。

## 6. 验证

```bash
wg show
curl -fsS http://10.66.66.1:18080/healthz
```

Windows/iPhone 在隧道内执行同样的 `healthz`。随后跑 `infra/scripts/p0-08-chat.mjs`：

```powershell
$env:MYCHAT_BASE='http://10.66.66.1:18080'
$env:MYCHAT_TOKEN='<GATEWAY_TOKEN>'
node infra/scripts/p0-08-chat.mjs
```

## 6.1 公网 TLS 接入（ADR-005）

客户端不再要求 WireGuard：nginx 在 `0.0.0.0:8443` 终止自签 TLS，只反代客户端协议到 `10.66.66.1:18080`；OneBot 与 DSH 管理面都不经过 nginx。

```bash
apt-get install -y nginx
install -d -m 0755 /etc/mychat/tls
openssl req -x509 -newkey rsa:2048 -nodes -days 397 \
  -subj '/CN=MyChat Gateway' \
  -addext 'subjectAltName=IP:<ECS_PUBLIC_IP>,IP:10.66.66.1' \
  -addext 'keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign' \
  -addext 'extendedKeyUsage=serverAuth' \
  -addext 'basicConstraints=critical,CA:TRUE' \
  -keyout /etc/mychat/tls/gateway.key -out /etc/mychat/tls/gateway.crt
chmod 600 /etc/mychat/tls/gateway.key
# DER for local IPA injection (public cert only)
openssl x509 -in /etc/mychat/tls/gateway.crt -outform der -out /tmp/gateway.cer
```

`/etc/nginx/sites-available/mychat-gateway`（完整版见 `infra/nginx/mychat-gateway.conf`）：

- `listen 8443 ssl;`，`TLSv1.2 TLSv1.3`
- `location /v1/` → `proxy_pass http://10.66.66.1:18080;`，带 WebSocket upgrade 头，`proxy_read_timeout 3600s`
- `location = /healthz` → 同上
- `location /` → `return 404`（挡住 `/onebot/`）
- `limit_req_zone ... rate=60r/m`，`/v1/` 与 `/healthz` 应用 burst 20；`client_max_body_size 20k`

`/v1/` 里的 `include /etc/mychat/nginx-auth.conf;` 必须在第一次 `nginx -t` 前就存在（见 6.2 的生成命令）。

```bash
ln -sf /etc/nginx/sites-available/mychat-gateway /etc/nginx/sites-enabled/mychat-gateway
nginx -t && systemctl reload nginx
curl -k https://127.0.0.1:8443/healthz          # {"status":"ok","protocol":"v0"}
curl -k -o /dev/null -w '%{http_code}\n' https://127.0.0.1:8443/onebot/v11/ws   # 404
```

公网验证（未开 VPN）：

```bash
curl -k https://<ECS_PUBLIC_IP>:8443/healthz
```

App 侧不把证书放进公开仓库：CI 出包后，在本地把 `gateway.crt` 的 DER 与 `client.p12` 一起注入 IPA。`PinnedSessionDelegate` 把内置 DER 设为**唯一信任锚点**并调用 `SecTrustEvaluateWithError`（同时校验 IP SAN）；若锚点评估失败，再回退到叶子证书字节比对。**重新生成证书后必须重新导出 DER、重新注入并重装 App。**

## 6.2 客户端证书（无感鉴权，ADR-006）

服务端签发客户端证书（CA key `0600`，只在 ECS）：

```bash
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -subj '/CN=MyChat Client CA' \
  -keyout /etc/mychat/tls/client-ca.key -out /etc/mychat/tls/client-ca.crt
chmod 600 /etc/mychat/tls/client-ca.key

openssl req -newkey rsa:2048 -nodes -subj '/CN=mychat-ios' \
  -keyout /tmp/client.key -out /tmp/client.csr
chmod 600 /tmp/client.key
openssl x509 -req -in /tmp/client.csr -CA /etc/mychat/tls/client-ca.crt \
  -CAkey /etc/mychat/tls/client-ca.key -CAcreateserial -days 3650 -out /tmp/client.crt
openssl pkcs12 -export -inkey /tmp/client.key -in /tmp/client.crt \
  -name mychat-ios -passout pass:mychat -out /tmp/client.p12
rm -f /tmp/client.key /tmp/client.csr /tmp/client.crt
```

同时生成 nginx 注入用的 Bearer 文件（`0600`，不入库）：

```bash
TOKEN=$(grep '^GATEWAY_TOKEN=' /etc/mychat/gateway.env | cut -d= -f2-)
printf 'proxy_set_header Authorization "Bearer %s";\n' "$TOKEN" \
  | tee /etc/mychat/nginx-auth.conf >/dev/null
chmod 600 /etc/mychat/nginx-auth.conf
```

把 `/tmp/client.p12` 与 `/tmp/gateway.cer` 取回本地 `artifacts/`（gitignored），并立即从 ECS 删除。nginx 配置要求：

- `ssl_client_certificate /etc/mychat/tls/client-ca.crt;`
- `ssl_verify_client optional;`
- `/v1/` 内 `if ($ssl_client_verify != SUCCESS) { return 403; }`
- `/etc/mychat/nginx-auth.conf`（`0600`，不入库）：
  ```nginx
  proxy_set_header Authorization "Bearer <GATEWAY_TOKEN>";
  ```
  由部署脚本从 `gateway.env` 自动生成。

CI 产出的 IPA **不含** p12；装真机前在本地注入：

```powershell
.\infra\scripts\inject-client-identity.ps1 `
  -Ipa artifacts\P0-02\...\MyChat-unsigned.ipa `
  -P12 artifacts\ecs\client.p12 `
  -GatewayCert artifacts\ecs\gateway.cer
```

然后用 iLoader 签名安装。App 不再要求输入 token。

## 7. 网络排障（重要）

如果客户端 `wg show` 显示 `sent > 0`、`0 B received`，但 ECS `tcpdump -lni any udp port 51820` 收不到 148B 握手：

1. 在 Windows 用 pktmon 确认包是否真的出了网卡：

   ```powershell
   sudo pktmon filter remove
   sudo pktmon filter add wg -i <ECS_PUBLIC_IP> -t UDP -p 51820
   sudo pktmon start --capture --comp all --pkt-size 0 --file-name .\pktmon.etl
   # 重启 WireGuard 隧道
   sudo pktmon stop
   sudo pktmon etl2txt .\pktmon.etl -o .\pktmon.txt
   ```

2. 网卡层能看到 `UDP, length 148` 但 ECS 收不到 → 本地网络/路由器在拦截 WireGuard（VPN/DPI 策略），不是 ECS 配置问题。
3. 临时对照：Windows 连手机热点（蜂窝）重试。若成功，长期方案选：
   - Tailscale（Windows 已在线，ECS 加入 tailnet；走 443/DERP，绕过拦截）；
   - WireGuard 改 UDP 443（需安全组/ACL 放行 443；若拦截是 DPI 则无效）；
   - 继续用热点（临时，耗流量）。

## 8. DSH + Aurabot 全栈

> 正式产品：gateway + DSH + Aurabot 全部常驻 ECS；本地只做开发/验证。

### 8.1 源码与构建

- DSH fork `mychat/p1-core-patches` @ `755e78cf67` → `/opt/dsh`。
- Aurabot v1.3.2 + 本地 `bfd027c` → `/opt/dsh-aurabot-qq`。
- **2C2G 上不要跑完整 DSH build**：host tsc 会 OOM/swap。实际做法：
  - client libs 在工作站同一 commit 构建后，把 `packages/*/*/lib` 打包 scp 到 `/opt/dsh`；
  - native addon 在 ECS 上单独构建：
    ```bash
    cd /opt/dsh
    sudo -u mychat env HOME=/var/lib/mychat pnpm run build:native-system
    # 产物：native/system/packages/linux-x64/bin/glibc/system.node
    ```

### 8.2 Profile / 配置 / 密钥

- `/var/lib/mychat/.dsh/profiles/mychat/package.json`：
  - `dsh-aurabot-qq: "file:/opt/dsh-aurabot-qq"`
  - bundles：`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`dsh-aurabot-qq`
- `/var/lib/mychat/.dsh/plugins-data/aurabot/config.json`：
  - `workspaceDir=/var/lib/mychat/Aurabot/qq-chats`
  - `snowluma.dir=/var/lib/mychat/Aurabot/snowluma`
  - `snowluma.wsUrl=ws://10.66.66.1:18080/onebot/v11/ws`
  - `snowluma.wsToken=<ONEBOT_ACCESS_TOKEN>`
  - `model.compactionThresholdRatio=0.25`、`compactionRetainRatio=0.15`
- `/etc/mychat/dsh.env`：`DEEPSEEK_API_KEY=...`，`0600`，不入库。
- profile 安装（Aurabot 是纯 JS，无额外依赖）：
  ```bash
  cd /var/lib/mychat/.dsh/profiles/mychat
  sudo -u mychat env HOME=/var/lib/mychat pnpm install
  ```

### 8.3 systemd

`infra/systemd/dsh.service` → `/etc/systemd/system/dsh.service`：

- `User=mychat`、`WorkingDirectory=/opt/dsh`
- `EnvironmentFile=/etc/mychat/dsh.env`
- `ExecStart=/usr/local/bin/node --import tsx/esm apps/cli/src/bin.ts --profile mychat --no-open --port 18090`
- `After=gateway.service`、`Restart=always`

```bash
systemctl daemon-reload
systemctl enable --now dsh
```

DSH web 只监听 `127.0.0.1:18090`，不要暴露公网。

### 8.4 验证与资源

```bash
systemctl is-active dsh gateway   # active / active
cd /opt/mychat
MYCHAT_BASE=http://10.66.66.1:18080 MYCHAT_TOKEN=<GATEWAY_TOKEN> \
  node infra/scripts/p0-08-chat.mjs
```

实测：

```text
bot[5]: 主人好，我是大肥鱼，午饭吃了没
PASS: received 1 bot message(s)
```

资源（2C2G）：DSH+Aurabot ≈ 276 MiB（峰值 355 MB），gateway ≈ 62 MiB；ECS used 714 / 1740 MB，swap 0。运行时够用；完整 build 需 4 GB 或在本地构建。

### 8.5 客户端接入

校园网会丢 WireGuard 握手，客户端可用 Tailscale / SSH 隧道或 iPhone 蜂窝 WireGuard；服务端 24/7 本身不受影响。正式产品再上域名 + TLS。

## 9. 收尾与轮换

- 客户端配置导入后，删除 ECS 上临时保存的 `win.conf` / `iphone.conf` 与客户端私钥。
- 把 `gateway.env` 里的测试 token 换成随机值；轮换后同步更新 Aurabot 配置与客户端脚本。
- 不把 `win.conf`、`iphone.conf`、`server.key`、token 提交到仓库。
- 需要 24h soak 时，先确认 ECS systemd 与 DSH Host 的 PID/日志路径，再运行 `infra/scripts/soak.ps1`。
