# DSH 内核 Review（面向 24/7 陪伴场景）

> 状态：只读审查完成；P1 三项已在本地 fork 实现并通过测试（未 push）
> 日期：2026-12-09
> 补丁记录：`acceptance/dsh-p1-patches.md`（分支 `mychat/p1-core-patches`）
> 本地 fork：`D:\Workspace\GitHub_Project\deepseek-harness`（master `687f282e86`，v0.2.1-rc.2）
> 上游最新：`deepseek-ai/deepseek-harness`，`dsh-v0.2.3-alpha.4`（commit `da0d9842`）
> 目标场景：Windows headless、单会话长跑、Aurabot 插件、OneBot 网关

---

## 0. 结论

DSH 的**会话持久化、重试、插件管理**比社区印象成熟，代码有明显的防御式设计。但它不是为「24/7 陪伴」设计的，存在 4 个与本项目直接相关的高风险缺口：

1. **429 Retry-After 修复已丢失**：本地 fork 和上游最新版都没有 `maxProviderRetryAfterMs`，`Retry-After > 10s` 在 normal 模式下直接放弃。
2. **压缩摘要是英文工程模板**：本地 0.2.1 是「AI coding assistant」模板；上游 0.2.3-alpha.4 改成通用英文 checkpoint，但仍不是中文陪伴语义。
3. **context-overflow 路径保留 0 条尾部消息**：会用一个摘要替换整段对话，和社区 #5650 的「zero-tail reset」一致。
4. **whitespace-only 回复不会触发 EMPTY_RESPONSE**：adapter 只检查 `blocks.size === 0`，纯空白文本会被当成成功。

另有 3 个需要关注但可先规避的问题：`series` 事件重复存完整工具列表（#15226）、Windows ACL 沙箱（#15233/#11973/#15239）、插件 reload/dispose 边界（#14314/#13779/#15240）。

**建议**：不要现在换核心。保留 DSH，在用户 fork 上做一个**最小、可测试、可追踪上游**的补丁集；同时用配置规避高风险特性。若 P0-08 + 24h soak 仍达不到 kill criteria，再切 Plan B（gateway + Node 伴聊服务，客户端协议不变）。

> ⚠️ 这与 Kickoff 的「不修改 DSH 内核」硬约束冲突。若执行补丁，需要新增 `ADR-003-dsh-fork-patches` 明确授权与边界。

---

## 1. 社区信号（与 headless 陪伴相关）

Issues 已关闭，社区主要在 Discussions（约 14,972 条）。下列编号可在 GitHub Discussions 搜索。

| # | 问题 | 与本项目的关系 |
|---|---|---|
| 15226 | `series` request header 重复存完整工具列表，长会话涨到 GB、启动 OOM | **高**：24/7 单会话会长大 |
| 15242 | AI 无限重复无意义内容，无内建停止上限 | **高**：陪伴对话直接可见 |
| 15179 | 助手伪造用户发言、`<wait>` / `</assistant>` 泄漏 | 中高：Aurabot 已有部分清洗 |
| 15151 | 纯空白 assistant 回复静默完成，不触发 EMPTY_RESPONSE | **高**：模型质量下降时无告警 |
| 15216 | 前缀缓存保留旧系统提示，上下文每步 +30–54k | 中高：影响成本/压缩 |
| 5650 | 自动压缩英文 checkpoint、overflow 零尾重置 | **高**：记忆连续性 |
| 15178 | cwd 在大 git 仓库时每轮 `git add -A`，卡 20–30s | 中：可用非 git 工作区规避 |
| 15207 | workspace-changes 失败留下 partial Git packs、无磁盘预算 | 中：可禁用插件规避 |
| 15208/15210/15217 | 冷启动 session search/index 深拷贝、阻塞、全目录扫描 | 中：陪伴单会话可禁用索引 |
| 15209 | headless 在 Windows 沙箱里 Git 根查找 realpath 家目录失败 | 中：非 git 工作区 + 关沙箱规避 |
| 15233/11973/15239 | Windows ACL 沙箱失败、Low integrity、子目录无写权限 | 中高：Aurabot private 有 pwsh 工具 |
| 14314/13779/15240 | 插件 dispose TypeError、profile reload、pnpm store 不匹配 | 中：Aurabot 是插件；生产禁用热重载 |
| 14896/15174 | 凭据计费异常/额度消耗 | 中：我们用自己的 API key，需监控 |

桌面/Electron/安装器/macOS Intel 类问题与 headless 无关，已排除。

---

## 2. 内核结构（好的部分）

| 模块 | 设计 | 评价 |
|---|---|---|
| `packages/session/session-persistence-jsonl` | 单写者、每 handle 串行链、200ms 有界 live write-behind、torn-tail 修复、跨进程 lease | 扎实，适合长跑 |
| `packages/compaction/compaction-basic` | replay-aware、token meter、tool-result prune、保留尾部、同一前缀复用 KV cache、durable checkpoint | 比旧版「直接重置」好很多 |
| `packages/llm/llm-retry` | retry 事件先落盘再等待、投影状态跨 resume、normal/always 两种模式 | 结构好，缺 429 上限 |
| `packages/boot/plugin-manager` | profile lock、run record、pnpm 输出有界、兼容性预检、原子恢复 | 防御式，边界问题主要在桌面 |
| Aurabot `cordis.patch.yml` | `persona complete: true` 避开 DSH 编程助手系统提示；compaction 25%/5% | 方向正确，摘要语言需改 |

