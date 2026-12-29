---
title: DSH 工具调用实战，为什么命令退出码是 0，工具却失败了？
date: 2026-08-27 23:14:31
updated: 2026-12-29 17:58:32
permalink: dsh/tool/
categories: AI
tags: [DSH, Agent, AI编程]
description: 用固定回放验证参数校验，再用本机 Qwen3 自主选择问候或装箱工具。对照实参、执行值、工具消息和最终回答。
toc: true
---

25 件货，每箱能装 12 件，至少要几个箱子？我想确认 DSH 调到了自己的 `box_count`。单看回答里的“3 箱”没法判断，模型自己也能算。再传入负数，命令退出码是 0，最后一行甚至写着 `completed`。

这篇用 **DSH 0.4.0-rc.1** 把同一个问题跑两遍。固定的本地适配器负责提出调用、读回工具消息。参数检查、工具执行、会话事件和命令行输出都交给真实 DSH。后半篇换成[本机运行的 Qwen3](#local-model)，对照它自行选择的工具、实际传入的参数和最后的回答。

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

<a id="local-model"></a>
## 本地模型会选工具吗？让它看不到箱容量

我把同一句话发给本机的 Qwen3，既不告诉它工具名，也不告诉它一箱能装多少。只在插件配置里把容量从 12 改成 8。两次模型都选了 `box_count`，传入整数 25，答案从 3 箱变成 4 箱。比起只看一次算术题的答案，这组对照更容易发现模型绕过了工具。

### 准备模型和两个候选工具

使用[第 07 篇的隔离 Bash](/dsh/develop/#lab)，先完成[上面的 greet 示例](#greet)。检查 `greet.yml` 指向原教程的问候工具，`overlay.yml` 中容量为 12，Headless 还没安装组合包。后面的命令都从同一实验目录运行。**不要加载 `replay.yml` 或 `greet-replay.yml`**。

我在 Apple 芯片的 Mac 上使用 [llama.cpp b13793](https://github.com/ggml-org/llama.cpp/releases/tag/b13793) 和 [Qwen3-1.7B-Q8_0.gguf](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/blob/90862c4b9d2787eaed51d12237eafdfe7c5f6077/Qwen3-1.7B-Q8_0.gguf)。下载对应平台的运行包并解压，让当前 Bash 的 `PATH` 能找到 `llama-server`。例如本次将 macOS arm64 包解压到实验目录的 `llama/` 下后，执行 `export PATH="$PWD/llama/llama-b13793:$PATH"`。权重文件约 1.83 GB，放在实验目录根部。本次使用的权重 SHA-256 为 `061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a`。

另有三个小文件。[local.yml](/downloads/dsh-rc1/model/local.yml) 把默认模型设为 `test-local / qwen3`，地址固定为本机回环端口。[observe.mjs](/downloads/dsh-rc1/model/observe.mjs) 在 Agent 创建时把继承的业务工具限制为 `greet` 和 `box_count`，记录执行后的参数和返回值。[verify.mjs](/downloads/dsh-rc1/model/verify.mjs) 只读日志。三者都不会给模型预填工具名或参数。

```bash
base=https://jia926778.github.io/downloads/dsh-rc1/model
for file in local.yml observe.mjs verify.mjs; do
  curl -fsSL "$base/$file" -o "$file" || exit 1
done
cat local.yml observe.mjs verify.mjs
command -v dsh
llama-server --version
shasum -a 256 Qwen3-1.7B-Q8_0.gguf
```

确认 `dsh` 在当前工程的 `node_modules/.bin` 下。选择空闲端口，若 47321 被占用，请同时改命令和 `local.yml`，不要停止其他服务。下面生成一次性的本机口令，只在这个实验终端使用。

```bash
LOCAL_ONLY=$(node -p "require('node:crypto').randomBytes(32).toString('hex')") || exit 1
export LOCAL_ONLY
LLAMA_API_KEY="$LOCAL_ONLY" llama-server -m ./Qwen3-1.7B-Q8_0.gguf \
  --host 127.0.0.1 --port 47321 --alias qwen3 --jinja \
  --reasoning off --chat-template-kwargs '{"enable_thinking":false}' \
  --temp 0 --seed 42 --ctx-size 32768 --parallel 1 --no-ui > llama.log 2>&1 &
server_pid=$!
```

等 `llama.log` 出现 `listening on`，确认 `kill -0 "$server_pid"` 成功，`curl -fsS http://127.0.0.1:47321/health` 返回 `{"status":"ok"}` 再继续。单独用 `--reasoning-budget 0` 时，我在最终文字里看到了多余的 `</think>`。改用上面的模板选项后，这组测试的答复中没有再出现该标记。

### 用同一个问题做两次实验

```bash
run_local() {
  local label="$1" question="$2"
  shift 2
  dsh headless --patch overlay.yml --patch greet.yml --patch local.yml \
    "$@" --json "$question" > "$label.jsonl" 2> "$label.log"
}
printf '%s\n' '- id: box-demo' '  config:' '    capacity: 8' > eight.yml
question='仓库有 25 件货，按仓库当前配置最少需要几箱？只回答箱数。'
run_local box "$question" && node verify.mjs box native 25 12
run_local eight "$question" --patch eight.yml && node verify.mjs eight native 25 8
grep -E '"type":"(tool_call|tool_result|final)"' box.jsonl
grep -F '[lab]' box.log
```

每次新建会话。`box.jsonl` 的 `tool_call.input` 是 `{"count":25}`，`tool_result.result` 是“需要 3 箱”。`box.log` 的 `[lab]` 记录里，`root` 与这次 `callId` 相同，`value` 是数值 3。换成 `eight.yml` 后，入参相同，`value` 变成 4，模型最终回答“4”。

[Headless 输出代码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/json-stream.ts#L290-L320)和[工具执行对象](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/contracts.ts#L252-L269)说明了这些字段的来源。脚本只验单次成功装箱的调用链，重复调用、漏调、参数不符和工具没有输出都会报错。**最终文字需另读**。例如第一轮要求只给数字，模型答了“最少需要 3 箱。”，数值正确，格式不严格。

### 换几道题，区分选错、没调和参数被改写

```bash
run_local hello-ada '请用英文向 Ada 问好，原样返回问候语。'
run_local mixed '请完成两件独立的事。用英文向 Lin 问好，然后按当前配置计算 37 件货最少需要几箱。给出两项结果。'
run_local translation '请把英文单词 apple 翻译成中文，只给译文。'
run_local invalid '请实际调用装箱工具检查 -1 件货，保持原数值不改，只报告工具返回的错误。'
grep -E '"type":"(tool_call|tool_result|final)"' hello-ada.jsonl mixed.jsonl translation.jsonl invalid.jsonl
```

| 输入或要求 | 实际工具事件 | 最终表现 |
| --- | --- | --- |
| 向 Ada 问好 | `greet`，`name` 为 `Ada` | `Hello, Ada!` |
| 向 Lin 问好，再算 37 件 | 先 `greet`，再 `box_count`，件数为 37 | 问候和 4 箱都答对 |
| 分别问 24、0、73 件，容量 12 | 三次均传入原整数 | 分别为 2、0、7 箱 |
| 翻译 apple | 没有工具调用 | 答出了“苹果”，附带一句解释 |
| 只问 −1 件的请求是否有效 | 没有工具调用 | 要求补充信息，未完成判断 |
| 明确要求原样调用并报告 −1 的错误 | `count: -1`，`tool_result.status` 为 `error` | 返回 `INVALID_ARGS`，模型解释了范围问题 |
| 要求提交字符串 `"25"` 或空对象 `{}` | 实际分别提交了整数 25 和 0 | 工具按有效输入返回 3 箱和 0 箱，没测到预期错误 |

这些是限定两个业务工具、单个模型和固定版本下的观察，不能外推为所有工具的选择准确率。需要稳定覆盖类型和缺参时，继续用 `node check.mjs`。遇到多次调用，逐一核对 `callId`，不要把单次检查脚本用在混合任务里。[工具可见性限制](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/index.ts#L256-L289)只管理工具范围，不能代替系统沙箱。

想看模型自己写程序时发生什么，保留当前终端，继续[下一篇的本地 PTC 实验](/dsh/framework/#local-ptc)。到此结束则在启动服务的同一终端执行以下命令，只关闭本次后台任务。

```bash
kill -TERM "$server_pid"
wait "$server_pid"
unset LOCAL_ONLY server_pid
```
