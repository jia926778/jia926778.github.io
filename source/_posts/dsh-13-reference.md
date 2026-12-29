---
title: DSH 框架参考怎么查？从遇到的问题找回 rc.1 的原文
date: 2026-07-13 15:38:47
updated: 2026-12-29 19:35:19
permalink: dsh/reference/
categories: AI
tags: [DSH, Agent]
description: 对照开发教程和框架参考的 89 个入口，按问题找到固定版本原文、已跑通的实验和仍需单独验证的功能。
toc: true
---

我在查“会话搜索”时遇到了 404。直接翻 [0.4.0-rc.1 的原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-search.zh.md)，独立的 `ctx.sessionSearch` 约定还在。再看在线目录，多了一篇“工作流”。只看网站当前的侧栏，容易把两套目录混在一起。

2026-12-29 对照[开发教程](https://deepseek-harness.github.io/deepseek-harness/develop/basic/)和[框架参考](https://deepseek-harness.github.io/deepseek-harness/reference/)，线上与[固定版本的目录生成代码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/website/docs.ts)各有 18 个开发入口、70 个参考入口。87 个路径相同，并集 89 个。路径相同的正文也可能更新。下表的文档名优先链接到固定提交，保留能随时复核的版本。

## 先按故障选择实验

- **启动报缺少服务。** 先查[最终配置](/dsh/develop/)，再看 [Fiber 是否进入 ACTIVE](/dsh/cordis/#fiber)。导出 Schema 出错和缺服务要分开诊断。
- **模型给了答案，文件内容却对不上。** 在 [Native](/dsh/tool/#events) 查每个调用的入参和返回值，在 [PTC](/dsh/framework/#ptc) 还要看执行的程序。
- **补充要求好像被忽略了。** 按[轮次和步骤](/dsh/agent/#steer)拆开多条回复，再用[会话日志](/dsh/session/#log)确认输入在哪个步骤提交。
- **想把旧会话接到新进程。** 先试[同题新会话对照](/dsh/session/#resume)。遇到冲突，检查 ID、工作目录、写入所有权，再决定是否另开会话。

## 这些结论是怎么验证的

| 证据 | 这次做了什么 | 能说明什么 |
| --- | --- | --- |
| 构建 | 官方标签 `dsh-v0.4.0-rc.1`，提交 `a27af8b2726e`，12 项构建检查通过 | 这份源码及依赖能构建 |
| 原生进程 | 撤掉和恢复 tools，观察旧监听器和 effect，运行五种事件分发 | 服务依赖改变时的真实状态和清理顺序 |
| 方舟模型 | 只读工具、两条输入、跨进程续接和新会话对照 | 这组输入下工具参数、回答和日志能互相核对 |
| 失败实验 | 缺少 subprocess、重复调用 next、无效 ID、目录变化和写入冲突 | 在出错的那一层验证能否识别失败 |
| 上游测试 | 14 个文件、309 项用例通过 | 包括取消、输入队列、HMR 协调、写入租约等，测试用例有自己的夹具，不计入真实模型调用 |

复跑上游测试时，仍在[独立源码目录](/dsh/develop/#lab)使用 Bash，不需要模型密钥。下面按测试文件分组，整条命令只启动一次 Vitest。

```bash
pnpm --silent exec vitest run \
  packages/core/agent-loop/tests/{inbox,inbox-settlement,input-lifecycle,loop,cancel,interception,resume,tool-order}.spec.ts \
  packages/core/tools/tests/registry-composition.spec.ts \
  packages/boot/hmr/tests/{reconciliation,coordination}.spec.ts \
  packages/session/session-persistence-jsonl/tests/{lease,flush-notification,load-path}.spec.ts
```

## 如何读下面的表

第 07–09 篇能对照其中 15 个入口，第 10–12 篇补充了 30 个入口的相关环节。数字链接指向博客中能看到的那一步，不代表对应文档的全部接口都已跑过。其余 43 项标为“查阅”，保留查找线索，最后一项仅出现在本次对照的线上目录。自制插件的发布、UI 扩展、外部设备和其他需要独立实验的功能都没有混入这次原生模型验证。[返回系列目录](/dsh/)

## 从插件开发到 Cordis

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [第一个 Harness 插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/index.zh.md) | [07](/dsh/develop/) | 从配置树找到模块入口，示例插件的编写留给原教程 |
| [开发一个 Tool](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/tool.zh.md) | [08](/dsh/tool/) | 看现有工具如何暴露给模型，新增工具还要定义执行和返回值 |
| [插件配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/config.zh.md) | [07](/dsh/develop/) | 分开检查 Config 类型、运行时校验和 Schema 导出 |
| [打包与安装插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.zh.md) | 查阅 | 区分包的发布清单和 profile 的安装清单，安装后还要确认激活 |
| [插件与生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/index.zh.md) | [10](/dsh/cordis/) | 观察同一 Fiber 失去依赖和显式销毁后的不同去向 |
| [服务与依赖](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/service.zh.md) | [10](/dsh/cordis/) | 从一个权限错误沿 shell 追到 subprocess |
| [事件系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/events.zh.md) | [10](/dsh/cordis/) | 比较五种分发，试一次返回数字 0 的监听器 |
| [能力的三层拆分](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/index.zh.md) | 查阅 | 按服务定义、提供方、消费方分别查包，别把三者当成同一个模块 |
| [LLM 适配器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/llm-adapter.zh.md) | [08](/dsh/tool/) | 用现成适配器识别协议与模型名，写适配器另查流式分块约定 |
| [持久化 Harness 插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/dynamic-cordis.zh.md) | 查阅 | 提示词修改持久配置前先确认组合是否提供 Plugin Manager |
| [总览](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/index.zh.md) | [10](/dsh/cordis/) | 从一个空 Context 开始理解装配顺序 |
| [1. 第一个插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/01-first-plugin.zh.md) | 查阅 | 函数、对象与类的加载形态，先核对模块导出 |
| [2. 生命周期与副作用](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/02-lifecycle-and-effects.zh.md) | [10](/dsh/cordis/) | 删除服务时看监听器和清理函数是否只执行一次 |
| [3. 服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/03-services.zh.md) | [10](/dsh/cordis/) | 必需项列入 inject，可选项在使用处探测 |
| [4. 事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/04-events.zh.md) | [10](/dsh/cordis/) | 追踪 waterfall 中停止传递或重复调用 next 的结果 |
| [5. 配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/05-config.zh.md) | 查阅 | 运行时可变字段、派生值和无效配置的报错时机 |
| [6. 组合与热重载](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/06-composition-and-hmr.zh.md) | [10](/dsh/cordis/) | 区分提供方重挂、配置分组、服务隔离与文件热重载 |
| [7. 进入 Harness](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/07-into-the-harness.zh.md) | [11](/dsh/agent/) | 从独立 Context 进入完整 Headless，监听真实的工具结果 |

## 架构、事件和接口

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [架构](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/architecture.zh.md) | [07](/dsh/develop/) | 从启动配置找到组合包和配置树 |
| [Cordis 入门](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-primer.zh.md) | [10](/dsh/cordis/) | 把实例、服务、注册表和事件放回同一个实验 |
| [能力服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/capability-seams.zh.md) | [10](/dsh/cordis/) | 按定义者、提供者和使用者排查服务缺失 |
| [Agent 生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/agent-lifecycle.zh.md) | [11](/dsh/agent/) | 对照输入认领、步骤、工具回传和轮次结束 |
| [Tool 执行](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-execution-pipeline.zh.md) | [08](/dsh/tool/) | 从工具名、参数和调用 ID 跟到结果 |
| [API Gateway](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/api-gateway.zh.md) | 查阅 | 一元和流式 Remote 方法如何生成两端契约 |
| [插件配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/config-catalog.zh.md) | [07](/dsh/develop/) | 查某个配置项属于哪个包，再核对导出缺口 |
| [Tool Schema](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-catalog.zh.md) | [08](/dsh/tool/) | 在工具目录确认参数名与必填字段，实际传参看调用事件 |
| [持久化事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/persistence-catalog.zh.md) | [12](/dsh/session/) | 根据事件名核对信封、顺序和载荷 |
| [实验性持久化记录](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/experimental-persistence-catalog.zh.md) | 查阅 | 区分可以忽略的实验性日志记录与框架已知事件 |
| [Context](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/context.zh.md) | [10](/dsh/cordis/) | 上下文决定从哪一层读服务和登记副作用 |
| [Events](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/events.zh.md) | [10](/dsh/cordis/) | 选择广播、等待或提前返回的 API |
| [Fiber](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/fiber.zh.md) | [10](/dsh/cordis/) | 用状态枚举和清理时机判断能否再次启动 |
| [Plugin Registry](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/registry.zh.md) | [10](/dsh/cordis/) | 区分模块身份和一次具体挂载 |
| [Service](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/service.zh.md) | [10](/dsh/cordis/) | 从 Native 的 inject 追到提供 tools 的服务类 |
| [继承接口面](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/inherited.md) | 查阅 | 判断某个 ctx 成员来自 Cordis 内核还是 Loader |

## 扩展手册

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [新增 Package](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-package.zh.md) | 查阅 | 新包需要纳入工作区、类型图和构建，单有文件夹还不够 |
| [新增 Tool](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-tool.zh.md) | [08](/dsh/tool/) | 对照现成 read 的输入和执行结果，自写工具另查长任务约定 |
| [贡献系统消息](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/contributing-system-messages.zh.md) | 查阅 | 注入系统消息时同时判断作用域和撤销时机 |
| [新增 LLM Adapter](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-an-llm-adapter.zh.md) | 查阅 | 实现方要处理准备、流式输出、终止和失败，接通模型只覆盖使用侧 |
| [新增设置页](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-settings-card.zh.md) | 查阅 | 追踪设置卡片和即时字段之间的编辑路径 |
| [扩展模式](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/extension-cookbook.zh.md) | 查阅 | 根据扩展点选工具、钩子、界面或外部协议 |

## 内核、会话与持久化

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [子系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/README.zh.md) | 查阅 | 先定位能力所属的子系统，再查服务和事件 |
| [核心](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/core.zh.md) | [11](/dsh/agent/) | 收件箱如何决定一条消息进入下一步还是下一轮 |
| [作用域](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/scope.zh.md) | [10](/dsh/cordis/) | 监听器注册在哪个上下文，卸载时就由谁清理 |
| [会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session.zh.md) | [12](/dsh/session/) | 识别会话头、追加事件和消息视图 |
| [会话查询](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-query.zh.md) | [12](/dsh/session/) | 根据 ID 观察会话并核对是否允许接管，完整查询过滤器见原文 |
| [会话搜索](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-search.zh.md) | 查阅 | rc.1 单列全文搜索，核对搜索范围和高亮字段 |
| [会话引用](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-reference.zh.md) | 查阅 | 文件候选项、引用请求、真正送进模型的上下文分开看 |
| [会话标题](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-title.zh.md) | 查阅 | 标题生成有独立的状态和辅助请求，不能用标题数统计问答轮次 |
| [会话投影](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-projection.zh.md) | [12](/dsh/session/) | 投影从日志得到当前视图，恢复时还要核对原始记录 |
| [会话持久化](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/persistence.zh.md) | [12](/dsh/session/) | 进程退出后重开，复现同一会话写入冲突 |
| [Spill 存储](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/spill.zh.md) | 查阅 | 大段文本被外置时检查定位符和后续读取提示 |
| [遥测](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-telemetry.zh.md) | 查阅 | 先检查捕获策略、脱敏和导出范围 |

## 模型、工具与执行环境

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [LLM 流式响应](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/llm-streaming.zh.md) | [11](/dsh/agent/) | 区分流式文本片段、已提交的回复和最终输出 |
| [Token 计量](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/token-meter.zh.md) | 查阅 | 计量快照对应哪一版日志，计费仍需与提供商对账 |
| [系统提示词](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/system-prompt.zh.md) | 查阅 | 每步可见的工具和提示词如何一起组装 |
| [上下文压缩](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/compaction.zh.md) | 查阅 | 压缩事件如何改变后续上下文，短会话续接没有触发该路径 |
| [工具](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/tools.zh.md) | [08](/dsh/tool/) | 对照工具定义、参数和执行状态 |
| [Bash 执行](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/shell.zh.md) | [10](/dsh/cordis/) | 从依赖故障识别 shell 服务，具体命令执行看原文 |
| [子进程](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/subprocess.zh.md) | [10](/dsh/cordis/) | subprocess 缺失如何连带影响搜索和权限 |
| [PTY 会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/terminal.zh.md) | 查阅 | 交互式终端需检查就绪、输入、输出保留与归属 |
| [后台任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/jobs.zh.md) | 查阅 | 任务状态、输出缓冲和会话生命周期分别检查 |
| [文件系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/filesystem.zh.md) | [08](/dsh/tool/) | 只读路径、输入参数和实际文件交叉核对 |
| [LSP 导航](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/lsp.zh.md) | 查阅 | 语义导航要核对操作、文件和坐标约定 |
| [PTC 运行时](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/ptc-runtime.zh.md) | [09](/dsh/framework/) | 追踪 run_code、宿主函数、捕获输出与最终回答 |
| [Web 访问](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web.zh.md) | 查阅 | 搜索结果和抓取网页正文是两个调用，分别检查可用性 |
| [自动电脑操作](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/computer-use.zh.md) | 查阅 | 桌面共享和提供方生命周期涉及真实设备权限 |
| [技能](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/skills.zh.md) | 查阅 | 查技能发现优先级、摘要和完整定义的区别 |
| [子智能体](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/subagent.zh.md) | [11](/dsh/agent/) | 看父任务收尾的等待条件，子智能体激活另查原文 |

## 权限、交互和任务

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [审批](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/approval.zh.md) | 查阅 | 分开核对会话策略、审批请求和审计记录 |
| [权限预设](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/permission-presets.zh.md) | [12](/dsh/session/) | 续接时继续显式使用 read-only，其他预设见原文 |
| [沙箱](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sandbox.zh.md) | [09](/dsh/framework/) | 判断执行环境是否可用，保留沙箱保护 |
| [计划模式](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/plan.zh.md) | 查阅 | 进入计划模式的待处理选择何时写入会话 |
| [用户交互](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/user-questions.zh.md) | 查阅 | 提问请求、超时和迟到答复如何关联 |
| [命令](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/commands.zh.md) | 查阅 | 命令定义与当前入口实际发现的命令分开核对 |
| [目标](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/goal.zh.md) | 查阅 | 目标的持久状态与执行唤醒机制 |
| [定时提醒](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/schedule.zh.md) | 查阅 | 区分一次性时间、重复规则和存储版本 |

## 平台、客户端和存储

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [HTTP 服务器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web-server.zh.md) | [07](/dsh/develop/) | 核对 Web 启动和监听地址，路由注册见原文 |
| [Web Client 架构](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web-client.zh.md) | 查阅 | 顺着浏览器启动、Remote 通信和客户端模型定位问题 |
| [客户端模块](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-modules.zh.md) | 查阅 | 核对模块扫描、打包、资源路由和页面注入 |
| [客户端 Slots](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/slots.zh.md) | 查阅 | 根据插槽允许的数量和作用域查组件为什么没出现 |
| [客户端资源](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-resources.zh.md) | 查阅 | 区分地址、实时资源、持有和释放 |
| [右侧 Sidebar](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sidebar-right.zh.md) | 查阅 | 右侧标签的类型注册、地址和导航归属 |
| [Conversation 组装](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/conversation.zh.md) | 查阅 | 回放记录与实时消息怎样组合成会话界面 |
| [Typert](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/typert.zh.md) | 查阅 | 查 Remote 调用描述、上下文与资源查找 |
| [存储](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/storage.zh.md) | [12](/dsh/session/) | 通用存储和会话持久化使用不同接口 |
| [工作区](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/workspace.zh.md) | 查阅 | 区分工作区身份、已保存环境和当前工作目录 |
| [用户设置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/settings.zh.md) | 查阅 | 模型目录与用户设置的编辑入口 |
| [用户凭据](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/credentials.zh.md) | [08](/dsh/tool/) | 示例只用临时环境变量，凭据存储与更新接口另查原文 |
| [工作流](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/workflow) | 仅在线 | 在线站点有工作流启动和终态结果的约定，未收入本次固定版目录 |

*按[官方文档目录文件的首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/d2f810e9fe44c9484d0b889f0908f6e319d08341)归档，2026-12-29 复核。*
