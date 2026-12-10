# aurabot-mychat

MyChat 与 Aurabot 之间的桥接代码。当前只有**只读探针**，用于在真实运行态确认接口形状。

## probe（只读）

`probe/index.mjs` 是一个 Aurabot 用户模块：

- 监听 `activity`、`chat/log`、`reply/items`，只记录字段名、长度、类型与 `originId` 是否存在；
- 暴露 `personas.current()/look()` 的长度摘要，不返回人格正文；
- 不发送消息，不写 Aurabot 状态，不改任何配置。

### 安装（ECS）

用户模块放在 Aurabot 的数据目录，升级不受影响，保存后约 3–6 秒自动加载，**不需要重启 dsh**：

```bash
MOD=/var/lib/mychat/.dsh/plugins-data/aurabot/modules/mychat-probe
install -d -o mychat -g mychat "$MOD"
install -o mychat -g mychat -m 644 probe/index.mjs "$MOD/index.mjs"
```

首次安装时如果文件落在 loader 的扫描窗口里，可能因权限竞态失败一次；
`touch` 一下 `index.mjs` 触发重载即可（日志在
`<plugins-data>/aurabot/logs/aurabot-YYYY-MM-DD.log`）。

### 路由

```text
GET /aurabot/api/ext/mychat-probe/probe/persona
GET /aurabot/api/ext/mychat-probe/probe/events
GET /aurabot/api/ext/mychat-probe/probe/clear   # 只清内存里的探针记录
```

只绑回环，由 Aurabot 模块路由提供；不要在 nginx 暴露。

### 移除

```bash
rm -rf /var/lib/mychat/.dsh/plugins-data/aurabot/modules/mychat-probe
```

同样无需重启；loader 会在下一次扫描时停掉它。
