# Aurabot 陪伴压缩配置

依赖 DSH 分支 `mychat/p1-core-patches` 中的：
- `compaction-basic` 新增 `summarizationInstruction`
- `compaction-basic` 新增 `overflowRetainTokens`

## 推荐值

```yaml
thresholdRatio: 0.25       # 窗口 25% 开始压缩
retainRatio: 0.15          # 保留最近 15% 原文（必须 < thresholdRatio）
overflowRetainTokens: 8000 # context-overflow 时至少保留 8000 token 尾部
```

## 中文陪伴 checkpoint 指令

把下面整段作为 `summarizationInstruction`：

```text
你正在为一段长期陪伴对话生成上下文检查点。请用简体中文输出，供下一段对话无缝续接。

必须保留：
- 她是谁：人格、说话风格、当前情绪与语气；
- 和主人的关系状态：亲近程度、最近的互动氛围、未化解的别扭或玩笑；
- 主人明确说过的事实、偏好、纠正、承诺与约定；未完成的计划（谁答应了什么、做到哪一步）；
- 最近一段对话正在聊什么、下一步最自然的接法；
- 对继续聊天有用的原话（尤其是主人的原话、昵称、称呼）。

不要写代码工程术语；不要提“压缩 / 摘要 / 检查点”；不要编造没有发生的事。
按以下结构输出，简洁、具体、可续接：

## 她是谁
## 与主人的关系
## 主人偏好与纠正
## 未完成的约定
## 最近在聊什么
## 下一步
```

## 应用方式

Aurabot 的 `cordis.patch.yml` 里有多个 `compaction-basic` 条目（private / private-long / social / group-owner / autotelic）。两种落地方式：

### A. Fork Aurabot（推荐，可追踪）

1. Fork `aureth-labs/dsh-aurabot-qq`。
2. 在每个 preset 的 `compaction-basic.config` 中加入：
   ```yaml
   thresholdRatio: 0.25
   retainRatio: 0.15
   overflowRetainTokens: 8000
   summarizationInstruction: |
     <上面的中文指令>
   ```
3. 用 `dsh plugin --profile <profile> add github:<你的 fork>` 安装。

优点：升级可 rebase；缺点：需要维护 Aurabot fork。

### B. Patch 已安装的 bundle（临时验证）

安装后修改：

```text
%USERPROFILE%\.dsh\profiles\<profile>\node_modules\dsh-aurabot-qq\cordis.patch.yml
```

把每处 `retainRatio: 0.05` 改为 `0.15`，并在其后插入 `overflowRetainTokens` 与 `summarizationInstruction`。升级 Aurabot 会覆盖，需重新应用；只建议 Phase 0 验证用。

## Aurabot 会覆盖 retainRatio

Aurabot 启动时会按 `~/.dsh/plugins-data/aurabot/config.json` 的：

- `model.compactionThresholdRatio`
- `model.compactionRetainRatio`

重写它自己安装目录下的 `cordis.patch.yml`（`src/core/compaction-tune.js`）。所以必须同时设置：

```json
"model": {
  "compactionThresholdRatio": 0.25,
  "compactionRetainRatio": 0.15
}
```

否则它会把 `retainRatio` 改回默认 0.05。`overflowRetainTokens` 与 `summarizationInstruction` 不在改写范围内，会保留。

同时，`gateway: "onebot"` 时建议设置 `snowluma.autoStart: false`、`snowluma.autoAttach: false`，避免尝试管理/注入 SnowLuma。

## 验证

- 用一段中文长对话触发压缩（或 `command-compact` 手动压缩）。
- 检查 checkpoint：必须是中文，保留人格/关系/偏好/未完成约定/最近话题。
- 检查 `context-overflow`：不应出现整段对话只剩摘要的零尾情况。
- 记录压缩前后 token 与消息条数。
