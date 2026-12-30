---
title: DSH 上下文压缩后还记得什么？用 Ark 查一次摘要和会话回放
date: 2026-07-28 18:06:07
updated: 2026-12-30 09:00:01
permalink: dsh/compaction/
categories: AI
tags: [DSH, Agent, AI编程]
description: 分别触发自动和手动压缩，对照 Token 估算、摘要检查点和续问结果，排查阈值配置不生效。
toc: true
---

把一段长消息交给 DSH，压缩后再问其中的代号。模型答对了，能说明压缩生效吗？

如果原文还在当前上下文里，模型也会答对。所以这次我同时查三处。第一处是实际发生的压缩事件，第二处是摘要写回的位置，第三处是新问题有没有重新夹带答案。

[压缩参考](https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/compaction) · [固定版原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/compaction.zh.md) · [Token 计量](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/token-meter.zh.md)

<a id="prepare"></a>
## 准备第 14–17 篇共用的环境

从[第 07 篇](/dsh/develop/#lab)开始，使用全新的实验 Bash、源码目录和数据目录，完成构建。在 `src` 下照抄[第 08 篇的方舟配置](/dsh/tool/#greet)，用它的 `../ark.yml` 和 `ARK_LAB_KEY`。不要切到本地模型那段。这里固定使用 `deepseek-v4.1-flash`、32,768 的实验窗口及方舟 Agent Plan。远程调用会消耗套餐额度，工作区只放合成数据。

下载[原生场景脚本](/downloads/dsh-rc1/lab43.mjs)和[手动压缩脚本](/downloads/dsh-rc1/compact43.mjs)，放在 `src` 的上一级。先看脚本再执行。它们调用[原生 runProfile](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/profile-boot.ts#L281-L315)，不会注册新插件。各个场景用独立的工作目录，压缩续问是例外。为保护已有结果，同名目录已存在时会报错，重跑请使用新的实验目录。

```bash
git rev-parse HEAD
node --check ../lab43.mjs
node --check ../compact43.mjs
dsh_case43() {
  node --import tsx/esm --input-type=module - "$@" < ../lab43.mjs
}
```

提交应为 `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`。这里从标准输入加载代码，让 Node 在仓库根目录解析工作区模块。脚本先取得启动环境快照，再移除当前进程的密钥变量。不要分享原始日志、临时登录地址或配置凭据。全部实验结束后执行 `unset ARK_LAB_KEY`。

<a id="pressure"></a>
## 为什么压缩阈值看起来没用

在 [rc.1 默认配置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/compaction-basic/src/config.ts#L19-L40)里，压力比例默认为 0.9，预留量默认为 32,768 个 token。对第 08 篇设置的小窗口，预留量已经等于窗口大小。[策略解析](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/compaction-basic/src/config.ts#L242-L266)会拒绝非正的压力预算。普通问答仍有可能成功，[自动压缩的前置处理](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/compaction-basic/src/index.ts#L190-L229)会记录配置警告并继续。只看模型回答很容易漏掉这一步。

对有效的配置，阈值可以这样算。

```text
向下取整(min(窗口 × thresholdRatio, 窗口 − headroomTokens))
```

为了用短样本复现，我把预留量设为 4,096，第一次用比例 0.30，第二次降为 0.11，对应阈值分别是 9,830 和 3,604。第二次的补丁如下，脚本会自动写入。

```yaml
- id: compaction-basic
  config:
    headroomTokens: 4096
    thresholdRatio: 0.11
    retainRatio: 0.03
    retainTail: false
    quoteTokens: 0
    maxTokens: 2048
    minSummaryTokens: 256
```

`quoteTokens: 0` 用来排除近期对话摘录的干扰。这个小窗口和低阈值只供实验。真实项目还要为摘要输出、工具结果和需要逐字保留的尾部内容留足空间。

## 看一次自动压缩的完整顺序

```bash
dsh_case43 compact > ../first.ndjson || exit 1
sid=$(node -e '
  const rows=require("node:fs").readFileSync("../first.ndjson","utf8")
  const end=rows.trim().split("\n").map(JSON.parse).find(x=>x.type==="final")
  if(!end?.sessionId || end.reason.kind!=="completed") process.exit(1)
  console.log(end.sessionId)
') || exit 1
dsh_case43 recall "$sid"
```

第一轮把 `PINE-841` 和 235 行冗余样本送给模型。第二轮复用同一个会话和目录，问题只让它回答最初的代号，没有携带原值。两次完整运行均答出 `PINE-841`，没有再调文件工具。

用[第 12 篇的本地日志读取方法](/dsh/session/#log)查看已关闭的短会话，把最后的循环换成下面这段。它只打印事件名、位置和是否包含代号，不把模型的整段响应或上下文写进报告。

```js
for (const e of events) {
  if (e.type.startsWith('compaction/') ||
      e.data?.source?.kind === 'compact-checkpoint') {
    const content = e.type === 'compaction/summary' ? e.data.summary : e.data
    console.log(e.seq, e.type, e.data.shadowedSeqs,
      JSON.stringify(content).includes('PINE-841'))
  }
}
```

| 第一次的序号 | 记录 | 我检查的内容 |
| --- | --- | --- |
| 22 | compaction/start | 新一轮已开始，尚未进入这一轮的模型步骤 |
| 23 | compaction/summary | 方舟完成摘要，覆盖序号 10、11、15，估算约 3,077 个 token，摘要含代号 |
| 24 | user/message | 来源为 compact-checkpoint，包含代号 |
| 25 | compaction/end | 本次压缩已闭合 |
| 26 | step/start | 新步骤在压缩之后开始 |

原会话事件仍在磁盘上，变化的是后续请求采用的消息视图。`summary` 是内容块数组，直接调用数组的 `includes('PINE-841')` 会误判；应检查文本块。也不要把覆盖区间的 token 数直接当成本次净节省量。

<a id="manual"></a>
## 手动压缩的三个检查点

```bash
node --import tsx/esm --input-type=module - < ../compact43.mjs
```

脚本单独管理一个原生 Agent 的生命周期。临时配置只把一问即退的 `headless-runner` 交给脚本接管，保留原有的模型、工具与权限服务。它通过 `ctx.commands.execute` 调用[内置 /compact 命令](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/command-compact/src/index.ts#L59-L78)，底层使用 [compactNow](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/compaction/compaction-basic/src/index.ts#L522-L552)。直接把 `/compact` 当作 Headless 的普通问题发给模型，不能保证进入命令处理器。

1. 空历史返回 `No compactable history yet.`。命令成功也可能没有替换任何内容。
2. 等待 Agent 空闲后再压缩，观察独立标记的 `turn` 为 null。两次实验都替换了 5 个历史项。`ctx.tokenMeter.measure(session).totalTokens` 第一次从 4,181 降到 2,207，第二次从 4,185 降到 1,904。这些是框架的请求压力估算，不能拿来计算账单。
3. 续问两次都得到 `JADE-918`。单会话搜索均报告 `complete=true` 并返回 5 个字段匹配。检索能命中旧记录，和模型当前看见什么是两个需要分别验证的问题。

脚本也执行了 `/plan`、`/plan off` 和 `/goal` 查询。没有目标时查询会给出用法，缺少替换内容的 `/goal edit` 返回错误。要真正启动并完成目标，见[第 19 篇的暂停、恢复与完成](/dsh/goal/#goal)。上下文溢出恢复、自动切模型和图像压缩也不在这次方舟样本内。


*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/ba3125234a4e968d19220eeac10642c41524fc19)归档，2026-12-29 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
