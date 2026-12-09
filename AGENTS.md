# AGENTS.md — 执行代理契约

与 `CLAUDE.md` 同步维护；冲突时以 `docs/phase-0/KICKOFF.md` 为准。

## 每轮开始

1. 读 `docs/phase-0/KICKOFF.md` 的当前 Wave。
2. 读对应 `docs/phase-0/acceptance/P0-XX.md`（若存在）。
3. 确认没有需要人工确认的动作排在前面。

## 质量门禁

```powershell
npm run typecheck
npm test
npm run build
```

三条全绿才算一个服务端任务完成。iOS 任务以 CI workflow 结果为准；Windows 本地不编译 Swift。

## 停止条件

- Aurabot 需要登录 QQ 才能工作。
- 需要绕过平台风控、伪造设备或账号池。
- 需要创建公开仓库、修改 ECS 安全组、Apple 登录或签名安装。
- 需要超出 ADR-003 范围修改 DSH 内核（session 格式、agent loop、插件生命周期、沙箱）。
- 验证连续失败且原因不明。

以上任一出现，停止并上报，不自行变通。

## 记录

- 每个 P0 门槛写 `docs/phase-0/acceptance/P0-XX.md`，附原始命令与原始输出。
- 日志脱敏；含个人信息或设备标识的截图只本地保存，不提交。
- 版本只在实测通过后写入 `dependencies.md` 并标「已冻结」。
