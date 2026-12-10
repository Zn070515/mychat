# ADR-014：能力协商驱动 UI，外部 Provider 默认关闭

- 状态：Accepted（`/v1/capabilities` 已上线；Provider Registry 未实施）
- 日期：2026-12-10
- 关联：`docs/phase-2/ARCHITECTURE.md` §9；`apps/gateway/src/server.ts`

## 背景

ECS 不跑本地模型，语音理解/合成、视觉、生图都依赖可选外部 API。如果客户端把按钮
写死，Provider 未配置时用户会看到不可用的入口；每次启用能力都要发新版 IPA。

## 决策

1. Gateway 提供 `GET /v1/capabilities`，状态为
   `available / disabled / unconfigured / degraded / unsupported / transport_only`。
2. iOS 按能力渲染：未配置或禁用隐藏；降级置灰并说明；`transport_only` 只显示发送/播放。
3. 外部 Provider 默认关闭；启用必须显式配置，并有并发、超时、费用上限与降级。
4. Provider Registry 只统一能力描述与资源配额，不是第二套模型接入体系。

## 后果

- 正面：启用 TTS/ASR/生图不需要改客户端；未配置能力不产生误导入口。
- 负面：客户端多一次能力查询与缓存失效逻辑；能力状态必须诚实，不能用 `available`
  掩盖 `degraded`。
- 约束：能力查询失败不得阻塞聊天；缓存 60 秒；人格/Provider 变更主动失效。

## 备选

- 客户端硬编码开关：每次变更都要发版，否决。
- 只用布尔值：无法表达「能传不能懂」，否决。

## 验收

关闭/未配置/运行中失败三种 Provider 状态下，客户端分别隐藏、提示、降级；
`chat.voice=transport_only` 时仍可录音、发送、播放，但不出现「转写」入口。
