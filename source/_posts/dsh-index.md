---
title: 我的 DSH 使用笔记 · 从一次升级到给团队做 Agent
date: 2026-11-06 23:40:39
updated: 2026-12-29 17:58:32
permalink: dsh/
tags: [DSH, Agent]
categories: AI
description: 从日常使用到插件开发，按问题选读。附 0.4.0-rc.1 的本地模型实验、故障复现和工具回放。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · 以 npm 安装的 Web 版为主*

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
| 想照技术文档开发第一个插件 | [07 · Web 打开了，为什么插件没加载](/dsh/develop/) | npm 独立工程、相对路径、配置和热重载 |
| 写好了工具，怎样证明它真的执行了 | [08 · 从装箱工具跟到会话事件](/dsh/tool/) | 6 组自动检查、参数错误、无需密钥的适配器 |
| 要分发给同事，或改成程序调用 | [09 · 打包、PTC 和框架查错](/dsh/framework/) | 安装、覆盖、卸载和 Native 与 PTC 对照 |

这份目录按系列最早的一段讨论归档。各篇沿用主要讨论或参考文档的日期，文中标注的版本和实验结论以复核日为准。照着技术文档动手的读者可以直接从 [07 的独立实验目录](/dsh/develop/#lab) 开始。

## DSH 0.4.0-rc.1 框架教程

DSH 原教程可以从[插件开发入门](https://deepseek-harness.github.io/deepseek-harness/develop/basic/)和[框架参考](https://deepseek-harness.github.io/deepseek-harness/reference/)进入。在线文档会更新，下面三篇保留了本次实测所用的版本链接。

1. [搭好实验目录](/dsh/develop/#lab)，核对 Web 加载和配置热重载。[导出 Schema 提示不完整](/dsh/develop/#schema)时，按插件 ID 区分分组错误和字段转换警告。
2. [跑一次原教程的 greet](/dsh/tool/#greet)，确认返回 `Hello, Ada!`，再用装箱工具检查三组正常输入和三组错误输入。
3. [把工具装进独立的 profile](/dsh/framework/)，比较普通调用和 [PTC 调用](/dsh/framework/#ptc)，最后卸载并复测。

基础实验用固定回放覆盖边界条件。想验证模型会不会真的选对工具，可以在安装组合包前，先用[本地 Qwen3 自主选择工具](/dsh/tool/#local-model)，再看[为什么内层算出 3 箱，模型却回答 1 箱](/dsh/framework/#local-ptc)。两条路线都不需要云端 API Key。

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
