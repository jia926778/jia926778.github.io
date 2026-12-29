---
title: 从 Native 到 PTC，怎样判断 DSH 真的读到了文件？
date: 2026-12-24 12:03:19
updated: 2026-12-29 19:35:19
permalink: dsh/framework/
categories: AI
tags: [DSH, Agent, AI编程]
description: 用官方 PTC 配置追踪 run_code，比较方舟和本地模型的程序、工具结果和最终回答，核对权限范围。
toc: true
---

同样是读文件，我让两个模型分别回答第二行的标记。它们都调用了 `run_code`，而且工具状态都是 `completed`。一个拿到了标记，另一个查了两次当前目录就结束了。要判断任务有没有做完，先读模型生成的程序，再读它拿到的输出。

本文沿用[第 07 篇的源码构建](/dsh/develop/#lab)和[第 08 篇的测试文件、模型配置](/dsh/tool/#events)。2026-12-29 在 **0.4.0-rc.1** 复验，按[架构原文修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/d26abda2e1fa163b0ebffc6654ff848dc0f0c4e2)归档。

## DSH 原教程与本次实验

- 先读[架构](https://deepseek-harness.github.io/deepseek-harness/reference/)与[服务和依赖](https://deepseek-harness.github.io/deepseek-harness/develop/framework/service)，理解组合包怎样提供运行时能力。
- 再看[Agent 轮次与步骤](https://deepseek-harness.github.io/deepseek-harness/reference/agent-lifecycle)和[工具执行流水线](https://deepseek-harness.github.io/deepseek-harness/reference/tool-execution-pipeline)，对照本次事件。
- 官方还有[打包与安装插件](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)一节。本次实验只使用仓库自带的组合包和配置。

<a id="ptc"></a>
## 找到框架真正使用的开关

在 `src` 根目录检查[原生 PTC 覆盖文件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/config/examples/ptc.yml)和[基础组合包](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/base/cordis.patch.yml#L557-L562)。

```bash
cat apps/cli/config/examples/ptc.yml
pnpm --silent dsh headless --patch "$provider" \
  --patch apps/cli/config/examples/ptc.yml --dump-config > ../ptc.yaml
grep -A 3 'id: tool-registry-' ../ptc.yaml
```

原文件很短。

```yaml
- id: tool-registry-native
  disabled: true

- id: tool-registry-ptc
  disabled: false
```

Native 允许模型直接声明 `read` 等调用。PTC 的[根注册表](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/src/index.ts#L36-L55)向模型提供 `run_code`，程序通过 `tools` 调用可见的能力。旧教程中的 `tools.config.mode: ptc` 在本版不适用，见[工具服务定义](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/index.ts#L109-L120)。

**切换时先看权限范围。** 第 08 篇的 `allow` 写在 Native 注册表上。关闭它后，原生 PTC 不会继承这份三工具名单。这里采用仓库默认的 PTC 组合，保留系统沙箱和只读权限。只读也可能读到文件内容和执行查询命令，请在干净的公开源码检出和合成数据中测试。对工具集合有严格限制的任务，先用上一章的 Native 路线。

<a id="local-ptc"></a>
## 同一个问题，比较两次程序调用

确认 `provider` 指向 `../ark.yml` 或 `../local.yml`，相应服务及凭据仍可用。第 08 篇已经将 `lab-fixtures/a.txt` 的第二行换成了 `marker=COBALT-915`。问题里不写答案，也不提供现成的读取程序。

```bash
sed -n '2p' lab-fixtures/a.txt
question='请核对 lab-fixtures/a.txt 第 2 行，输出等号右侧的值。请让程序用 inspect 展示实际读取结果，只按输出作答。'
pnpm --silent dsh headless --patch "$provider" \
  --patch apps/cli/config/examples/ptc.yml --permission-mode read-only \
  --json "$question" > ../ptc.jsonl 2> ../ptc.log
grep -E '"type":"(tool_call|tool_result|final)"' ../ptc.jsonl
```

方舟这次生成的程序如下。

```js
const res = await tools.read({ file_path: "lab-fixtures/a.txt" });
inspect(res);
```

从 `tool_call.input.code` 可以看到读取路径。`tool_result.result` 有三行文件内容，其中第二行与磁盘一致。`final.text` 是 `COBALT-915`。这是一次自主生成程序、执行、读回再作答的过程。请求里提示了如何展示输出，模型自己决定用什么工具、传什么参数。

本机 Qwen3-1.7B Q8_0 使用相同的 PTC 问题，两次程序都调用 `tools.bash` 查询 `pwd`。两次工具结果都只有目录，最后的回答说接下来要检查文件，随后任务就结束了。日志里没有读取目标文件的证据。对这道题，两次运行都返回了退出码 0，只有方舟那次完成了目标。

### 为什么要看 inspect

[PTC 给模型的 SDK 说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/src/ts-types.ts#L265-L275)要求用 `inspect` 展示需要回传的值。如果程序没有产生输出，[框架会生成空输出提示](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/src/ptc.ts#L201-L213)。这次本机失败的程序有输出，只是输出了错误的信息。所以排查时应把“程序运行完了”“输出中含有所需证据”“最终回答与证据一致”分开检查。

## 追踪一轮任务里的两个步骤

```bash
grep '"phase":"step_' ../ptc.jsonl
```

方舟这一轮里，第一步生成程序并获得工具消息，第二步给出最终答案。一次任务可以有多个步骤。PTC 的外层 `callId` 用来配对 `run_code` 请求与结果，不要把代码中出现的 `tools.read` 字样当作一次独立、成功的 Headless 事件。

| 要确认的问题 | 先检查什么 | 对应源码 |
| --- | --- | --- |
| 是否启动了预期入口 | `--dump-config` 的注册表和默认模型 | [CLI 加载 profile](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/profile-boot.ts) |
| 模型这一刻能看到什么 | 本步工具声明和当前作用域 | [步骤快照](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/step.ts) |
| 程序有没有读对文件 | `tool_call.input.code` 里的实际路径和参数 | [内置 read](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/fs/tool-fs/src/read.ts#L94-L109) |
| 输出是否进入本轮对话 | 按 `callId` 对照 `tool_result` | [写入会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/batch.ts#L238-L263) |
| 答案是否可信 | 将最终文本与目标文件第二行逐字比较 | [Headless 的输出事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/json-stream.ts#L290-L320) |

<a id="remove-box"></a>
## 复测时如何回到 Native

去掉 PTC 覆盖文件，回到[第 08 篇的原生命令](/dsh/tool/#events)，重新加载 `../native.yml`。新建会话，重复同一问题。该补丁只作用于当前命令，不必修改个人配置。遇到 `sandbox-unavailable` 时先检查系统是否允许创建沙箱，不要关闭权限保护来取得成功结果。

这次只比较了选定的模型、输入和运行配置。Native 限定了三个候选工具，PTC 使用内置组合，题目也额外提示了 `inspect`，无法从这些样例推算两种模式的总体准确率。对文件读取和搜索，我会先用更容易核对参数的 Native。需要让程序组合处理多项结果时，再验证 PTC 的代码、输出和最终答复。

同一轮里，工具返回后还可以继续补充要求。下一组实验先看[服务和监听器何时释放](/dsh/cordis/)，再用方舟观察[下一步和下一轮的区别](/dsh/agent/#steer)。
