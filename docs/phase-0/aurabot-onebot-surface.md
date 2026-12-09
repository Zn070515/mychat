# Aurabot OneBot 调用面（B1 扫描结果）

> 状态：源码只读扫描完成，**尚未联调**
> 扫描日期：2026-12-09
> 仓库：`aureth-labs/dsh-aurabot-qq`
> Commit：`18a2f68f895d1181b11141731941523460db6ef5`（2026-12-05）
> 版本：`package.json` 1.3.2；许可证 MIT；仓库 PUBLIC、未归档
> 本地副本：临时目录，仅用于 grep/read，未执行其代码

---

## 1. 结论摘要

1. **WS-only 可行**：Aurabot 的 OneBot 客户端在 `httpUrl` 为空时，action 调用自动走 WebSocket。Phase 0 可以先只实现 **WS Universal（事件推送 + action 请求/响应）**，HTTP RPC 作为兼容补充。
2. **登录核对是硬门槛**：连上后立即调用 `get_login_info`，把返回的 `user_id` 与配置 `botQQ` 比较；不一致就断开。因此 gateway 必须返回稳定且与 `botQQ` 相同的 `user_id`。
3. **私有文本聊天的最小 action 只有两个**：`get_login_info` 与 `send_private_msg`。其余调用大多是群、QQ 空间、表情、文件、语音、资料类，Phase 0 可以不实现，返回受控错误即可。
4. **入站去重依赖 `message_id`**：Aurabot 对 `post_type=message` 的事件按 `(private|group):id|message_id` 去重 60 秒。gateway 重放/重试时必须复用同一 `message_id`。
5. **出站有本地 outbox**：Aurabot 只在「确定没发出去」时入队 `send_private_msg` / `send_group_msg`，连接恢复后补发；超时等不确定结果不入队。gateway 不需要为它做重试，但要快速、稳定地返回 `message_id`。

---

## 2. 接入配置契约

Aurabot 配置（`src/core/config.js`）支持：

```js
{
  gateway: "onebot",          // 不启动/不注入 SnowLuma，只连外部 OneBot
  botQQ: "10000",             // 必须与 get_login_info.user_id 相同
  ownerQQ: "10001",
  snowluma: {
    httpUrl: "",              // 可为空；为空时 action 走 WS
    wsUrl: "ws://127.0.0.1:18080/onebot/v11/ws",
    httpToken: "",            // 若填 httpUrl，则用 Authorization: Bearer
    wsToken: "phase0-onebot-token" // 会拼成 ?access_token=...
  }
}
```

依据：

- `src/core/config.js:45-47`：`gateway: 'onebot'` 表示接已有 OneBot v11 实现。
- `src/core/config.js:68-79`：`snowluma.httpUrl/wsUrl/httpToken/wsToken` 默认空。
- `src/host.js:256-266`：`endpoint()` 在 `gateway === 'onebot'` 时只使用填写的 URL，不读 SnowLuma 自动配置。
- `src/host.js:282-317`：连接后 `checkLogin()` 调 `get_login_info`，失败或号不符会断开。
- `src/snowluma/manager.js:506-533`：`confirmLogin(uin)` 只比较 `String(uin) === String(getConfig().botQQ)`。

---

## 3. 连接与登录时序

```text
Aurabot                           gateway
  │  WS connect wsUrl?access_token=│
  │───────────────────────────────>│
  │  WS open                       │
  │  action=get_login_info         │
  │───────────────────────────────>│  (HTTP if httpUrl, else WS)
  │  { user_id, nickname }         │
  │<───────────────────────────────│
  │  user_id === botQQ ? 继续 : 断开│
  │                                │
  │  gateway 推送 message 事件      │
  │<───────────────────────────────│
  │  action=send_private_msg       │
  │───────────────────────────────>│
  │  { message_id }                │
  │<───────────────────────────────│
```

- 断线重连：2s 起，最多 30s；首次连接前最多等 3s（`src/onebot/client.js:4-7, 237-245`）。
- WS action 请求格式：`{ action, params, echo }`；响应必须带同一 `echo` 与 `status/retcode/data`（`src/onebot/client.js:158-169`）。
- WS 鉴权：`?access_token=<wsToken>`（`src/onebot/client.js:183-184`）。
- HTTP 鉴权：`Authorization: Bearer <httpToken>`（`src/onebot/client.js:90-93`）。

---

## 4. 入站事件契约（Phase 0 只需私有文本）

Aurabot 的 `handleEvent` 只把 `post_type=message` 交给聊天中枢；`message_sent` 只用于群内本号消息（`src/host.js:319-347`）。

Phase 0 gateway 推送的最小事件：

```json
{
  "time": 1796800000,
  "self_id": 10000,
  "post_type": "message",
  "message_type": "private",
  "sub_type": "friend",
  "message_id": 1000001,
  "user_id": 10001,
  "message": [{ "type": "text", "data": { "text": "你好" } }],
  "raw_message": "你好",
  "font": 0,
  "sender": {
    "user_id": 10001,
    "nickname": "主人",
    "card": "",
    "role": ""
  }
}
```

