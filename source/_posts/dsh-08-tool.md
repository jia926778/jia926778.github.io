---
title: DSH 工具调用实战，为什么命令退出码是 0，工具却失败了？
date: 2026-08-27 23:14:31
updated: 2026-12-29 17:44:54
permalink: dsh/tool/
categories: AI
tags: [DSH, Agent, AI编程]
description: 写一个可配置的装箱工具，用本地适配器触发真实的 Agent 循环，对照正常、缺参和越界时的工具事件。
toc: true
---

25 件货，每箱能装 12 件，至少要几个箱子？我想确认 DSH 调到了自己的 `box_count`。单看回答里的“3 箱”没法判断，模型自己也能算。再传入负数，命令退出码是 0，最后一行甚至写着 `completed`。

这篇用 **DSH 0.4.0-rc.1** 把同一个问题跑两遍。固定的本地适配器负责提出调用、读回工具消息。参数检查、工具执行、会话事件和命令行输出都交给真实 DSH。这样可以独立验证插件，模型能否自主选对工具要另测。

*按[工具教程的修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/3ca9c7d4891760ba366123bf9f5d45ed7133c088)归档，2026-12-29 复验。先完成[独立目录和示例下载](/dsh/develop/#lab)。本篇默认使用新的 headless profile，尚未安装组合包。*

## DSH 原教程与本地实测

[开发一个工具](https://deepseek-harness.github.io/deepseek-harness/develop/basic/tool) · [工具编写参考](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/adding-a-tool) · [事件系统](https://deepseek-harness.github.io/deepseek-harness/develop/framework/events) · [LLM 适配器](https://deepseek-harness.github.io/deepseek-harness/develop/practice/llm-adapter)

<a id="greet"></a>
### 先跑原教程的 greet

在[实验目录](/dsh/develop/#lab)执行 `mkdir -p scratch-plugin/src`。将 [0.4.0-rc.1 原稿](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/tool.zh.md)中「创建工具插件」的完整 TypeScript 代码保存到 `scratch-plugin/src/my-plugin.ts`。如果上篇用过这个文件，先另存旧例子。以下命令从实验目录根部执行。

```bash
printf '%s\n' '- insert:' '    - id: greet-demo' '      name: ./scratch-plugin/src/my-plugin.ts' > greet.yml
sed "s/'box_count'/'greet'/g" replay.mjs > greet-replay.mjs
sed 's/replay\.mjs/greet-replay.mjs/' replay.yml > greet-replay.yml
BOX_PTC=0 BOX_ARGS='{"name":"Ada"}' dsh headless --patch greet.yml --patch greet-replay.yml --json 问候 > greet.jsonl
grep -E '"type":"(tool_call|tool_result)"' greet.jsonl
```

我保留了原稿的工具实现，只在回放脚本副本中改了请求和监听的工具名。原教程通过 Web 向模型提问，这里用 Headless 发出固定请求。核对两行里的 `callId`，就能确认问候语来自这次调用。

```jsonl
{"type":"tool_call","callId":"box-1","tool":"greet","input":{"name":"Ada"}}
{"type":"tool_result","callId":"box-1","status":"completed","result":"Hello, Ada!"}
```

后面的装箱实验继续用原来的 `replay.yml`。同一条链路能不能识别错误输入，接下来用 3 组正常值和 3 组异常值检验。

## 三处校验，各管一件事

下面是完整的 [boxes/index.mjs](/downloads/dsh-rc1/boxes/index.mjs)。先读 `execute` 的最后一行，再倒回来看，哪些输入可能让这个除法失去意义？

```js
import Schema from '@deepseek-ai/schemastery'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'

export const name = 'box-demo'
export const inject = ['tools']
export const Config = Schema.object({
  capacity: Schema.number().step(1).min(1).max(10000).default(12),
})

export function apply(ctx, { capacity }) {
  ctx.tools.register(defineTool({
    name: 'box_count',
    description: '计算装完一批物品所需的最少箱数，允许最后一箱装不满。',
    parameters: {
      count: { type: 'integer', required: true, description: '物品总数，0 到 1000000' },
    },
    output: {
      schema: { type: 'integer' },
      render: (_args, value) => [{ type: 'text', text: `需要 ${value} 箱` }],
    },
    async execute({ count }) {
      if (count < 0 || count > 1000000) {
        throw new ToolArgsError(['count 必须在 0 到 1000000 之间'])
      }
      return Math.ceil(count / capacity)
    },
  }))
  console.error('[box] ready', capacity)
  ctx.effect(() => () => console.error('[box] dispose', capacity))
}
```

| 谁提供数据 | 错误举例 | 何时能看出来 |
| --- | --- | --- |
| 维护者填写 `capacity` | 箱容量填成 0 | Cordis 应用 `Config` 时失败，`apply` 没有运行 |
| 模型生成 `count` | 漏传字段，或传字符串 `"25"` | `defineTool` 的参数校验拒绝，进不到除法 |
| 用户要求计算件数 | 给出负整数 | 整数类型有效，业务代码抛出 `ToolArgsError` |

`inject = ['tools']` 表明这个插件要等工具服务就绪。`Config` 是运行时可用的校验器，单写 TypeScript 接口无法给 JavaScript 输入补默认值。`output.schema` 约定返回整数。`render` 把它组织成模型看到的文字。返回整数让下一篇的程序能直接拿它做运算。[参数实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/schema.ts) · [工具编写约定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-tool.zh.md)

<a id="invalid-config"></a>
### 做一次坏配置实验

```bash
sed 's/capacity: 12/capacity: 0/' overlay.yml > bad.yml
dsh headless --patch bad.yml --patch replay.yml 装箱
```

我在前面的错误里找到了 `$.capacity expected number >= 1 but got 0`。后面的“缺少 box_count”来自回放程序。先修前一条就能让工具重新出现。下一步仍用原来的 `overlay.yml`。

## 怎样只替换模型这一步

[replay.yml](/downloads/dsh-rc1/replay.yml) 只给这一次调用换默认模型并插入一个适配器，保留原来的 Agent 和工具服务。

```yaml
- id: agent-default-model
  config:
    provider: box-local
    model: replay
- insert:
    - id: box-replay
      name: ./replay.mjs
```

[replay.mjs 全文](/downloads/dsh-rc1/replay.mjs)里，`ctx.llm.registerAdapter(['box-local'], new Replay())` 把路由名跟实现连起来。`Replay` 继承 `LlmAdapter`，用异步生成器实现 `stream`。每次都从新会话开始。

1. 首次请求检查 `tools` 中是否有目标工具。按顺序发出 `block-start`、`tool-call-delta`、`block-end`，最后以 `tool-calls` 结束这一轮生成。增量和完整块使用相同的调用 ID、工具名与参数 JSON。
2. DSH 调度工具，把结果写入会话。第二次请求中，适配器按 `role === 'tool'` 和 `toolCallId === 'box-1'` 找到回传消息。
3. 适配器把消息里的文字通过文本块发回，以 `stop` 收尾。没有回传就报错，避免反复发起调用。

这是协议测试。示例固定了调用 ID，忽略自然语言里的数字，参数由 `BOX_ARGS` 提供。不要带着它续接旧会话，也不要把回放补丁放到日常 profile。要写真实服务商适配器，还要核对模型身份、能力声明、取消信号、用量与失败分类。[适配器接口](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm/src/index.ts) · [流式协议](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/llm-adapter.zh.md)

<a id="events"></a>
## 同一轮任务，三种事件名

```bash
dsh headless --patch overlay.yml --patch replay.yml --json 装箱 > ok.jsonl
grep -E '"type":"(tool_call|tool_result|final)"' ok.jsonl
```

标准错误先后出现 `[session] tool/call`、`[tools] 3`、`[session] tool/result`。标准输出文件里能找到下面两行。

```json
{"type":"tool_call","callId":"box-1","tool":"box_count","input":{"count":25}}
{"type":"tool_result","callId":"box-1","status":"completed","result":"需要 3 箱"}
```

| 在哪里看 | 应找的名字 | 能回答的问题 |
| --- | --- | --- |
| Cordis 运行中的监听器 | `ctx.on('tools/result', (exec, result) => …)` | 成功时的规范值是什么，失败时有没有 `error.info?.code` |
| 会话事件 | `ctx.on('session/event', (session, event) => …)` | 是否追加了 `tool/call` 和 `tool/result` |
| Headless 的逐行 JSON | `tool_call` 和 `tool_result` | 外部脚本能否配对请求、状态与结果 |

这里的单复数和下划线都很重要。把 `ctx.on('tool/result', …)` 写进插件，等不到上面那个实时通知。会话保留工具消息、错误信息和可选元数据，工具成功时进程内的 `value` 不会照原样存进去。[工具实时事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/events.ts) · [写入会话的代码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/batch.ts#L238-L263) · [Headless 输出](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/README.zh.md)

## 回到开头的退出码

```bash
BOX_ARGS='{"count":-1}' dsh headless --patch overlay.yml --patch replay.yml --json 装箱 > bad.jsonl
echo "$?"
grep '"type":"tool_result"' bad.jsonl
node check.mjs
```

这次进程返回 0，因为回放适配器成功读到了错误消息，并把它作为最后的文字回复。该次 `tool_result` 的 `status` 是 `error`，`error.code` 是 `INVALID_ARGS`。业务脚本如果只判断进程是否成功，就会把失败算进去。

[自动检查脚本](/downloads/dsh-rc1/check.mjs)单独创建临时数据目录。每例要求恰好一次调用、一次结果，检查工具名、请求内容、调用 ID、结果状态和最后的回传文字。这个“一次”只适用于本例。多工具任务需要逐个关联 `callId`。

| 输入 | 本次实际结果 |
| --- | --- |
| 25、24、0 | 分别需要 3、2、0 箱 |
| -1、字符串 25、缺字段 | 三次都是 `INVALID_ARGS`，分别来自范围、类型和必填检查 |

把 `overlay.yml` 里的 12 改成 8，手动再跑第一条成功命令，25 件应当变成 4 箱。恢复 12 后再执行自动检查。接下来把这个工具[装进 profile，比较 Native 和 PTC](/dsh/framework/)。
