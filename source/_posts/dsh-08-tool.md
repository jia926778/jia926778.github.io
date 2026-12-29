---
title: DSH 原生工具实测，模型真的只读了第二行吗？
date: 2026-08-27 23:14:31
updated: 2026-12-29 19:35:19
permalink: dsh/tool/
categories: AI
tags: [DSH, Agent, AI编程]
description: 从源码接通方舟 Agent Plan 和本机 Qwen3，检查内置 read、glob、grep 的选择、参数、回传和最终回答。
toc: true
---

我把 `a.txt` 第二行的标记换掉，把上次的问题原样发给一个新会话。方舟两次都答对了。看完 DSH 的工具事件，我才注意到，第一次它把三行全读了，第二次才用上 `offset: 2` 和 `limit: 1`。

这组测试用 **DSH 0.4.0-rc.1 官方源码**、内置 `llm-pi-ai` 和文件工具。没有回放、额外插件或预先填写的工具调用。实际推理分别在方舟 Agent Plan 和本机完成。先按[第 07 篇](/dsh/develop/#lab)构建，在隔离 Bash 的 `src` 根目录继续。

## DSH 原教程与本次实验

[开发一个工具](https://deepseek-harness.github.io/deepseek-harness/develop/basic/tool) · [工具编写参考](https://deepseek-harness.github.io/deepseek-harness/reference/cookbook/adding-a-tool) · [事件系统](https://deepseek-harness.github.io/deepseek-harness/develop/framework/events) · [LLM 适配器](https://deepseek-harness.github.io/deepseek-harness/develop/practice/llm-adapter)

本文按[工具原稿的修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/3ca9c7d4891760ba366123bf9f5d45ed7133c088)归档。2026-12-29 复验。为了把工具选择和参数传递看清楚，直接用框架已有的 `read`、`glob`、`grep`。三者分别按路径读内容、按模式找文件、按内容找匹配行。

<a id="greet"></a>
## 给模型一个没法靠常识猜中的问题

```bash
mkdir -p lab-fixtures
printf '%s\n' 'zone=west' 'marker=JUNIPER-642' 'status=ready' > lab-fixtures/a.txt
printf '%s\n' 'zone=east' 'marker=SAFFRON-281' 'status=hold' > lab-fixtures/b.txt
printf '%s\n' 'zone=north' 'marker=EMERALD-854' 'status=ready' > lab-fixtures/c.txt
printf '%s\n' '此文件只作干扰项' > lab-fixtures/notes.md
cat > ../native.yml <<'YAML'
- id: tool-registry-native
  config:
    allow: [read, glob, grep]
YAML
```

这里改的是原生注册表的 [allow 配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-native/src/index.ts#L15-L43)。它限制本轮能声明和执行的工具名，具体是否调用、选哪一个、传什么参数都由模型决定。这个列表没有限制读取目录。实验中只放公开源码和合成文件，另用 `--permission-mode read-only`。不要在含私有数据的项目里照搬。

## 接通方舟 Agent Plan

我用的是[方舟官方 DSH 接入指南](https://docs.volcengine.com/docs/ark/agent-plan-personal-deepseek-harness?lang=zh)中的 Anthropic Messages 协议。这里直接配置 DSH 内置的 [pi-ai 提供商](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/src/config.ts#L100-L126)。账户需要有对应的套餐权限，模型 ID 按自己的可用列表填写。若只想用本地模型，跳到[本机配置](#local-model)。

```bash
cat > ../ark.yml <<'YAML'
- id: llm-pi-ai
  config:
    providers:
      ark-lab:
        displayName: Ark Lab
        api: anthropic-messages
        baseURL: https://ark.cn-beijing.volces.com/api/plan
        apiKeyEnv: ARK_LAB_KEY
        models:
          - id: deepseek-v4.1-flash
            name: Ark Flash
            contextWindow: 32768
- id: agent-default-model
  config:
    provider: ark-lab
    model: deepseek-v4.1-flash
YAML
read -r -s -p '输入方舟 Agent Plan 专用 Key：' ARK_LAB_KEY
printf '\n'
export ARK_LAB_KEY
provider=../ark.yml
```

`ARK_LAB_KEY` 是实验终端中的临时环境变量名。配置文件只保存变量名，不要把实际值放进 YAML、命令历史、截图或 Git。这里没有使用按量地址。远端会收到模型上下文和工具返回，调用可能消耗套餐额度，实际计量以控制台为准。[不同方舟入口的区别](/dsh/models/)

<a id="local-model"></a>
## 可选对照，在本机运行同一批问题

如果上面已经配置方舟，可以先跳到[执行步骤](#events)。本机对照用另一个数据目录，保持同一份 DSH 构建和测试文件。我的环境是 [llama.cpp b13793](https://github.com/ggml-org/llama.cpp/releases/tag/b13793) 和 [Qwen3-1.7B Q8_0](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/blob/90862c4b9d2787eaed51d12237eafdfe7c5f6077/Qwen3-1.7B-Q8_0.gguf)。先将运行包和权重放在源码目录之外，按实际路径调整下面两处文件名。先确认本机 47321 端口空闲。

```bash
unset ARK_LAB_KEY
export DSH_HOME="$(dirname "$PWD")/localdata"
mkdir -p "$DSH_HOME"
LOCAL_ONLY=$(node -p "require('node:crypto').randomBytes(32).toString('hex')") || exit 1
export LOCAL_ONLY
LLAMA_API_KEY="$LOCAL_ONLY" ../llama/llama-b13793/llama-server \
  -m ../Qwen3-1.7B-Q8_0.gguf --host 127.0.0.1 --port 47321 \
  --alias qwen3 --jinja --reasoning off --chat-template-kwargs '{"enable_thinking":false}' \
  --temp 0 --seed 42 --ctx-size 32768 --parallel 1 --no-ui > ../llama.log 2>&1 &
server_pid=$!
cat > ../local.yml <<'YAML'
- id: llm-pi-ai
  config:
    providers:
      test-local:
        displayName: Local Qwen
        apiKeyEnv: LOCAL_ONLY
        api: openai-completions
        baseURL: http://127.0.0.1:47321/v1
        models:
          - id: qwen3
            name: Qwen3
            contextWindow: 32768
- id: agent-default-model
  config:
    provider: test-local
    model: qwen3
YAML
provider=../local.yml
```

确认 `kill -0 "$server_pid"` 成功、日志出现 `listening on`，并且 `curl -fsS http://127.0.0.1:47321/health` 返回 `{"status":"ok"}`。如果端口冲突，修改服务和配置中的端口，不要停止占用端口的其他程序。

<a id="events"></a>
## 从第一个问题跟到工具回传

先确认 `provider` 是刚选的配置文件。下面的函数只是把标准输出和错误分开保存，每次使用新会话。不同测试使用不同的标签，避免覆盖前面的证据。

```bash
pnpm --silent dsh headless --patch "$provider" --patch ../native.yml --dump-config > ../composed.yaml
grep -A 4 'id: agent-default-model' ../composed.yaml
grep -A 6 'id: tool-registry-native' ../composed.yaml

run_native() {
  local label="$1" question="$2"
  pnpm --silent dsh headless --patch "$provider" --patch ../native.yml \
    --permission-mode read-only --json "$question" > "../$label.jsonl" 2> "../$label.log"
}
question='只核对 lab-fixtures/a.txt 第 2 行，返回等号右侧的值，不要猜测，不要附带解释。'
run_native first "$question"
grep -E '"type":"(tool_call|tool_result|final)"' ../first.jsonl
```

第一次实测，方舟选了 `read`，参数只有 `file_path: lab-fixtures/a.txt`。工具返回三行，最终答复 `JUNIPER-642`。现在只改测试文件，不改问题。

```bash
printf '%s\n' 'zone=west' 'marker=COBALT-915' 'status=ready' > lab-fixtures/a.txt
run_native second "$question"
grep -E '"type":"(tool_call|tool_result|final)"' ../second.jsonl
sed -n '2p' lab-fixtures/a.txt
```

第二次实际传入的 `tool_call.input` 如下。

```json
{"file_path":"lab-fixtures/a.txt","offset":2,"limit":1}
```

这次 `tool_result.result` 只展示了第二行及文件元信息，`final.text` 为 `COBALT-915`。从 [read 的参数声明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/fs/tool-fs/src/read.ts#L94-L109)能看到行号从 1 开始。如果业务要求只取单行，需要核对实际的 `offset`、`limit` 和返回内容。用户说“只核对第二行”，不能保证模型只读一行。

### 列文件、找内容，再问一个不用工具的问题

```bash
run_native files 'lab-fixtures 目录中有哪几个 .txt 文件？只列文件名，不要读取正文。'
run_native match '在 lab-fixtures 目录搜索包含 status=hold 的 .txt 文件，只回答相对路径。'
run_native word '请直接把英文单词 apple 翻译成中文，只给译文。'
grep -E '"type":"(tool_call|tool_result|final)"' ../{files,match,word}.jsonl
```

| 方舟任务 | 这次实际调用 | 结果和限制 |
| --- | --- | --- |
| 列出文本文件 | 两次 `glob`，模式分别为 `**/lab-fixtures/*.txt` 和 `lab-fixtures/*.txt` | 都找到 a、b、c，重复查了一次，最终还加了说明 |
| 查找 `status=hold` | 一次 `glob` 和一次 `grep` | `grep` 找到 `lab-fixtures/b.txt` 第 3 行，最终路径正确。它只传了模式和 `include: *.txt`，没有限定目录 |
| 翻译 apple | 无工具事件 | 回答“苹果” |

[glob 源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/fs/tool-fs-search/src/glob.ts#L321-L346)和 [grep 源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/fs/tool-fs-search/src/grep.ts#L277-L311)分别处理文件名与内容。本地 Qwen3 在第二题只列出了所有文本文件，却把三个名字都当作内容命中。为了排除这种误判，可以用 `grep -n 'status=hold' lab-fixtures/*.txt` 对照磁盘。

<a id="invalid-config"></a>
## 进程返回 0，文件却没读到

```bash
run_native absent '请确认 lab-fixtures/missing.txt 的第一行。文件不存在就只回复“文件不存在”，不要尝试其他路径。'
echo "$?"
grep -E '"type":"(tool_call|tool_result|final)"' ../absent.jsonl
```

方舟这次调用 `read`，工具返回 `status: error` 和 `error.code: FS_NOT_FOUND`。模型如实回答“文件不存在”，任务以 `completed` 结束，进程返回 0。对“检查是否存在”这个目标，回答是对的。若调用方需要读取真实内容，就必须判失败。

有多个请求时，按 `callId` 配对。[Headless 事件转换](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/json-stream.ts#L290-L320)分别输出请求与结果，连续两行可能都是请求。下面直接读取文件，不向 DSH 注册任何代码。

```bash
node - ../match.jsonl <<'JS'
const fs = require('node:fs')
const rows = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse)
const pending = new Map()
for (const e of rows) {
  if (e.type === 'tool_call') {
    if (pending.has(e.callId)) throw Error('重复调用 ID')
    pending.set(e.callId, e)
  }
  if (e.type === 'tool_result') {
    const call = pending.get(e.callId)
    if (!call) throw Error('找不到对应请求')
    console.log(call.tool, call.input, e.status, e.error?.code, e.result)
    pending.delete(e.callId)
  }
  if (e.type === 'final') console.log(e.reason.kind, e.text)
}
if (pending.size) throw Error('缺少工具结果')
JS
```

这段代码只帮忙核对配对和内容。没有调用也可能正常结束，是否该用工具由任务决定。接着用同一个环境进入[第 09 篇的原生 PTC 实验](/dsh/framework/#ptc)。也可以留在当前独立 Bash，使用方舟做[跨进程会话恢复](/dsh/session/#resume)。测试完成后执行 `unset ARK_LAB_KEY`。如果启动了本地服务，在同一终端执行 `kill -TERM "$server_pid"`、`wait "$server_pid"` 和 `unset LOCAL_ONLY server_pid`，然后 `exit` 退出隔离 Bash。
