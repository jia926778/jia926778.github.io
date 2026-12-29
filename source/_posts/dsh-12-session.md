---
title: 关掉 DSH 还能接着问吗？从 session-id 到单写者冲突
date: 2026-07-28 18:06:07
updated: 2026-12-29 19:35:19
permalink: dsh/session/
categories: AI
tags: [DSH, Agent, CLI]
description: 用相同问题对比续接和新会话，复查 Ark 工具调用在磁盘上的次序，重现错误 ID、目录不匹配和两个进程争用会话。
toc: true
---

先让模型记住一个临时代号，等命令退出，再问一次。只做这两步还不够。我又在相同目录新开会话，原样问了第二个问题。续接得到 `LARK-827`，新会话得到“未知”。两边都没有读文件，区别只有是否传入会话 ID。

这里用 **DSH 0.4.0-rc.1** 的 Headless、内置只读工具和 Ark 上的 `deepseek-v4.1-flash`。每条命令启动一个新进程。能续接说明这次运行根据保存的会话恢复了历史，不能据此断言模型有跨会话的长期记忆。

[官方会话文档](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/session) · [查询](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/session-query) · [投影](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/session-projection) · [持久化](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/persistence) · [系列目录](/dsh/)

<a id="resume"></a>
## 用同一句话做对照

