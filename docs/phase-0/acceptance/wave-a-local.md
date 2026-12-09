# Wave A · 本地骨架验证记录

> 这不是某一条 P0 门槛的最终验收，而是 Wave A 在本机的支撑证据。
> 状态：部分完成（服务端骨架通过；公开仓库 / CI / iOS 未验证）

## 元信息

| 字段 | 值 |
|---|---|
| 日期 | 2026-12-09 |
| 环境 | Windows 11 Pro for Workstations |
| 本机运行时 | Node 26.4.0 / npm 11.17.0 |
| CI 目标运行时 | Node 24 LTS |
| git | 2.55.0.windows.2 |
| gh | 2.103.3（Zn070515，已登录） |
| 分支 | `phase-0/wave-a` |

## 已完成

### 1. 依赖安装

命令：

```powershell
$env:npm_config_registry='https://registry.npmmirror.com'
npm install --no-audit --no-fund
```

结果：exit 0。实测版本：

| 包 | 版本 |
|---|---|
| typescript | 5.9.3 |
| fastify | 5.12.8 |
| ws | 8.23.1 |
| better-sqlite3 | 13.2.0 |
| ajv | 8.20.0 |
| @types/node | 24.19.4 |

better-sqlite3 的 install script 已通过 `package.json#allowScripts` 按 `13.2.0` 显式批准。

### 2. 类型检查

命令：

```powershell
npm run typecheck
```

结果：protocol / gateway / cli 三个 workspace 全部通过，exit 0。

### 3. 测试

命令：

```powershell
npm test
```

原始输出摘要：

```text
@mychat/protocol: ✔ all message fixtures match the schema
@mychat/protocol: ✔ schema rejects a message without seq
@mychat/gateway:  ✔ GET /healthz returns ok
tests 3 / pass 3 / fail 0
```

### 4. 构建

命令：

```powershell
npm run build
```

结果：protocol / gateway / cli 三个 workspace 全部通过，exit 0。

### 5. 真实启动 smoke test

命令：

```powershell
$env:GATEWAY_TOKEN='local-dev-token'
node -e "import('./apps/gateway/dist/server.js').then(async ({buildServer}) => { ... })"
```

结果：

```text
healthz 200 {"status":"ok","protocol":"v0"}
```

### 6. 原生 SQLite 模块

命令：

```powershell
node -e "const D = require('better-sqlite3'); const db = new D(':memory:'); console.log(db.prepare('select 1 as x').get()); db.close();"
```

结果：

```text
{ x: 1 }
```

### 7. lockfile 校验

命令：

```powershell
npm ci --dry-run --no-audit --no-fund
```

结果：`up to date in 209ms`。

## 未验证 / 待人工确认

| 项 | 原因 | 下一步 |
|---|---|---|
| Node 24 本地运行 | 本机只有 26.4.0；Node 24 便携包下载中断 | 以 CI 的 Node 24 结果为准；见 ADR-001 |
| 公开 GitHub 仓库（A2） | 需要用户确认所有者、仓库名、是否公开 | 用户确认后 `gh repo create` |
| GitHub Actions 实跑（P0-01） | 依赖公开仓库 | 建仓后 push，触发 `ios-build.yml` |
| iOS 编译 / XcodeGen | Windows 无 Xcode | 由 macOS runner 验证 |
| Aurabot 接入 | Wave B | B1 扫描后处理 |
| 真机 / Bark / WireGuard | Wave C/D | 需要设备与 ECS |

## 结论

Wave A 的服务端骨架（A1 / A3 / A5 部分）在本机 Node 26 上可用。Node 24、iOS 构建与公网仓库仍待验证，**不得把相关版本标为已冻结**。
