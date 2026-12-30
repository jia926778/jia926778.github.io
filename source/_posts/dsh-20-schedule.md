---
title: DSH 定时任务显示已结束，怎么证明模型真的做了？
date: 2026-08-09 22:54:28
updated: 2026-12-30 09:00:01
permalink: dsh/schedule/
categories: AI
tags: [DSH, Agent]
description: 创建一次性任务，故意用旧版本恢复，再核对投递历史、会话里的工具返回和清理结果。
toc: true
---

自动化任务列表里的 `ended` 只能回答日程是否结束。要确认助手真的检查过文件，得找到投递对应的会话，拿工具返回和文件里的值比一次。我在临时目录生成 `code.txt`，只把文件名写进指令。最后 Ark 返回了文件里那串随机代号。

[官方定时任务参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/schedule.zh.md) · [服务和投递约定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/schedule/README.zh.md) · [请求类型](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/schedule/src/types.ts) · [面向模型的工具](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/tool-schedule/README.zh.md)

## 只创建一次，指定接收会话

按[第 18 篇](/dsh/lsp/#lab)准备源码和临时密钥，执行 `dsh_case23 schedule`。脚本启动只监听 `127.0.0.1` 的 Web profile，端口由系统分配，无需打开页面。这个组合包含 `schedule` 服务。在同一份源码的干净 Headless 配置里，我没找到对应条目。

脚本从 Host 直接创建任务，以免把自然语言时间解析也混进这个实验。接收方使用标准预设、只读权限和 Ark，开放 `read`。没有给模型开放计划管理工具。下面是核心请求，`a` 是已经建立的接收 Agent。

```js
const service = ctx.get('schedule')
const time = new Date(Date.now() + 18000).toISOString()
  .replace(/[-:]/g, '').replace(/\.\d+Z/, 'Z')
const timing = {
  kind: 'rrule',
  rrule: 'DTSTART:' + time + '\nRRULE:FREQ=DAILY;COUNT=1'
}
const created = await service.create({
  title: '一次核对',
  prompt: '仅用 read 工具读取当前目录的 code.txt，只回复其中代号。',
  timing,
  target: { kind: 'session', sessionId: a.session.id }
}, a.session.id)
```

`DTSTART` 取约 18 秒后的 UTC 整秒。`COUNT=1` 限制总次数，别遗漏。`target.sessionId` 选投递目的地，`create` 的第二个参数记录操作来源，这两个 ID 在本例中恰好相同。省略目标时服务默认采用 `new_once`。要复查原对话，显式指定已有会话更直观。

## 先试一次过期写入

拿到 `created.id` 后，用创建时的 `updatedAt` 暂停任务，再用相同时间戳恢复。第二次操作得到 `schedule_conflict`。这一步模拟两个编辑者先后保存，能证明旧页面不能直接覆盖刚改过的状态。

```js
const id = created.id
const edit = (active, expectedUpdatedAt) => service.edit({
  id, action: 'update', patch: { active }, expectedUpdatedAt
})
await new Promise(resolve => setTimeout(resolve, 30))
await edit(false, created.updatedAt)
const stale = await edit(true, created.updatedAt)
const current = await service.view({ id })
```

这里在创建后等了 30 毫秒，避免两次写入落在同一毫秒。确认读回的是自己的暂停操作，才用 `current.updatedAt` 恢复。多人编辑时应先比较标题、规则和指令，不能遇到冲突就无条件重试。这个时间窗口很短，建议直接运行脚本，手工逐行输入可能错过唯一一次触发。

## 从投递记录找到结果

| 在哪里查 | 这次看到什么 |
| --- | --- |
| `service.view({id})` | 暂停为 `paused`，恢复后 `active`，触发后 `ended` |
| `service.history({id,limit:5})` | 只有一条记录，`targetSessionId` 和接收方一致。计划时间为 `00:58:04.000Z`，实际投递为 `00:58:04.019Z` |
| 接收会话的 `tool/call` 和 `tool/result` | Ark 调用 `read` 读取刚写入的 `code.txt`，返回 `PLUM-0d1371` |
| 助手回答 | `PLUM-0d1371`，和文件完全一致 |

这里的 19 毫秒只表示一次本机投递的时间差，推理发生在后面。如果历史为空，检查服务进程是否还活着、规则是否过期、任务是否暂停。如果历史有记录，先用 `targetSessionId` 和 `messageId` 查接收会话，再排查模型、工具权限或文件路径。[投递运行时源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/schedule/src/runtime.ts)

脚本在 `finally` 中执行 `service.edit({id,action:'delete'})`，再查同一 ID 得到 `schedule_not_found`，活动列表总数为 0。删除也会移除保存的投递记录，要先完成核对。这个实验没有跨关机等待，也没让模型自己编排周期任务。要区分后台进程、目标续行和日程触发，可以对照[后台命令](/dsh/jobs/)与[长期目标](/dsh/goal/#goal)。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/89eba1539bb7e7d492fca8ebdb4aa02757a55a35)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
