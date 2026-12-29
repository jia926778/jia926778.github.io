---
title: DSH 远程协作 · 我想用手机管两台 Mac，还想让 Windows 替我跑测试
date: 2026-11-20 09:27:01
updated: 2026-12-29 13:44:00
permalink: dsh/remote/
tags: [DSH, 部署]
categories: AI
description: 把配对、Relay、SSH 和远程任务分开测试，确认命令究竟在哪台机器运行。
toc: true
---

*2026-12-29 复核 · DSH 0.4.0-rc.1 · Web 配对、DSH Go 与多机协作*

我把设备摆在一起想了一遍。MacBook Air 上改代码，Mac mini 跑着一个长任务，Windows 上有一组必须在 Windows 才能复现的测试。出门时我想在手机上看进度。坐回桌前，我又想直接让 MacBook 把测试派给 Windows。

“远程”这两个字把几件不同的事混到了一起。最简单的判断办法是问，**断开手机以后，任务应该由谁保管？**

| 我想要的结果 | 优先考虑 | 状态留在哪里 |
| --- | --- | --- |
| 在手机上打开同一台 Mac 的 Web 会话 | 自带远程连接，配合已有的可信网络 | 那台 Mac |
| 在手机上挑选一台已授权的主机 | 社区 DSH Go 配合 DSHarness Remote | 各主机分别持有自己的工作区和历史 |
| 本机 Agent 调远端命令 | SSH 执行能力 | 本机负责会话，远端执行命令 |
| 让另一台机器独立接单、运行、回传结果 | 带任务状态的远程 Agent 或派单服务 | 需要能查询的任务记录和产物 |

## 只想看一台机器，先看 Web 自带的入口

