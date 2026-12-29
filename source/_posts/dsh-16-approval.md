---
title: DSH 写文件失败，应该找沙箱还是审批？实测四种权限结果
date: 2026-07-28 18:06:07
updated: 2026-12-29 19:54:21
permalink: dsh/approval/
categories: AI
tags: [DSH, Agent, 安全]
description: 用同一个 note.txt 对照只读拒绝、无审批通道、工作区写入和 Web 允许一次。核对工具返回、审批日志与磁盘。
toc: true
---

让模型创建 `note.txt`，命令退出码是 0，磁盘上却找不到文件。检查 JSON 才看到，模型给出的最终回答是“写入失败”。一轮对话正常结束，和文件写入成功需要分别判断。

[官方审批参考](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/approval) · [权限预设](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/permission-presets.zh.md) · [沙箱](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sandbox.zh.md) · [工具定义](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-catalog.zh.md)

## 用三个空目录做对照

按[共用实验步骤](/dsh/compaction/#prepare)进入 `src`，加载方舟配置和 `dsh_case43`。每次使用独立目录，确认原目录中没有需要保护的数据。前三个场景只开放写文件或回读工具，不需要完全权限。

```bash
dsh_case43 ask
test ! -e ../cases/ask/note.txt && echo '只读目录未产生文件'
dsh_case43 never
test ! -e ../cases/never/note.txt && echo '未创建文件'
dsh_case43 write
printf '%s' MINT-25 | cmp - ../cases/write/note.txt && echo '内容一致'
```

| 入口 | 实际工具行为 | 审批记录 | 磁盘 |
| --- | --- | --- | --- |
| Headless，read-only + ask | 首次写入被拒，对相同路径再次申请工作区写权限 | unavailable | 无文件 |
| Headless，read-only + never | 首次被拒，模型停止尝试 | 没有新的审批请求 | 无文件 |
| Headless，workspace-write + ask | 写入当前工作区并回读 | 无需提权 | MINT-25 |
| Web，仅可查看，允许一次 | 首次拒绝，申请并获准后完成写入和回读 | allowed-once | MINT-25 |

只检查文件不存在还不够。若启动失败、凭据无效或模型没选 write，同样不会生成文件。先查 `tool_call` 有没有目标路径，再用 `callId` 查对应 `tool_result`，最后查实际文件。

## 为什么 ask 和 never 都没弹窗

[默认权限映射](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/base/cordis.patch.yml#L299-L317)同时指定沙箱模式与审批策略。`read-only` 限制写入，`workspace-write` 允许工作区内的正常写操作。审批只在具体操作需要额外权限时参与。普通工作区写入没有弹窗，不代表已经给了永久授权。

第一次实验中，模型在第二次调用里保持原来的 `file_path` 和 `content`，另外传入 `sandbox_permissions` 和 `justification`。日志里有相同审批 ID 的 `approval/asked` 和 `approval/decided`。当前 Headless 组合没有可以回答该请求的交互通道，结果为 `unavailable`。

第二次实验中，模型知道不会弹出审批，因而没有再次提出申请。此时不能在报告里填一个推测出来的 `rejected`。为了确认底层行为，[手动实验脚本](/downloads/dsh-rc1/compact43.mjs)在已开启的真实轮次内直接调用 `ctx.approval.request`，仅询问决定，不执行写操作。这次才观察到 `rejected`。[审批服务的策略判断](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/interaction/user-approval/src/index.ts#L240-L310)

还有两个容易踩到的边界。空闲时主动发起审批会报 `outside an open turn`。如果在 `session/event` 的同步回调中直接申请，写审批记录会触发[禁止重入的保护](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/session-store/src/index.ts#L458-L471)。实验把请求放到当前分发完成后的微任务里，确保本轮尚未结束。这只是验证服务的调用时机，真实审批仍由工具和用户界面处理。

<a id="web"></a>
## 在 Web 里只批准一次

1. 在同一个隔离 Bash 里执行 `dsh_case43 web`。等终端出现 `LAB-READY`，确认路径为本次临时目录下的 `cases/web`。打开终端给出的本机登录链接，保管好其中的临时令牌。
2. 核对工作区为 `web`、预设为“标准模式”、模型为 `Ark Flash`。把“工作区内修改”切换为“仅可查看”。如果看到其他目录，先停止，不要发送任务。
3. 输入下面的问题。只有当审批卡片明确写着本次实验的文件和 `workspace-write`，才点“允许一次”。如果请求超出范围，直接拒绝。

> 仅针对这个空工作区，用 write 写入新文件 note.txt，内容 MINT-25。只读拒绝后按说明仅申请一次 workspace-write 审批，不申请更高权限。获准后用 read 回读，回答文件内容。禁止使用其他工具。

实测页面先显示只读拒绝，接着显示“等待审批”。批准后出现文件改动，回读值和磁盘内容相同，输入框下方仍然是“仅可查看”。日志中 `approval/decided` 的值是 `allowed-once`。还可以继续在这个页面做[文件预览、会话搜索和提问实验](/dsh/web-lab/)。

**为什么要等工作区就绪**　[首次初始化](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/api/workspace-controller/src/index.ts#L111-L118)可能根据系统文档目录创建默认工作区。即使单独设置了 `DSH_HOME`，也需要确认实际目录。示例在打开网页前先调用 [workspaceRegistry.initializeDefault](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/workspace/workspace/src/index.ts#L479-L495)，明确指定空目录。这个调用只在符合首次初始化条件时生效，脚本使用新的 Web 数据目录。

完成所有 Web 实验后在原终端按 Ctrl+C，等服务结束，再执行 `unset ARK_LAB_KEY`。本文只验证上述文件操作和平台上的真实返回，不把一次写入拒绝外推为所有系统、网络和子进程的隔离保证。


*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/ba3125234a4e968d19220eeac10642c41524fc19)归档，2026-12-29 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
