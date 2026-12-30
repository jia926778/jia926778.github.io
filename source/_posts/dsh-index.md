---
title: 我的 DSH 使用笔记 · 从一次升级到给团队做 Agent
date: 2026-11-06 23:40:39
updated: 2026-12-30 11:32:39
permalink: dsh/
tags: [DSH, Agent]
categories: AI
description: 从日常使用到源码构建，按问题选读。附 0.4.0-rc.1 原生工具、方舟、Cordis、Agent 调度和会话恢复实验。
toc: true
---

*2026-12-30 复核 · DeepSeek Harness 0.4.0-rc.1 · 以 npm 安装的 Web 版为主*

我最初给 DSH 列过两张清单。一张写着“升级完要装回来的插件”，另一张写着“清理时可以删掉的东西”。后来我发现，卸掉一个桌宠，画面里的鲸鱼还在。换个版本跑一次 Web，页面还没打开，工作区格式却已经变了。

这两件事让我重新整理了自己的使用方法。现在拿到一份 DSH 教程，我会先找三个答案。它用哪个版本？改动存在哪儿？我能拿什么结果验证它？

如果你是来找插件的，直接看[按场景整理的选型指南](/dsh/plugins/)。只想搜旧对话、用多个目录、拆分任务或从手机看自己的电脑，先试原生功能。需要[一键打包目录](/dsh/plugin-setup/#sidebar)、[给修改加上复测条件](/dsh/plugin-setup/#persistent)或[逐格审阅工作簿](/dsh/files/#univer)，再从对应章节选一个试。

## 从你手上的问题读起

| 我遇到的问题 | 从这里开始 | 可以直接拿走的东西 |
| --- | --- | --- |
| 已经升级，还能不能退回去 | [01 · Web 没起来，工作区却已经变了](/dsh/upgrade/) | 合成迁移实验、升级顺序、备份和回退检查 |
| 别人说必装，我却卡在更新和报错里 | [02 · 卸掉桌宠，鲸鱼怎么还在？](/dsh/plugin-setup/) | 单包试装、终端与侧栏、工作区记忆、长任务验收和排错 |
| 有 ChatGPT 订阅，想找适合 DSH 的模型 | [03 · 选到了模型，钱从哪儿扣？](/dsh/models/) | 方舟、百炼、OpenCode 原生接入，搜索与费用对账 |
| 要把一个目录里的结果交成工作簿 | [04 · 用三份 CSV 验一张 Excel](/dsh/files/) | 独立检查脚本、会话内审表和跨表公式复核 |
| 手机看进度，另一台电脑跑测试 | [05 · 手机管两台 Mac，Windows 替我跑测试](/dsh/remote/) | 原生配对、鸿蒙客户端、SSH 镜像、多机任务验收 |
| 同事还在用其他 AI 工具 | [06 · 把共享技能、ERP 和员工额度接起来](/dsh/team/) | 技能同步、自动记忆、机器人、身份隔离和并发配额 |
| 不知道该不该加插件 | [选型指南 · 从 71 个候选到 16 个选择](/dsh/plugins/) | 4 项优先试用、8 项按需选择、4 项自建服务实测，附[八组搭配实测](/dsh/plugins/#pairs) |
| 想从源码运行 DSH | [07 · 启动后为什么导出 Schema 仍报错](/dsh/develop/) | 隔离构建、Web 鉴权、完整性诊断 |
| 想确认模型选了什么工具 | [08 · 模型真的只读了第二行吗](/dsh/tool/) | 方舟与本机模型、真实入参、文件核对 |
| 想追踪程序执行 | [09 · 从 Native 到 PTC](/dsh/framework/) | 原生注册表、程序输出和任务验收 |
| 已经配置了插件，为什么还在等待 | [10 · Cordis 服务与生命周期](/dsh/cordis/) | 依赖、资源释放和五种事件分发 |
| 为什么最后一行没显示前一条回复 | [11 · Agent 调度](/dsh/agent/) | 用方舟验证下一步与下一轮 |
| 重启后怎样接着上次的问题 | [12 · 会话管理](/dsh/session/) | 跨进程恢复、日志和单写者冲突 |
| 官方文档与本机版本对不上 | [13 · 框架参考查阅表](/dsh/reference/) | 89 个入口与版本差异 |
| 压缩以后还能接着问吗 | [14 · 上下文压缩](/dsh/compaction/) | 自动阈值、手动命令、摘要和计量 |
| 委派任务后怎样拿到结果 | [15 · 并行子智能体与后台任务](/dsh/jobs/) | 父子日志、输出、取消与结果核对 |
| 写入被拒绝却没弹审批 | [16 · 权限与沙箱](/dsh/approval/) | 对照 Headless 和 Web 的四种结果 |
| 页面和终端看到的是同一个文件吗 | [17 · Web 实验](/dsh/web-lab/) | 文件、会话引用、搜索、提问和工具回读 |
| 模型能跳到定义吗 | [18 · LSP 导航](/dsh/lsp/) | clangd、跨文件定位、悬停与共用脚本 |
| 撤销指令和暂停任务有什么区别 | [19 · 系统提示词与目标](/dsh/goal/) | 作用域、会话重开、目标修订和完成依据 |
| 定时任务投递后谁在执行 | [20 · 一次性日程](/dsh/schedule/) | 并发编辑、到期投递、工具回读和删除 |
| 设置保存了，界面为什么没变 | [21 · Web 客户端扩展](/dsh/client/) | 模块、插槽、资源、默认权限和插件持久化 |
| 怎样从空目录做出能安装的插件 | [22 · 第一个插件与打包](/dsh/bundle/) | 检查 tgz、安装到 Web、卸载后处理残留 |
| 点保存之后，模型拿到的值变了吗 | [23 · 自写设置页](/dsh/settings-lab/) | 即时配置、非法值、重启回读和电脑权限 |
| 怎么确认工具请求走了自写路由 | [24 · 新增 Package 与 LLM Adapter](/dsh/adapter/) | 工作区约束、Ark 流事件与工具结果 |
| 点击成功，应用就接受了吗 | [25 · 隔离桌面实测](/dsh/computer-use/) | Ark 看图、输入、后台点击和应用回执 |

这份目录按系列最早的一段讨论归档。各篇沿用主要讨论或参考文档的日期，文中标注的版本和实验结论以复核日为准。照着技术文档动手的读者可以直接从 [07 的独立实验目录](/dsh/develop/#lab) 开始。

## DSH 0.4.0-rc.1 框架教程

DSH 原教程可以从[插件开发入门](https://deepseek-harness.github.io/deepseek-harness/develop/basic/)和[框架参考](https://deepseek-harness.github.io/deepseek-harness/reference/)进入。在线文档会更新，下面几篇保留了本次实测所用的版本链接。

1. [单独构建官方源码](/dsh/develop/#lab)，核对 Web 和 Headless，按插件 ID 排查 [Schema 导出不完整](/dsh/develop/#schema)。
2. 用[方舟或本地 Qwen3](/dsh/tool/)读取同一个文件。替换一行后重复提问，对照[真实参数和工具消息](/dsh/tool/#events)。
3. 切换到仓库自带的 [PTC 入口](/dsh/framework/#ptc)，确认程序实际读取了目标文件。两次 `run_code` 成功也可能只查了当前目录。
4. 暂时移除一个内置服务，观察 [Cordis 如何释放资源和重新激活消费方](/dsh/cordis/#fiber)。
5. 在文件读取后[同时发送 steer 和 followup](/dsh/agent/#steer)，追踪两条要求分别进入哪一轮。
6. [关闭进程再恢复会话](/dsh/session/#resume)，用同一句问题新开会话作对照，最后查看[写入冲突](/dsh/session/#conflict)。
7. 从[第 14 篇的共用准备步骤](/dsh/compaction/#prepare)下载源码实验脚本。分别查[压缩后的摘要](/dsh/compaction/#pressure)、[并行任务的时间区间](/dsh/jobs/#pair)和[后台命令终态](/dsh/jobs/#background)。
8. 在[隔离 Web 里批准一次写入](/dsh/approval/#web)，用[文件预览与终端](/dsh/web-lab/)交叉核对。
9. 下载[第二组实验脚本](/dsh/lsp/#lab)，从跨文件导航到[目标续行](/dsh/goal/)、[定时投递](/dsh/schedule/)和[Web 设置](/dsh/client/)，逐层核对模型与 Host 各自做了什么。
10. 下载[开发示例](/downloads/dsh-rc1/lab7.zip)。先[在隔离 profile 安装自写插件](/dsh/bundle/)，再[改编号并让模型回答](/dsh/settings-lab/#ark)。另开源码目录试[自写 Adapter](/dsh/adapter/#package)。
11. 在[独立虚拟机](/dsh/computer-use/#isolate)做一次错误输入，再让 Ark [识别随机数字并核对回执](/dsh/computer-use/#proof)。

前九步只使用框架自带的模型适配与工具。第十步只增加自己编写的实验代码，未安装第三方插件。第十一步单独使用 rc.1 仓内的实验提供方。想按服务名找固定版本原文，可以查[开发教程与框架参考对照表](/dsh/reference/)。

## 初次接触 DSH，可以先做一个五分钟实验

DeepSeek Harness 是一套用 Cordis 组合插件的开源智能体框架。日常看见的聊天页面、保存会话的服务、模型适配器和文件工具都在这个组合里。`dsh web` 选择一套适合浏览器交互的配置，`dsh headless` 面向单个命令行任务，`dsh acp` 用来连接 ACP 客户端。不同入口加载的能力会有区别。[架构说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/architecture.zh.md) · [命令行参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cli-help.zh.md)

**已有旧版数据的读者先读[第一篇](/dsh/upgrade/)**，即使在新的项目目录执行 npx，它仍可能打开原来的 DSH 数据目录。

从没装过的读者，先看[官方安全说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/SAFETY.zh.md)和[运行环境要求](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/package.json)。这个版本要求 Node.js `^24.22.3 || >=26.13.1`。在新建的空测试目录里，用指定版本启动 Web。

```bash
npx @deepseek-ai/dsh@0.4.0-rc.1 web --no-open --host 127.0.0.1 --port 0
```

打开本机终端给出的地址，按[模型指南](/dsh/models/)配置一个有权使用的模型，选择测试目录作为工作区。新建一个 `产品说明.txt`，只写一句“演示款 A 支持英语和法语”。然后问一个故意缺信息的问题。

> 请只根据这份产品说明，分别判断 A 和 B 是否支持法语。列出证据，缺少资料时明确标记。不修改文件。

我期待它给 A 找到原句，对 B 留下“资料不足”。如果它把两个型号一起判为支持，就先解决证据和判断规则。这个小实验比一次装齐十个插件更能告诉我，下一步到底缺什么。

## 故障出在哪一层

如果同一台机器的 Web 能用、终端却看不到插件，我会先核对启动入口和实际使用的 Profile，然后查[组合包与补丁的加载顺序](/dsh/plugin-setup/)。如果插件已经加载、同事却拿不到共享技能，就沿着[文件发现、同步与授权](/dsh/team/)查。两者都表现为“找不到”，需要检查的文件却不同。

## 这一版的时间坐标

本次核对时，[官方仓库](https://github.com/deepseek-ai/deepseek-harness) 的 `master` 和 [dsh-v0.4.0-rc.1](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1) 指向同一个[提交 a27af8b](https://github.com/deepseek-ai/deepseek-harness/commit/a27af8b2726eccfcbdbffc1c79b5100248bb81bc)。[npm](https://registry.npmjs.org/@deepseek-ai%2fdsh/0.4.0-rc.1) 的 `latest`、`next` 和我本机的 CLI 当时都是 `0.4.0-rc.1`。它仍是候选版。文章里的上游源码链接固定到这次提交，服务商政策和部分社区仓库则可能继续变化。

以后翻到这里，先用 `dsh --version` 和 `npm view @deepseek-ai/dsh dist-tags --json` 确认差距，再看[发布记录](https://github.com/deepseek-ai/deepseek-harness/releases)和[升级指南](https://github.com/deepseek-ai/deepseek-harness/tree/master/docs/upgrade-guide)。有疑问时，拿一个小样例把最关键的一步重新跑一遍。
