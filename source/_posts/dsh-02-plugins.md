---
title: 我卸掉了 DSH 的桌宠，鲸鱼怎么还在？
date: 2026-11-06 23:40:39
updated: 2026-12-29 13:41:00
permalink: dsh/plugin-setup/
tags: [DSH, AI编程]
categories: AI
description: 从卸载后仍在的鲸鱼入手，排查原生功能、插件配置和长任务验收。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · 插件选型与故障排查*

有次我在 Mac 上整理 DSH，Web 的第三方直接依赖从 11 个减到 10 个。卸掉的是独立桌宠。重看页面，鲸鱼还在。更有意思的是，卸载前后的 `--dump-config` 输出逐字节相同。

那次记录来自 12 月 23 日的 0.3 系列环境。独立桌宠装在磁盘上，却没挂到 Web，画面里的桌宠来自另一个套件。碰到类似的“大肥鱼”，我现在会先看它是跟着主题换的背景、浮动组件，还是余额挂件。关错一项，界面毫无变化，还平白多做了一次升级。

自己开发时，我还遇到过 Web 正常启动、工具却因缺依赖没能加载的情况。[用最小插件复现](/dsh/develop/)后，可以再用[装箱例子](/dsh/tool/)检查一次真实的工具事件。\n\n## 一个包从下载到真能用，要过哪几关

拿侧栏为例。我会先追着它走一遍。

1. **下载了什么。** 核对 npm 名字、作者仓库和实际安装版本。Git 仓库根目录可能只是管理多个包的私有工程，安装目标在子目录。
2. **装给谁。** Web 使用 `$DSH_HOME/profiles/web`。`package.json` 里的直接依赖说明装了什么，`dsh.profile.bundles` 决定哪些组合包参与配置，以及参与的顺序。
3. **谁覆盖了谁。** 先组合各 bundle 的配置，再应用 profile 的 `cordis.patch.yml`、数据目录根下的同名文件，最后应用命令行 `--patch`。关闭单项会改 profile 的补丁文件，关闭整个组合包会改 `package.json` 里的列表，两者都会保留已装依赖。
4. **是否激活。** 看启动日志里的失败项、等待的服务和管理器返回的应用状态。最后打开一个测试工作区，切换会话、刷新、重启，再核对侧栏。只有能完成这套操作，我才会把它留在日常环境。

[CLI 和 profile](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/README.zh.md) · [组合顺序](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/profile-boot.ts) · [插件管理器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/README.zh.md)

下面是我会在**受信任的环境**中用的诊断命令。`why` 用来查依赖关系，第一次操作 profile 可能会初始化目录。配置输出可能含内部地址和敏感字段，应留在本地。

```bash
dsh --version
dsh plugin --help
npm view dsh-better-sidebar@0.37.0 version engines peerDependencies repository --json
dsh plugin --profile web why dsh-better-sidebar
dsh web --dump-default-config
dsh web --dump-config
```

两种配置输出命令都会准备 profile，并重写自动生成的 `cordis.yml`。手写覆盖放在 `cordis.patch.yml`。`--dump-default-config` 会保留已选的第三方组合包。`--dump-config` 显示组合出的配置树，部分默认值在运行时才补齐。要和原厂行为对比，我会另建[空白数据目录](/dsh/upgrade/)。另外，我实测 npm CLI 会拒绝管理 `desktop`，桌面端要走它自己的插件入口。看到 `--from-default-profile` 也要当心，它会用模板替换同名自定义 profile，别拿它当日常启动参数。[启动器源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/args.ts) · [配置输出实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/dump-config.ts)

<a id="trial"></a>
## 我怎样试装一个插件

先看[按任务选插件](/dsh/plugins/)。这组教程都是在 **npm 版 Web** 上试一个包的步骤，只有独立 TUI 例外。安装第三方插件意味着允许其宿主代码以当前用户身份运行。换 `DSH_HOME` 能分开配置和历史，不能隔离权限、网络、环境变量和主目录。我的做法是用没有业务凭据的低权限测试账号或虚拟机，配一个空目录。先读[安全说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/SAFETY.zh.md)，按[升级篇](/dsh/upgrade/)备份并确认能恢复。

