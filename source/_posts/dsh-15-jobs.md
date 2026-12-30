---
title: DSH 说任务已启动，结果在哪？实测并行子智能体和后台命令
date: 2026-08-13 00:36:22
updated: 2026-12-30 09:00:01
permalink: dsh/jobs/
categories: AI
tags: [DSH, Agent, AI编程]
description: 从两份输入追到两条独立会话，再用 job_output 和 job_kill 检查后台进程。附读对文件却交错答案的反例。
toc: true
---

一次并行读取，两份文件分别是 `OAK-409` 和 `PEAR-291`。父任务收齐了两条回复，最终答案却成了 `409 PEAR-291`。左边的字母前缀丢在了哪里？

先按[共用准备步骤](/dsh/compaction/#prepare)启动隔离实验。以下命令用 DSH 自带的工具和方舟，发往模型的都是合成内容。子智能体也会调用模型，会额外消耗额度。

[子智能体参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/subagent.zh.md) · [后台任务](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/jobs) · [工具执行](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/tools.zh.md) · [Bash](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/shell.zh.md)

## 先跑一个子任务，检查谁读了文件

```bash
dsh_case43 spawn
cat ../cases/spawn/child.txt
```

脚本只给父任务文件名。父任务发起一次 `subagent`，参数里有名字 `amber`、简短描述和独立提示。工具立刻返回 `started subagent amber`。这时没有任何文件内容，不能直接验收。

1. 父会话写入 `subagent/catalog`，其中的 `childId` 指向另一份 Session。
2. 子会话的委派深度为 1，有 `subagent/descriptor`。真正的 `read` 发生在这里，文件第一行是 `KITE-4927`。
3. 父任务先说明正在等待，收到完成通知后再次被唤醒，最终回答 `CHILD=KITE-4927`。父会话没有直接读取文件。

Headless 的 JSON 流以当前任务为主。检查完整链路时，按[会话日志读取方法](/dsh/session/#log)打开父日志，在 `subagent/catalog` 的 `data.childId` 取到子 ID，再用这个 ID 查子日志。不要把子 ID 交给 `--session-id` 直接驱动，[单次运行器会拒绝接管](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/index.ts#L191-L206)。

<a id="pair"></a>
## 两个子任务真的同时在跑吗

```bash
dsh_case43 pair
cat ../cases/pair/left.txt ../cases/pair/right.txt
```

这次使用内置 `spawn` 提供方。左、右各拿到独立的任务描述，父任务要求按指定顺序拼接两行原文。[默认组合](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/base/cordis.patch.yml#L405-L446)还提供 fork，本实验没有使用它。

| 检查点 | 实际记录 |
| --- | --- |
| 父任务发起委派 | 同一步内出现两次 subagent 调用，分别登记 left 和 right |
| 子任务是否重叠 | 以左侧第一轮开始为 0 毫秒，右侧在第 6 毫秒开始，两边第一次结束分别为 1,985 和 1,940 毫秒 |
| 谁读了哪一行 | 左侧 read 返回 OAK-409，右侧 read 返回 PEAR-291 |
| 最后一次通信 | 父任务向 left 发送消息，收到送达回执，左侧又开启一轮 |
| 实际交付 | `OAK-409 PEAR-291`，和两份文件逐字相符 |

用同一台机器的日志时间判断运行区间是否重叠，不要比较不同 Session 的序号。这里能确认两条子会话同时活跃，不能推断模型服务端把两次推理安排到了哪个设备上。

**前缀丢失的反例**　最初我只开放 `read, subagent`，要求子任务“只答编号”。第一次正确，第二次左侧工具仍读到完整的 `OAK-409`，子任务只答了 `409`。两边还试图直接发送消息，结果都是 `unknown tool "send_message"`。即使直接发送失败，完成通知仍把最后的回答带回了父任务。

复测时我同时调整两处。要求逐字保留字母、连字符和数字，并在允许列表加入内置 `send_message`。两个编号都正确。这次同时改了两个条件，因此不能据此断言加一个工具就能解决内容损失。程序对接时，必须独立检查字段格式和原始结果。

[委派工具的返回约定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/subagent/tool-subagent/src/index.ts#L213-L227) · [父任务的收尾等待](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/index.ts#L409-L421)

<a id="background"></a>
## 后台命令需要另一种验收方式

子智能体有自己的会话。后台 Bash 返回的是 `job_id`，需要交给任务工具。下面只让模型在合成目录里运行一次短命令，用只读权限，允许的工具是 `bash`、`job_list` 和 `job_output`。不要把这个实验放到日常代码库里执行。

```bash
dsh_case43 job
cat ../cases/job/job.txt
```

实测模型为 Bash 传入 `run_in_background: true` 和 `sleep 2 && cat job.txt`，拿到任务 ID 后把同一个 ID 传给 `job_output`，并设置 `wait: true`。工具返回 `SKY-9348`、状态 `completed`、退出码 0。会话先写 `job/registered`，再写同一个任务的 `job/settled`。

任务仍在运行时，优先做其他独立的事。确实需要输出才能继续时才等待。流式任务的后续读取可能只提供新增内容，应当保留前一次结果。[工具实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/jobs/tool-jobs/src/index.ts#L422-L449)

## 取消请求发出后，再确认终态

```bash
dsh_case43 cancel
```

另起一个只运行 `sleep 45` 的任务。模型取得 ID 后调用 `job_kill`，工具回复已经请求取消。接下来 `job_list` 返回 `killed`，持久化事件 `job/settled` 也记录为 `killed`。到这里才能确认终态。读到请求回执就结束，可能漏掉进程仍在收尾或已经自行退出的情况。

这两种任务都在同一个 Headless 进程内完成验收。进程退出后重新打开会话，并不能据此保证后台进程还在运行。另看[定时任务到期后如何验收](/dsh/schedule/)，定时任务的重启恢复见[专项测试表](/dsh/reference/)。


*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/a2d0f7f41121ee81911dd1badbf248edd3f2ab70)归档，2026-12-29 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
