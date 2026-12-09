# **第三轮调研：最终外部依赖选型**

这次以四项约束为筛选标准：**零新增固定成本、Windows 开发、iPhone 原生体验、最大限度复用成熟项目**。同时，不再将实验性项目与生产依赖混在一起。

## **一、GitHub Actions 免费额度：重新核实**

你提到的月度 CI 限额确实存在，但需要区分计算资源、产物存储和仓库类型。

我重新查阅了 GitHub 当前的官方计费文档、Runner Reference 和 Actions Limits。截至 2026 年 12 月 9 日，规则如下：

| 资源                    | GitHub Free |
| --------------------- | ----------- |
| 公开仓库标准 Runner 计算时间    | 免费，不设月度分钟额度 |
| 私有仓库计算额度              | 12 美元/月     |
| Actions Artifact 存储额度 | 500 MB      |
| Actions Cache         | 10 GB/仓库    |
| 并行任务上限                | 20          |
| macOS 并行任务上限          | 5           |
| 单个托管 Runner 任务时限      | 6 小时        |
| Larger Runner         | 不属于公开仓库免费范围 |

[image](https://www.google.com/s2/favicons?domain=https://docs.github.com\&sz=32)

GitHub Docs+2

GitHub 官方 Runner 文档明确写着：

> Use of the standard GitHub-hosted runners is free and unlimited on public repositories.

而且已经确认，`xcode-27` 确实属于公开仓库可使用的标准 Runner，并不是需要额外付费的大型 Runner。

其配置为 3 核 Apple M1、7 GB RAM、14 GB 磁盘空间。

**因此，公开仓库的标准 macOS CI 可以作为正式开发基础设施，但不能忽略 Artifact 存储额度。**

如果我们使用私有仓库，按当前 macOS 每分钟 0.062 美元的价格计算，每月 12 美元只够约 **193 分钟 macOS CI**，且前提是没有其他计入该额度的用量。

### **控制 CI 资源消耗**

即使公开仓库计算时间免费，也不应该毫无节制地触发构建。建议：

- 普通业务逻辑测试优先使用 Windows / WSL 本地环境。
- 仅在 iOS 相关代码变更时触发 macOS CI。
- 自动取消同一分支已经过时的构建任务。
- 开发版 IPA Artifact 设置为 1 天保留期，避免大量历史构建堆积。
- 正式版本通过 GitHub Releases 发布。
- 不在 GitHub Actions 中保存 Apple Account 登录凭证。

公开的应当只是程序源码，不包括大肥鱼的私人记忆、聊天记录、服务器凭证或运行配置。

## **二、AI 陪伴核心：确定复用对象**

### **2.1 DeepSeek Harness**

**正式采用。**

- [DeepSeek 官方产品页面](https://deepseek.com/en/harness/?utm_source=chatgpt.com)
- [官方源码 deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness?utm_source=chatgpt.com)
- 官方 npm 包：`@deepseek-ai/dsh`

DSH 是 DeepSeek 官方开发的开源 Agent Harness，而不是社区套壳项目。官方插件文档也提供按版本和 Git commit 安装插件的机制。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+2



我们不修改 DSH 内核，也不自行实现 Agent Runtime。

### **2.2 Aurabot**

**正式接入候选，必须通过兼容性测试。**

[源码：aureth-labs/dsh-aurabot-qq](https://github.com/aureth-labs/dsh-aurabot-qq?utm_source=chatgpt.com)

本轮确认了几个重要事实：

| 能力                      | 核实结果              |
| ----------------------- | ----------------- |
| 开源协议                    | MIT               |
| Windows / Linux / macOS | 项目明确支持            |
| 外部 OneBot 网关            | 支持正向 WebSocket 接入 |
| 人格、记忆、情绪                | 已有实现              |
| 主动聊天                    | 已有实现              |
| 语音、表情包                  | 已有实现              |
| 模块化扩展                   | 已有实现              |
| 模拟 OneBot 测试            | 仓库明确提供            |
| 不登录 QQ 运行私人网关           | 尚待集成验证            |

仓库已经公开 `src/onebot/client.js` 通信实现，并提供模拟 OneBot 的端到端测试机制。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+2



这使我们能够以它的既有测试体系为基础，开发真正的私人消息网关，而不是重新实现陪伴系统。

不过，Aurabot 内部仍有 QQ 空间、群聊、好友身份等平台专属业务。不能因为它支持 OneBot，就认定所有功能都能够无缝迁移。

### **2.3 OneBot v11**

**正式采用的兼容协议，不是需要额外部署的软件。**

[标准源码：botuniverse/onebot-11](https://github.com/botuniverse/onebot-11?utm_source=chatgpt.com)

标准已经定义 HTTP RPC、WebSocket RPC、私聊事件、消息段和响应结构。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+2



我们只实现 Aurabot 实际调用的接口集合，不实现完整 QQ 模拟器，也不连接腾讯服务器。

### **2.4 dsh-mobile**

**降级为可选工具及备用入口，不纳入原生 App 的运行依赖。**

[源码：saya-ch/dsh-mobile](https://github.com/saya-ch/dsh-mobile?utm_source=chatgpt.com)

其设备配对、远程访问、iOS PWA 和 `mobilePush.notify` 确实有公开文档支撑。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



但我们的原生客户端主要需要 Aurabot 的陪伴消息，而不是完整的 DSH 远程管理界面。如果同时强制引入 dsh-mobile，反而会造成两套通信系统并存。

因此它更适合用来临时管理 DSH、查看 Agent 状态，以及作为备用访问入口。

## **三、iOS 开发与调试工具链**

### **3.1 正式采用**

| 项目                                                                                    | 用途            | 审核结论              |
| ------------------------------------------------------------------------------------- | ------------- | ----------------- |
| [Swift](https://github.com/swiftlang/swift?utm_source=chatgpt.com)                    | 客户端开发语言       | Apple 官方开源语言      |
| SwiftUI                                                                               | 原生 UI         | Apple 官方框架        |
| Swift Package Manager                                                                 | 模块与依赖管理       | 官方工具              |
| XCTest / XCUITest                                                                     | 自动化测试         | 官方框架              |
| [XcodeGen](https://github.com/yonaskolb/XcodeGen?utm_source=chatgpt.com)              | 生成 Xcode 工程   | 已有完整项目规格及发布机制     |
| [GitHub Actions](https://github.com/actions?utm_source=chatgpt.com)                   | 编译、测试、IPA 打包  | 标准公开仓库 Runner 免费  |
| [pymobiledevice3](https://github.com/doronz88/pymobiledevice3?utm_source=chatgpt.com) | Windows 真机诊断  | 成熟跨平台项目           |
| [Pulse](https://github.com/kean/Pulse?utm_source=chatgpt.com)                         | App 内部日志和网络检查 | MIT，支持 SwiftUI 集成 |

XcodeGen 和 Pulse 都有公开实现、版本发布记录及明确的集成文档。Pulse 的 App 内日志框架是免费的，但其独立 macOS 专业客户端并非我们的依赖。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+3



原生客户端尽可能使用 Apple 自带的框架，例如 `URLSessionWebSocketTask`、SwiftData、AVFoundation、OSLog，而不是为每个基础功能额外引入第三方库。

### **3.2 iphone-cli：条件采用**

[源码：HyunSeob/iphone-cli](https://github.com/HyunSeob/iphone-cli?utm_source=chatgpt.com)

这一轮我再次核实了作者实际测试的环境。

| 核查项目                    | 结果    |
| ----------------------- | ----- |
| Windows 10/11 x64       | 支持    |
| iOS 27+                 | 支持    |
| Windows USB 真机操作        | 作者已测试 |
| Windows Wi-Fi 连接        | 作者已测试 |
| Accessibility Tree      | 已实现   |
| 点击、输入、脚本                | 已实现   |
| MCP                     | 已实现   |
| 无需额外 WDA 签名             | 是     |
| 无需任何设备配对                | 否     |
| 依赖 Developer Disk Image | 是     |
| 你的具体 iPhone 环境          | 尚未验证  |

其底层依赖 `idevice` Rust 库以及 iOS 27 新增的设备显示服务。Windows 真机测试记录确实存在，但样本数量很少。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



因此，它可以成为我们 **Agent 操作真机的首选实验工具**，但不能成为项目能否构建和运行的前提。

### **3.3 xtool：移出正式依赖**

[源码：xtool-org/xtool](https://github.com/xtool-org/xtool?utm_source=chatgpt.com)

项目确实存在，也确实提供跨平台 iOS 构建能力。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



但综合考虑：

- Apple SDK 的许可限制。
- Windows 构建兼容性。
- 热重载能力尚未完整覆盖 Windows。
- 签名和设备连接故障。
- 公开仓库已有免费的官方 macOS 构建环境。

我认为没有必要将其纳入第一阶段。

我们的正式构建链只使用 Xcode。以后如果发现 GitHub Actions 的构建反馈速度严重影响开发效率，再单独评估 xtool。

## **四、侧载、续签与推送**

### **4.1 iLoader + SideStore**

[**iLoader**](https://github.com/nab138/iloader?utm_source=chatgpt.com)

Windows 安装工具

已确认支持导入 IPA、安装 SideStore、管理设备配对文件及开发证书。

[**SideStore**](https://github.com/SideStore/SideStore?utm_source=chatgpt.com)

iPhone 端续签工具

已确认支持在手机端重新签署应用，不必每次连接电脑。

两者不是互斥关系，而是互补关系。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+1



SideStore 当前的官方安装文档还明确要求使用 LocalDevVPN 完成安装、更新和续签操作。

[image](https://www.google.com/s2/favicons?domain=https://docs.sidestore.io\&sz=32)

SideStore Docs



最终链路为：

GitHub Actions 生成未签名 IPA

iLoader 首次签名和安装

SideStore + LocalDevVPN 续签

iOS 快捷指令定期触发

Apple 官方仍然规定免费账户的描述文件有效期为 7 天。

[image](https://www.google.com/s2/favicons?domain=https://developer.apple.com\&sz=32)

Apple Developer



但是，直到近期 SideStore 的 Issue 列表中仍有后台自动续签、快捷指令执行失败等问题。这不是已经彻底解决的历史缺陷。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+3



所以自动续签属于待验证功能，而不是首版可以承诺的能力。

### **4.2 Bark**

**正式采用，但推送实现必须与聊天系统解耦。**

| 项目                                                                             | 用途           |
| ------------------------------------------------------------------------------ | ------------ |
| [Finb/Bark](https://github.com/Finb/Bark?utm_source=chatgpt.com)               | iPhone 通知接收端 |
| [Finb/bark-server](https://github.com/Finb/bark-server?utm_source=chatgpt.com) | 自托管推送服务      |

Bark 已具备实际的 APNs 通信、设备注册、HTTP 推送和加密消息实现，其服务端也有现成的容器部署方式。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+2



首版可以先使用现有 Bark 服务测试，正式使用时再考虑在 ECS 自托管。

需要明确的是，自托管 Bark Server 也不等于摆脱 Apple 的 APNs 基础设施。

默认通知只发送：

> 大肥鱼给你发来了一条新消息。

不将完整聊天记录交给外部通知服务。是否显示消息正文由你自行设置。

### **4.3 n8n**

[源码：n8n-io/n8n](https://github.com/n8n-io/n8n?utm_source=chatgpt.com)

作为可选的自动化基础设施保留。n8n 是支持自托管的 fair-code 项目，并非传统意义上完全不受用途限制的开源软件。个人自用场景与我们的需求匹配。

但如果只为了监控续签时间，部署完整的 n8n 有些浪费资源。

如果你已经部署了 n8n，就直接复用；否则用现有服务的定时任务或 systemd Timer 即可。

## **五、服务端技术栈**

你的 2C2G / 3 Mbps ECS 不适合堆积大量独立服务。首版应尽可能采用单进程、低资源消耗的架构。

| 项目                                                                                  | 用途            | 选型     |
| ----------------------------------------------------------------------------------- | ------------- | ------ |
| [Node.js](https://github.com/nodejs/node?utm_source=chatgpt.com)                    | 运行时           | 24 LTS |
| [TypeScript](https://github.com/microsoft/TypeScript?utm_source=chatgpt.com)        | 类型系统          | 采用     |
| [Fastify](https://github.com/fastify/fastify?utm_source=chatgpt.com)                | HTTP API      | 采用     |
| [ws](https://github.com/websockets/ws?utm_source=chatgpt.com)                       | WebSocket 服务端 | 采用     |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3?utm_source=chatgpt.com) | SQLite 数据库驱动  | 采用     |
| [WireGuard](https://www.wireguard.com/?utm_source=chatgpt.com)                      | 私有网络          | 首选候选   |
| systemd                                                                             | 进程管理          | 采用     |
| Node.js Test Runner                                                                 | 服务端测试         | 采用内置工具 |

Fastify、ws、better-sqlite3 都是已有充分工程实践的项目。

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+2



### **为什么不使用最新 Node.js 26？**

目前 Node.js 24 和 26 都已经进入 LTS。

[image](https://www.google.com/s2/favicons?domain=https://nodejs.org\&sz=32)

Node.js Releases



考虑到第三方依赖兼容性，首版优先采用更成熟的 24 LTS。另外，Node.js 内置的 `node:sqlite` 在已核实的版本文档中仍处于 Release Candidate 阶段，因此暂时使用 better-sqlite3。

[image](https://www.google.com/s2/favicons?domain=https://nodejs.org\&sz=32)

Node.js v24.22.2 Documentation



不需要 Redis、RabbitMQ、PostgreSQL、Nginx 集群或 Kubernetes。

### **为什么选 WireGuard，而不是直接采用 Tailscale？**

| 对比          | WireGuard | Tailscale |
| ----------- | --------- | --------- |
| 免费          | 是         | 个人套餐免费    |
| 外部协调服务      | 不需要       | 默认需要      |
| ECS 作为固定节点  | 支持        | 支持        |
| NAT 穿透      | 需自行配置     | 自动化程度高    |
| Windows 客户端 | 官方支持      | 支持        |
| iPhone 客户端  | 官方支持      | 支持        |
| 配置复杂度       | 较高        | 较低        |

WireGuard 已有官方 Windows、Linux 和 iOS 客户端。Tailscale 的免费个人套餐也仍然存在。

[image](https://www.google.com/s2/favicons?domain=https://www.wireguard.com\&sz=32)

WireGuard+1



你已有一台可用的公网 ECS，因此 WireGuard 的固定中心节点模式值得优先考虑，不必专门自建 NAT 穿透基础设施。

不过，WireGuard 和 LocalDevVPN 在 iPhone 上的切换兼容性，以及不同网络环境对 UDP 的支持情况，都需要测试。部署前也需要核实服务器所在地的相关网络服务与备案要求，不应直接借用 ArtFlow 的备案范围。

## **六、最终系统架构**

**原生 iOS 客户端**

SwiftUI · SwiftDataURLSession · Pulse

**Bark**

系统通知锁屏及后台提醒

私有网络

APNs

**阿里云 ECS**

2C2G / 3 Mbps

Fastify HTTP API

ws 实时通信

SQLite 消息存储

OneBot 兼容网关

Bark 通知适配

WireGuard

OneBot v11 · 私有网络

**主力 Windows 电脑**

9950X / 96 GB / RTX 4090

**DeepSeek Harness**

Aurabot 插件

人格 · 记忆 · 情绪 · 主动行为 · 语音

原有 ArtFlow 服务器不参与该系统。

如果后续实测 DSH + Aurabot 可以在 2 GiB 内存下稳定运行，那么可以考虑把陪伴核心也迁移至 ECS，从而实现主力电脑关机后仍能聊天。

这属于部署优化，不影响客户端协议设计。

## **七、最终外部项目白名单**

以下是我建议写入后续 Kickoff 文档的依赖白名单。

### **AI 核心与协议**

deepseek-ai/deepseek-harness

正式采用

aureth-labs/dsh-aurabot-qq

集成验证后采用

botuniverse/onebot-11

协议标准

### **iOS 客户端**

swiftlang/swift

正式采用

Apple SwiftUI / SwiftData

正式采用

yonaskolb/XcodeGen

正式采用

kean/Pulse

调试依赖

### **开发与分发**

GitHub Actions / Xcode

正式采用

doronz88/pymobiledevice3

正式采用

HyunSeob/iphone-cli

真机验证后采用

nab138/iloader

正式采用

SideStore/SideStore

续签工具

LocalDevVPN

续签辅助

### **后端与网络**

nodejs/node

正式采用

microsoft/TypeScript

正式采用

fastify/fastify

正式采用

websockets/ws

正式采用

WiseLibs/better-sqlite3

正式采用

WireGuard

网络验证后采用

### **通知**

Finb/Bark

正式采用

Finb/bark-server

可选自托管

### **非必要依赖**

saya-ch/dsh-mobile

备用入口

n8n-io/n8n

可选自动化

Tailscale

备用网络

xtool-org/xtool

实验性工具

明确不纳入首版：

Slipway、XWinCode、SideTap、WebDriverAgent、Appium、NapCat、SnowLuma、Flutter、React Native，以及各种未经验证的第三方 IPA 构建模板。

## **八、供应链安全约束**

既然你特意要求避免被项目宣传欺骗，我认为正式开发时应该建立一套依赖准入机制，而不是单纯依赖这三轮人工调研。

| 约束    | 实现方式                                          |
| ----- | --------------------------------------------- |
| 来源可追溯 | 只从官方组织或已核实维护者仓库获取                             |
| 版本可复现 | 锁定 Release、Git SHA、依赖锁文件                      |
| 构建可审计 | CI Action 固定完整 commit SHA                     |
| 凭证隔离  | Apple Account、设备配对文件仅保存在可信本地环境                |
| 依赖审计  | npm audit、Dependabot、GitHub Dependency Review |
| 权限最小化 | 大肥鱼使用独立工作区和受限工具权限                             |
| 更新控制  | 通过兼容性测试后才升级核心依赖                               |
| 网络隔离  | OneBot、DSH 管理接口不直接暴露公网                        |

尤其是 DSH 社区插件和 iOS 侧载工具，前者能够接触 Agent 工作区，后者能够接触 Apple Account 或设备配对凭证。它们的信任级别远高于普通 UI 库，需要额外审查。

## **九、Phase 0 最终验收门槛**

## **技术验证清单**

0/12

P0-01 · 官方构建链

公开仓库 xcode-27 Runner 成功编译并生成 IPA

P0-02 · 签名安装

iLoader 安装 IPA，重复更新后数据保留

P0-03 · 真机诊断

pymobiledevice3 读取日志、截图和崩溃报告

P0-04 · Agent 操作

iphone-cli 读取 UI 树并完成点击输入

P0-05 · 续签

SideStore 刷新后描述文件有效期确实延长

P0-06 · 网络

iPhone 蜂窝网络通过私有网络访问 ECS

P0-07 · 通知

Bark 在 App 关闭和锁屏时正常接收通知

P0-08 · AI 接入

Aurabot 不登录 QQ 即完成双向消息

P0-09 · 主动行为

Aurabot 主动消息能够抵达客户端

P0-10 · 生命周期

断网、重启、重连后消息不重复、不丢失

P0-11 · 资源测试

记录 ECS 内存、CPU、磁盘、出网带宽占用

P0-12 · 供应链

完成核心依赖版本锁定及高权限工具审查

&#x20;复制验收清单

## **十、最终判断**

经过三轮收敛，我们真正需要自行开发的东西只剩下四部分：

1. 私人 OneBot 兼容网关。
2. 消息持久化与同步业务。
3. SwiftUI 原生客户端。
4. Agent 自动化开发与回归测试脚本。

其他基础设施尽可能直接复用。

**目前可以进入 Phase 0 工程验证阶段，但还不能声称所有外部项目已经通过实测。** 本轮确认了主要候选的真实来源、公开能力、官方计费规则及部分已知缺陷，尚未完成完整传递依赖安全审计、Aurabot 全部 OneBot 调用点扫描，也没有在你的实际设备上运行工具。因此，具体版本号应在 Phase 0 实测成功后冻结，而不是现在随意指定。

我建议下一份 Kickoff 不直接要求 Agent 开发完整聊天软件，而是先建设可重复验证的开发基础设施。等这些外部依赖的可用性真正得到确认，再开展正式产品开发。