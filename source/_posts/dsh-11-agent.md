---
title: DSH 调度实测，steer 和 followup 会落在同一轮吗？
date: 2026-07-05 01:25:58
updated: 2026-12-29 19:35:19
permalink: dsh/agent/
categories: AI
tags: [DSH, Agent, AI编程]
description: 用 Ark 读取合成文件，在工具返回后同时插入两条输入。对照 Headless 输出和 Session 日志，找出 final 没显示的第一轮答案。
toc: true
---

我让 DSH 读一个验收码。在工具返回的那一刻，我改了本轮答案的格式，又排了一条新问题。最后一行只看见 `F=TEAL-5729`。第一条修改到底执行了没有？

要回答它，需要分别看三个位置。收件箱记录排队，`step/start` 确定步骤边界，`turn/end` 标出一轮结束。**只取最后一个 `final` 会漏掉本次运行中较早的回复。**

[官方 Agent 生命周期图](https://deepseek-harness.github.io/deepseek-harness/reference/agent-lifecycle) · [rc.1 对应时序图](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/agent-lifecycle.zh.md) · [核心 API](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/core) · [系列目录](/dsh/)

## 让第一步的结果决定第二步读什么

在[第 07 篇的独立 Bash](/dsh/develop/#lab)里完成构建，按[第 08 篇](/dsh/tool/#greet)准备 `../native.yml` 和 `../ark.yml`，只设置当前实验进程的 `ARK_LAB_KEY`。留在 `src`。这里使用 **0.4.0-rc.1** 内置 pi-ai 和方舟 Agent Plan 的 `deepseek-v4.1-flash`。模型接收测试上下文和文件内容，会消耗套餐额度。请只放公开源码和合成数据。

```bash
mkdir -p lab-fixtures
printf '%s\n' 'lab-fixtures/packet.txt' > lab-fixtures/route.txt
printf '%s\n' '验收码=TEAL-5729' > lab-fixtures/packet.txt
pnpm --silent dsh headless --patch ../ark.yml --patch ../native.yml \
  --permission-mode read-only --json \
  '从 lab-fixtures/route.txt 读取目标文件路径，再打开该文件取出验收码。每次读取一个文件，不搜索，不猜测，最后只输出验收码。'
```

模型能选 `read`、`glob`、`grep`。题目只给第一个文件名，第二个文件名和验收码都在文件中。我的这次运行接在[已有会话的第三轮](/dsh/session/#resume)，单独运行上面的命令会从第一轮开始。

| 步骤 | 看到的调用 | 判定依据 |
| --- | --- | --- |
| 1 | read 打开 route.txt | 对应 tool_result 含 lab-fixtures/packet.txt |
| 2 | read 打开 packet.txt | 第二次入参指向上一步给出的文件，结果含 TEAL-5729 |
| 3 | 无工具调用 | 最终文本与第二次工具返回的值相同，轮次正常结束 |

文件名可能被补成绝对路径。核对解析后指向的文件，按 `callId` 把每个调用配到自己的结果。如果模型把两个文件都搜出来，哪怕答案相同，也没有复现这次依次读取的路径。

<a id="steer"></a>
## 在同一条工具结果上排入两条消息

普通 Headless 命令只接收一个任务。为了控制输入时机，这里从[原生 CLI 所调用的 runProfile](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/bin.ts#L34-L47)启动同一套 Headless 配置。用一段进程内代码监听第一条 `tool/result`，等当前同步分发结束再向该会话的 Agent 发送消息。这个例子只启动一个 Agent，不加载自制插件，不改写模型返回。

```bash
node --import tsx/esm --input-type=module <<'JS'
import { runProfile } from './apps/cli/src/profile-boot.ts'
import { loadLayeredEnv } from '@deepseek-ai/dsh-app-boot'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

const msg = text => createUserMessage({
  content: [{ type: 'text', text }], source: { kind: 'user' }
})
const { ctx } = await runProfile({
  environment: loadLayeredEnv('dsh'), profile: 'headless',
  patchFiles: ['../ark.yml', '../native.yml'],
  args: ['--permission-mode', 'read-only', '--json',
    '请读取 lab-fixtures/packet.txt 并只回答验收码。']
})
let sent = false
ctx.on('session/event', (s, e) => {
  if (sent || e.type !== 'tool/result') return
  const agent = ctx.get('agents').get(s.id)
  if (!agent) return
  sent = true
  queueMicrotask(() => {
    agent.steer(msg('本轮改用 S= 开头，紧跟验收码。'))
    agent.followup(msg('新一轮只回答 F= 加刚才的验收码，不再读文件。'))
  })
})
JS
```

`sent` 防止后续读文件时再次排队。这里直接取 Headless 已经创建的 Agent，不接管它的生命周期。`runProfile` 位于 CLI 源码内部，换版本时先核对启动参数。若模型没调用工具，这段监听逻辑就不会触发，不能用最后一行文本来判断实验成功。

| 时间点 | Headless 看到的内容 | 同一份会话日志里的位置 |
| --- | --- | --- |
| 第 1 轮第 1 步 | read 返回验收码 | 序号 19 调用，20 返回 |
| 第 1 轮第 2 步 | `S=TEAL-5729` | 25 开始步骤，26 写入带 S= 的用户消息，30 结束该轮 |
| 第 2 轮第 1 步 | `F=TEAL-5729` | 31 开始新轮，34 写入带 F= 的消息，37 结束 |
| 进程收尾 | `final.text` 为 `F=TEAL-5729` | 两轮的边界都保留在日志里 |

这些序号只属于本次样本。对照自己的输出，按 `turn_start`、`step_start`、`text`、`turn_end` 分段，同一步的多个文本片段按顺序拼接。需要二次确认时，用[下一篇的只读检查](/dsh/session/#log)查序号。输出含模型上下文信息，保留在实验目录即可。

## 调度器如何决定下一步

[三个方法的实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/agent-loop/src/agent.ts#L168-L193)把两件事分开处理，即投到哪条队列，以及是否主动唤醒执行循环。

| 方法 | 常规目标 | 主动唤醒 | 适合的输入 |
| --- | --- | --- | --- |
| steer | next-step | 是 | 手头的任务还在进行，补充格式要求 |
| followup | next-turn | 是 | 当前任务结束后再处理的新问题 |
| inject | next-step | 否 | 留待后续步骤消费的背景信息 |

空闲时单独 `inject` 可能一直没有回答。如果当前活动已经收到中止信号，带唤醒的消息会转去下一轮。`steer` 也无法改写已经送出去的那次模型请求。这里实测的是运行中追加前两种输入，后两条边界按源码解读。

[执行循环](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/agent-loop/src/agent.ts#L319-L390)先开启轮次，再认领输入并做 `preStep` 判断。被拒绝时可直接以 `blocked` 结束，连 `step/start` 都没有。通过后才进入模型请求。工具结果进入记录，供后续步骤继续使用。同一步内还可能发生请求重试，计费时不能直接把步骤数当请求数。

走到可能结束的位置，循环会等 `agent/turn-stopping` 的串行监听器，再查一次下一步队列。外层的 [Headless 收尾逻辑](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/index.ts#L405-L425)还会等待 Agent 空闲，检查是否有子任务、状态和日志序号是否变化，最后等待会话写入才输出结果。这个例子没有启动子智能体。

如果你关心的是“下次启动还能不能接着问”，继续看[会话恢复和写入冲突](/dsh/session/)。实验结束后在这个独立 Shell 里执行 `unset ARK_LAB_KEY`。

*按[官方Agent 时序图的首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/1316022cc8eeebd348e0960f0e486fa89a44d17c)归档，2026-12-29 复核。*