我用空白 Web profile 启动时，配置树里已经有 `remote-connection`。默认地址是 `127.0.0.1:3080`。把这个地址复制到手机，手机会找自己。还有一条流传很广的命令建议绑定 `0.0.0.0`，我实测本版 CLI 会拒绝通配地址。[Web 参数](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cli-help.zh.md#dsh-web)

我的做法是先保证手机能通过已有的受控网络，访问一个可信的 HTTPS 地址。以下示例假设同机已有反向代理、证书和内部域名，`air.example` 只是占位符。

```bash
dsh web --no-open --public-url https://air.example/ui/ --trusted-host air.example
```

`--public-url` 告诉 DSH 应展示哪个入口，`--trusted-host` 决定是否接纳该 Host。它们不创建隧道，也不替你登录。代理要保留外部 Host，剥掉 `/ui/` 前缀，转发 WebSocket 升级，处理 Cookie 的路径和 Secure 属性，并把 `/ui` 重定向到 `/ui/`。没准备好这些条件就保持本机访问。[官方反向代理说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/public-deployments.zh.md)

地址可达后，有两种操作。

1. 在 Mac 已登录的 Web 中进入“设置 → 远程连接”，生成一次性二维码，用自己的手机扫码。公告地址仍为回环地址时，二维码入口可能被隐藏。
2. 或在手机上打开**不含登录凭据**的入口，申请设备配对。逐位比对手机和已登录端的配对码，确认一致后再批准。[审批卡片](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/remote-connection/src/client/PairingRequests.tsx#L38-L49)还显示来源 IP，反向代理后可能显示的是代理地址。

这版二维码邀请默认有效 120 秒，签发的 Remote 登录 Cookie 默认有效 30 天。桌面窗口隐藏此设置。手机通过配对拿到的是该 Host 的 `owner` 身份，能做的事情远多于查看进度。借同事看结果时，我只导出报告。[配对、凭据和退登说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/remote-connection/README.zh.md#L26-L66)

启动时打印的带 Token 链接在该进程重启前可重复使用。不要把它写进博客、聊天记录或截图。若已泄露，安排更换启动凭据，核对并撤销陌生设备登录。Remote Cookie 有独立的生命周期，单纯重启不能保证全部失效。

## 鸿蒙手机怎么选客户端

这里容易把两个叫 Go 的项目混在一起。我看的客户端是 [ccch1mneyyy/dsh-Go](https://github.com/ccch1mneyyy/dsh-Go/tree/v2.3.3)。其文档列出了 Android、iOS、HarmonyOS、Windows、macOS 和 Linux。手机可以只作为远程客户端，电脑上运行的 DSH 版本与手机内置引擎版本各自独立。

我特意查了发布附件。[v2.3.3 的 README](https://github.com/ccch1mneyyy/dsh-Go/blob/v2.3.3/README.md) 写了鸿蒙支持，但当日查看 [v2.3.3 附件](https://github.com/ccch1mneyyy/dsh-Go/releases/expanded_assets/v2.3.3) 只找到 Android 包、增量更新和相关文件，没有 HAP。[v2.3.0 附件](https://github.com/ccch1mneyyy/dsh-Go/releases/expanded_assets/v2.3.0) 则确有 `ohos-unsigned.hap`。

作者的[真机指南](https://github.com/ccch1mneyyy/dsh-Go/blob/v2.3.3/docs/design/harmonyos/first-device.md)针对 HarmonyOS 7.0 / API 26 起的环境。未签名 HAP 还要处理开发者证书、设备授权和签名。这里列出旧包是为了说明发布差异。如果只要远程看进度，我会先试手机浏览器，省去追踪客户端签名和版本的工作。

<a id="remote"></a>
## 两台 Mac 放进同一个远程列表

如果需要跨网络切换主机，我会评估 [DSHarness Remote](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/docs/README.zh.md)。它有自己的登录、主机注册、设备信任与中继机制。单独在三台电脑登录 DeepSeek 模型账号，无法完成这些步骤。[实现](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/packages/plugin/src/remote-tools.ts#L141-L182) · [发布清单](https://registry.npmjs.org/ds-harness-remote/0.6.13)

安装前先做一个决定。插件默认连接第三方服务 `https://dsh.r2049.cn`，也默认向会话提供 Remote 工具。若环境不允许这条网络路径，停在原生配对。以下只在无敏感文件的授权测试主机上进行。[默认地址](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/packages/plugin/src/config.ts#L9) · [工具开关与授权](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/docs/remote-tools.md#L3-L11)

```bash
dsh plugin --profile web add ds-harness-remote@0.6.13
```

### 先让两份 DSH 互相认出来

我按 [0.6.13 的自托管说明](https://github.com/liguobao/ds-harness-remote/blob/v0.6.13/apps/server/README.md)编译了对应的服务端和协议包。在一台 Mac 上开两份独立 DSH。服务只监听 `127.0.0.1`，没有开放公网入口，也没有使用个人账号。可以按下面的顺序复验。

1. 在专用测试目录按服务端样例设置 `DSH_SERVER_ACCOUNT`、`DSH_SERVER_PASSWORD`、`DSH_SERVER_HOST`、`DSH_SERVER_PORT` 和独立的 `DSH_SERVER_DATA_FILE`。启动后先确认地址。回环地址只适合同机实验，另一个设备的 `127.0.0.1` 指向它自己。
2. 两份实例分别安装插件，第一次启动前在各自 Web 补丁里设 `ds-harness-remote` 的 `config.serverUrl`，两边都指向测试服务。分别在 Host 端登录，再在第二份实例的 Client 端登录。仅仅填了服务地址时，我得到 `ACCOUNT_AUTH_REQUIRED`。
3. 在甲建一个工作区、一个会话和 `note.txt`。在乙先查 `remote_list_hosts`，取得甲的 `hostId`，依次用 `remote_list_workspaces`、`remote_list_sessions` 核对工作区与会话。两份实例在同一台 Mac 上可能显示同一个主机名，请核对设备 ID 和指纹。
4. 我在乙用 `remote_download_file` 取回了甲的 9 字节样例，与源文件逐字节一致。日志显示 WebRTC 直连超时，实际使用了 **Relay**。最后在自托管服务里撤销甲，乙重新列举主机得到空列表，沿用原参数下载也失败。

这条链验证了两份 DSH 之间的发现、读取和撤销。测试时启用了远程工具。若只需要手动切换，后面可以关闭工具注入。手机扫码、跨公网和 TURN 穿透尚未验证。

### 换成手机时再检查这几项

1. 在每台目标 Mac 对照[试装流程](/dsh/plugin-setup/#trial)检查 Web profile、重启并刷新。Desktop 走应用自己的插件入口。侧栏打开 Remote，先核对服务地址。只想手动切换时，在详细设置关闭 **Inject Remote Tools**，重启后用新会话确认。关闭工具不会撤销已经授权的设备。
2. 每台电脑选择同一种登录方式，使用同一 Remote 账号注册。记下主机显示名和身份指纹，确认主机在线。
3. 手机在 DSH Go 的远程主机页使用相同登录方式。选择在线主机，首次连接要**逐台核对主机指纹**。不一致就先停下。扫码配对取决于服务端支持。
4. 在两台 Mac 的测试目录里各放一份内容不同的 `host.txt`。连接后只读这个文件，确认每次选中的主机都对。切回第一台，检查原会话还在。最后撤销一台测试设备，确认原会话和新连接都不能继续访问。

[DSH Go 的主机操作指南](https://github.com/ccch1mneyyy/dsh-Go/blob/v2.3.3/docs/guide/zh/03-engine-hosts.md)写明，DSH Remote 一次连接一台主机，切换会断开前一台。原工作区和会话留在各自的主机上。若要转移一段对话，另走备份与恢复流程。

<a id="ssh"></a>
## 想在本机编辑、远端运行，选哪一种 SSH

如果远端只是执行一条命令，先看下一节的宿主后端。我的另一个场景是代码留在 Linux 开发机上，但要在 Mac 对照本地编辑器改文件。这个时候，我会试 [flymysql 的远程工作区](https://github.com/flymysql/dsh-remote/blob/c836fc5ba7eb4f62df22e0ed8adda5dcefffde78/README.zh.md)。它能直接浏览远端，也能按需同步本地镜像。[实现](https://github.com/flymysql/dsh-remote/blob/c836fc5ba7eb4f62df22e0ed8adda5dcefffde78/lib/routes-workspace.js#L84-L101) · [发布清单](https://registry.npmjs.org/dsh-remote/2.4.1)

我核对时仓库刚更新到 [2.5.0](https://github.com/flymysql/dsh-remote/blob/c836fc5ba7eb4f62df22e0ed8adda5dcefffde78/CHANGELOG.md#L5-L12)，npm 仍提供 2.4.1。下面按实际装到的 2.4.1 测试 SSH、镜像和短命令。新版提到的后台任务还涉及独立的 Unidock 和远端 Python，不能照着仓库首页就推断已装包具备这些条件。

先准备一个已经验证过主机身份的 SSH 别名、一个仅可操作实验目录的账号。**先停掉测试 Web**。该插件默认可能自动安装一份 Unidock，下面在第一次启动前[关闭自动安装](https://github.com/flymysql/dsh-remote/blob/c836fc5ba7eb4f62df22e0ed8adda5dcefffde78/README.zh.md#L41)。已有服务管理器的环境，要把开关设给实际启动进程，并在以后重启时保留。

```bash
export DSH_REMOTE_AUTO_UNIDOCK=0
dsh plugin --profile web add dsh-remote@2.4.1
dsh web --no-open
```

1. 刷新后，在“设置 → 远程工作区”选 SSH 别名，点“检测连接”。随后从“添加工作区 → 远程”选一个专用的临时目录。测试期间只允许一端编辑。
2. **在远程工作区里新开会话。** 如果通过工具操作，先用 `rw_connect` 连接，再用 `rw_pick_workspace` 选择远端路径。记下返回的本地镜像目录，从那个目录打开新会话。我的原本地会话仍提示 `this session is LOCAL`，拒绝读取文件和执行命令。这时先核对工作区绑定。
3. 关掉 `autoPush`，让助手用 `rw_read_file` 读远端的 `host.txt`，跟 SSH 终端看到的内容核对。让它先用 `rw_sync` 传 `{"dryRun":true}` 预览下载数量。测试目录只有一个文件，计划也应只有一个。核对主机与路径后用 `{}` 实际拉取，在本地打开镜像检查原文。
4. 只改镜像中的一行，再用 `rw_push` 传 `{"dryRun":true}`。这时再读远端，应该仍是旧值。检查差异，只授权这一次 `rw_push`，参数为 `{}`。不要开 `force`。再读远端，并在独立 SSH 终端核对结果。遇到两端都有改动，保留两份副本，先查冲突。[远程文件与镜像的区别](https://github.com/flymysql/dsh-remote/blob/c836fc5ba7eb4f62df22e0ed8adda5dcefffde78/docs/reference.zh.md#L37)

### 用一条会失败的命令验证 SSH

这次我把测试服务换成只监听回环地址的 AsyncSSH，SFTP 读写真正的磁盘文件，命令交给独立进程里的 `/bin/sh`。从绑定镜像的 DSH Agent 发起操作，先拉取 `marker.txt`，里面是 `real-ssh-379`。本地修改后预览上传，服务器上仍是旧值。确认推送后我跑了三项检查。

| 操作 | 结果 |
| --- | --- |
| 用 `rw_exec` 依次执行 `pwd`、`cat marker.txt` 和 `wc -c marker.txt` | 工作目录正确，读回 `E2E-LIVE-945`，包括行尾换行共 13 字节，退出码 0 |
| 在这个测试 Shell 里单独执行 `exit 13` | 工具返回 `failed` 和退出码 13，能区分连接成功与命令失败 |
| 给 `rw_exec` 传 `run_in_background: true`，命令用 `node -p '7*6'` | 在拥有该任务的会话里查到 `completed`、退出码 0 和标准输出 42。换一个会话读取被拒绝 |

最后，我故意把两端的同一行改成不同值。预览与实际推送都报告 `both-modified`，上传 **0 个文件**，服务器仍保留自己的版本。这时先保存两边副本，人工合并，重新预览。若换了 SSH 主机密钥，原来的严格校验也会拒绝连接，需要先通过可信渠道确认新指纹。

见到 `no job controller` 时先检查会话和任务服务。脱离 Agent 直接调用曾触发这个错误。只想运行一条短命令，可以同时设 `run_in_background: false` 与 `promoteOnTimeout: false`。没有测试跨网断线与 Windows 主机。

退出前停掉推送，检查未传出的草稿和两端文件，移除最近项目记录只影响列表。下载过的代码可能还在本机。前一节的账号中继、这里的 SSH 登录和原生浏览器配对都有独立的撤销步骤。

## 真要让 Windows 接任务，我会先做一次断线测试

只差一个 Windows 命令时，可以评估显式组合的[实验性 SSH 执行主机](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/exec-host-ssh/README.zh.md)。它可能在远端准备或替换守护进程。另一个 [dsh-ssh 后端](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/ssh/ssh/README.zh.md)要求两端均为 Linux 或 macOS。要按实际后端选，别把一套的支持矩阵套到另一套。

需要独立运行的 Agent 时，我会用前面已经审过的 [Remote Tools](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/docs/remote-tools.md) 评估任务交接。只有明确允许本地 Agent 操作目标主机时才启用工具，重启后开新会话。以下流程要求目标主机与后端均已可用。

1. 先让它调用 `remote_list_hosts` 和 `remote_list_workspaces`，列出在线主机与测试目录，人工对照 `hostId`、`workspaceId` 和后端。两台主机故意建同名目录，再看选择是否准确。
2. 明确授权后用 `remote_create_session` 建会话，保存 `sessionId`。用 `remote_send_message` 发送带任务号、代码提交号和允许目录的只读测试，保留操作 ID 和回执。`accepted` 只能说明主机收到了消息。
3. 让发起端离线再回来。查询原会话，用 `remote_wait_sessions` 看状态，以 `remote_read_session` 读实际结果。需要审批时回到受信任的客户端处理。停止等待不会取消远端任务，空闲也可能是因为执行失败。[等待逻辑](https://github.com/liguobao/ds-harness-remote/blob/28a94261b83c54f25f5ff735f94220ba6f5be456/packages/plugin/src/remote-tools.ts#L141-L182)
4. 核对主机名、提交号、退出码、测试数和产物位置。另发一条预期失败的测试，看能否得到非零退出码。测试中断时发 `remote_interrupt_session`，再查进程是否停止。对需要去重的业务，在可丢弃环境单测重复提交，未证明只执行一次前不自动重发。

这就是网页能连上和任务能交接之间的距离。DSH 自带的 [Webhook 运行时](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/webhook.zh.md)就提供了一个反例。它分发后即可返回，不负责去重、持久队列或完成结果。把回调成功写成测试通过，会让人错过真正的失败。

本文实测了本机 Web 启动、未登录响应与通配地址拒绝。自建中继下载与撤销、SSH 镜像和命令执行都在同一台 Mac 的独立进程间完成。手机签名、跨网配对和 Mac 向 Windows 派单仍是验收方案。

[回到系列目录](/dsh/) · [下一篇 · 把技能带进团队](/dsh/team/)
