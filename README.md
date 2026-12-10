# MyChat

私有 AI 陪伴聊天。Phase 0 已完成外部依赖与端到端链路的可行性验证；Phase 1 正在把切片做成可用的日常产品。

## 当前状态

- **运行拓扑**：iPhone（SwiftUI + SwiftData）→ 公网 `8443`（自签 TLS + mTLS + 证书固定，ADR-005/006/007/008）→ ECS 上的 nginx → gateway → DSH + Aurabot；不需要 VPN、不需要手填 token。
- **Phase 0**：P0-01/02/03/04/06/08/09/10/11 通过；P0-05 进行中；P0-07 失败并降级为前台本地通知；P0-12 扫描/冻结/Dependency Graph 已完成。
- **Phase 1**：见 [Phase 1 Kickoff](docs/phase-1/KICKOFF.md)，先做 1A 消息可靠性，再做富媒体与陪伴体验。
- 外部依赖版本以 `dependencies.md` 的冻结记录为准。

## 目录

```
apps/gateway/       Fastify + ws + better-sqlite3（ECS 常驻）
apps/ios/           SwiftUI + SwiftData + XcodeGen
packages/protocol/  JSON Schema + fixtures + TS 类型
tools/cli/          CLI 客户端（切片第一段）
infra/              nginx / systemd / 脚本 / WireGuard 备用配置
docs/phase-0/       Kickoff、验收记录、依赖清单
docs/phase-1/       Phase 1 Kickoff 与 backlog
```

## 快速开始

目标运行时是 Node.js 24 LTS（见 `.nvmrc` 与 `package.json#engines`）。本机若只有更高版本也能跑骨架，但 CI 固定 24。

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

启动 gateway 需要本地 `.env`（从 `.env.example` 复制）：

```powershell
$env:GATEWAY_TOKEN = "local-dev-token"
npm run dev
```

## 文档

- [Phase 0 Kickoff](docs/phase-0/KICKOFF.md)
- [Phase 1 Kickoff](docs/phase-1/KICKOFF.md)
- [Phase 1 Backlog](docs/phase-1/BACKLOG.md)
- [ECS 部署与联调 Runbook](docs/phase-0/runbook.md)
- [依赖清单](docs/phase-0/dependencies.md)
- [Aurabot OneBot 调用面](docs/phase-0/aurabot-onebot-surface.md)
- [验收模板](docs/phase-0/acceptance/_template.md)

## 安全边界

公开仓库只放源码。不要提交聊天记录、API key、token、Apple 凭据、设备配对文件。需要人工确认的动作见 Kickoff 附录 B。

## License

MIT