按[第 07 篇](/dsh/develop/#lab)新建独立环境并构建源码，按[第 08 篇](/dsh/tool/#greet)准备 `../ark.yml`、`../native.yml` 和临时变量 `ARK_LAB_KEY`。全程留在同一个实验 Bash 的 `src` 目录。下面只使用合成样本，模型调用会消耗套餐额度。不要把自己的对话日志提交到 Git。

```bash
ask() {
  pnpm --silent dsh headless --patch ../ark.yml --patch ../native.yml \
    --permission-mode read-only --json "$@"
}
ask '请记住本会话的交接代号 LARK-827。只回答已记住，不调用工具，不写文件。' > ../seed.ndjson || exit 1
sid=$(node -e '
  const lines = require("node:fs").readFileSync("../seed.ndjson", "utf8")
  const end = lines.trim().split("\n").map(JSON.parse).find(e => e.type === "final")
  if (!end?.sessionId || end.reason.kind !== "completed") process.exit(1)
  console.log(end.sessionId)
') || exit 1
q='上一轮约定的交接代号是什么？只答代号。没有相关记录只答未知。不要读文件或调用工具。'
ask --session-id "$sid" "$q" || exit 1
ask "$q" || exit 1
```

第一条命令把换行分隔的 JSON 保存到上一级目录。只提取正常结束的 `final.sessionId`。`sid` 是原会话的标识，另开会话后仍保留原值。核对后两次输出里的 `sessionId`、`turn_start`、`final.text` 以及有没有 `tool_call`。如果续接和新会话都答出代号，先查问题、环境和工具返回里是否直接出现了答案。

## 再让会话记住一次工具执行

```bash
mkdir -p lab-fixtures
printf '%s\n' 'lab-fixtures/packet.txt' > lab-fixtures/route.txt
printf '%s\n' '验收码=TEAL-5729' > lab-fixtures/packet.txt
ask --session-id "$sid" '从 lab-fixtures/route.txt 读取目标文件路径，再打开该文件取出验收码。每次读取一个文件，不搜索，不猜测，最后只输出验收码。' || exit 1
ask --session-id "$sid" '请直接回答本会话最初约定的交接代号和随后从文件拿到的验收码，以空格分隔，不要调用工具。' || exit 1
```

| 进程 | 会话与轮次 | 本次实测 |
| --- | --- | --- |
| 1 | A 的第 1 轮 | 已记住 |
| 2 | A 的第 2 轮 | LARK-827 |
| 3 | B 的第 1 轮 | 未知 |
| 4 | A 的第 3 轮 | 两次 read，三步后回答 TEAL-5729 |
| 5 | A 的第 4 轮 | LARK-827 TEAL-5729，未再调用工具 |

这次续接同时找回了用户给出的代号和上一次查文件后的答案。验收码既出现在工具结果里，又出现在助手回复中，凭最后一轮回答无法区分模型使用了哪一条记录。想确认文件有没有真的被读取，看[两次调用的参数和返回值](/dsh/agent/)。

<a id="log"></a>
## 在磁盘上找到那两次调用

[内存中的 Session](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session.zh.md)保存按序追加的事件。通用的 `ctx.storage` 处理日志之外的数据。查询服务负责查找记录，投影可以把这些事件整理成标题、当前轮次等视图。[持久化后端](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/persistence.zh.md)通过句柄处理读、追加、刷新和关闭。看到缓存里的标题，只能证明存在这份视图。

这个实验目录用 JSONL 后端，文件名为 `session.v4.jsonl.zstd`。下面只适合这次简短、已关闭的本地样本，使用构建 DSH 时的 Node.js 读取，只打印顺序和边界。换成其他存储实现、版本或长会话，优先使用框架的查询接口，不要套用文件名或整份解压。

```bash
node - "$sid" <<'JS'
const fs = require('node:fs')
const z = require('node:zlib')
const id = process.argv[2]
if (!/^session-[a-f0-9-]+$/.test(id)) throw Error('无效 ID')
const paths = fs.globSync('sessions/*/' + id + '/session.v4.jsonl.zstd',
  { cwd: process.env.DSH_HOME })
if (paths.length !== 1) throw Error('应当只有一份本地实验日志')
const file = require('node:path').join(process.env.DSH_HOME, paths[0])
const [header, ...events] = z.zstdDecompressSync(fs.readFileSync(file))
  .toString().trim().split('\n').map(JSON.parse)
if (header.id !== id) throw Error('会话不匹配')
for (const e of events) {
  if (/^(turn|step|tool)\//.test(e.type))
    console.log(e.seq, e.type, e.data.turn, e.data.step ?? '-')
}
JS
```

第一次实验中，A 的日志有一行会话头、61 条事件。第 3 轮从序号 33 开始，到 50 结束。两对 `tool/call` 与 `tool/result` 分别位于 39、40 和 44、45。第 4 轮只有一个步骤，没有新增工具调用。序号只在这一份日志内有意义，并发工具应按调用 ID 配对。

命令行打印的是给调用者看的事件，比如 `type: status` 搭配 `phase: step_start`。磁盘上相应的是 `step/start`，还有队列、权限和请求头等记录。两边不能按行号一一对齐。[Headless 的输出投影](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/json-stream.ts) · [持久化事件目录](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/persistence-catalog.zh.md)

<a id="conflict"></a>
## 三个容易被误判为丢失历史的错误

以下反例在独立实验环境执行。前两个不需要模型密钥，预期返回非零。保留 `sid`，在原来的 Bash 里执行。

```bash
(
  unset ARK_LAB_KEY
  ask --session-id session-00000000-0000-4000-8000-000000000000 hello
)
(
  unset ARK_LAB_KEY
  cd lab-fixtures || exit 1
  node --import tsx/esm ../apps/cli/src/bin.ts headless \
    --patch ../../ark.yml --patch ../../native.yml \
    --permission-mode read-only --session-id "$sid" --json hello
)
```

| 出错位置 | 实测提示片段 | 下一步 |
| --- | --- | --- |
| 给了不存在的 ID | does not exist | 核对原数据目录和 ID。确实要新建时省略参数 |
| 换到子目录后续接 | was recorded in | 回到创建时的工作目录，保持数据目录不变 |
| 两个进程同时续接相同 ID | already owned by an active write handle | 等原进程完成并释放写入权，或为独立任务新开会话 |

第三个反例用了刚才的对照会话 B。先让一个进程续接 B 并按路径文件读取验收码。看到 `step_start` 后，另一个进程在相同工作目录、相同 `DSH_HOME` 用同一个 ID 续接。第二个进程退出码为 1，第一个正常结束并答出 `TEAL-5729`。如果两个进程没有重叠，后一次可能正常续接。不要删除 `session.lock` 来强行抢占。

[Headless 的接管检查](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/index.ts#L190-L275)还会拒绝无法组装的预设、子智能体会话和当前进程内已经活动的同一 Agent。它会先观察会话，再在拿到写入权后复核。恢复历史时还要检查本次配置，[所用模型可以随当前启动参数变化](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/src/index.ts#L336-L361)。

如果从源码接入，`ctx.agents.create` 建新会话，`resume` 重开持久化会话，`createFromData` 接手已有的可写数据。三者返回调用方负责释放的句柄。`ctx.agents.get(id)` 只查本进程中的活动对象。跨进程查历史应走会话查询服务。[句柄和所有权](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/core.zh.md#L17-L49)

完成后在实验 Shell 执行 `unset ARK_LAB_KEY`。需要追查工具和输入队列时，回看[同一轮插入新消息的实验](/dsh/agent/#steer)。

*按[官方会话参考的首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/ba3125234a4e968d19220eeac10642c41524fc19)归档，2026-12-29 复核。*
