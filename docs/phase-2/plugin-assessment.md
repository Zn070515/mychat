# DSH / Aurabot 插件选型评估

> 日期：2026-12-10
> 目的：优先复用成熟能力，避免重造 TTS、记忆、情绪、目的引擎等轮子。
> 环境：ECS 2 vCPU / 2 GiB / 3 Mbps，headless DSH profile（`mychat`）

## 1. 结论先行

1. **DSH 社区插件大多是 Web/桌面 UI 插件**（插件市场、音乐播放、提示音、语音输入、
   主题等），装到 headless profile 上没有收益，还会扩大供应链风险。
2. **真正与 MyChat 产品能力对齐的是 Aurabot 自带模块**：人格、记忆、情绪、目的引擎、
   语音、表情包、生图、日记。它们已经在运行环境里，不需要再装第二套。
3. **富媒体模块当前无法端到端生效**：Gateway 的 OneBot `send_private_msg` 只处理
   text 段（`apps/gateway/src/onebot/actions.ts`），语音/图片/表情段会被丢弃或报错。
   在传输层补齐之前，启用它们只会让回复失败。
4. **ECS 不做本地推理**：TTS/ASR/视觉/生图只能走外部 API。Edge TTS 是云端服务，
   ECS 只做 HTTP 客户端，CPU 接近 0；本地 TTS 模型（CosyVoice、GPT-SoVITS、Piper、
   IndexTTS）不在 2C2G 上运行。

## 2. 评估标准

一个插件/模块只有同时满足以下条件才进入 MyChat：

| 条件 | 原因 |
|---|---|
| headless 可用 | 我们只有 `--no-open` 的 DSH host，没有桌面 UI |
| 有明确的集成缝 | 能被 Gateway/Aurabot 调用，而不是只服务于 DSH Web UI |
| 不在本地跑模型 | 2 vCPU / 2 GiB，任何常驻推理都会挤压 DSH+Aurabot |
| 版本可钉、来源可审 | 生产机上的插件拥有 mychat 用户权限 |
| 不重复 Aurabot 已有能力 | 记忆/情绪/目的/人格已经存在，避免双权威 |

## 3. 候选清单与裁决

| 候选 | 类型 | 结论 | 原因 |
|---|---|---|---|
| Aurabot `memory` / `mood` / `purpose` / `speakUp` | 内置模块 | **已启用** | 陪伴能力的主体；只读投影已接 iOS |
| Aurabot `voice`（Edge TTS） | 内置模块 | **暂缓** | 云端 TTS 算力可忽略，但 Gateway 还不能传输语音段 |
| Aurabot `stickers` | 内置模块 | **暂缓** | 表情是图片段，同样被 Gateway 丢弃；且当前无素材库 |
| Aurabot `imageGen` | 内置模块 | **未启用** | 需要外部生图 API key；传输层未就绪 |
| Aurabot `song` / `diary` | 内置模块 | **不启用** | 依赖 QQ 空间/翻唱链路，Phase 0 已确认不可用 |
| `dsh-plugin` / `dsh-plugin-marketplace` | Web 市场 UI | **不安装** | headless 无收益；一键安装会放大供应链风险 |
| `dsh-plug-manager` | Agent 工具 | **不安装** | 让 Agent 自己装包，生产机不接受 |
| `dsh-websearch` | 搜索工具 | **待验证** | 若不能进入 Aurabot 的 tool registry，装了也帮不到她 |
| `dsh-tts` / `dsh-voice-mode` | 语音 UI/插件 | **不安装** | 与 Aurabot `voice` 重复，且不经 Aurabot 的回复出口 |
| `dsh-vision-router` | 视觉路由 | **不安装** | Aurabot 已有图片理解与视觉降级链路 |
| `dsh-music-player` / 提示音插件 | 桌面娱乐 | **不安装** | 与产品无关 |

## 4. 计算与资源核对

### Edge TTS（云端）

- ECS 侧：一个短生命周期 Python 进程 + HTTPS 请求，单次约 200–800ms、CPU < 1s，
  RSS 约 30–60 MiB；合成完即退出。
- 真正依赖：到微软服务的网络可达性与延迟；失败应回退文字，不阻塞聊天。
- 不会与 DSH+Aurabot（约 450 MiB）争抢内存。

### 本地 TTS / ASR（禁止）

- CosyVoice / GPT-SoVITS / Piper / IndexTTS 需要 GB 级内存或 GPU；
  2 GiB 机器上会和 DSH、SQLite 缓存、Gateway 抢资源，属于崩溃风险。
- 因此 Aurabot `voice.engine` 只允许 `edge`、`volcano`、`minimax`、`breeze` 这类外部引擎。

### ffmpeg

- 只用于短音频转码，单次几十毫秒到数秒；安装包约 100 MB 磁盘，CPU 峰值可接受。
- 当前 ECS **未安装** ffmpeg；等语音传输层落地时再装。

## 5. 本轮实际配置

- 未安装任何第三方 DSH 插件（避免供应链与无效依赖）。
- 未启用 `voice`（避免 Gateway 丢语音段导致回复失败）。
- 未安装 ffmpeg / edge-tts（等传输层就绪后再装，减少无用变更）。
- 现有已启用模块保持：`memory`、`mood`、`purpose/speakUp`；它们的投影已用于 iOS
  记忆页与小窝（后续）。

## 6. 解锁富媒体模块的正确顺序

```text
1. 协议 v1：segments（text/image/voice/sticker）+ 附件元数据
2. Gateway：保存附件、/v1/media/:id（mTLS 鉴权）、message 段透传
3. iOS：语音播放、图片气泡、表情展示
4. 再启用 Aurabot voice / stickers / imageGen
5. 外部 Provider 能力通过 /v1/capabilities 暴露
```

顺序反了就会出现「她发了语音、App 只看到错误」。

## 7. 如果仍要装第三方 DSH 插件

只接受：

- DeepSeek 官方 `@deepseek-ai/dsh-*` bundle；
- 或经过源码审查、固定 commit、无 install script、无本地模型的单功能插件；
- 先在非生产 profile 验证，再进 `mychat`。

不接受的：插件市场一键装、Agent 自主装包、带本地推理、需要额外常驻服务。

## 8. 建议的下一步

优先做 **协议 v1 + Gateway 媒体透传**，这是解锁所有成熟富媒体模块的前置条件；
在此之前，继续用 Aurabot 已有的记忆/情绪/目的能力，不引入新的运行时。