1. **记录起点**。用上面的命令检查版本和现有依赖。本版 CLI 要求 Node.js `^24.22.3 || >=26.13.1`，再检查 `pnpm --version`。每次只选下面一条安装命令，先读对应的发布清单和构建脚本。新装指定版本后，保留锁文件供下次比对。
2. **检查加载**。在同一个测试账号、同一份 Web profile 下安装。重看 `dsh web --dump-config` 的输出和标准错误，特别留意 `skipping profile bundle` 和 `patch: entry … not found`。进“插件 → 已安装”核对启用状态，按提示重启原来的 Web 进程，刷新页面，新开会话。需要启动前环境变量的，先停掉测试进程，照对应章节设置。
3. **跑正反两个例子**。先让它完成一次目标操作，再试不该发生的事。一个工作区记下的偏好，不该出现在另一个工作区。一次中途通过的测试，不该替最后一次修改作证。
4. **恢复**。如果刚新增的是独立侧栏，关掉它后可用 `dsh plugin --profile web remove dsh-better-sidebar`。换其他包要替换成对应包名，不加版本。恢复原开关和补丁，再核对原生功能。另查外部服务令牌、远程副本、镜像及上传记录，卸载不会替我撤销它们。

### 怎样判断已经装好

我在 macOS 的独立沙箱里用 Node.js 26.15.1、pnpm 11.21.0 和 DSH 0.4.0-rc.1 逐包安装，关闭了依赖安装脚本。首轮运行时只允许本机回环连接。复测时，只有市场和搜索那组 Web 实例开放了外网访问。所有模型推理都留在本机。这个版本的 pnpm 仅放在测试目录里，日常工具链保持原样。下面的命令都在**独立测试账号**里执行。想让几次命令指向同一份新配置，可以先在一个新终端里准备好目录。

```bash
lab=$(mktemp -d) || exit 1
export DSH_HOME="$lab/dsh" DSH_AGENTS_HOME="$lab/agents"
mkdir -p "$DSH_HOME" "$DSH_AGENTS_HOME" "$lab/project"
cd "$lab/project" || exit 1
dsh --version
pnpm --version
```

接着执行所选小节的安装命令。Web 插件用 `dsh web --no-open --port 0` 启动，按终端输出打开新实例，含登录信息的链接只留在自己手上。需要设置环境变量的先按相应章节操作，避免启动两份。检查终端里有没有 `pending (waiting for service …)`。我碰到过安装命令成功、配置也有记录，启动后却始终在等服务的情况。**以一次能复查的操作作为装好标准**，例如解压文件核对内容。换包时先停止该实例，再用全新的测试目录。

