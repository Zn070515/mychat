# Phase 0 依赖清单

> 规则：本文档中的版本号默认是**候选**；只有对应 P0 门槛实测通过后才改为「已冻结」。
> 每次新增依赖先加行，再锁定；高权限工具必须链接到审查记录。

## 1. 运行时与构建

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| Node.js | nodejs/node | 24 LTS（CI）；ECS 24.24.0；本机 Wave A 26.4.0 | MIT | 服务端运行时 | 高 | `.nvmrc`、`package.json#engines` | **已冻结**（server CI + P0-08/10/11） |
| pnpm | pnpm/pnpm | 11.28.5 | MIT | DSH workspace/依赖安装 | 中 | DSH `packageManager` | **已冻结**（ECS/workstation） |
| TypeScript | microsoft/TypeScript | 5.9.3 | Apache-2.0 | 类型系统 | 中 | `package-lock.json` | **已冻结**（server CI） |
| npm workspaces | Node 内置 | 随 Node | — | 包管理 | 高 | `package.json` | **已冻结** |
| better-sqlite3 | WiseLibs/better-sqlite3 | 13.2.0 | MIT | SQLite 驱动 | 中 | `package-lock.json` | **已冻结**（P0-08/10/11） |
| Fastify | fastify/fastify | 5.12.8 | MIT | HTTP API | 中 | `package-lock.json` | **已冻结**（server CI） |
| ws | websockets/ws | 8.23.1 | MIT | WebSocket | 中 | `package-lock.json` | **已冻结**（P0-08/10） |
| ajv | ajv-validator/ajv | 8.20.0 | MIT | JSON Schema 校验（测试） | 中 | `package-lock.json` | **已冻结**（server CI） |
| XcodeGen | yonaskolb/XcodeGen | 2.49.0 | MIT | 生成 Xcode 工程 | 中 | `ios-build.yml` | **已冻结**（P0-01） |
| Xcode | Apple | 16.4 / SDK iphoneos18.5（runner `macos-15-arm64`） | 专有 | iOS 构建 | 高 | `ios-build.yml` | **已冻结**（P0-01） |
| Pulse | kean/Pulse | 未引入 | MIT | App 内日志/网络检查 | 中 | — | **未采用** |

## 2. AI 核心与协议

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| DeepSeek Harness | deepseek-ai/deepseek-harness | 0.2.1-rc.2 + fork `mychat/p1-core-patches` @ `755e78cf67` | 见仓库 | Agent Harness | 高 | `infra/ecs/DEPLOY.md` | **已冻结**（P0-08/09） |
| Aurabot | aureth-labs/dsh-aurabot-qq | 18a2f68f895d1181b11141731941523460db6ef5（v1.3.2，2026-12-05）+ 本地 `3747399` / `bfd027c` | MIT（已核实） | 陪伴插件 | 高 | `infra/ecs/DEPLOY.md` + `tool-reviews.md` | **已冻结**（P0-08/09） |
| OneBot v11 | botuniverse/onebot-11 | 协议标准 | — | 协议 | — | `packages/protocol` | 协议 |

## 3. 开发、分发与诊断

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| actions/checkout | actions/checkout | v7.0.1 / 3d3c42e5aac5ba805825da76410c181273ba90b1 | MIT | CI checkout | 高 | `.github/workflows/*` | **已冻结** |
| actions/setup-node | actions/setup-node | v7.2.0 / 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce | MIT | CI Node 环境 | 高 | `.github/workflows/*` | **已冻结** |
| actions/upload-artifact | actions/upload-artifact | v7.0.2 / cf430e030ddbb5b0abf93d22962f4752f3646cd9 | MIT | IPA artifact | 高 | `.github/workflows/*` | **已冻结** |
| actions/dependency-review-action | actions/dependency-review-action | v5.0.1 / bbc44d14a204704ccc493733616cd1e93a0321ec | MIT | 依赖审查 | 中 | `.github/workflows/*` | **已冻结** |
| gitleaks-action | gitleaks/gitleaks-action | v3.0.0 / e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e | MIT | secret 扫描 | 高 | `.github/workflows/server-ci.yml` | **已冻结** |
| pymobiledevice3 | doronz88/pymobiledevice3 | 11.75.0（P0-03 已用） | GPL-3.0（已核实 LICENSE） | Windows 真机诊断 | 高 | 本地工具版本记录 | **已冻结**（P0-03） |
| iphone-cli | HyunSeob/iphone-cli | 0.1.11（SHA-256 已校验） | MIT（已核实） | Agent 操作真机 | 高 | 本地工具版本记录 | **已冻结**（P0-04） |
| iLoader | nab138/iloader | 2.4.3（P0-02 已用） | MIT（已核实） | Windows 签名安装 | 高 | 本地工具版本记录 | **已冻结**（P0-02） |
| SideStore | SideStore/SideStore | 0.7.0-20260911.328+6032424a（已安装） | AGPL-3.0（已核实） | 续签 | 高 | 设备端版本记录 | 候选（P0-05 进行中） |
| LocalDevVPN | SideStore 生态 | 未采用 | 待核实（官方仓库 404） | 续签辅助 | 高 | — | **未采用** |

