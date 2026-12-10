# MyChat — 项目契约

本文件是项目级指令，优先级低于用户全局 `~/.claude/CLAUDE.md`。

## 先读什么

1. `docs/phase-1/KICKOFF.md` — Phase 1 执行契约（Phase 0 已完成，记录保留在 `docs/phase-0/`）。
2. `docs/phase-1/BACKLOG.md` — 1A 可靠性 → 1B 富媒体 → 1C 陪伴能力 → 1D 界面 → 1E 运维。
3. `docs/phase-1/ui-ux-review.md` — iOS 界面方向、已落地项与验收清单。
4. `docs/phase-0/dependencies.md` — 依赖与版本状态；默认都是「候选」。
5. `docs/phase-0/aurabot-onebot-surface.md` — Aurabot 实际调用的 OneBot 面。

## 硬约束

- DSH 内核只做 ADR-003 范围内的最小补丁；Aurabot 只作为插件接入，不重构核心循环。
- 不实现未被 Aurabot 调用的 OneBot 端点。
- 不登录 QQ、不连接腾讯服务器；需要绕过平台风控时立即停止并上报。
- 公开仓库只放源码；不提交聊天记录、API key、token、配对文件、证书。
- 不在 GitHub Actions 保存 Apple Account 凭证。
- 需要人工确认的动作：创建公开仓库、修改 ECS 安全组、签名安装、Apple 登录。

## 命令

目标运行时是 Node 24 LTS；本机当前可能是更高版本，CI 固定 24。

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev -w @mychat/gateway
```

## 分支

默认分支 `main`。`phase-0/wave-a` 已完成并删除，历史保留在 main。

## 提交

- 一次逻辑变更一个 commit。
- 格式：`feat|fix|ci|docs|test|chore(scope): summary`。
- Phase 0 门槛记录在 `docs/phase-0/acceptance/`；Phase 1 以 `docs/phase-1/KICKOFF.md` 的出口标准为准。

## 不要做

- 不要为了「跑通」放宽鉴权、关闭校验，或把端口绑到 `0.0.0.0`。
- 不要把未实测的版本写成「已冻结」。
- 不要把 stub 的结果写成 Aurabot 通过。
- 不要在未确认方向前实现完整 OneBot 规范。
