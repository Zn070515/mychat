# ADR-001: 本地骨架用 Node 26，CI 固定 Node 24

- 状态：accepted
- 日期：2026-12-09

## 背景

Kickoff 目标运行时是 Node.js 24 LTS。本机已安装 Node 26.4.0，没有 nvm/fnm/volta；尝试下载 Node 24 便携包时网络卡住并中断。本机存在 Visual Studio 2022 Build Tools，可编译原生模块。

## 决策

- `.nvmrc`、`package.json#engines` 与 GitHub Actions 均以 Node 24 为目标。
- 本地 Wave A 骨架在 Node 26.4.0 上验证；不声称已在 Node 24 上本地验证。
- `better-sqlite3` 等原生模块必须在 CI 的 Node 24 上通过 `npm ci` + `npm test` 后，才把 Node 24 标为「已冻结」。
- 若后续本地需要严格 Node 24，再单独安装版本管理器；不为此阻塞 Wave A。

## 后果

- 优点：不因一次下载失败阻塞骨架搭建。
- 代价：本地与 CI 存在运行时差异，原生模块行为必须以 CI 为准。
- 风险：Node 26 上通过的代码在 Node 24 上可能有类型/API 差异；CI 双平台矩阵会暴露。
- 移除条件：本机具备可靠的 Node 24 切换方式后，补充一次本地 Node 24 验证并更新本 ADR。
