---
title: DSH 框架参考怎么查？从遇到的问题找回 rc.1 的原文
date: 2026-07-13 15:38:47
updated: 2026-12-30 11:32:39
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

最初的第 07–12 篇能对照 45 个入口。我又逐一检查了剩余 43 项，其中 20 项直接操作了相应的运行入口，23 项主要核对源码和上游用例。表中“实操”只表示右栏写出的那一步实际运行过，包含正常和失败场景。原先标作“专项”的条目已按下方的后续复查结果更新。点击用例数可以查看具体测试，不能将整份测试文件的用例数理解为某一个功能的通过率。

第一轮选跑 58 个官方测试文件，包括子智能体、工具、沙箱和后台任务的补充用例。共 2,247 项通过，失败和跳过均为零。与上面的 309 项有重合，不相加。下载[文件清单](/downloads/dsh-rc1/tests43.txt)放到 `src` 上一级，在[隔离 Bash](/dsh/develop/#lab)里检查路径再执行。测试目录不使用 Ark 密钥。

```bash
(
  unset ARK_LAB_KEY
  export HOME="$PWD/../home-test" DSH_HOME="$PWD/../data-test"
  export DSH_AGENTS_HOME="$PWD/../agents-test"
  mkdir -p "$HOME" "$DSH_HOME" "$DSH_AGENTS_HOME"
  pnpm --silent exec vitest run $(cat ../tests43.txt) \
    --reporter=json --outputFile=../tests.json
)
```

要复跑真实场景，从[准备实验目录和脚本](/dsh/compaction/#prepare)开始。四条主线分别是[上下文](/dsh/compaction/)、[并行与后台执行](/dsh/jobs/)、[沙箱和审批](/dsh/approval/)以及[Web 交互](/dsh/web-lab/)。没有安装额外插件，也没有让模型操作个人桌面。[返回系列目录](/dsh/)

### 23 个入口的第二轮复查

第 18–21 篇补查前面的 23 项。**16 项实操**覆盖右栏所述的原生路径，既有 Ark 调用，也有服务、浏览器或本机回环验证。**5 项部分验证**分别停在打包、加载现成插件、调用已有适配器、编辑已有设置页和确认电脑操作提供方。**2 项校验**检查包依赖及子系统目录。没有额外安装扩展。此前只查空状态的[长期目标](/dsh/goal/#goal)和[定时任务](/dsh/schedule/)另计。

复跑请从[共用脚本和隔离配置](/dsh/lsp/#lab)开始。`lsp` 查定义与悬停，`prompt` 查指令作用域，`goal` 关闭 Agent 再恢复，`schedule` 等待一次真实投递，`web` 手工核对页面，`telemetry` 只在本机接收测试反馈。用例计数链接沿用第一轮的对应文件。

下载[第二轮测试清单](/downloads/dsh-rc1/tests23.txt)，放在 `src` 上一级。沿用上面的测试子 Shell，把 `tests43.txt` 换成 `tests23.txt`，报告另存为 `tests23.json`。本次 35 个文件共 1,091 项通过，失败和跳过均为零。清单有重合，各轮数字不累加。在不含密钥的隔离环境中还执行了七项校验。

```bash
for name in persistence-catalog cordis-catalog cordis-config \
  cordis-service-keys package-dependencies client-catalog subsystem-pages
do
  pnpm --silent run "verify-$name" || break
done
```

### 七个入口的第三轮复查

第 22–24 篇补做上轮的 5 项部分验证和 2 项校验。其中 6 项跑通了表中列出的流程。截至第三轮，原先的 23 项有 **22 项实操、1 项部分验证**。自动电脑操作只查到提供方和系统授权，未操作个人桌面。子系统这一行跟踪一条跨服务的真实调用，不代表每个子系统的所有分支都测过。

[下载本轮示例和测试清单](/downloads/dsh-rc1/lab7.zip)。先读[独立环境准备](/dsh/bundle/#prepare)。只在实验目录装入自写插件，未引入第三方插件或发布到 npm。17 个上游测试文件共通过 705 例，与 Ark 实验分别统计。[仓库检查和基线问题](/dsh/adapter/#checks)见第 24 篇。

### 最后一项，自动电脑操作

[第 25 篇](/dsh/computer-use/)在一次性 Ubuntu 虚拟机里显式挂载仓内 `cua-driver-native`。Ark 看到随机数字，驱动输入和点击，GTK 应用核对提交内容，模型再读结果。另用错误答案确认点击送达也可能被应用拒绝。至此，原先的 **23 项都已实操表列路径**。电脑操作这一项覆盖实验提供方，默认 macOS 与 Windows 桌面授权和操作仍未实测。[复跑脚本](/downloads/dsh-rc1/desktop-lab.zip)

## 从插件开发到 Cordis

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [第一个 Harness 插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/index.zh.md) | [07](/dsh/develop/) | 从配置树找到模块入口，接着[编写第一个插件](/dsh/bundle/) |
| [开发一个 Tool](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/tool.zh.md) | [08](/dsh/tool/) | 看现有工具如何暴露给模型，新增工具还要定义执行和返回值 |
| [插件配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/config.zh.md) | [07](/dsh/develop/) | 分开检查 Config 类型、运行时校验和 Schema 导出 |
| [打包与安装插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.zh.md) | 实操 · [10 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/tests/install-spec.spec.ts) | [22](/dsh/bundle/#install) 从 tgz 离线安装，启动 Web，卸载并核对残留配置 |
| [插件与生命周期](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/index.zh.md) | [10](/dsh/cordis/) | 观察同一 Fiber 失去依赖和显式销毁后的不同去向 |
| [服务与依赖](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/service.zh.md) | [10](/dsh/cordis/) | 从一个权限错误沿 shell 追到 subprocess |
| [事件系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/events.zh.md) | [10](/dsh/cordis/) | 比较五种分发，试一次返回数字 0 的监听器 |
| [能力的三层拆分](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/index.zh.md) | 实操 · [40 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/tests/registry-composition.spec.ts) | [18](/dsh/lsp/) 对照 LSP 路由、stdio 提供方与工具，检查不支持的后缀 |
| [LLM 适配器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/llm-adapter.zh.md) | [08](/dsh/tool/) | 用现成适配器识别协议与模型名，写适配器另查流式分块约定 |
| [持久化 Harness 插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/dynamic-cordis.zh.md) | 实操 · [15 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/tests/patch.spec.ts) | [21](/dsh/client/#persist) 管理器停用内置条目，重启核对并恢复。未用提示词安装组合包 |
| [总览](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/index.zh.md) | [10](/dsh/cordis/) | 从一个空 Context 开始理解装配顺序 |
| [1. 第一个插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/01-first-plugin.zh.md) | 实操 · [5 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/cordis-loader-resolve.spec.ts) | [22](/dsh/bundle/) 编写 apply、声明依赖、注册系统指令，由 Web 加载 |
| [2. 生命周期与副作用](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/02-lifecycle-and-effects.zh.md) | [10](/dsh/cordis/) | 删除服务时看监听器和清理函数是否只执行一次 |
| [3. 服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/03-services.zh.md) | [10](/dsh/cordis/) | 必需项列入 inject，可选项在使用处探测 |
| [4. 事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/04-events.zh.md) | [10](/dsh/cordis/) | 追踪 waterfall 中停止传递或重复调用 next 的结果 |
| [5. 配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/05-config.zh.md) | 实操 · [19 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/verify-cordis-config.spec.ts) | [18](/dsh/lsp/) 用临时补丁配置 clangd 和扩展名。另查 452 份配置 |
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
| [API Gateway](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/api-gateway.zh.md) | 实操 · [135 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/api/gateway/tests/gateway.client.spec.ts) | [21](/dsh/client/#settings) Web 端保存默认权限，核对 Host 文件。流式协议另用上游测试 |
| [插件配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/config-catalog.zh.md) | [07](/dsh/develop/) | 查某个配置项属于哪个包，再核对导出缺口 |
| [Tool Schema](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-catalog.zh.md) | [08](/dsh/tool/) | 在工具目录确认参数名与必填字段，实际传参看调用事件 |
| [持久化事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/persistence-catalog.zh.md) | [12](/dsh/session/) | 根据事件名核对信封、顺序和载荷 |
| [实验性持久化记录](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/experimental-persistence-catalog.zh.md) | 实操 · [27 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/session/tests/gen-persistence-catalog.spec.ts) | [21](/dsh/client/#persist) 两次记录，重开会话后按来源过滤、去重。未启用侧聊插件 |
| [Context](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/context.zh.md) | [10](/dsh/cordis/) | 上下文决定从哪一层读服务和登记副作用 |
| [Events](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/events.zh.md) | [10](/dsh/cordis/) | 选择广播、等待或提前返回的 API |
| [Fiber](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/fiber.zh.md) | [10](/dsh/cordis/) | 用状态枚举和清理时机判断能否再次启动 |
| [Plugin Registry](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/registry.zh.md) | [10](/dsh/cordis/) | 区分模块身份和一次具体挂载 |
| [Service](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/service.zh.md) | [10](/dsh/cordis/) | 从 Native 的 inject 追到提供 tools 的服务类 |
| [继承接口面](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-api/inherited.md) | 实操 · [9 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/verify-cordis-service-keys.spec.ts) | [19](/dsh/goal/#prompt) 用 ctx.get 和 ctx.on 取服务、监听实际会话，再校验继承目录 |

## 扩展手册

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [新增 Package](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-package.zh.md) | 实操 · [61 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/verify-package-dependencies.spec.ts) | [24](/dsh/adapter/#package) 新建实验包，冻结安装、类型检查、构建并在独立进程加载 |
| [新增 Tool](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-tool.zh.md) | [08](/dsh/tool/) | 对照现成 read 的输入和执行结果，自写工具另查长任务约定 |
| [贡献系统消息](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/contributing-system-messages.zh.md) | 实操 · [20 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/system-prompt/tests/scoped.spec.ts) | [19](/dsh/goal/#prompt) 注册有名指令、更新、跨会话对照和撤销 |
| [新增 LLM Adapter](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-an-llm-adapter.zh.md) | 实操 · [84 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/tests/adapter.spec.ts) | [24](/dsh/adapter/#route) 自写路由适配器，复用原生网络层调用 Ark，核对错误型号和取消 |
| [新增设置页](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-settings-card.zh.md) | 实操 · [23 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-settings/tests/config-form.client.spec.ts) | [23](/dsh/settings-lab/#ark) 自写页面改值，验证越界拒绝、重启恢复和 Ark 回答 |
| [扩展模式](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/extension-cookbook.zh.md) | 实操 · [39 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/hmr/tests/package-manifest.spec.ts) | [18](/dsh/lsp/) 组合本地原生包，[21](/dsh/client/) 核对已有客户端扩展 |

## 内核、会话与持久化

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [子系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/README.zh.md) | 实操 · [4 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/package-graph.spec.ts) | [24](/dsh/adapter/#stream) 复核目录，沿 LLM 流、Agent 与会话事件追踪同一次 read |
| [核心](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/core.zh.md) | [11](/dsh/agent/) | 收件箱如何决定一条消息进入下一步还是下一轮 |
| [作用域](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/scope.zh.md) | [10](/dsh/cordis/) | 监听器注册在哪个上下文，卸载时就由谁清理 |
| [会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session.zh.md) | [12](/dsh/session/) | 识别会话头、追加事件和消息视图 |
| [会话查询](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-query.zh.md) | [12](/dsh/session/) | 根据 ID 观察会话并核对是否允许接管，完整查询过滤器见原文 |
| [会话搜索](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-search.zh.md) | 实操 · [5 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/session-search/session-search/tests/session-search.spec.ts) | [17](/dsh/web-lab/) 页面正文检索命中，14 单会话查询返回完整结果 |
| [会话引用](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-reference.zh.md) | 实操 · [51 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/context/session-reference/tests/session-reference.spec.ts) | [17](/dsh/web-lab/) 跨会话上下文含短码，自引用被拒绝 |
| [会话标题](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-title.zh.md) | 实操 · [14 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/session/session-title-first-prompt-llm/tests/provider.spec.ts) | [17](/dsh/web-lab/) 回放看到标题变化，标题不作会话主键 |
| [会话投影](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-projection.zh.md) | [12](/dsh/session/) | 投影从日志得到当前视图，恢复时还要核对原始记录 |
| [会话持久化](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/persistence.zh.md) | [12](/dsh/session/) | 进程退出后重开，复现同一会话写入冲突 |
| [Spill 存储](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/spill.zh.md) | 实操 · [41 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/spill/spill-local/tests/spill-local.spec.ts) | [17](/dsh/web-lab/) 长文件截断和本地存储 7 字节的独立回读 |
| [遥测](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-telemetry.zh.md) | 实操 · [6 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/session/session-telemetry/tests/redact.spec.ts) | [21](/dsh/client/#telemetry) Ark 回答后触发一次合成反馈，本机接收含标记的 OTLP 批次 |

## 模型、工具与执行环境

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [LLM 流式响应](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/llm-streaming.zh.md) | [11](/dsh/agent/) | 区分流式文本片段、已提交的回复和最终输出 |
| [Token 计量](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/token-meter.zh.md) | 实操 · [48 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/token-meter/tests/turn-usage.spec.ts) | [14](/dsh/compaction/) 手动压缩前后比较请求压力，未做费用核算 |
| [系统提示词](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/system-prompt.zh.md) | 实操 · [58 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/system-prompt/tests/system-prompt.spec.ts) | [19](/dsh/goal/#prompt) 对齐 system/message 与四轮回复，检查作用域和撤销 |
| [上下文压缩](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/compaction.zh.md) | 实操 · [211 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/compaction-basic/tests/compaction-basic.spec.ts) | [14](/dsh/compaction/) 压力触发与命令触发均出现摘要和检查点 |
| [工具](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/tools.zh.md) | [08](/dsh/tool/) | 对照参数和执行状态，另见[后台工具终态](/dsh/jobs/#background) |
| [Bash 执行](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/shell.zh.md) | [10](/dsh/cordis/) | 从依赖故障识别 shell 服务，具体命令执行看原文 |
| [子进程](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/subprocess.zh.md) | [10](/dsh/cordis/) | subprocess 缺失如何连带影响搜索和权限 |
| [PTY 会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/terminal.zh.md) | 实操 · [58 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/terminal/terminal-bash/tests/session.spec.ts) | [17](/dsh/web-lab/) Web 终端确认当前目录并读回文件 |
| [后台任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/jobs.zh.md) | 实操 · [95 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/jobs/jobs-local/tests/jobs.spec.ts) | [15](/dsh/jobs/) Bash 后台完成、取消及对应终态 |
| [文件系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/filesystem.zh.md) | [08](/dsh/tool/) | 只读路径、输入参数和实际文件交叉核对 |
| [LSP 导航](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/lsp.zh.md) | 实操 · [34 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/lsp-stdio/tests/lifecycle.spec.ts) | [18](/dsh/lsp/) Ark 调用 clangd 查跨文件定义和悬停。默认配置未挂载 |
| [PTC 运行时](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/ptc-runtime.zh.md) | [09](/dsh/framework/) | 追踪 run_code、宿主函数、捕获输出与最终回答 |
| [Web 访问](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web.zh.md) | 实操 · [76 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/web/web-fetch-http/tests/fetch-http.spec.ts) | [17](/dsh/web-lab/) 固定 URL 抓取成功，未测联网搜索 |
| [自动电脑操作](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/computer-use.zh.md) | 实操 · [2 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/computer-use/computer-use/tests/registry.spec.ts) | [25](/dsh/computer-use/#proof) Ubuntu 虚拟桌面上由 Ark 读图、输入、点击并回读。默认 Mac 仅[查权限](/dsh/settings-lab/#access) |
| [技能](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/skills.zh.md) | 实操 · [31 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/skill/skill-filesystem/tests/skill-filesystem.spec.ts) | [17](/dsh/web-lab/) 发现并加载官方说明，未执行里面的操作 |
| [子智能体](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/subagent.zh.md) | [11](/dsh/agent/) | 父任务收尾和 [15 的双子任务重叠实验](/dsh/jobs/#pair) |

## 权限、交互和任务

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [审批](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/approval.zh.md) | 实操 · [33 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/interaction/user-approval/tests/approval.spec.ts) | [16](/dsh/approval/) 对照无通道、策略拒绝、允许一次和普通写入 |
| [权限预设](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/permission-presets.zh.md) | [12](/dsh/session/) | 续接显式使用 read-only，对比[工作区写入](/dsh/approval/) |
| [沙箱](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sandbox.zh.md) | [09](/dsh/framework/) | 核对环境和 [16 的只读拒绝与一次授权](/dsh/approval/) |
| [计划模式](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/plan.zh.md) | 实操 · [8 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/plan/plan-mode/tests/integration.spec.ts) | [14](/dsh/compaction/) 进入和退出计划模式。未做整份计划的审批 |
| [用户交互](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/user-questions.zh.md) | 实操 · [61 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/interaction/user-questions/tests/user-questions.spec.ts) | [17](/dsh/web-lab/) 真实选择紫色，回复与刷新回放一致 |
| [命令](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/commands.zh.md) | 实操 · [55 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/interaction/commands/tests/commands.spec.ts) | [14](/dsh/compaction/) 执行 /compact、/plan 和 /goal，并核对非法参数 |
| [目标](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/goal.zh.md) | 实操 · [36 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/goal/tests/goal.spec.ts) | [14](/dsh/compaction/) 查空目标。[19](/dsh/goal/#goal) 暂停、编辑、重开、续行与完成 |
| [定时提醒](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/schedule.zh.md) | 实操 · [52 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/schedule/tests/cron.spec.ts) | [20](/dsh/schedule/) 一次性日程、并发冲突、投递、Ark 读文件和清理 |

## 平台、客户端和存储

| 原文 | 博客 | 查什么 |
| --- | --- | --- |
| [HTTP 服务器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web-server.zh.md) | [07](/dsh/develop/) | 核对 Web 启动和监听地址，路由注册见原文 |
| [Web Client 架构](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web-client.zh.md) | 实操 · [14 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/web/tests/boot-client.client.spec.ts) | [17](/dsh/web-lab/) 本地 Web 启动、连接和刷新回放 |
| [客户端模块](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-modules.zh.md) | 实操 · [52 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/modules/tests/entries.client.spec.ts) | [21](/dsh/client/) 打开内置自动化任务模块，核对入口加载。未注入外部模块 |
| [客户端 Slots](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/slots.zh.md) | 实操 · [30 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-slots/tests/core.client.spec.ts) | [21](/dsh/client/) 从侧栏图标进入主面板，对照两处插槽注册 |
| [客户端资源](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-resources.zh.md) | 实操 · [24 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/resources/tests/resources.client.spec.ts) | [21](/dsh/client/#resource) 文件追加后预览更新，消息保留原文 |
| [右侧 Sidebar](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sidebar-right.zh.md) | 实操 · [68 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-sidebar-right/tests/service.client.spec.ts) | [17](/dsh/web-lab/) 打开文件页和终端，切换标签 |
| [Conversation 组装](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/conversation.zh.md) | 实操 · [49 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-conversation/tests/conversation-assembler.client.spec.ts) | [17](/dsh/web-lab/) 实时提问和刷新后的历史回放 |
| [Typert](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/typert.zh.md) | 实操 · [19 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/typert/protocol/tests/protocol.spec.ts) | [21](/dsh/client/#settings) 使用原生 settings.mutate 路径并核对结果。未新增 Remote 方法 |
| [存储](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/storage.zh.md) | [12](/dsh/session/) | 通用存储和会话持久化使用不同接口 |
| [工作区](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/workspace.zh.md) | 实操 · [106 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/workspace/workspace/tests/workspace.spec.ts) | [16](/dsh/approval/) 显式初始化临时目录，17 从终端交叉核对 |
| [用户设置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/settings.zh.md) | 实操 · [34 例](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/settings/settings/tests/configuration.spec.ts) | [21](/dsh/client/#settings) 默认权限写入、刷新、新工作区和恢复原值 |
| [用户凭据](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/credentials.zh.md) | [08](/dsh/tool/) | 示例只用临时环境变量，凭据存储与更新接口另查原文 |
| [工作流](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/workflow) | 仅在线 | 在线站点有工作流启动和终态结果的约定，未收入本次固定版目录 |

*按[官方文档目录文件的首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/d2f810e9fe44c9484d0b889f0908f6e319d08341)归档，2026-12-30 补充复核。*
