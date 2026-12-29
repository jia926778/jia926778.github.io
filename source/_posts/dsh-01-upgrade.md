---
title: DSH 升级后，Web 没起来，工作区却已经变了
date: 2026-12-28 08:53:32
updated: 2026-12-29 13:40:00
permalink: dsh/upgrade/
tags: [DSH, 部署]
categories: AI
description: 复现一次 Web 启动失败，找出迁移发生的时刻，安排备份与回退。
toc: true
---

*2026-12-29 复核 · 从 0.3.0-rc.5 到 0.4.0-rc.1 · npm CLI / Web*

我原来给自己留的退路很简单。新版本起不来，就把旧版本装回去。

这次我做了个小实验。在一份空白的 DSH 数据目录里放入一个旧格式工作区，名字叫“演示”，只指向一个空文件夹。新版本第一次启动时，环境禁止监听本地端口，终端报了 `listen EPERM`，Web 进程退出。再打开工作区文件，里面的版本号已经从 2 变成了 3。

**我现在把备份放在第一次启动新版之前。等到看见首页再决定要不要备份，可能已经晚了。**

## 三条命令，哪一条改了数据

我用的是 macOS、Node.js 26.15.1、本机 npm 安装的 DSH 0.4.0-rc.1。测试隔离了用户目录、DSH 数据目录和共享技能目录，没有接入真实会话和第三方插件。

| 对同一份合成数据的操作 | 观察到的结果 | 工作区 `unit.version` |
| --- | --- | --- |
| `dsh --version` | 显示 0.4.0-rc.1 | 2 |
| `dsh web --dump-config` | 打印组合后的配置树 | 2 |
| `dsh web --no-open --port 0` | 本地监听失败，进程退出 | **3** |
| 换一份相同的 v2 数据，允许本机回环监听再启动 | 未带凭据访问根路径得到预期的 401，随后正常停机 | **3** |

两次迁移都保留了工作区 ID、标题和目录。旧记录把目录写在工作区的 `path` 里，新记录通过 `defaultEnvironmentId` 找到环境，环境里第一个目录仍指向原处。这个实验只验证了合成工作区与未登录入口，没有跑真实历史对话、定时任务或降级恢复。[工作区结构定义](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/workspace/workspace/src/spec.ts) · [JSON 存储测试](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/storage/storage-json/tests/json-backend.spec.ts)

