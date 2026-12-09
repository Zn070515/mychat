# DSH P1 内核补丁验收记录

> 状态：本地 fork 通过测试与类型检查；已 push；P0-08 真实 Aurabot 会话已通过
> 日期：2026-12-09
> 分支：`mychat/p1-core-patches`（基于 `687f282e86`，v0.2.1-rc.2；已 push 到 `Zn070515/deepseek-harness`）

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
| 真实 Aurabot 会话 | **已通过**（P0-08）：私聊双向文本、无 QQ 登录；见 `P0-08.md` |
| 中文 checkpoint 实际质量 | 需要长中文对话触发压缩 |
| overflow 保留尾部的实际效果 | 需要构造 context-overflow |
| 上游同步 | 补丁尚未 rebase 到 `dsh-v0.2.3-alpha.4` |
| push | 已完成：`mychat/p1-core-patches` 已推到 `origin` |

## 下一步

1. ~~推送 `mychat/p1-core-patches`~~ 已完成。
2. ~~安装 Aurabot 到 MyChat 专用 profile~~ 已完成（`mychat` profile，base + web-app + Aurabot）。
3. P0-08 已完成（见 `P0-08.md`）。
4. 继续 P0-09 主动消息、P0-10 生命周期、中文 checkpoint 实际质量、24h soak。
5. 上游同步时把三个补丁 rebase 到新版本并重跑目标测试。
