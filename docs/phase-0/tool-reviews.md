# 高权限工具审查记录（E2）

> 对应 Kickoff 出口标准第 5 条与 P0-12。审查项：来源、许可证、发布渠道、可接触的凭证/工作区、已知问题、锁定版本。
> 只记录已核实的事实；未核实项明确写「待核实」，不用宣传材料代替结论。

## 1. Aurabot（`aureth-labs/dsh-aurabot-qq`）

| 项 | 结论 |
|---|---|
| 来源 | GitHub `aureth-labs/dsh-aurabot-qq`，非 fork 冒充 |
| 许可证 | MIT（GitHub API 核实） |
| 锁定版本 | v1.3.2 `18a2f68f895d1181b11141731941523460db6ef5`（2026-12-05）+ 本地补丁 `3747399` / `bfd027c`；ECS 部署见 `infra/ecs/DEPLOY.md` |
| 发布渠道 | git clone + 本地构建；不走未经验证的二进制分发 |
| 可接触资源 | DSH Agent 工作区、OneBot WS（私有 gateway）、模型 API key（由 DSH 持有） |
| 网络边界 | 只连 `ws://10.66.66.1:18080/onebot/v11/ws`（WireGuard 内）与模型 API；**不登录 QQ、不连腾讯服务器** |
| 已知问题 | 1) ECS 首次部署缺 `native/system/.../linux-x64/bin/glibc/system.node`，补齐后才启动；2) 2C2G 上全量构建会 OOM，改为 Windows 构建 client libs + ECS 构建 native addon |
| 结论 | 允许接入；只作为 DSH 插件，不改 DSH 内核（ADR-003）。P0-08/P0-09 已在 ECS 实测 |

## 2. iLoader（`nab138/iloader`）

| 项 | 结论 |
|---|---|
| 来源 | GitHub `nab138/iloader` |
| 许可证 | MIT（GitHub API 核实） |
| 锁定版本 | 2.4.3（P0-02 实际使用） |
| 发布渠道 | 官方 release，本地安装 |
| 可接触资源 | Apple Account 登录态、设备配对文件、签名证书/描述文件 |
| 凭证隔离 | 只在本地 Windows 使用；**从不进入 CI、仓库、日志** |
| 已知问题 | 免费 Apple ID 描述文件 7 天有效；覆盖安装依赖 bundle id 不变（已实测数据保留） |
| 结论 | 允许使用；P0-02 通过。P0-05 续签走 SideStore，不依赖 iLoader 自动续签 |

## 3. iphone-cli（`HyunSeob/iphone-cli`，命令 `iph`）

| 项 | 结论 |
|---|---|
| 来源 | GitHub `HyunSeob/iphone-cli`；设备通信依赖 `jkcoxson/idevice`（MIT） |
| 许可证 | MIT（GitHub API 与仓库 LICENSE 核实） |
| 锁定版本 | v0.1.11；Windows 二进制 `iph-windows-x86_64.zip` |
| 发布渠道 | GitHub release；SHA-256 `a10c715e7ed234f4c7f95e780f4fd487b27f2384aa78b88637fe4fe2d4f77bd7` 已本地校验 |
| 可接触资源 | 设备 Accessibility Tree（含屏幕上的个人信息）、触摸/输入、截图/录屏、App 列表 |
| 网络边界 | 只经 USB/LAN 连本机 iPhone；不上传屏幕内容（需在 P0-04 用抓包或断网复核，待核实） |
| 已知问题 | 1) 仅支持 iOS 27+；2) 本机 iOS 27.3 beta 上 `iph doctor` 安装 DDI/cryptex 失败（cryptexd 60s 无响应），设备锁屏时更明显；3) 仓库更新频繁，版本必须锁定 |
| 结论 | 允许在本地实验使用；P0-04 尚未通过（DDI 未就绪）。失败不阻塞构建链 |

## 4. SideStore（`SideStore/SideStore`）

| 项 | 结论 |
|---|---|
| 来源 | GitHub `SideStore/SideStore` |
| 许可证 | AGPL-3.0（GitHub API 核实） |
| 锁定版本 | 0.7.0-20260911.328+6032424a（已安装） |
| 发布渠道 | 官方 release / 设备端安装，待记录 |
| 可接触资源 | Apple Account 登录态、描述文件、设备 VPN 配置（配合 LocalDevVPN） |
| 凭证隔离 | 只在设备端使用；不进入仓库/CI |
| 已知问题 | 自动续签不稳定；实测 iLoader 安装的 MyChat **不在** SideStore「My Apps」列表，只能管理它自己安装的 App |
| 结论 | 已安装 0.7.0；P0-05 需用 SideStore 重新安装 MyChat 后做刷新；AGPL 只约束分发，本项目不分发 SideStore |

## 5. LocalDevVPN（SideStore 生态）

| 项 | 结论 |
|---|---|
| 来源 | 官方仓库 `SideStore/LocalDevVPN` 当前返回 404；社区 fork 不能视为官方 |
| 许可证 | 待核实 |
| 锁定版本 | 未采用 |
| 可接触资源 | 设备 VPN 配置、本地回环路由 |
| 结论 | **暂不采用**。P0-05 优先使用 SideStore 自带方案；若必须使用，先确认官方来源与签名，再补审查 |

## 审查日期

2026-12-10（Aurabot / iLoader / iphone-cli 已核实；SideStore / LocalDevVPN 随 P0-05 更新）