字段依据：

- `src/chat/inbound.js:34-147`：`parseMessageEvent` 读取 `message_type`、`user_id`、`sender`、`message`、`message_id`、`sub_type` 等。
- `src/chat/inbound.js:4-9`：`message` 可以是消息段数组，也可以是字符串；字符串会去掉 CQ 码后当纯文本。
- `src/chat/inbound.js:55-57`：`text` 段取 `data.text`。
- `src/onebot/client.js:13-19`：去重键为 `private:<user_id>|<message_id>`。
- `src/host.js:323-333`：私有消息进入 `hub.onMessage`。

Phase 0 不推送：`message_sent`、`notice`、`request`、`meta_event`。如果后续要支持戳一戳/群文件/好友申请，再按需补。

---

## 5. 出站 action 契约

`hub.js` 的发送路径：

- `src/chat/hub.js:1458-1478`：私聊用 `send_private_msg`，参数 `{ user_id, message }`；返回的 `data.message_id` 会被记录为「自己发的」。
- `src/onebot/outbox.js:61-102`：只接受 `send_private_msg` / `send_group_msg`，文本/at/reply 段才入队。

Phase 0 必须实现：

| Action | 参数 | 返回 | 说明 |
|---|---|---|---|
| `get_login_info` | `{}` | `{ user_id: 10000, nickname: "大肥鱼" }` | `user_id` 必须等于配置 `botQQ` |
| `send_private_msg` | `{ user_id, message }` | `{ message_id }` | `message` 为消息段数组；Phase 0 只处理 `text` |

建议实现（best-effort，失败不致命）：

| Action | 用途 | 不实现时 |
|---|---|---|
| `get_friend_list` | 好友列表，用于判断白名单 | 返回空数组或受控错误；`hub.js:290-304` 会 catch 并 debug |
| `get_friend_msg_history` | 拉取历史上下文 | 返回空数组或受控错误 |
| `get_msg` | 引用消息详情 | 返回受控错误 |
| `get_stranger_info` | 陌生人资料 | 返回受控错误 |
| `set_input_status` | 「正在输入」状态 | 返回 `{}` 或受控错误；调用方 `.catch(() => {})` |
| `send_poke` | 拍一拍 | 返回受控错误 |
| `get_forward_msg` | 合并转发展开 | 返回受控错误 |

明确不在 Phase 0 范围（返回 `retcode=1404` 即可）：

- 群聊：`send_group_msg`、`get_group_list`、`get_group_info`、`get_group_member_info`、`get_group_member_list`、`get_group_msg_history`、`set_group_ban`、`set_group_whole_ban`、`set_group_kick`、`set_group_special_title`、`_send_group_notice` 等。
- QQ 空间：`comment_qzone`、`get_qzone_*`、`like_qzone`、`send_qzone_msg`、`delete_qzone_msg`。
- 表情收藏：`add_custom_face`、`modify_custom_face`、`delete_custom_face`、`fetch_custom_face`、`fetch_sys_faces`。
- 资料：`set_qq_avatar`、`set_qq_profile`、`set_self_longnick`。
- 文件/语音/图片：`get_image`、`get_record`、`fetch_ptt_text`、`get_group_file_url`、`get_private_file_url`。
- 好友/加群请求：`get_doubt_friends_add_request`、`set_doubt_friends_add_request`、`set_friend_add_request`、`set_group_add_request`。

完整调用位置见第 7 节。

---

## 6. 最小 gateway 协议

### 6.1 WS 端点

```text
GET /onebot/v11/ws?access_token=<token>
Upgrade: websocket
```

- 未带/带错 token → HTTP 401，升级失败。
- 只绑定 `127.0.0.1`（本机阶段）或 `wg0`（ECS 阶段）。

### 6.2 action 请求/响应

请求：

```json
{ "action": "get_login_info", "params": {}, "echo": "ab-1" }
```

成功：

```json
{ "status": "ok", "retcode": 0, "data": { "user_id": 10000, "nickname": "大肥鱼" }, "echo": "ab-1" }
```

失败：

```json
{ "status": "failed", "retcode": 1404, "message": "action not implemented", "echo": "ab-1" }
```

约定：

- 未知 action 一律 `retcode=1404`，不允许静默成功。
- `send_private_msg` 返回的 `data.message_id` 必须是稳定整数/字符串；同一客户端消息重发时复用同一值。
- 响应必须回带 `echo`，否则 Aurabot 的在途请求会挂到超时。

### 6.3 HTTP RPC（可选）

如果配置了 `snowluma.httpUrl`，Aurabot 会 `POST <httpUrl>/<action>`，带 `Authorization: Bearer <httpToken>`。Phase 0 可先不实现；把 Aurabot 的 `httpUrl` 留空即可。若实现，返回结构同上。

---