## 4. 后端网络与通知

| 依赖 | 来源 | 版本/commit | 许可证 | 用途 | 信任级别 | 锁定位置 | 状态 |
|---|---|---|---|---|---|---|---|
| WireGuard | wireguard.com | 1.0.20210914（Ubuntu 24.04 apt）；Windows / iPhone 客户端已装 | GPL-2.0 | 开发/备用私有网络 | 高 | `infra/wireguard/` | **已冻结**（开发/备用，ADR-005） |
| nginx | nginx.org / Ubuntu 24.04 | 1.24.0（apt） | BSD-2-Clause | 公网 8443 TLS 终止 + WS 反代 | 高 | `/etc/nginx/sites-available/mychat-gateway` | **已冻结**（P0-06） |
| Bark | Finb/Bark | 未采用 | MIT | iOS 通知接收 | 中 | — | **未采用**（P0-07 降级为本地通知） |
| bark-server | Finb/bark-server | 未采用 | MIT | 自托管推送 | 中 | — | **未采用** |
| systemd | systemd | 随 ECS 发行版（Ubuntu 24.04） | LGPL-2.1 | 进程管理 | 高 | `infra/systemd/` | **已冻结**（P0-08/11） |

## 5. 高权限工具审查记录

| 工具 | 可接触的资源 | 审查结论 | 审查日期 | 记录链接 |
|---|---|---|---|---|
| Aurabot | Agent 工作区、OneBot 连接 | 通过：MIT，只连私有 OneBot，不登录 QQ | 2026-12-10 | `tool-reviews.md` §1 |
| iLoader | Apple Account、设备配对文件、证书 | 通过：本地使用，凭证不入 CI/仓库 | 2026-12-10 | `tool-reviews.md` §2 |
| SideStore | Apple Account、描述文件 | 已安装 0.7.0；续签结论待 P0-05 | 2026-12-10 | `tool-reviews.md` §4 |
| LocalDevVPN | 设备 VPN 配置 | 未采用：官方仓库 404，不引入社区 fork | 2026-12-10 | `tool-reviews.md` §5 |
| iphone-cli | 设备控制、Accessibility Tree | 通过：MIT，二进制 SHA-256 校验 | 2026-12-10 | `tool-reviews.md` §3 |

## 6. 冻结记录

| 依赖 | 冻结版本/commit | 冻结依据（P0 编号） | 日期 |
|---|---|---|---|
| Node.js | 24 LTS（ECS 24.24.0） | server CI + P0-08/10/11 | 2026-12-10 |
| TypeScript / Fastify / ws / better-sqlite3 / ajv | 5.9.3 / 5.12.8 / 8.23.1 / 13.2.0 / 8.20.0 | server CI 22/22 + P0-08/10/11 | 2026-12-10 |
| XcodeGen / Xcode | 2.49.0 / 16.4（SDK 18.5） | P0-01 | 2026-12-10 |
| DeepSeek Harness | `755e78cf67`（fork `mychat/p1-core-patches`） | P0-08/09 | 2026-12-10 |
| Aurabot | `18a2f68f...` + `bfd027c` | P0-08/09 | 2026-12-10 |
| pymobiledevice3 | 11.75.0 | P0-03 | 2026-12-10 |
| iphone-cli | 0.1.11 | P0-04 | 2026-12-10 |
| iLoader | 2.4.3 | P0-02 | 2026-12-10 |
| nginx | 1.24.0 | P0-06 | 2026-12-10 |
| Actions | checkout `3d3c42e` / setup-node `8fccf15` / upload-artifact `cf430e0` / dependency-review `bbc44d1` / gitleaks `e0c47f4` | server CI + P0-01 | 2026-12-10 |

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
| CI 目标运行时 | Node 24 LTS（server CI `a9ebdd8` 在 ubuntu/windows 均绿） |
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
| 已验证（2026-12-10） | iPhone 蜂窝 App 公网 HTTPS/WSS（seq 28-31）；P0-04 UI 自动化；iOS CI 绿 |
| 原生模块 | `better-sqlite3@13.2.0`，`:memory:` `select 1` → `{"x":1}` |
| 未验证 | 24h soak（仅有界观测）；SideStore 续签（P0-05） |

结论：Wave A 服务端骨架在本机 Node 26 上可用；Node 24 与 iOS 侧必须以 CI / P0 结果为准，不得提前标「已冻结」。
