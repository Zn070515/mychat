# Phase 1 Backlog（初稿）

> 来源：2026-12-10 外部仓库审阅 + Phase 0 验收中的已知限制。
> 原则：先把「消息不丢、状态可见」做扎实（1A），再做富媒体与陪伴体验（1B–1D），1E 贯穿始终。
>
> 2026-12-10 修订：Wave B 之后的运行基础设施、Companion Bridge、协议 v1、媒体能力拆分与
> RTOS 式任务模型以 `docs/phase-2/ARCHITECTURE.md` 为准；本文件保留 1A–1E 的问题清单。

## 1A · 消息事务与可靠同步（最高优先）

| 项 | 现状 | 下一步 |
|---|---|---|
| iOS 连续发送覆盖待发消息 | **已修** `9c52bb1` + `c470a98`：持久化待发队列，App 被杀后可恢复 | 拆 transport/runtime 两段投递状态 |
| SwiftData 保存错误被吞 | **已修**：错误写入 `lastError` 并在输入栏显示 | 加日志/诊断页 |
| Outbox 把 WS 写入当「已送达」 | OneBot 事件无应用层 ack；Aurabot 处理前崩溃会丢 | Companion Bridge 订阅 `chat/log`/`activity` 发 `delivery.accepted`；否则明示为已知限制 |
| WS 历史回放上限 2000 | 超过后只回放最近 2000 条 | **已加** `eb743ad` HTTP 回填；剩余：缺口检测、部分失败不推进游标 |
| 半开 WS 丢消息 | 无应用层 ack | 与 ack 方案一起做；fault injection：拔网、杀 DSH、杀 gateway |
| TLS 固定回退跳过有效期/主机名 | 回退只在叶子字节等于内置 DER 时接受（pin 即锚点） | 记录为已知限制；Phase 1 换 CA 证书后删除回退 |
| 消息状态 | UI 已有 sending/failed/retry | 与七阶段事务模型对齐（见 ARCHITECTURE §6.3） |

**验收**：连续快速发送 10 条、断网重连、杀 gateway/DSH、长期离线（>2000 条）四类场景无丢失、无重复，状态可见。

## 1B · 富媒体

- 协议扩展：消息信封 + `segments`（`text | image | sticker | voice`），`reply_to` 作为元数据，不再塞进 `Message.type`；保留 v0 纯文本投影。
- 上传/下载鉴权：一次性 token 或签名 URL；ECS 存储目录与清理策略。
- iOS：图片选择/预览、表情包、引用回复。
- **ECS 只有 2C2G / 3Mbps**：图片 ≤2 MB；**语音文件传输与播放做**（≤60s / 2MB），ASR/TTS 只在外部 Provider 配置后启用；本地推理与视频不做。

## 1C · 陪伴能力的产品化

- 人格、记忆、日记、情绪状态的查看与编辑入口。
- 主动消息频率、免打扰、静默时段；与 P0-07 的通知方案联动。
- 记忆召回的可解释性（为什么想起这件事）。

## 1D · 角色形象与界面打磨

- 大肥鱼头像/形象、消息动效、输入中状态、空状态与错误态。
- 无障碍与深色模式回归；大字体布局。

## 1E · 长期运行与运维

- 24h soak（ECS 常驻，无需用户开机）+ 资源曲线。
- SQLite 每日备份（`VACUUM INTO`）与恢复演练；日志轮转。
- 证书 397 天到期提醒/重签；SideStore 续签运营化。
- 监控告警（systemd 失败、磁盘、证书到期、Aurabot 断连）。

## 安全与合规 carry-over

- `client.p12` 随 IPA 分发：Phase 1 改为每设备签发/可撤销凭据（或 App Attest）。
- DSH 管理 token 出现在 journald：抑制输出或改为环境变量读取。
- 公网 8443 的备案/监管问题单独确认；技术可达不等于合规。
- 自签证书 + pinning 换域名 + CA（Cloudflare Tunnel/Caddy），移除 ATS 例外。

## 退出标准（Phase 1）

1. 1A 的故障注入场景全部通过，消息无丢失/重复且状态可见。
2. 图片消息端到端可用（≤2 MB）；语音暂缓，表情/引用可选。
3. 通知方案落地（APNs 或明确的本地通知产品化）。
4. 证书/凭据可轮换，且有到期提醒；备份可恢复。
5. 24h soak 通过，资源与告警有记录。