---

## 3. 已确认的代码缺口

### 3.1 429 Retry-After 修复丢失（P1）

本地 `packages/llm/llm-retry/src/index.ts`：

```ts
if (failure.providerRetryAfterMs > policy.maxDelayMs) {
  if (policy.mode === 'normal') return next()
  delayMs = localDelay(policy, retry, random)
}
```

- `normal` 模式下，服务端 `Retry-After > maxDelayMs`（默认 10s）直接放弃。
- `packages/llm/llm/src/retry-policy.ts` 没有 `maxProviderRetryAfterMs` 字段；`BACKOFF_KEYS` 只有 `initialDelayMs/maxDelayMs/jitterRatio`。
- KB 记录的修复 commit `47193863a9` **不在本地克隆历史里**；`git log -S maxProviderRetryAfterMs` 为空。
- 上游 `dsh-v0.2.3-alpha.4` 也没有该字段。

**影响**：企业网关/DeepSeek 返回 30–60s Retry-After 时会确定性失败，会话卡死。

**补丁**（参照 KB ADR-005）：
- `llm/src/retry-policy.ts`：`maxProviderRetryAfterMs` 默认 300_000；校验正有限、≤ `MAX_TIMER_DELAY_MS`、≥ `maxDelayMs`；加入 `BACKOFF_KEYS` 与 `ResolvedRetryBackoff`。
- `llm-retry/src/index.ts`：`retryPolicyKey` 加入该字段；`providerRetryAfterMs > maxDelayMs` 时，normal 模式在 `≤ maxProviderRetryAfterMs` 内等待服务端指令，超过才放弃；always 模式保持本地退避。
- 测试：30s Retry-After 等待、300s 上限放弃、配置校验；沿用 KB 的两用例写法。

### 3.2 压缩摘要不是陪伴语义（P1）

本地 `packages/compaction/compaction-basic/src/summarizer.ts`：

```ts
'You are now acting as a compaction engine for this AI coding assistant...'
'## Files and Code'
'## Errors and Fixes'
'Write concise English engineering prose.'
```

上游 `dsh-v0.2.3-alpha.4` 已改成通用英文 checkpoint：

```ts
'You are performing a CONTEXT CHECKPOINT COMPACTION...'
'Be concise, structured, and focused on helping the next LLM seamlessly continue the work.'
```

但仍是英文，且不强调关系/人格/情绪/承诺。

Aurabot `cordis.patch.yml` 对 private/social 预设设置：

```yaml
config:
  thresholdRatio: 0.25
  retainRatio: 0.05
```

**影响**：中文陪伴长会话压缩后，checkpoint 可能变成英文工程摘要；关系、语气、未兑现承诺、情绪线索容易丢失。

**补丁**：
- `compaction-basic` 配置增加 `summarizationInstruction?: string`（默认当前指令），`summarizer.ts` 使用配置值。
- 新增 `overflowRetainTokens?: number`（默认 0，保持现状）；`index.ts` 的 `context-overflow` 分支用它替代硬编码 `0`。
- Aurabot `cordis.patch.yml`：
  - 注入中文陪伴 checkpoint 指令：保留「她是谁 / 和主人是什么关系 / 最近情绪与语气 / 未完成的约定和计划 / 主人明确偏好与纠正 / 当前对话正在聊什么」，明确用中文输出，不提「压缩」。
  - `retainRatio: 0.05 → 0.15`（仍低于 0.25 阈值）。
  - `overflowRetainTokens: 8000`（按 128k/1M 窗口实测再调）。
- 测试：配置校验、overflow 选择使用保留尾部、摘要 prompt 选择。

### 3.3 overflow 保留 0 尾部（P1）

本地 `packages/compaction/compaction-basic/src/index.ts`：

```ts
const range = selectCompactableRange(agent.session, measurement, 0)
```

上游 `index.ts` 同样如此。`selectCompactableRange` 的第三参数是 `retainTokens`；传 0 表示不保留任何最近原文，只保留系统头，然后整段替换为摘要。社区 #5650 说的「zero-tail reset」就是这个路径。

**影响**：一次 context overflow 可能把整段近况压成一条 checkpoint，陪伴连续性骤降。

**补丁**：`overflowRetainTokens` 配置（见 3.2），默认 0 保持兼容，Aurabot 设为 8000–16000；若压缩后仍 overflow，再走现有 `maxOverflowRetries`。

### 3.4 whitespace-only 回复未判空（P1）

本地 `packages/llm/llm-deepseek/src/translate.ts`：

```ts
if (blocks.size === 0 && reason.kind === 'stop') throw new LlmError(..., 'EMPTY_RESPONSE')
```

上游 `dsh-v0.2.3-alpha.4` 仍是 `blocks.size === 0`。

