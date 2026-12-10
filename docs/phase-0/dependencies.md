# Phase 0 依赖清单

> 规则：本文档中的版本号默认是**候选**；只有对应 P0 门槛实测通过后才改为「已冻结」。
> 每次新增依赖先加行，再锁定；高权限工具必须链接到审查记录。

## 1. 运行时与构建

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| Node.js | nodejs/node | 24 LTS（CI 目标）；本机 Wave A 26.4.0；ECS 24.24.0 | MIT | 服务端运行时 | 高 | `.nvmrc`、`package.json#engines` | 候选（CI、ECS P0-08/P0-11 已验证） |
| pnpm | pnpm/pnpm | 11.28.5 | MIT | DSH workspace/依赖安装 | 中 | DSH `packageManager` | 候选（ECS/workstation） |
| TypeScript | microsoft/TypeScript | 5.9.3 | Apache-2.0 | 类型系统 | 中 | `package-lock.json` | 候选 |
| npm workspaces | Node 内置 | 随 Node | — | 包管理 | 高 | `package.json` | 候选 |
| better-sqlite3 | WiseLibs/better-sqlite3 | 13.2.0 | MIT | SQLite 驱动 | 中 | `package-lock.json` | 候选 |
| Fastify | fastify/fastify | 5.12.8 | MIT | HTTP API | 中 | `package-lock.json` | 候选 |
| ws | websockets/ws | 8.23.1 | MIT | WebSocket | 中 | `package-lock.json` | 候选 |
| ajv | ajv-validator/ajv | 8.20.0 | MIT | JSON Schema 校验（测试） | 中 | `package-lock.json` | 候选 |
| XcodeGen | yonaskolb/XcodeGen | 2.49.0 | MIT | 生成 Xcode 工程 | 中 | `ios-build.yml` | 候选（P0-01 已验证） |
| Xcode | Apple | 16.4 / SDK iphoneos18.5（runner `macos-15-arm64`） | 专有 | iOS 构建 | 高 | `ios-build.yml` | 候选（P0-01 已验证） |
| Pulse | kean/Pulse | 待 D1 实测 | MIT | App 内日志/网络检查 | 中 | `Package.resolved` | 候选 |

## 2. AI 核心与协议

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| DeepSeek Harness | deepseek-ai/deepseek-harness | 0.2.1-rc.2 + fork `mychat/p1-core-patches` @ `755e78cf67` | 见仓库 | Agent Harness | 高 | `infra/ecs/DEPLOY.md` | 候选（ECS 全栈 P0-08 通过） |
| Aurabot | aureth-labs/dsh-aurabot-qq | 18a2f68f895d1181b11141731941523460db6ef5（v1.3.2，2026-12-05）+ 本地 `3747399` / `bfd027c` | MIT（已核实） | 陪伴插件 | 高 | `infra/ecs/DEPLOY.md` + 审查记录 | 候选（ECS 全栈 P0-08 通过） |
| OneBot v11 | botuniverse/onebot-11 | 协议标准 | — | 协议 | — | `packages/protocol` | 协议 |

## 3. 开发、分发与诊断

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| actions/checkout | actions/checkout | v7.0.1 / 3d3c42e5aac5ba805825da76410c181273ba90b1 | MIT | CI checkout | 高 | `.github/workflows/*` | 候选 |
| actions/setup-node | actions/setup-node | v7.2.0 / 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce | MIT | CI Node 环境 | 高 | `.github/workflows/*` | 候选 |
| actions/upload-artifact | actions/upload-artifact | v7.0.2 / cf430e030ddbb5b0abf93d22962f4752f3646cd9 | MIT | IPA artifact | 高 | `.github/workflows/*` | 候选 |
| actions/dependency-review-action | actions/dependency-review-action | v5.0.1 / bbc44d14a204704ccc493733616cd1e93a0321ec | MIT | 依赖审查 | 中 | `.github/workflows/*` | 候选 |
| gitleaks-action | gitleaks/gitleaks-action | v3.0.0 / e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e | MIT | secret 扫描 | 高 | `.github/workflows/server-ci.yml` | 候选 |
| pymobiledevice3 | doronz88/pymobiledevice3 | 11.75.0（P0-03 已用） | GPL-3.0（已核实 LICENSE） | Windows 真机诊断 | 高 | 本地工具版本记录 | 候选（P0-03 已验证） |
| iphone-cli | HyunSeob/iphone-cli | 0.1.11（SHA-256 已校验） | MIT（已核实） | Agent 操作真机 | 高 | 本地工具版本记录 | 候选（P0-04 待 DDI） |
| iLoader | nab138/iloader | 2.4.3（P0-02 已用） | MIT（已核实） | Windows 签名安装 | 高 | 本地工具版本记录 | 候选（P0-02 已验证） |
| SideStore | SideStore/SideStore | 待实测 | AGPL-3.0（已核实） | 续签 | 高 | 设备端版本记录 | 候选 |
| LocalDevVPN | SideStore 生态 | 待实测 | 待复核（官方仓库 404） | 续签辅助 | 高 | 设备端版本记录 | 候选 |

