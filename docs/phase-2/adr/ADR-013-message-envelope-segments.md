# ADR-013：消息采用信封 + 消息段，引用回复不是媒体类型

- 状态：Proposed（投递状态字段已落地；segments 留到 Wave D）
- 日期：2026-12-10
- 关联：`docs/phase-2/ARCHITECTURE.md` §10；`packages/protocol/schema/message.schema.json`

## 背景

Phase 1 计划把 `text | image | voice | sticker | reply` 放进 `Message.type`。
但引用回复是元数据，不是媒体；一条消息也可能同时包含文本、图片和表情。

## 决策

1. 消息信封保持现有字段，新增 `segments` 与 `reply_to`、`turn_id`：
   - `segments[{kind:text|image|voice|sticker, ...}]` 是内容真值；
   - `text` 保留为纯文本投影，供 v0 客户端与通知预览。
2. 已经落地的第一个扩展是 `delivery { transport, runtime }`，用于投递事实。
3. 兼容窗口：旧客户端只读 `type:"text"` 与 `text`，含媒体消息用 `[图片]` 等降级文案。
4. 附件用一次性 token 或短期签名 URL；单消息段数与总字节有上限。

## 后果

- 正面：一条消息可多段；引用/回合不污染媒体类型；v0 客户端不崩。
- 负面：`text` 与 `segments` 需要保持同步；数据库要加列并回填。
- 约束：迁移先写新列，再更新 v0 投影；回滚时旧客户端仍可读。

## 备选

- 在 `type` 上继续加枚举：无法表达混合消息，否决。
- 只做 v1、不兼容 v0：已安装的 IPA 会失效，否决。

## 验收

v0 客户端连新 Gateway 可正常收发纯文本；v1 客户端能渲染 text+image 混合消息；
`reply_to` 在私聊中显示引用；未知段类型被忽略而不是整条丢弃。