**影响**：模型返回只有空格/换行的 text block 时，turn 静默完成；社区 #15151。

**补丁**：
- 增加 `hasVisibleContent(blocks)`：text/reasoning block 的 `text.trim().length > 0` 视为有内容；tool-call/image 等非文本 block 视为有内容。
- `!hasVisibleContent && reason.kind === 'stop'` → `EMPTY_RESPONSE`。
- `llm-pi-ai` 的同类分类路径一并检查。
- 测试：纯空白 text + stop → EMPTY_RESPONSE；tool-call-only → 不误判。

### 3.5 series 事件重复存完整工具列表（P3，先测量）

本地 `packages/core/agent-loop/src/agent.ts`：

```ts
} else if (startsSeries) {
  this.session.append('request/header', { header, reason: 'series' })
}
```

上游同样。此时 header 未变（前面的 `headerEquals` 为真），但仍把完整 `tools` 再写一遍。`ToolHistoryProjection` 用它重建工具声明。

**影响**：长会话/频繁 series 时日志膨胀，启动 replay OOM（社区 #15226）。

**补丁（较大）**：
- 新增 headerless series 标记（如 `{ reason: 'series', headerSeq: baselineSeq }`），或复用上一次 header。
- 更新 `Session.requestHeader()` 折叠、`ToolHistoryProjection.apply`、session format 校验/迁移。
- 需要跨包改动 + 格式兼容测试；建议先测量实际日志增速，再决定是否做。

### 3.6 可先规避、不改内核的项

| 项 | 做法 |
|---|---|
| Windows ACL 沙箱（#15233/#11973/#15239） | Aurabot private/social 预设使用 `danger-full-access`，或 DSH 跑在专用 Windows 用户/VM；不要让陪伴进程依赖 ACL 沙箱 |
| workspace-changes 卡顿/磁盘（#15178/#15207） | 工作区设在**非 git 目录**（如 `C:\Aurabot\qq-chats`）；或在 profile 禁用该插件 |
| session search/index 冷启动（#15208/#15210/#15217） | headless 陪伴不挂 `session-query` / 搜索索引；单会话不需要 |
| 插件 reload/dispose（#14314/#13779/#15240） | 生产禁用 HMR/热重载；固定 Aurabot 与 pnpm 版本；升级走重启 |
| 控制标记/重复回复（#15179/#15242） | Aurabot 已有 `cleanOutboundText`、`guard.js`、`similarText`；先复测，不重复实现 |
| 429/empty response | 见 3.1/3.4，必须补 |

---

## 4. 建议的补丁顺序

| 优先级 | 补丁 | 风险 | 测试 |
|---|---|---|---|
| P1 | 429 `maxProviderRetryAfterMs` | 低 | 30s 等待、300s 放弃、配置校验 |
| P1 | whitespace-only EMPTY_RESPONSE | 低 | 空白 text / tool-call-only |
| P1 | companion compaction prompt + retain 0.15 + overflowRetainTokens | 中 | 配置校验、overflow 选尾、中文 checkpoint 样例 |
| P2 | Windows 沙箱/工作区/索引的配置规避 | 低 | P0-08 soak |
| P3 | series header 去重 | 高（session format） | 格式迁移 + replay OOM 测试 |

建议先做 P1 三项，再跑 P0-08 + 24h soak；P3 等日志增速数据出来再决定。

---

## 5. P0-08 的 kill criteria

真实 Aurabot 联调必须同时满足：

1. 私聊文本双向各一条，p95 < 10s（或记录实际基线）。
2. 主动消息可达。
3. 24h soak：无崩溃/OOM；RSS < 4GB；会话日志增长 < 50MB/天（可调）。
4. 断网/重启/重连后无重复、无丢失。
5. 压缩后 checkpoint 仍为中文，保留人格/关系/未完成约定与最近尾部。
6. 不出现纯空白回复静默成功、控制标记泄漏、无限重复。

任一项失败且 P1/P2 补丁无法修复 → 触发 Plan B：保留 OneBot 网关 + 客户端协议，AI 侧换成 Node 伴聊服务（DeepSeek/Claude API），复用 Aurabot 的 prompt/记忆设计。

---

## 6. 已确认与待办

已确认：

1. P1 三项补丁（429 + 空白响应 + 陪伴压缩）。
2. 新增 `ADR-003-dsh-fork-patches`，Kickoff 的「不碰内核」改为「允许 ADR-003 范围内的最小补丁」。

本地已完成：

- `b5b6f2e372` 429 Retry-After 上限
- `48f3f609a5` whitespace-only `EMPTY_RESPONSE`
- `755e78cf67` `summarizationInstruction` + `overflowRetainTokens`

待办：

1. 是否把 `mychat/p1-core-patches` push 到 `Zn070515/deepseek-harness`（当前只在本地）。
2. 安装 Aurabot 到 MyChat 专用 profile，应用 `infra/dsh/companion-compaction.md`。
3. 跑 P0-08 + 24h soak，按 kill criteria 决定是否触发 Plan B。
4. P3（series header 去重）等日志增速数据出来再评估。
