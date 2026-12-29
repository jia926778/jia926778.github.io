---
title: 我会给 DSH 装哪些插件？从 71 个候选到 16 个选择
date: 2026-12-16 17:10:57
updated: 2026-12-29 13:46:00
permalink: dsh/plugins/
tags: [DSH, Agent]
categories: AI
description: 按终端、文件、检索和多机协作选插件，先看原生能力与实测限制。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · npm 安装的 Web 版为主*

假设今天要整理三份订单，交一张 Excel。起初我会想到文件管理、表格导出、长期记忆三个插件。把工作拆开看，原件在工作区里，Python 能做合并，订单号也不该记进长期偏好。**这次我一个都不装。** 直到同事提出“改这格之前我得先看到原值，还要能放弃这次修改”，才有理由试[表格编辑器](/dsh/files/#univer)。

从 71 个候选里，我把 11 项需求交回原生功能，19 项暂缓，25 项移出。对进入试装的包，我分别在空环境里安装，实际开过 Web 或终端，再检查一项看得见的结果。最后留下 **4 项优先试用、8 项按需选择、4 项在自建服务上验证了指定功能**。点击包名看安装、设置和复验方法。准备一次装两个，可以直接看[八组搭配的实测结果](#pairs)。

我用[独立本地模型](/dsh/plugin-setup/#local)复测时发现，看板能把一次终端报错标成完成，工作台也能记录一次写错内容的文件操作。所以我会再找一个能自己核对的结果，例如打开导出的工作簿，或者从另一端读回文件。下面只推荐表里写明的用途。

## 碰到这些问题，我会先试一个

| 使用场景 | 先用 DSH 做什么 | 什么情况下值得加 | 教程与版本 |
| --- | --- | --- | --- |
| 归档材料 | 右栏查看、搜索工作区文件 | 经常拖入目录、批量下载，或跨会话整理资料 | [`dsh-better-sidebar@0.37.0`](/dsh/plugin-setup/#sidebar) |
| 在终端里对话 | headless 跑单次任务 | macOS 或 Linux 的 SSH 会话里要选模型和续聊。Windows 先看权限警告 | [`@deepseek-harness-tui/dsh-tui@0.22.1`](/dsh/plugin-setup/#tui) |
| 手动记住项目偏好 | 查历史、项目规则写入 AGENTS.md | 只想让指定工作区的新会话记住一条笔记 | [`@thestreamcode/dsh-memory@2.0.0`](/dsh/plugin-setup/#memory) |
| 在对话中审表 | Python 和 Office 生成、重算 | 希望逐个确认或放弃单元格改动 | [`dsh-univer-office@0.8.3`](/dsh/files/#univer) |

## 这些任务，先把原生能力用完

| 常见需求 | 我会怎样做 | 什么结果说明做够了 |
| --- | --- | --- |
| 找上周说过的一句话 | 在[会话搜索](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/session-search/README.zh.md)中搜独特的订单标记，缩小到指定工作区 | 能跳回当时的原话，保留上下文 |
| 同时读几个目录 | [把所需目录加入工作区](/dsh/files/)，让助手列出实际读取的路径。[右侧文件树](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-sidebar-files/README.zh.md)和 `@` 引用只呈现工作目录 | 两个目录有同名文件时，回答给出正确来源 |
| 长聊天占满上下文 | 空闲时在测试会话执行 [`/compact`](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/command-compact/README.zh.md)，较早内容会被摘要替代 | 能复述原先的限制，重要决定另存项目文件 |
| 让所有人遵守同一套规则 | 给项目写 [AGENTS.md](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/context/agent-instructions/README.zh.md)，按需加载[技能](/dsh/team/) | 换新会话，仍能按规则处理一个反例 |
| 让两个助手分工 | 从根会话的模型与推理等级菜单开启[智能体团队协作](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/team/README.zh.md)，拆成“清点文件”和“核对汇总”，第二项依赖第一项 | 在[共享任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-agent-team/README.zh.md)里核对负责人、依赖和各自的原始结果 |
| 下周再做一次 | 在[自动化任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/README.zh.md)里设时间和目标会话，先手动运行一次 | 到期时该会话收到任务，另核对实际结果。要让主机在届时可用 |
| 看一张图、读一个网页 | 先确认[所选模型](/dsh/models/)接受图片。网页先试[官方搜索与获取](/dsh/models/#search) | 图片中的编号准确，网页内容能回到给定原文 |
| 复用画图方法或代码风格 | 把约束和示例放到[项目技能目录](/dsh/team/)，用新会话生成一份小样 | 图里的依赖方向能对回源码。切换行为提示不会改变模型账号 |
| 操作 Windows 或 Mac 应用 | 在支持的部署里先查“插件 → 内置插件配置 → [自动电脑操作](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/computer-use.zh.md#L19-L24)”，只打开无敏感内容的测试窗口 | 能读出指定窗口中的演示文字。截图可能送给模型，先确认数据允许外发 |
| 远程看进度 | 对自己的单台主机用 [Web 设备配对](/dsh/remote/) | 可以找回原会话，也能撤销设备。配对授予主机所有者权限 |

## 另外八项，我会按工作场景选

| 使用场景 | 先用 DSH 做什么 | 什么情况下值得加 | 教程与版本 |
| --- | --- | --- | --- |
| 长任务交付 | 用 /goal 推进、暂停和恢复 | 需要轮数限制和验收检查。自动修复未跑通 | [`@supaaa/dsh-persistent-mode@0.6.0`](/dsh/plugin-setup/#persistent) |
| 追踪代码改动 | 读文件、审 Git 差异 | 需要定位读写操作，能另查文件和差异 | [`dsh-workbench@0.16.1`](/dsh/plugin-setup/#review) |
| 多项目看板 | 自动化任务、共享任务 | 要跟踪任务卡和执行摘要，能独立验收结果 | [`@linxin666/dsh-web-all@0.4.41`](/dsh/plugin-setup/#suite) |
| 发现社区插件 | 已知包名可直接添加 | 需要检索和比较候选，能审查外部来源 | [`dshmarket@1.89.1`](/dsh/plugin-setup/#market) |
| 交互式回答 | 用 Markdown 展示表格 | 要在回答内排序筛选，且有符合版本要求的 pnpm 11 环境 | [`@changfenhuang/dsh-genui@0.22.0`](/dsh/plugin-setup/#genui) |
| 多引擎检索 | 独立选择网页搜索和获取提供方 | 需要搜索引擎回退。本轮未取到网页正文 | [`dsh-free-search@1.7.1`](/dsh/models/#search) |
| 估算模型费用 | 看 token、查服务商账单 | 想查调用次数和用量，愿意另核费率与账单 | [`dsh-cost-meter@1.9.140`](/dsh/models/#cost) |
| 跨机器同步技能 | 本地技能目录和评审过的 Git 仓库 | 希望在 DSH 里预览同步差异，能管住目录和外发范围 | [`@weibaohui/dsh-sync@0.5.0`](/dsh/team/#sync) |

## 需要配套服务的四项，我在一台 Mac 上怎样验

我在本机分别搭起 SSH、账号中继、Matrix 和 OpenViking 服务，使用独立目录和测试身份。下表第二列是已经跑通的操作，第三列是换到实际环境还要补的检查。

| 需求 | 本次验证到哪一步 | 接入前还要验什么 | 教程与版本 |
| --- | --- | --- | --- |
| SSH 远程开发 | SFTP 实际推送、Shell 退出码、后台任务、双端冲突保留远端 | 跨机断线恢复、目标系统与远端依赖 | [`dsh-remote@2.4.1`](/dsh/remote/#ssh) |
| 多主机访问 | 两套 DSH 经自建中继下载文件，撤销后原连接失效 | 手机扫码、跨网直连和穿透 | [`ds-harness-remote@0.6.13`](/dsh/remote/#remote) |
| Matrix 私聊 | Synapse 上的 v11 房间实收命令与模型答复，名单外无回复 | v12 房间本次失败。其他平台、审批和群聊另测 | [`@xmanrui/dsh-im@5.16.2`](/dsh/team/#im) |
| 自动召回 | 偏好入索引、新会话召回、提问写回、删除后复查 | 自动提炼、跨账号隔离和摘要清理 | [`@openviking/dsh-memory-plugin@1.0.13`](/dsh/team/#viking) |

<a id="pairs"></a>
## 八组搭配，哪些地方容易误判冲突

最像冲突的一次，任务看板没能启动。查到有两个测试进程在用同一份看板数据。关掉重复实例，每份数据只起一个 Web 进程后，搭配侧栏和工作台都能建卡。遇到这个现象，我会先查进程和数据目录，再考虑卸插件。

| 两个插件 | 在同一个实例里做了什么 | 结果和限制 |
| --- | --- | --- |
| [侧栏](/dsh/plugin-setup/#sidebar) + [Univer](/dsh/files/#univer) | 草稿合并后导出 Excel，再打成 ZIP | 解压后工作簿逐字节一致。即使校验一致，写入时丢掉的前导零也不会自己回来 |
| [工作台](/dsh/plugin-setup/#review) + [持续模式](/dsh/plugin-setup/#persistent) | 检索样例文件，分别用空命令和有效命令开启指定验收 | 空命令被拒绝。复测能追踪读写，模型连续 3 轮未交付，持续模式按上限暂停 |
| [工作区记忆](/dsh/plugin-setup/#memory) + 持续模式 | 在甲保存笔记，切换会话、工作区，再开启和取消验收 | 甲能查到，乙查不到。复测时甲的新会话没有提示答案，模型答出笔记里的代号 |
| 侧栏 + 工作台 | 打包文件，用工作台搜同一工作区的标记 | 归档和搜索都能用。窄屏下两个面板的布局要另看 |
| [看板套件](/dsh/plugin-setup/#suite) + 侧栏 | 创建待办并在浏览器核对卡片，测试侧栏归档 | 能建卡、归档。复测时侧栏上传文件可预览，翻译卡执行 1 次后返回“苹果” |
| 看板套件 + 工作台 | 建卡，再对文件连续提交两次基于旧版本的保存 | 首次写入成功，第二次被拒绝，文件停在第二版 |
| [Free Search](/dsh/models/#search) + [Cost Meter](/dsh/models/#cost) | 首轮在同一实例检查搜索和账本持久化。复测分别用在线搜索与本地模型调用 | 搜索回退到 Exa 返回 3 条，另一实例的一次提问记了 2 笔。不能据此计算搜索成本 |
| [账号中继](/dsh/remote/#remote) + [SSH 工作区](/dsh/remote/#ssh) | 切换中继工具设置，检查无账号时的主机发现，另用 SSH 读测试文件 | 首轮未登录中继时 SSH 可读。复测分别通过中继下载和 SSH 推送，未在同一实例同时在线操作 |

八组都做过同实例测试。复测时按场景重新分组，表内标了分开验证的部分。八组在首轮步骤中都没有复现由两个插件互相干扰引起的失败。它们没有覆盖所有加载顺序下的界面操作、并发写入、真实云账号或长时间运行。升级后我会先单装复现，再用同一份测试输入比较组合结果。

## 为什么要多做一轮安装

宿主固定到 [DSH 0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)。我先核对默认分支和 npm 发布文件，再逐份运行 [`--dump-config`](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/dump-config.ts)。71 次命令都返回 0，其中 16 次跳过目标包，2 次报告补丁目标缺失。其余 53 次能找到包名，里面仍有启动后等不到依赖服务、接口不接受正常请求的情况。

配置核查后，我用独立目录安装 18 个 Web 包和 1 个终端客户端。两项没能完成基本操作，我移除了它们的安装入口。另给八组搭配各建一份环境，实际同时启用。随后我对余下 17 项再做一轮实测，其中一项无法向自建服务提交任务，已从教程和清单移除。每次更新都可以从[单包试装与恢复](/dsh/plugin-setup/#trial)开始，用刚才的表挑一个最接近自己工作的例子。

[回到系列目录](/dsh/)