## 4. 后端网络与通知

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| WireGuard | wireguard.com | 1.0.20210914（Ubuntu 24.04 apt）；Windows / iPhone 客户端已装 | GPL-2.0 | 开发/备用私有网络 | 高 | `infra/wireguard/` | 候选（已降为开发/备用，ADR-005） |
| nginx | nginx.org / Ubuntu 24.04 | 1.24.0（apt） | BSD-2-Clause | 公网 8443 TLS 终止 + WS 反代 | 高 | `/etc/nginx/sites-available/mychat-gateway` | 候选（待公网验证） |
| Bark | Finb/Bark | 待实测 | MIT | iOS 通知接收 | 中 | 设备端 | 候选 |
| bark-server | Finb/bark-server | 可选 | MIT | 自托管推送 | 中 | 部署记录 | 可选 |
| systemd | systemd | 随 ECS 发行版（Ubuntu 24.04） | LGPL-2.1 | 进程管理 | 高 | `infra/systemd/` | 候选（ECS P0-08/P0-11 已验证） |

## 5. 高权限工具审查记录

| 工具 | 可接触的资源 | 审查结论 | 审查日期 | 记录链接 |
|---|---|---|---|---|
| Aurabot | Agent 工作区、OneBot 连接 | 待审查 | | |
| iLoader | Apple Account、设备配对文件、证书 | 待审查 | | |
| SideStore | Apple Account、描述文件 | 待审查 | | |
| LocalDevVPN | 设备 VPN 配置 | 待审查 | | |
| iphone-cli | 设备控制、Accessibility Tree | 待审查 | | |

## 6. 冻结记录

| 依赖 | 冻结版本/commit | 冻结依据（P0 编号） | 日期 |
|---|---|---|---|
| | | | |

## 7. 明确不采用

Slipway、XWinCode、SideTap、WebDriverAgent、Appium、NapCat、SnowLuma、Flutter、React Native、未经验证的第三方 IPA 构建模板。

## 8. 备注

- 所有来源必须在官方组织或已核实维护者仓库下；发现 fork 冒充官方时记录并移除。
- 许可证列若为「待复核」，在 E1 前必须查清；GPL 类依赖不得进入需要闭源分发的产物（本项目不涉及，但要记录）。
- Actions 的 commit SHA 升级由 Dependabot 提 PR，人工审查后合并。
- 原生 install script 通过 `package.json#allowScripts` 按版本批准；升级 better-sqlite3 时必须重新批准（如 `npm approve-scripts better-sqlite3`）。

## 9. Wave A 本地验证记录（2026-12-09）

| 项 | 值 |
|---|---|
| 本机运行时 | Node 26.4.0 / npm 11.17.0 |
| CI 目标运行时 | Node 24 LTS（尚未跑） |
| 安装 | `npm install --no-audit --no-fund`，exit 0 |
| 类型检查 | `npm run typecheck`，三个 workspace 全绿 |
| 测试 | `npm test`，protocol 2 + gateway 1，共 3 通过 |
| 构建 | `npm run build`，三个 workspace 全绿 |
| 启动 smoke | `GET /healthz` → 200 `{"status":"ok","protocol":"v0"}` |

## 10. ECS 验证记录（2026-12-10）

| 项 | 值 |
|---|---|
| ECS | 阿里云 2C2G / Ubuntu 24.04.5 / cn-hangzhou |
| Node / npm | 24.24.0 / 11.21.3 |
| WireGuard | 1.0.20210914（Ubuntu apt） |
| gateway | systemd `enabled/active`，只绑 `10.66.66.1:18080`；约 62.2 MiB |
| DSH + Aurabot | systemd `enabled/active`；约 275.7 MiB（峰值 354.7 MB）；常驻 ECS |
| ECS 内存 | used 714 / 1740 MB；swap 0 |
| 验证 | WireGuard 握手（iPhone 蜂窝 + Windows 热点）；iPhone `healthz` / ECS handshake；**ECS 全栈 P0-08** `bot[5]` 真实回包；**P0-09** 主动消息 `bot[18]`；**P0-10** 四项（seq 9 / 13 / 14→15 / 16→17） |
| 构建 | 2C2G 完整 DSH build 会 OOM/swap；client libs 在 Windows 同一 commit 构建后 scp，native addon 在 ECS 构建；完整构建建议 4 GB |
| 未验证 | iPhone 蜂窝 WS（`/test-ws` 或 App）；原以太网封 WireGuard 握手（客户端改用蜂窝/Tailscale/SSH）；24h soak |
| 原生模块 | `better-sqlite3@13.2.0`，`:memory:` `select 1` → `{"x":1}` |
| 未验证 | Node 24 CI、iOS 编译、XcodeGen 生成、真机、Aurabot |

结论：Wave A 服务端骨架在本机 Node 26 上可用；Node 24 与 iOS 侧必须以 CI / P0 结果为准，不得提前标「已冻结」。