## 7. 实际调用位置清单

由 `src/**/*.js` 的 `onebot.call(...)` 扫描得到（不含 `local.call` 的 `asr/image/song/tts/video`）：

| Action | 调用位置 | Phase 0 |
|---|---|---|
| `get_login_info` | `src/host.js:289,1331,2354`、`src/features/qq-profile.js:72` | 必须 |
| `send_private_msg` | `src/chat/hub.js:1458`（动态选择） | 必须 |
| `send_group_msg` | `src/chat/hub.js:1458`、`src/onebot/outbox.js:65` | 否 |
| `get_friend_list` | `src/host.js:2159`、`src/chat/hub.js:296`、`src/modules/diary/index.js:67` | 建议 |
| `get_friend_msg_history` | `src/chat/hub.js:3600`、`src/modules/qq-tools/index.js:116`、`src/modules/voice/index.js:177` | 建议 |
| `get_msg` | `src/chat/hub.js:2486`、`src/modules/qq-api/actions.js:63` | 建议 |
| `get_stranger_info` | `src/chat/hub.js:3130`、`src/features/qq-profile.js:58` | 建议 |
| `set_input_status` | `src/chat/hub.js:3567` | 建议 |
| `send_poke` | `src/chat/hub.js:1615` | 否 |
| `get_forward_msg` | `src/chat/forward.js:38` | 否 |
| `set_msg_emoji_like` | `src/chat/hub.js:421` | 否 |
| `get_group_member_info` | `src/chat/hub.js:665,3099,3130`、`src/chat/group-roles.js:11`、`src/chat/title-filter.js:34`、`src/modules/qq-tools/index.js:11` | 否 |
| `get_group_member_list` | `src/chat/hub.js:537`、`src/chat/title-filter.js:71` | 否 |
| `get_group_list` | `src/chat/group-settings-command.js:198`、`src/modules/contacts/group-settings.js:132`、`src/modules/qq-tools/index.js:36` | 否 |
| `get_group_info` | `src/chat/hub.js:2429` | 否 |
| `get_group_msg_history` | `src/chat/hub.js:3599`、`src/modules/qq-tools/index.js:115` | 否 |
| `get_record` | `src/chat/hub.js:2608` | 否 |
| `fetch_ptt_text` | `src/chat/hub.js:2643`、`src/modules/video-understand/engine.js:492` | 否 |
| `get_image` | `src/core/net.js:161` | 否 |
| `get_group_file_url` | `src/features/qq-file.js:24` | 否 |
| `get_private_file_url` | `src/features/qq-file.js:25` | 否 |
| `get_group_info` / `get_group_list` / group admin | `src/modules/group-admin/index.js:51-58`、`src/modules/contacts/group-settings.js:132` | 否 |
| QQ 空间 | `src/features/qzone.js:98,111,142`、`src/features/qzone-social.js:82-151` | 否 |
| 表情收藏 | `src/features/stickers.js:103,204,256,292,310,330,352,482` | 否 |
| 资料 | `src/modules/profile/index.js:68,144,158,189`、`src/host.js:2925` | 否 |
| 联系人请求 | `src/modules/contacts/index.js:162,247,248,285` | 否 |

---

## 8. 风险与待验证

| 风险 | 依据 | 应对 |
|---|---|---|
| `botQQ` 与 `get_login_info.user_id` 不一致会被断开 | `src/snowluma/manager.js:506-533` | Phase 0 固定 `botQQ=10000`、`self_id=10000`；写入 fixtures |
| 忘记设 `gateway: 'onebot'`，Aurabot 会尝试管理 SnowLuma | `src/core/config.js:45-47`、`src/host.js:259` | 启动配置显式设置；验收记录写明 |
| 事件缺 `message_id` 或在重放时变化，会导致重复执行 | `src/onebot/client.js:13-19` | gateway 为每条客户端消息生成稳定 `message_id`，重试复用 |
| `message_sent` 事件被误推为 `message` | `src/host.js:323-337` | Phase 0 不推 `message_sent` |
| 出站 `send_private_msg` 无幂等键，重试可能重复 | `src/onebot/outbox.js` 只处理确定失败 | 记录为 Phase 0 已知限制；Phase 1 评估应用层 message_id |
| 未实现 action 若静默成功，Aurabot 会拿到错误数据 | — | 一律 `retcode=1404` |

---

## 9. 对 Kickoff 的影响

- B3 的范围可以收窄为：**WS Universal + `get_login_info` + `send_private_msg` + 受控 1404**。
- HTTP RPC 在 Phase 0 不是必需；保留为兼容项。
- P0-08 的配置步骤需要明确写：`gateway=onebot`、`botQQ=10000`、`wsUrl`、`wsToken`，`httpUrl` 可空。
- 需要在 `packages/protocol` 增加 OneBot 事件/响应的 fixtures，供 gateway 测试与 iOS 侧参考（iOS 不直接消费 OneBot，但可用于验收样例）。