下文标明了我实际跑到哪一步。对话提示、外部账号和真机操作供读者在自己的授权范围里验收。组合结果见[八组搭配](/dsh/plugins/#pairs)。

<a id="local"></a>
### 不用日常密钥，怎样复验一轮对话

我用 llama.cpp 的 `llama-server` 加载本地 Qwen3-1.7B Q8_0。模型文件需自行准备。下面在单独终端启动服务，保持只监听本机。用有工具调用模板的模型，并在服务就绪后再开 DSH。

```bash
llama-server -m ./Qwen3-1.7B-Q8_0.gguf --host 127.0.0.1 --port 47321 \
  --alias qwen3 --jinja --reasoning-budget 0 --temp 0 --ctx-size 32768 --parallel 1
```

在隔离的 `$DSH_HOME/profiles/web/cordis.patch.yml` 合并以下两项。若要试终端，把这两项也配到 `profiles/dsh-tui/cordis.patch.yml`。两个 profile 的配置互不继承。

```yaml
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
```

在启动客户端的测试终端执行 `export LOCAL_ONLY=local-placeholder`，它只是本机无鉴权服务的占位值。确认当前会话指向 `test-local / qwen3`，问一道简单算术题，同时看本地服务有没有收到请求。若卡在模型加载阶段，先等服务就绪。模型能聊天后再试工具调用，文件内容要另外核对。

<a id="sidebar"></a>
## 我要把十几个文件打成一个交付包

原生[文件树](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-sidebar-files/README.zh.md)能逐层展开目录、搜整个工作区，打开文件预览。如果还要批量打包、拖入文件夹，或者在不同会话里整理交付线索，我会先试 Better Sidebar。[实现](https://github.com/omdsh-dev/DSH-better-sidebar/blob/ede7f7dc2fe9ea822af932f53b7f925e0de3c03d/src/index.ts#L122-L137) · [发布清单](https://registry.npmjs.org/dsh-better-sidebar/0.37.0)

```bash
dsh plugin --profile web add dsh-better-sidebar@0.37.0
```

刷新后从侧栏设置选[合并或分栏模式](https://github.com/omdsh-dev/DSH-better-sidebar/blob/ede7f7dc2fe9ea822af932f53b7f925e0de3c03d/README_ZH.md#L47)。准备 `甲/说明.txt` 和 `乙/说明.txt`，在里面各写一个不同编号。把两个测试目录拖入工作区，选中后打包下载。**解开 ZIP 看路径和内容**，文件数等于二仍可能放错目录。切一次会话，回到原会话复查位置。这一步不需要再抄一份全局补丁。

我通过侧栏的 `archive.build` 建包并下载，解压后 `A/note.txt` 是 `sample-A`，`B/note.txt` 是 `sample-B`。再和 [Univer](/dsh/files/#univer) 一起用，ZIP 里的工作簿与导出原件逐字节一致。我还在浏览器点“上传文件”，选中 `upload-e2e.txt`。预览里出现了 `Sidebar-E2E-580`，落盘文件也与原件逐字节一致。文件夹拖放和跨会话布局还要单独看。

<a id="review"></a>
### 如果我关心同一个文件改了几次

我会另开干净环境试 lee259 的 Workbench。Git 的最终差异能看出从 A 到 C，工具活动记录还能帮助找回中间的 B。它会跟踪本次会话中的文件读写，记录本身也可能留下项目内容。[实现](https://github.com/lee259/dsh-workbench/blob/0dbeb0d76b5a6a50983ee087b1a442c2c81ea9c0/src/host/index.ts#L572-L580) · [发布清单](https://registry.npmjs.org/dsh-workbench/0.16.1)

```bash
dsh plugin --profile web add dsh-workbench@0.16.1
```

先保留默认设置，在右栏找到审查视图。让助手先读一份副本，分两轮把其中的“甲”改成“乙”、再改成“丙”。逐轮打开写入记录，最后与 `git diff` 对比。启动前发生的编辑或外部工具写入可能没有对应事件。只要最终差异就够时，我会保留原生界面。

**我会再试一次过期保存。** 工作台能在 `marker.txt` 第一行搜到 `ALPHA-017`。我用读到的原文作为 `expected` 保存了第二版，再沿用旧原文提交第三版，接口返回 `file_changed`，磁盘仍是第二版。碰到这个提示，先保留自己的草稿，重新读文件并核对差异，再决定怎样合并。

**活动记录也要与磁盘对照。** 我让本地模型读取 `note.txt`，原样写到 `seen.txt`。活动接口确实列出 `read` 和 `write`，但回答结束后两条记录还显示 `running`，结果中也混有其他会话。按 `sessionId` 筛选，再执行 `cmp note.txt seen.txt`，才注意到模型把行号也写了进去，把 `BAY-6731` 变成了 `1: BAY-6731`。所以我只用这个面板找线索，是否改对还得看文件。

<a id="tui"></a>
## 在 SSH 终端里继续昨天的对话

官方 [headless](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cli-help.zh.md) 适合脚本跑一次任务。想留在终端里选模型、交互审批和续聊，我会试独立的 DSH TUI。它有自己的启动器和配置，把包加入 Web 不能得到这个入口。先准备好同一用户可执行的 `dsh` 和 pnpm 10 以上版本。[客户端用法](https://github.com/ccch1mneyyy/dsh-TUI/blob/e16ced9341547e0b86fc311a2f73187ca36cafe6/README.md) · [实现](https://github.com/ccch1mneyyy/dsh-TUI/blob/e16ced9341547e0b86fc311a2f73187ca36cafe6/bin/dsh-tui.js#L1936-L1950) · [发布清单](https://registry.npmjs.org/@deepseek-harness-tui%2fdsh-tui/0.22.1)

**这项优先推荐给使用 macOS 或 Linux 的终端用户。** 该版 [Windows 默认配置](https://github.com/ccch1mneyyy/dsh-TUI/blob/e16ced9341547e0b86fc311a2f73187ca36cafe6/cordis.patch.yml#L197-L211)里，沙箱模式是 `danger-full-access`，审批策略是 `never`。有敏感目录或需要逐次审批的 Windows 主机先用已有受控入口，别直接照抄启动命令。其他平台也要检查 `/permission` 记录的选择。首次启动可能迁移共享的 DSH 数据，已有旧环境请先读[升级篇](/dsh/upgrade/)。

```bash
npm install -g @deepseek-harness-tui/dsh-tui@0.22.1
dsh-tui
```

**启动器和专用配置要分别检查。** 我第一次在断网环境里启动时遇到了 `ENOTFOUND`。运行 `dsh-tui doctor`，发现 `profile: not installed`。如果你也缺这一步，可以在允许访问包仓库的测试环境中按启动器使用的方式预装，再检查一次。

```bash
dsh plugin --profile dsh-tui add -w @deepseek-harness-tui/dsh-tui@0.22.1
dsh-tui doctor
dsh-tui
```

在 macOS 上我看到了 `launcher ↔ profile: aligned`，配置检查通过，交互终端能打开帮助和 `/resume` 菜单。我给独立的 `dsh-tui` profile 接上前面的[本地模型](#local)，在交互终端发送带 `TUI-184` 的问题。模型给出了回复，虽然多写了几句话，但退出后从同一目录运行 `dsh-tui --resume`，原问题和整段回复都回来了。这里验证的是交互模式。

这次在 `profiles/dsh-tui/cordis.patch.yml` 里，除前面的提供商和默认模型外，我还合并了下面这段。最后两行保留启动器传入的工作区和续聊会话。`minimal` 用于试对话，做文件任务前另查工具和权限。

```yaml
- id: dsh-tui
  config:
    provider: test-local
    model: qwen3
    preset: minimal
    workspace: !!js process.env.DSH_TUI_WORKSPACE_TARGET ?? undefined
    sessionId: !!js process.env.DSH_TUI_RESUME_SESSION ?? undefined
```

从单个测试目录启动，选择 DSH 后端。如果已经配置了本地服务，用 `/provider` 核对模型。让它只读 `说明.txt`，退出后回到同一目录运行 `dsh-tui`，用 `/resume` 找到刚才的会话，核对文件名和上一轮回答。第一次别传多个目录，客户端会同步工作区目录列表。若这次只新增了 TUI，可以用 `npm uninstall -g @deepseek-harness-tui/dsh-tui` 卸掉客户端，保留自己的 DSH 和历史。

<a id="memory"></a>
## 一句话该留在历史、项目，还是记忆里

“客户原话是什么”去搜历史。“订单号必须按文本导出”写在随项目评审的规则里。“我自己的周报喜欢先列交付”才考虑工作区笔记。Memory 会选择少量笔记加入后续提示词，不需要再部署服务。[实现](https://github.com/TheStreamCode/dsh-memory/blob/749b799986d969c353d78f2c1ea8202b0e94d111/index.js#L307-L332) · [发布清单](https://registry.npmjs.org/@thestreamcode%2fdsh-memory/2.0.0)

```bash
dsh plugin --profile web add @thestreamcode/dsh-memory@2.0.0
```

打开侧栏 **Memory → Add note → Workspace**，只勾选工作区甲，保存“周报第一栏固定叫本周交付 Q7”。在甲的新会话问“按我的偏好，周报第一栏叫什么”，随后到乙的新会话问同一句。甲应能给出 Q7，乙应说明没有约定。不要在问题里提示答案。最后删除笔记，另起新对话复查。已经发给模型的内容和已有对话仍可能保留。需要自动写回服务端的读者，另看 [OpenViking](/dsh/team/#viking)。

如果分不清是记忆没保存，还是模型没使用这条笔记，先排除前一种情况。我用记忆工具在甲保存 `WEEKLY-Q7`，换甲的新会话按这个完整关键词能查到，换乙查不到，最后用 `forget` 删除。在同时开启持续模式时也能完成这组操作。

我又保存了另一条含 `KELP-9916` 的周报约定，在同一工作区另开会话，只问周报该用哪个标记。能在发给模型的上下文里找到该值，模型也发起了记忆检索。切换本地推理服务时曾收到 503，等服务就绪后重问，回答里出现了 `KELP-9916`。跨工作区隔离测的是笔记查询，未据此判断所有模型都不会串用旧对话。

<a id="persistent"></a>
## 测试绿过一次，最后一次修改后呢

先试原生 [`/goal`](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/command-goal/README.zh.md)。在测试会话输入 `/goal 核对三份 CSV 并列出缺失来源`，用 `/goal` 查状态，`/goal pause` 暂停，`/goal resume` 恢复。恢复会话或重启进程后，目标可能还在，自动继续的许可需要重新确认。[目标状态与续行](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/goal/goal/README.zh.md)

如果任务要求“最后一次修改后必须跑过指定测试”，我才加 Persistent Mode。它会预留请求用量、按返回用量结算，还会判断验收记录的先后顺序。[验收规则](https://github.com/supaaa123/dsh-persistent-mode/blob/61ed6e1597f6456f1c91c6601f9e57850eba3841/README.zh-CN.md#L73-L86) · [实现](https://github.com/supaaa123/dsh-persistent-mode/blob/61ed6e1597f6456f1c91c6601f9e57850eba3841/src/budget.js#L142-L180) · [发布清单](https://registry.npmjs.org/@supaaa%2fdsh-persistent-mode/0.6.0)

```bash
dsh plugin --profile web add @supaaa/dsh-persistent-mode@0.6.0
```

1. 在已有测试的项目副本里先手动跑一次测试，确保能识别一条真的失败。比如项目本身用 Node 测试且存在 `test/export.test.js`，可用 `node --test test/export.test.js`。
2. 在空闲主会话点 **∞ 持续**。把默认的 100 万加权 token 调到自己能接受的预算，按需设轮数或时间上限。将默认的模型自主验收改为**指定命令**，每行填一条已经核过的命令。输出有数字摘要时，可要求至少通过一个用例。
3. 让助手修好测试，再在同一任务里调整一处被测代码。检查最后一次识别到的修改之后，是否又在默认工作目录执行了完整命令、用例数是否正确、退出码是否为零。若预算不足先看暂停原因和已有结果。

我把预算设成 **8,500 加权 token、最多 4 轮**，保存后读回了这两个值和 `verification: command`。指定命令留空时启动被拒绝，填入测试命令后能开启再取消。这是小样例的设置，实际预算要留出一次完整复测的余量。

我还把本地 `node --test` 的失败和成功结果依次交给发布包的验收逻辑。第一次退出码为 1，没有通过。修好后退出码为 0，记录有效。再传入一次写文件事件，旧记录失效，重跑成功才恢复。这个实验只覆盖验收逻辑。

**实际跑一遍，先看它会不会误报完成。** `minimal` 预设缺少 `get_goal` 和 `update_goal`，启动被拒。我改用 `standard`，上限设为 3 轮。本地模型反复给计划，第三轮后任务停在 `blocked`，验收仍是 `pending`，有效证据为 0。单独要求它执行命令时，外层隔离环境里没有可用的嵌套沙箱，DSH 拒绝运行。遇到这种情况先检查当前环境能否安全执行测试。我只推荐用它限制轮数、检查验收证据，尚未跑通无人值守的修复和复测。

插件识别不到的写入、漏报的 token、遗漏的测试仍可能造成误判。重要分支还得看独立 CI，费用以服务商记录为准。

## 还有三种界面需求，先算算多出来的维护工作

<a id="suite"></a>
### 同时需要任务看板、团队视图与 GitHub 联动

单纯定时执行用原生[自动化任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/schedule/README.zh.md)，子智能体分工有[共享任务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/team/README.zh.md)。下面这个套件会一次引入多个组件，适合确实要在同一界面协调这几件事的人。[实现](https://github.com/zhu1090093659/dsh-web/blob/66f574766900fe61b10c63c7932a4ea762aa90de/packages/dsh-web-all/cordis.patch.yml#L28-L41) · [发布清单](https://registry.npmjs.org/@linxin666%2fdsh-web-all/0.4.41)

```bash
dsh plugin --profile web add @linxin666/dsh-web-all@0.4.41
```

在“设置 → 插件 → 插件管理”里展开套件，逐项核对开关。SSH 和技能浏览器等组件默认可处于停用状态，装了套件也可能看不到入口。关闭不需要的组件，停用后对应代码仍随套件更新。[组件启停说明](https://github.com/zhu1090093659/dsh-web/blob/66f574766900fe61b10c63c7932a4ea762aa90de/packages/dsh-web-all/README.zh.md#L30-L33)先不授权 GitHub，用测试卡建一项只读任务，核对执行历史和实际结果。若只用到一个面板，先确认它值不值得承担整套组件的更新成本。遇到重复侧栏或挂件，按本文开头的顺序查来源。

**卡片建好和任务执行要分开看。** 我用 `task_board_create` 建了 `BoardTest`，在浏览器里看到了待办卡片，状态为 `todo`，执行次数仍是 0。若日志提示 `ledger is already owned`，先检查同一份看板数据是否正被另一个 Web 进程使用。我的两组测试都在停止重复实例、只留一个进程后恢复。不要直接删锁文件。

我又建了一张 `chat` 卡，要求只把 apple 翻译成中文。执行后状态从 `running` 变成 `done`，次数为 1，执行摘要里有“苹果”。另一次文件任务也显示 `done`，点开摘要却只有模型对终端报错的解释。**看板完成时，先打开对应会话，再查目标文件或测试结果。** 这两次都没有授权 GitHub。

<a id="market"></a>
### 经常要比较几个不同作者的插件

知道包名时，原生[插件管理器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/README.zh.md)就够用。需要浏览和检索社区目录时，再考虑单独加市场。[实现](https://github.com/dsh-market/dsh-market/blob/8141fac4547d7adec581ca761b2b35df9aee7b3f/src/index.ts#L584-L614) · [发布清单](https://registry.npmjs.org/dshmarket/1.89.1)

```bash
dsh plugin --profile web add dshmarket@1.89.1
```

打开“插件 → 插件市场 → 发现”，先关闭 AI 搜索。用完整包名查一次，再换成功能关键词，对照作者、仓库、npm 版本。拿同名结果试一次，确保自己能区分再点安装。AI 搜索会额外调用模型，目录热度也无法证明代码经过审核。

先试一个不需要在线目录的操作。我在已安装列表看到了市场自身及版本 `1.89.1`，给一个作者加收藏再取消，读回的收藏状态分别为真和假。如果本地列表正常、发现页为空，接着查目录服务是否能访问。我再从这台 Web 访问 `/dsh-market/registry`，线上目录返回 18,103 条记录，里面有重名项。比如 `dsh-free-search` 在目录里显示 1.6.7，本轮实际安装的是 1.7.1。安装前我会再核对 npm 包名和版本。AI 搜索未测。

<a id="genui"></a>
### 在一条回答里排序和筛选

如果只要复制结果，用 Markdown 表格。需要本地交互时，GenUI 能识别 `dsh-ui` 代码块。**仅当测试环境的 pnpm 满足 `>=11.7.0 <12` 时试这一项**。[仓库的说明文字](https://github.com/omdsh-dev/dsh-genui/blob/3e90a7815232426247166d1d06f118b66c67ed9f/README.zh-CN.md#L420)还停留在以前的范围，[实际清单](https://github.com/omdsh-dev/dsh-genui/blob/3e90a7815232426247166d1d06f118b66c67ed9f/package.json#L90-L96)已包含当前候选版。我在隔离目录用了 pnpm 11.21.0，日常的 12.30.1 保持不变。[实现](https://github.com/omdsh-dev/dsh-genui/blob/3e90a7815232426247166d1d06f118b66c67ed9f/src/plugin/index.ts#L571-L595) · [发布清单](https://registry.npmjs.org/@changfenhuang%2fdsh-genui/0.22.0)

```bash
dsh plugin --profile web add @changfenhuang/dsh-genui@0.22.0
```

保持默认配置，新建会话，要求“用 dsh-ui 生成一个可按耗时排序的服务表，甲 9 ms、乙 12 ms、丙 2 ms”。点两次表头，应按数字在 2、9、12 与倒序之间切换。检查操作时有没有额外模型请求。若只有代码文本，先看组件是否启用，再看生成结构是否符合[组件规范](https://github.com/omdsh-dev/dsh-genui/blob/3e90a7815232426247166d1d06f118b66c67ed9f/SKILL.md)。

若复杂表格没有出现，先让助手把下面的 JSON 放进一个 `dsh-ui` 代码块，检查能否看到数值 17。

```json
{"title":"LAB","items":[{"type":"stat","label":"Test","value":"17"}]}
```

我用 `validate_dsh_ui` 验过这份结构，`render_ui` 返回 `rendered`。把 `stat` 改成不存在的 `nonsense` 就被拒绝。接下来我让本地模型在 `dsh-ui` 代码块里原样输出下面的内容。

```json
{"title":"Latency check","items":[{"type":"table","columns":["Node","Latency"],"types":["text","num"],"rows":[["Oak","9"],["Pine","12"],["Fir","2"]]}]}
```

浏览器里实际出现了表格。两次点击 `Latency`，行顺序先是 Fir 2、Oak 9、Pine 12，再是 Pine 12、Oak 9、Fir 2。这里特意用了 12，如果按字符串排，12 就会跑到 2 前面。

## 更新失败时，先找第一处报错

| 最早看到的信号 | 我接下来查什么 |
| --- | --- |
| `dsh is not …` 或命令找不到 | 先看 `type -a dsh` 或 `Get-Command dsh -All`，确认当前终端使用的 Node 和安装来源 |
| 版本范围不满足 | 先查 `engines.dsh`。存在时由它决定，缺失时才逐一检查 DSH peers。手工批准构建解决不了版本冲突 |
| `ERR_PNPM_IGNORED_BUILDS` | 读清脚本来自哪个直接或间接依赖、为何要构建。只批准审过的项，重试失败也要检查 profile 的 `pnpm-workspace.yaml` 是否保留批准 |
| 获取锁超时 | 查持锁进程和 pnpm 子进程是否仍在下载，是否并发点了更新。锁文件存在不能证明持有者已退出 |
| “全部更新”后仍是旧版 | 对照依赖范围、`overrides`、锁文件、安装目录和正在运行的版本，看是否需重启 |
| `patch: entry … not found` | 对照旧条目 ID 和当前 bundle，找出哪个覆盖层还在引用已移除的条目 |

有些依赖脚本会以宿主用户权限执行。把 `cloudflared`、`cpu-features`、`ssh2` 一概批准，或者把一百多条 peer 告警全当成无害信息，都会掩盖真正的问题。`$DSH_HOME/cache`、npm 缓存和 pnpm 共享存储也要分开看。会话、凭据、附件、profile 和备份都不能按缓存处理。[构建审批和豁免](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/plugin-manager/README.zh.md#version-compatibility-and-exemptions) · [写锁实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/util/atomic-write/src/index.ts#L235-L286) · [目录用途](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/util/home-paths/src/index.ts#L177-L193)

### 只在打开网络检查时才失败

[Inspector 的网络检查](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/inspector/src/host/inspection/network.ts#L48-L56)会检查 `globalThis.fetch`。如果已有扩展把它改成访问器，观察器会拒绝接管。此时我会在相同版本下比较四组环境，原厂、仅开捕获、仅加扩展、两者同开。每次核对启动、请求是否可见，以及长对话压缩后能否继续。

修改宿主或请求内容的扩展还需要可恢复的原件。若无法说明它动了哪些文件、发往什么地址、卸载后怎样复原，我就保留原厂行为。一次短对话成功不足以判断长任务是否稳定。

[按使用场景挑选插件](/dsh/plugins/)

[回到系列目录](/dsh/) · [下一篇 · 模型套餐的钱到底扣在哪里？](/dsh/models/)
