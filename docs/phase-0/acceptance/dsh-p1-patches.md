# DSH P1 内核补丁验收记录

> 状态：本地 fork 通过测试与类型检查；未 push、未在真实 Aurabot 会话中验证
> 日期：2026-12-09
> 分支：`mychat/p1-core-patches`（基于 `687f282e86`，v0.2.1-rc.2）

## 提交

| Commit | 内容 |
|---|---|
| `b5b6f2e372` | `fix(llm-retry)`：恢复 `maxProviderRetryAfterMs`（默认 300s），30s Retry-After 等待，超上限放弃 |
| `48f3f609a5` | `fix(llm)`：DeepSeek / pi-ai 把纯空白输出判为 `EMPTY_RESPONSE` |
| `755e78cf67` | `feat(compaction)`：`summarizationInstruction` + `overflowRetainTokens` |

## 验证

### 目标测试

```powershell
vitest run packages/llm/llm-retry packages/llm/llm packages/llm/llm-deepseek packages/llm/llm-pi-ai packages/compaction/compaction-basic
```

结果：

```text
Test Files  64 passed (64)
Tests       1539 passed (1539)
```

覆盖新增行为：

- normal 模式接受 30s `Retry-After`；超过 `maxProviderRetryAfterMs` 才放弃。
- 配置校验：`maxProviderRetryAfterMs` 正有限、≤ `MAX_TIMER_DELAY_MS`、≥ `maxDelayMs`。
- DeepSeek / pi-ai 纯空白 text + stop → `EMPTY_RESPONSE`；tool-call / thinking-only 不误判。
- 压缩配置：`summarizationInstruction`、`overflowRetainTokens` 默认与 per-model 覆盖、非法值拒绝。

### 类型检查

```powershell
node_modules/.bin/tsc -b tsconfig.host.json
```

结果：exit 0。

### 提交钩子

三个 commit 的 lefthook `lint (staged)`、`whitespace (staged)`、`vendor manifest guard` 均通过。`compaction-basic/src/index.ts` 有 3 条既有 unused oxlint-disable 警告，不影响提交。

## 未验证

| 项 | 说明 |
|---|---|
| 真实 Aurabot 会话 | 需要安装 Aurabot 并配置 QQ 网关；P0-08 |
| 中文 checkpoint 实际质量 | 需要长中文对话触发压缩 |
| overflow 保留尾部的实际效果 | 需要构造 context-overflow |
| 上游同步 | 补丁尚未 rebase 到 `dsh-v0.2.3-alpha.4` |
| push | 分支只在本地 fork，未推送 |

## 下一步

1. 审阅/推送 `mychat/p1-core-patches` 到 `Zn070515/deepseek-harness`（待用户确认）。
2. 安装 Aurabot 到 MyChat 专用 profile，应用 `infra/dsh/companion-compaction.md` 的配置。
3. 跑 P0-08：真实双向消息 + 主动消息 + 中文压缩检查。
4. 24h soak 记录 RSS、日志增速、重连与重复/丢失。
