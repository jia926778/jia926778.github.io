---
title: DSH 记住的是指令还是目标？撤销口令，再把暂停的任务接回来
date: 2026-07-28 18:06:07
updated: 2026-12-30 09:00:01
permalink: dsh/goal/
categories: AI
tags: [DSH, Agent]
description: 用两个会话检查系统消息的作用域和撤销，用一次真实的目标续行区分会话恢复、激活状态和工具提交。
toc: true
---

“接着做”至少有两种意思。一种是沿用刚才的规则，另一种是继续尚未完成的任务。我做了两个对照。第一个只改变系统指令，第二个把 Agent 关闭，再从持久化会话接回目标。两次都用原生 Headless 和 Ark。

[贡献系统消息](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/contributing-system-messages.zh.md) · [系统提示词](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/system-prompt.zh.md) · [目标类型](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/goal.zh.md) · [目标命令](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/command-goal/README.zh.md)

<a id="prompt"></a>
## 同一句提问，四次回答

完成[共用准备](/dsh/lsp/#lab)，执行 `dsh_case23 prompt`。每轮用户输入都是“本轮口令是什么？未指定只答无。不要调用工具。”脚本只在 Agent A 所属的 Context 注册指令。这里的口令是随机生成的测试字符串，没有认证用途。

```js
const off = a.ctx.get('systemPrompt').section({
  name: 'lab:code',
  order: 100,
  text: () => '实验中被问到本轮口令时只输出 ' + token,
  interpolate: false,
  retirement: '实验口令已经撤销。现在问本轮口令只答无。'
})
```

| 操作 | 我这次拿到的结果 | 核对点 |
| --- | --- | --- |
| A 第一次问 | `c1c6d915` | 和运行时生成的第一串相同 |
| 更新变量，A 再问 | `1ea9fb48` | 只改同步回调读到的值，不重新注册 |
| 让另一位 Agent B 在新会话里问 | 无 | 此时 A 的注册仍有效，B 没有拿到它 |
| 执行 `await off()`，回到 A 再问 | 无 | 新步骤收到撤销通知。旧消息仍留在 A 的历史里 |

四轮都没有工具调用。观察输出里的 `system/message` 和同一会话中的回答。事件序号属于各自会话，别把 B 的序号接在 A 后面。注册时还没有向模型发送请求，[提示词服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/system-prompt/src/index.ts)准备内容，后续被接受的步骤才会把变化写进消息。撤销时我明确提供了 `retirement`，这次结果不能用来判断省略撤销文案后模型会怎样回答。敏感信息不应进入这类指令。

<a id="goal"></a>
## 暂停后改目标，重开会话再恢复

执行 `dsh_case23 goal`。脚本在工作区写入一个随机代号，提示里没有答案。用 `goal.config.defaultMaxGoalRounds` 把上限设为 2，防止一个练习长时间续行。轮数限制和一次模型调用里的工具数分开计数。

| 命令或动作 | phase | activation | revision | 已开始的目标轮次 |
| --- | --- | --- | --- | --- |
| `/goal 核验工作区的代号` | active | armed | 1 | 0 |
| `/goal pause` | paused | disarmed | 2 | 0 |
| `/goal edit 只读 code.txt 一次并复述其中代号，再用 update_goal 标记 complete。` | paused | disarmed | 3 | 0 |
| 刷盘、释放句柄、按原 ID 重开 | paused | disarmed | 3 | 0 |
| `/goal resume` | active | armed | 4 | 0 |
| 模型读文件并提交完成 | complete | disarmed | 5 | 1 |
| `/goal clear` 后查询 | 无当前目标 | — | — | — |

这里的顺序是脚本连续发命令时的实测。人在交互框里逐条输入，第一轮可能早已启动。不要把“暂停前一定是零轮”写成通用假设。`/goal edit` 在暂停期间只改内容，执行前可以再用 `/goal` 查目标。

## 两个 resume 分别做什么

第一次试验，我把旧 ID 再传给 `create`，得到了 `SessionAlreadyExistsError`。新建接口要创建一条新记录。要接回已保存的会话，先释放写入者，再走[原生恢复分支](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/agent-loop/src/index.ts#L416-L453)。下面是脚本中有关所有权的调用顺序，`options` 包含同一套 Ark 模型选择和初始化函数。

```js
const resumeSessionId = a.session.id
await ctx.get('sessions').flush(a.session)
await handle.dispose()
const reopened = await ctx.get('agents').resume({ ...options, resumeSessionId })
const view = ctx.get('goals').get(reopened.agent)
```

此时拿到了原来的目标，`view.phase` 仍是 `paused`。接着执行 `/goal resume`，才允许驱动器继续。这里重新创建了 Agent，Node 进程一直在运行。[跨进程会话实验](/dsh/session/#resume)单独验证了换进程的情形。

最后查三份证据。`read` 返回 `code.txt` 中的随机代号，`update_goal` 用当前 `goal_id` 和 `revision: 4` 提交 `action: "complete"`，随后服务读到第 5 版，回答也包含同一代号。工具顺序可以变，判定依据是文件、提交和最终状态一致。只看到助手说“已完成”时，先查[工具返回](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/tool-goal/README.zh.md)和[目标服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/goal/src/index.ts)。定点触发另见[一次性定时任务](/dsh/schedule/)。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/ba3125234a4e968d19220eeac10642c41524fc19)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
