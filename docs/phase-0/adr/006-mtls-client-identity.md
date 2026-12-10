# ADR-006: 用客户端证书做无感鉴权，取代手填 token

- 状态：accepted
- 日期：2026-12-10
- 关联：ADR-005（公网 8443 自签 TLS）

## 背景

ADR-005 用 `GATEWAY_TOKEN`（32 字节随机值）做 Bearer 鉴权，App 首次启动要手动粘贴 64 位十六进制字符串。用户明确拒绝这种体验：每次重装或换机都要从 ECS 取 token 再输入，容易出错且不可接受。

约束不变：不为了跑通放宽鉴权；客户端私钥不能进公开仓库，也不能作为公开 CI artifact 分发。

## 决策

- ECS 上新增 **客户端 CA**（`/etc/mychat/tls/client-ca.crt|key`，key `0600`），为 App 签发证书 `CN=mychat-ios`（10 年）。
- 客户端证书导出为 `client.p12`（口令 `mychat`），**只在本地**注入到 CI 产出的未签名 IPA：
  - `infra/scripts/inject-client-identity.ps1 -Ipa <ci.ipa> -P12 <client.p12> -GatewayCert <gateway.cer>`
  - 注：服务端证书的 DER 也由该步骤注入（ADR-007），公开仓库不含任何证书文件。
  - 注入器用 Python 重打包并保留 Unix 模式（主二进制 `0100755`），避免 `Compress-Archive` 丢掉执行位。
  - 注入后的 IPA 交给 iLoader 签名安装。
- `client.p12` 与 `gateway.cer` 不入库、不进 CI、不作为 artifact 上传；`ClientIdentity.swift` / `PinnedSessionDelegate` 在运行时从 bundle 读取。
- nginx：
  - `ssl_verify_client optional;`（`/healthz` 仍可无证书诊断）
  - `/v1/` 内 `if ($ssl_client_verify != SUCCESS) { return 403; }`
  - 验证通过后 `include /etc/mychat/nginx-auth.conf;` 注入 `Authorization: Bearer <GATEWAY_TOKEN>`；该文件 `0600`，不入库。
- App 移除 token 输入界面与 Keychain token 存储；`PinnedSessionDelegate` 新增 `NSURLAuthenticationMethodClientCertificate` 分支，用 `SecPKCS12Import` 得到的 identity 应答。
- gateway 的 Bearer 校验保持不变；token 只存在于 ECS 的 `gateway.env` 与 nginx 的 0600 include 中。

## 后果

- 优点：安装后打开即连，无任何手填；证书是设备身份，nginx 在进入 gateway 前即可拒绝未授权客户端；网关 token 不再出现在 App 里。
- 代价/风险：`client.p12` 随 IPA 分发，拿到 IPA 的人可以提取私钥冒充客户端；因此 IPA 只在本机 `artifacts/` 保存，不公开上传。泄露后的处置是重签客户端证书并重新注入安装。
- 轮换：CA 或客户端证书 10 年有效；重签后必须重新注入 IPA 并重装 App。
- 移除条件：Phase 1 若有正式分发渠道与每设备配对流程，改为按设备签发 + 可撤销的凭据；ADR 另行记录。

## 验证

- 无证书：`GET https://8.136.232.112:8443/v1/messages` → nginx 403。
- 有证书（Python/OpenSSL 客户端）：同一请求 → 200，返回历史消息。
- `/healthz` 无证书 → 200。
- 真机：App 内置 p12 后不输入任何 token 即可收发；结果写入 P0-04 / P0-06。
