---
title: DSH Web 扩展怎么排查？从侧栏按钮到配置落盘
date: 2026-07-27 23:29:15
updated: 2026-12-30 11:32:39
permalink: dsh/client/
categories: AI
tags: [DSH, Agent]
description: 沿着自动化任务、文件预览和默认权限追踪模块、Slots、资源与 Typert，附内置插件重启和记录去重实验。
toc: true
---

我在通用设置里把会话默认权限调成“仅可查看”，刷新后输入框仍显示“工作区内修改”。检查配置文件，值已经保存了。换个新工作区再等会话加载完成，输入框才显示“仅可查看”。排查这类问题，可以沿着三个界面操作把客户端和 Host 分开看。

[客户端模块](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-modules.zh.md) · [Slots](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/slots.zh.md) · [资源](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-resources.zh.md) · [Typert](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/typert.zh.md) · [API Gateway](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/api-gateway.zh.md) · [用户设置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/settings.zh.md)

## 先找入口和面板各自的注册点

完成[第 18 篇的准备](/dsh/lsp/#lab)，运行 `dsh_case23 web`。在本机打开终端打印的地址，确认左侧工作区名以 `web-` 开头，模型为 Ark Flash。在输入框旁把访问模式选为“仅可查看”。结束时在终端按 Ctrl+C。每次启动脚本都会新建隔离目录，需要刷新验证的步骤都在同一次启动中完成。

点击左侧的“自动化任务”。我看到推荐样例和空的任务列表。推荐卡片上即使写着“每天 10:00”，也不能据此认定已经有任务在跑。到[原生模块入口](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-schedule/src/client/index.ts#L182-L230)找以下几个字符串。

| 看到的现象 | 优先核对 |
| --- | --- |
| 找不到按钮 | `ui-schedule` 的客户端入口是否加载，`sidebar.panellist` 是否注册了面板图标 |
| 有按钮，点击后内容不对 | `main` 插槽和图标是否使用同一个 `PANEL_ID` |
| 能进列表，右侧详情打不开 | `sidebar.right.pane.tab` 和 `sidebar.right.pane.tab.title` 的注册、当前 tab 类型及地址 |

这次实际打开的是内置面板。新组件的注册与卸载、槽位冲突等仍需单独测试。可以在无密钥的源码环境运行 `pnpm --silent run verify-client-catalog`，检查生成的槽位目录是否同步。

<a id="resource"></a>
## 文件内容变了，为什么消息不变

回到新会话，确认仍为只读，发送下面一句。

```text
只用 read 读取 parcel.md。给出可点击的 [parcel.md](parcel.md)，再照抄杏色杯子这一行。
```

点击回复里的文件名。我看到右侧“纸箱验收”下面的随机编号与回答相同。另开终端，进入**这次实验**的 `work/web-…` 目录，先核对 `pwd` 和文件首行。只对脚本生成的样本追加内容。

```bash
pwd
head -n 1 parcel.md
printf '\n第二次核验 OAK-62\n' >> parcel.md
```

我在点“重新读取文件”之前，预览里已经出现新行。手动重读后仍在，左侧原回复保持原样。这里有两种数据，一份是已提交的聊天内容，另一份来自当前文件。资源地址可写成 `dsh-resource://file/session/<sessionId>/parcel.md`。排查错文件时同时核对 Session 和相对路径。刷新速度受提供方和文件变动通知影响，不能假设每个环境都会立即刷新。

<a id="settings"></a>
## 一次设置写入怎么到达 Host

在“更多 → 设置 → 通用设置 → 会话偏好”修改“会话默认权限”。这一步影响实验 profile 的默认值。单独的输入框访问模式作用在当前会话。记下原值，试完再恢复。

1. 在[默认权限设置的客户端实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-permission-presets/src/client/settings-store.ts#L110-L135)里，找到 `ctx.remote.settings.mutate`。发出的变更只设置 `['defaultPreset']`，还会附带当前描述信息的 `view.revision`。
2. 在隔离目录下查看 `data/case-web-…/profiles/web/cordis.patch.yml`。本次看到 `id: permission` 下的 `defaultPreset: read-only`。刷新后重新打开设置，选择仍保留。
3. 用另一个空白实验工作区新建会话，等输入框和模型加载完成。先确认模式再发消息。我的第一次对照用了两个临时工作区，旧草稿显示原值，切到另一个工作区后新输入框显示只读。把默认值恢复为 `workspace-write` 时，已开始的只读会话没有跟着放宽。

这次从页面操作核对到了磁盘和刷新后的状态。Remote 方法与 Gateway 的调用关系来自源码对照。这一步只用现有页面，没有单独抓取网络帧。另见[从头编写设置页](/dsh/settings-lab/)和[追踪模型流事件](/dsh/adapter/#stream)。遇到设置显示和落盘不一致，先核对当前 profile、修改对象和修订号。

<a id="persist"></a>
## 插件配置与会话记录分开验证

下面两项是额外的 Host 实验。下载脚本默认不会改变已有插件的启停状态。复查时只用另外创建的临时 profile，两个进程要指向同一个测试目录。

- **插件启停。** 从 `ctx.get('pluginManager').listPlugins()` 找到内置 `ui-trajectory` 的 `entryId`，再调用 `setPluginEnabled(entryId, false)`。第一次返回 `changed: true`、`application: applied`，补丁里出现 `disabled: true`。退出后再启动，读到 `enabled: false`、`fiberPhase: null`。将同一条目恢复为 `true` 后补丁回到空列表。这里验证了[管理器的持久化与应用](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/src/index.ts#L1000-L1019)，未安装新的组合包。
- **实验性记录。** 创建两个临时会话，用[源码中的记录函数和投影](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/client-ui-sidechat/src/projection.ts)对同一对 ID 调用两次 `recordSideConversation(source, child.header)`。刷盘并以 `resume` 重开源会话。`readEvents()` 里有两条记录，以源会话为起点折叠得到一个 ID，换成另一个会话作为起点则为零。去重发生在读取列表时，日志仍保留两次写入。这里只调用原生函数，没挂载侧聊插件或走侧聊界面。

下面这段摘自记录实验，供已有 Host 测试入口的读者核对。`source` 和 `child` 是两条实验 Session，`p` 是原生 `sideConversationsProjection`。第一个代码块在释放源 Agent 前执行。

```js
import {
  recordSideConversation, sideConversationsProjection as p
} from './packages/experimental/client-ui-sidechat/src/projection.ts'

recordSideConversation(source, child.header)
recordSideConversation(source, child.header)
await ctx.get('sessions').flush(source)
```

按照[第 19 篇](/dsh/goal/#goal)接回源会话，保留另一个会话的头信息。用相同记录比较两个起点。

```js
const events = await reopened.agent.session.readEvents()
const fold = header => events.reduce((s, e) => p.apply(s, e), p.init(header)).ids
console.log(fold(reopened.agent.session.header).length, fold(child.header).length)
// 1 0
```

<a id="telemetry"></a>
## 遥测只在本机收一次

另一个独立命令 `dsh_case23 telemetry` 用 Ark 回答一个合成问题。脚本只在这个实验里启用 `FEEDBACK`，提前把 OTLP 地址固定到临时的 `127.0.0.1` 端口，使用 `FEEDBACK_ONLY`，不保存请求正文。模型回答后的 1.2 秒观察窗口内没有批次，调用原生 `recordFeedback` 写入测试标记后，本地 `/v1/logs` 收到一次 POST，解压后的批次含 1 条日志和该标记。

这里本机接收的是遥测数据，推理仍调用方舟。不要把这段提交反馈的代码移到日常 profile，配置不同会改变接收地址。没有测试外部采集平台、所有脱敏规则或真实桌面控制。macOS Web 运行时能读到提供方 `dsh-cua`，这只能确认注册成功。另见[用独立虚拟桌面验证实际输入与回读](/dsh/computer-use/)，使用的是另一套提供方。[遥测原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-telemetry.zh.md) · [配置合成顺序](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/app-boot/src/profile-context.ts#L96-L116)

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/3f9c58855b0c11e6edf0385d49f8cf1cf491edf3)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