这也解释了一个常见误会。换用源码版、全局 npm 版，甚至只是换个 profile，只要最后指向同一个数据目录，仍可能读写同一批历史。[默认会话存储](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/base/cordis.patch.yml#L154-L169)

## 升级前，我先确认四件事

先确认命令从哪里来、运行环境、实际数据目录和目标包。以下是 macOS / Linux 终端里的检查。

```bash
type -a dsh
node --version
dsh --version
printf '%s\n' "${DSH_HOME:-$HOME/.dsh}"
npm view @deepseek-ai/dsh dist-tags --json
npm view @deepseek-ai/dsh@0.4.0-rc.1 engines --json
```

这次 [GitHub 发布页](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1) 标为预发布，[npm 的 latest](https://registry.npmjs.org/@deepseek-ai%2fdsh/latest) 却已经指向它。这两个标签可以同时成立。目标包的 Node 范围是 `^24.22.3 || >=26.13.1`。例如 Node 25 和 26.12 都不在里面，简单说“24 以上”会误导人。[CLI 清单](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/package.json)

如果是 Windows，我在 PowerShell 用 `Get-Command dsh -All` 看来源，检查 `$env:DSH_HOME`，未设置时再看 `$HOME\.dsh`。Desktop 由应用自己管理，升级前要查它实际使用的目录。不要按进程名强杀所有 Node 进程，同机其他项目也可能用 Node。

### 停写，再做一份能恢复的副本

我先停掉使用这个目录的 Web、桌面端和后台任务，保存正在编辑的文件。下面只适合**普通本地目录、备份位置在源目录之外**的情况。自定义挂载、符号链接、外置数据库先单独核对。副本含登录信息和附件，要放在私人存储里。

```bash
(
  set -eu
  umask 077
  data="${DSH_HOME:-$HOME/.dsh}"
  test -d "$data"
  backup="$(mktemp -d "$HOME/dsh-backup.XXXXXXXX")"
  cp -a "$data" "$backup/dsh"
  diff -qr "$data" "$backup/dsh"
  printf '已核对副本 %s\n' "$backup/dsh"
)
```

`diff` 核对文件内容，恢复演练要另做一份副本，保留备份原样。隔离真实业务凭据、网络与任务执行权限后再启动，避免[定时任务补投或重复投递](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/schedule/README.zh.md)。至少看清下面三类数据。

| 存储 | 新版本的变化 | 回退时为什么还要管它 |
| --- | --- | --- |
| `storages/workspace.json` | v2 工作区迁移到 v3，目录移进环境表 | 老版本可能在工作区注册阶段拒绝读取 |
| `storages/schedule.json` | 任务目标引入 `workspaceId`，存储版本升到 3 | 同一目录可能对应多个工作区，按路径猜会派错任务 |
| 会话日志、附件 | [还没记录环境的工作区会话](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/session/session-environment/README.zh.md#L60-L67)在新版首轮第一步写入 `environment/change` | 恢复两份索引无法让旧读者理解新日志 |

存储域如果被路由到 SQLite，还要为对应数据库做一致性备份。也别把会话全文搜索用的 SQLite 索引当作会话原件。[工作区迁移](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/workspace-environment/guide.zh.md) · [定时任务迁移](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/workspace-identity-by-id/guide.zh.md) · [会话事件兼容说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/persistence-changes/2026-12-10-environment-change-event.zh.md)

### 先用空目录试新程序

如果只是想看看新版长什么样，我会先在一个没有业务文件的目录启动。下例通过 npx 获取指定版本，可能下载依赖。括号内的变量在退出后不会改变原终端。

```bash
(
  set -eu
  lab="$(mktemp -d)"
  cd "$lab"
  export DSH_HOME="$lab/dsh"
  export DSH_AGENTS_HOME="$lab/agents"
  npx @deepseek-ai/dsh@0.4.0-rc.1 web --no-open --port 0
)
```

端口由系统分配。用终端打印的地址在本机打开，别把带登录凭据的地址贴进群里。验证完按 Ctrl+C 退出。换数据目录能分开状态，但进程依旧拥有当前用户的权限，也可能继承环境变量。评估不熟悉的插件时，另用低权限测试账号或隔离环境。

确认备份后，原本用 npm 全局安装的用户可以按原渠道升级。

```bash
npm install -g @deepseek-ai/dsh@0.4.0-rc.1
dsh --version
dsh web --no-open
```

这是一条供读者操作的升级路线。本次实验直接用了已有的目标版本，没有改动全局安装。源码版需按[官方构建步骤](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/README.zh.md)先构建。

## 首页打开之后，我会特意找一条旧消息

先看工作区数量和顺序，再按记得的一句话搜索旧会话，打开核对正文、工具输出和附件。继续检查定时任务指向哪个工作区。最后新建一条无敏感信息的会话，做一次只读文件查询，核对主模型和标题模型。保留回退需求时，先别在唯一的旧会话上续聊。

默认 JSON 后端可以这样只读检查。文件不存在时先确认数据目录、存储后端及功能是否用过，别手填版本号。

```bash
node - <<'JS'
const fs = require('node:fs')
const path = require('node:path')
const home = process.env.DSH_HOME || path.join(require('node:os').homedir(), '.dsh')
for (const name of ['workspace', 'schedule']) {
  const file = path.join(home, 'storages', name + '.json')
  console.log(name, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).unit?.version : '未找到')
}
JS
```

如果空目录能启动，原环境不行，就去看报错列出的第一个插件和缺失服务。我实际试过旧笔记里的 `dsh web --safe-mode`，这版返回 `unknown option`。可用参数以 [CLI 帮助](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cli-help.zh.md) 为准。下一篇专门讲[如何定位失效插件](/dsh/plugin-setup/)。

真要退回旧程序，我会停写，**另存升级后的整份现场**，让旧版在上述隔离条件下读取升级前备份的工作副本，先核对历史和任务，再决定切换。升级后产生的新内容要单独保留。手改 JSON 版本号、覆盖新日志或让新旧进程同时使用同一目录，都可能让问题更难恢复。

[回到系列目录](/dsh/)
