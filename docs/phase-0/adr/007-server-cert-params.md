# ADR-007: 收紧服务端证书参数（397 天、CA:TRUE、锚点评估）

- 状态：accepted
- 日期：2026-12-10
- 关联：ADR-005（公网 8443 自签 TLS）、ADR-006（客户端证书鉴权）

## 背景

ADR-005 的自签服务端证书是「10 年有效期、无 EKU/basicConstraints」，App 用叶子字节比对做固定。真机实测失败（`NSURLErrorSecureConnectionFailed`, -1200），日志显示 `Cancelled during verify block`：握手阶段 `SecTrustCopyCertificateChain` 在未评估的 trust 上取不到链，delegate 直接取消。

同时，ATS 对证书有效期有上限（2019-07-01 之后签发的证书 ≤ 825 天），10 年证书在部分路径会被拒绝。

## 决策

在不改写 ADR-005 正文的前提下，调整其证书参数与固定方式：

1. 服务端证书：
   - 有效期 **397 天**（低于 ATS 的 825 天上限）；
   - `basicConstraints=critical,CA:TRUE`、`keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign`；
   - `extendedKeyUsage=serverAuth`；
   - SAN 仍为 `IP:<ECS_PUBLIC_IP>` 与 `IP:10.66.66.1`。
   - 自签 + CA:TRUE 是为了能作为信任锚点被 `SecTrustEvaluateWithError` 接受；它不参与任何公共信任链。
2. App 固定方式：
   - 将内置 DER 通过 `SecTrustSetAnchorCertificates` 设为**唯一锚点**，并 `SecTrustSetAnchorCertificatesOnly(true)`；
   - 调用 `SecTrustEvaluateWithError`（同时校验 IP SAN）；
   - 若锚点评估失败，再回退到「评估后取叶子证书字节比对」；
   - `gateway.cer` 与 `client.p12` 一样**只在本地注入**，不进入公开仓库与 CI artifact。
3. 证书重新生成后，必须重新导出 DER、重新注入 IPA、重装 App；旧包会因证书不匹配而无法连接。

## 后果

- 优点：真机握手可通过；证书有效期符合 ATS；公开仓库不含证书文件。
- 代价：证书每 397 天需要重签并重装 App；依赖「自签 CA:TRUE 作为锚点」这一非典型用法，需在每次 iOS 大版本升级后复验。
- 风险：若 Apple 未来在 ATS 层禁止自签锚点，需改为域名 + 公共 CA（Cloudflare Tunnel）或每设备配对凭据。
- 移除条件：引入公共 CA 证书后，删除锚点固定与自签证书，改由系统信任链校验。

## 验证

- 真机安装注入后的 IPA，无需 token 建立 HTTPS/WSS；成功记录写入 P0-06。
- 服务端侧：无客户端证书 `/v1/` 403，有证书 200，`/healthz` 200。
