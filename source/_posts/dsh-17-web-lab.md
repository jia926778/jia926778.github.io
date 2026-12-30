---
title: DSH Web 里的文件和会话怎么核对？从侧栏预览到跨会话引用
date: 2026-08-24 01:27:48
updated: 2026-12-30 09:00:01
permalink: dsh/web-lab/
categories: AI
tags: [DSH, Agent]
description: 用同一份文件验证 Web 侧栏、终端、用户提问和会话搜索。再检查引用、长输出、内置技能和网页抓取。
toc: true
---

文件卡片上写着“已编辑”，终端打开的却可能是另一个目录。我的检查方法是给测试文件放一个容易辨认的短码，然后让文件工具、右侧预览和终端各读一次。三个入口都得到 `MINT-25` 后，再查刷新页面能否找到同一条记录。

[官方 Web Client 架构](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web-client.zh.md) · [会话组装](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/conversation.zh.md) · [工作区](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/workspace.zh.md)

## 从文件卡片走到实际目录

接着[上一节的隔离 Web 实验](/dsh/approval/#web)操作。只用一次性实验环境，保持“仅可查看”。先点击助手回复里的 `note.txt`，再打开右侧边栏的新标签页，选择“新建终端”。

```bash
pwd
cat note.txt
printf '\n'
exit
```

我在右侧看到了文件的完整路径和内容。终端返回的目录正是这次登记的工作区，读出的内容与右侧预览一致。手工打开的终端会执行你输入的命令，别把 Agent 的只读预设当作人工命令的安全保证。

如果两边不一致，先比较当前会话工作区和终端的 `pwd`，再点文件页的“重新读取文件”。如果侧栏连入口都没有，按下面的顺序排查。

| 现象 | 从哪里开始 |
| --- | --- |
| 整个入口都没有 | [客户端模块](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-modules.zh.md)是否进入构建，当前组合有没有加载对应入口 |
| 入口可见但面板空白 | [Slots](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/slots.zh.md)接受哪些组件，目标作用域是否一致 |
| 打开的是另一份文件 | 看[右侧栏](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/sidebar-right.zh.md)当前标签地址和所属工作区 |
| 切换后内容没有更新 | 看[资源](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-resources.zh.md)的持有、订阅与释放，再核对 [Typert](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/typert.zh.md) 的远端调用 |

这里只验证了发行版已有入口。继续沿[第 21 篇](/dsh/client/)追踪内置插槽、文件更新和设置落盘。没有新增 UI 扩展或 Gateway 方法。

## 把用户提问和权限审批分开验证

在同一会话输入下面的问题。

> 只使用 ask_user_question 工具提问一次，问题是要哪个实验标签，给出青色、紫色两项让我选择。收到回答后只回复所选文字。不要调用其他工具。

我选择了“紫色”并提交，模型最后回答“紫色”。这次交互让模型取得一个选项值；之前的“允许一次”只决定能否执行那次写入。要检查模型是否真的调用了工具，查看 `tool/call` 记录里的工具名。[用户提问参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/user-questions.zh.md)

随后在左侧“搜索会话”输入 `MINT-25`。搜索结果找到了这条对话。刷新后仍能看到会话标题、文件结果和“紫色”的回答。这个样本中，日志先有临时标题，随后写入模型生成的标题。需要稳定定位时请保留会话 ID。

## 能搜到一句话，能直接引用吗

[rc.1 的会话搜索](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-search.zh.md)可以查正文。若服务返回 `complete: false`，表示当前结果尚不完整。相比之下，[引用候选](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/session-reference.zh.md)按标题、标签、ID 或目录等元数据过滤。搜索框能命中正文里的短码，引用列表未必会把短码当成会话名称。

我停掉 Web 后，在同一套临时 Web 数据上用不带密钥的进程重新装配原生服务，创建另一个测试会话。下面是调用要点，`agent` 指新会话的 Agent，`ctx` 由 Web 的 `runProfile` 返回。

```js
const resolver = ctx.get('sessionReferenceResolver')
const items = await resolver.listCandidates(agent, 'note.txt')
if (items.length !== 1) throw Error('先核对候选会话')
const prepared = await resolver.prepare(
  agent,
  [{type: 'text', text: '仅供验证'}],
  [{sessionId: items[0].sessionId}],
  {provider: 'ark-lab', model: 'deepseek-v4.1-flash'}
)
console.log(JSON.stringify(prepared.additionalContext).includes('MINT-25'))
```

在隔离样例里查到一条会话候选，准备出的附加上下文含 `MINT-25`。把来源换成当前会话自身，返回 `SESSION_REFERENCE_SELF_REFERENCE`。另用 `fileReferences.list` 查文件名，命中一个文件。这里验证到上下文准备完成，没有把引用内容再次提交给模型。

<a id="tools"></a>
## 再跑三个工具任务和一次纠错

退出 Web 后，在[实验 Bash](/dsh/compaction/#prepare)里执行，每条都会调用方舟。先确认仍在 `src`，并且密钥只在当前隔离终端中有效。

```bash
dsh_case43 fetch
dsh_case43 skill
dsh_case43 spill
dsh_case43 first
```

| 样本 | 实际结果 | 不能据此得出的结论 |
| --- | --- | --- |
| fetch | web_fetch 请求[固定提交的 CLI 清单](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/package.json)，HTTP 200，模型读出 `@deepseek-ai/dsh` 和 `0.4.0-rc.1` | 这验证指定地址的抓取，没有验证搜索服务 |
| skill | 脚本仅复制[官方说明文件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/.agents/skills/dsh-create-upgrade-guide/SKILL.md)到临时项目，模型用 skill 加载，读到 `DSH Create Upgrade Guide` 和 `Scope` | 加载说明没有执行升级或安装插件 |
| spill | 只用 read 查看 4,202 行样本，工具显示前 2,000 行。模型把行号 1 当成了编号，原文是 `FIRST-219` | 截断提示不能证明完整结果已另存，回答也没通过编号验收 |

最后这个反例值得保留。要核对首行，用 `head -n 1 ../cases/spill/large.txt` 读原文件。复测时，`first` 对同样的数据只传 `offset: 1` 和 `limit: 1`，并要求去掉显示行号后原样保留字母、连字符和数字。实际工具入参符合要求，答案为 `FIRST-219`。

要验证外置存储能力，[手动实验脚本](/downloads/dsh-rc1/compact43.mjs)还直接调用了 [spillStore.saveText](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/spill.zh.md)，本地后端返回 7 字节，按返回位置回读与 `MINT-25` 一致。这两次测试分别验证截断与存储，没有证明 read 自动转存了全部 4,202 行。

[网页访问](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/web.zh.md) · [技能发现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/skills.zh.md) · [终端服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/terminal.zh.md)


*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/3e942e5e21bd55afdba4f6702d7b93f77d8d40e0)归档，2026-12-29 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
