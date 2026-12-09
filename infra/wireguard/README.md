# WireGuard 模板（不含密钥）

Phase 0 的网络边界：ECS 作为中心节点，Windows 与 iPhone 作为 peer。密钥只存在于部署机器与设备端，**不进入仓库**。

## 拓扑

```
10.66.66.1   ECS (wg0)
10.66.66.2   Windows 主力机
10.66.66.3   iPhone
```

## 规则

- ECS 防火墙只开放 WireGuard UDP 端口与 SSH；业务端口不暴露公网。
- gateway 在 ECS 阶段只绑定 `wg0` 地址；本机阶段只绑定 `127.0.0.1`。
- 给 ECS 配一个内部 DNS 名（如 `gateway.mychat.internal`），iOS ATS 只对该域名放行。
- iPhone 上 WireGuard 与 LocalDevVPN 可能争用 VPN 槽位，分时切换并记录到 P0-06。
- 生成密钥后把公钥写入 peer 配置；私钥只保存在对应设备，权限 `0600`。

## 待人工确认

- ECS 公网 IP、SSH 入口、安全组 UDP 端口。
- ECS 所在地对 UDP / 自建网络的要求。
- 是否允许在 iPhone 与 Windows 安装 WireGuard。
