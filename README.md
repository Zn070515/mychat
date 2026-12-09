# MyChat

私有 AI 陪伴聊天的 Phase 0 工程骨架。当前目标是**可重复验证的开发基础设施**，不是完整产品。

## 当前状态

- Wave A：仓库骨架、协议契约、gateway 健康检查、CI 模板、最小 SwiftUI 工程。
- Wave B 起实现 OneBot 子集、SQLite 持久化、CLI 与真机切片。
- 外部依赖版本默认是候选，只有 P0 实测通过后才冻结。

## 目录

```
apps/gateway/       Fastify + ws + better-sqlite3（后续 Wave）
apps/ios/           SwiftUI + XcodeGen
packages/protocol/  JSON Schema + fixtures + TS 类型
tools/cli/          CLI 客户端（切片第一段）
infra/              WireGuard / systemd / 脚本模板
docs/phase-0/       Kickoff、验收记录、依赖清单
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
- [依赖清单](docs/phase-0/dependencies.md)
- [Aurabot OneBot 调用面](docs/phase-0/aurabot-onebot-surface.md)
- [验收模板](docs/phase-0/acceptance/_template.md)

## 安全边界

公开仓库只放源码。不要提交聊天记录、API key、token、Apple 凭据、设备配对文件。需要人工确认的动作见 Kickoff 附录 B。

## License

MIT

