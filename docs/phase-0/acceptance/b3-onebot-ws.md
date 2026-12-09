# B3 · OneBot WS Universal 本地验证

> 状态：本地通过；真实 Aurabot/DSH 联调未做
> 日期：2026-12-09

## 范围

- 实现 `apps/gateway/src/onebot/` 下的 WS Universal 端点。
- 只实现 Phase 0 私有文本所需 action：`get_login_info`、`send_private_msg`。
- `get_friend_list` / `get_friend_msg_history` 返回空数组；其余未实现 action 返回 `retcode=1404`。

## 测试

命令：

```powershell
npm run typecheck
npm test
```

结果：

```text
protocol: 2 passed
gateway:  5 passed
total:    7 passed, 0 failed
```

覆盖：

- `get_login_info` 返回 `user_id=10000`、`nickname=大肥鱼`。
- `send_private_msg` 提取 text 段、调用处理器、返回 `message_id`。
- 未知 action 返回 `retcode=1404`。
- 错误 `access_token` 被拒绝（401）。
- 健康检查 `/healthz` 返回 200。

## 真实进程 smoke

命令摘要：启动 `node apps/gateway/dist/main.js`，用 `ws` 客户端连接
`ws://127.0.0.1:18080/onebot/v11/ws?access_token=...`，依次发送
`get_login_info` 与 `send_private_msg`。

原始输出：

```text
gateway listening on http://127.0.0.1:18080
onebot ws on ws://127.0.0.1:18080/onebot/v11/ws
[onebot] private message from 10001 (2 chars)
{"status":"ok","retcode":0,"data":{"user_id":10000,"nickname":"大肥鱼"},"echo":"1"}
{"status":"ok","retcode":0,"data":{"message_id":1},"echo":"2"}
```

## 未验证

| 项 | 原因 | 下一步 |
|---|---|---|
| 真实 Aurabot 连接 | 需要 DSH + Aurabot 安装/配置 | P0-08：按 `aurabot-onebot-surface.md` 配置 `gateway=onebot` |
| 事件推送 | B3 只实现 action 服务端；事件推送待 B4/B6 接线 | B4/B6 |
| HTTP RPC | Phase 0 选择 WS-only | 需要时再补 |
| 群 / Qzone / 表情 / 文件 / 语音 | 明确不在 Phase 0 范围 | 返回 1404 |

## 结论

OneBot WS Universal 的最小服务端已在本机通过单元测试与真实进程 smoke。真实 Aurabot 联调仍属于 P0-08，不得提前标为通过。
