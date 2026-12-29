---
title: OpenCode 先评审再改代码，我怎样检查 Plan 真的不能直接改文件
date: 2026-10-19
updated: 2026-12-29 15:43:00
permalink: ai/opencode-project-review/
categories: AI
tags: [AI编程, CLI, Git]
description: 用一份项目配置和两个 Git 工作树，查清 OpenCode 的规则覆盖顺序，再把 AI 的改动交给测试验收。
toc: true
---

我想让 OpenCode 先帮我定位一个问题，等我确认方案后再动手。一次配置检查中，我给所有智能体都加了“改文件先问我”，结果 Plan 原有的“拒绝编辑”后面又多了一条“询问”。原本想收紧权限，却把一个默认拒绝的动作变成了可确认的动作。

下面是我在 OpenCode **2.6.7** 上复核这件事的过程。我用了空白配置目录和测试仓库，实际检查了配置来源与智能体规则。这个实验不需要模型回答，也没有测云端计费或对话质量。

## 先看安装的究竟是哪一版

按[官方安装说明](https://opencode.ai/docs/)选择适合系统的安装途径。在准备打开的项目根目录运行以下命令。

```bash
opencode --version
opencode debug --help
opencode debug config --help
```

我这版有 `config`、`agents` 和 `paths`。旧笔记里常见的 `permission`、`bash`、`task` 属于旧格式，V2 的对应名称是 `permissions`、`shell`、`subagent`。遇到“明明配了却不生效”，先对照[权限文档](https://opencode.ai/docs/permissions/)和实际版本。

## 把编辑确认限定到 Build

在空项目根目录新建 `opencode.jsonc`。已有配置时合并相关字段，保留原来的项目约束。

```json
{
  "$schema": "https://opencode.ai/config.json",
  "default_agent": "plan",
  "permissions": [
    { "action": "shell", "resource": "*", "effect": "ask" }
  ],
  "agents": {
    "build": {
      "permissions": [
        { "action": "edit", "resource": "*", "effect": "ask" }
      ]
    }
  }
}
```

在同一个目录执行以下命令。

```bash
opencode debug config --standalone
opencode debug agents --standalone
```

第一条看加载了哪些文件。找到项目的 `opencode.jsonc`，确认 `default_agent` 的值。第二条分别看 `id` 为 `plan` 和 `build` 的记录，按顺序检查匹配同一动作和路径的规则。输出可能包含本机路径和配置，分享前只摘出需要的几行。

| 核对项 | 我在样例里看到的结果 |
|---|---|
| Plan 编辑普通项目文件 | `edit / * / deny` |
| Plan 写自己的计划文件 | 计划目录有单独的允许规则 |
| Build 编辑项目文件 | `edit / * / ask` |
| 两个智能体执行 shell | 都出现 `shell / * / ask` |

这里最容易踩坑的是**最后一条匹配规则生效**。我把 Build 下的编辑规则移到顶层做对照，Plan 列表里就在原有拒绝规则后面多出 `edit / * / ask`。移回 Build 后，这条额外规则才消失。

有两点要单独核对。第一，`--standalone` 在这里让命令启动独立服务，不会把你的配置目录自动清空。第二，shell 也能写文件。不要把工具权限当成操作系统隔离，评审阶段仍要看清命令和目标路径，不给测试仓库接生产凭据。

## 两个窗口如何避免改到同一份文件

假设要修一个列表接口，需求是“第 2 页出现和第 1 页相同的记录”。在已有提交的 Git 仓库里先检查当前状态，再从明确的提交开出实验分支。

```bash
git status --short
git rev-parse --short HEAD
git worktree add -b fix/page-order ../page-order-lab HEAD
git worktree list
```

原窗口保留当前工作区，新窗口打开 `../page-order-lab`。新工作树从指定提交开始，**不会带过去原目录里未提交的修改**。需要共享的项目配置先确认已经纳入该提交，或在实验目录单独配置，再查一次实际规则。

两个工作树仍共享 Git 仓库的对象和多数引用。服务端口、数据库、模型账号和外部缓存也可能相同。只切换目录无法防止两个测试进程写到同一张表。

## 我实际会交给两个阶段的任务

进入实验目录启动 `opencode`，确认当前智能体和模型。先给 Plan 一段可以验收的要求。

> 先找列表接口最终执行的排序条件。构造两条创建时间完全相同的记录，说明只按时间排序的风险。给我复现步骤、预计影响的文件和一个能推翻你判断的反例。只读，不改文件，不发起外部请求。

如果它已经发现查询按时间和唯一 ID 排序，就继续检查翻页期间有无新增记录、前端是否把相同响应追加了两遍。这个反例能阻止一次无效的 SQL 改写。

确认原因再切换到 Build。

> 先补一个能失败的回归测试，再做最小修改。保留原来的过滤条件和排序方向。用固定数据核对跨页重复、缺失和最后一页，列出实际执行的测试和未测场景。不要提交或推送。

最后在实验工作树里运行以下命令。

```bash
git status --short
git diff --check
git diff
git diff --cached
```

新建且未跟踪的测试文件只看 `git diff` 会漏掉。测试命令以项目文档为准。静态数据分页稳定也不能证明并发插入时 offset 分页没有漂移，后者需要单独验收。

回到主工作树，确认修改已妥善保留、实验目录干净，再用 `git worktree remove ../page-order-lab` 移除工作树。若 Git 拒绝，先查剩余文件。分支是否保留另作决定。

也可以继续看[OpenCode 配置来源](https://opencode.ai/docs/config/)、[智能体](https://opencode.ai/docs/agents/)、[Git worktree](https://git-scm.com/docs/git-worktree)和[多工具协作时的上下文管理](/2026/10/20/编码CLI工具实操省Token提速接线与排查/)。
