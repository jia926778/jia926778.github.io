---
title: DSH 框架排查手册，从安装组合包到用 run_code 调用工具
date: 2026-12-24 12:03:19
updated: 2026-12-29 17:58:32
permalink: dsh/framework/
categories: AI
tags: [DSH, Agent, AI编程]
description: 实测组合包安装、覆盖和卸载。追踪本机 Qwen3 的 PTC 程序，查清工具算出 3 箱、模型却答 1 箱的原因。
toc: true
---

同一份装箱工具，我在普通模式里能直接调用 `box_count`，改成 PTC 却提示缺少工具。终端里明明打印了 `[box] ready 12`。两个现象可以同时成立，插件注册成功后，还要看当前 Agent 的这一步拿到了哪些入口。

以下按照[架构原文修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/d26abda2e1fa163b0ebffc6654ff848dc0f0c4e2)归档，2026-12-29 在 **0.4.0-rc.1** 复验。先准备好[示例目录](/dsh/develop/#lab)，确认[六项工具检查](/dsh/tool/)通过。本文沿用同一终端与独立数据目录。

## DSH 原教程与本地实测

- 安装和启动时，先看[打包与安装插件](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)和[服务与依赖](https://deepseek-harness.github.io/deepseek-harness/develop/framework/service)。
- 工具已经加载却调不到时，对照[框架架构](https://deepseek-harness.github.io/deepseek-harness/reference/)、[Agent 轮次与步骤生命周期](https://deepseek-harness.github.io/deepseek-harness/reference/agent-lifecycle)和[工具执行流水线](https://deepseek-harness.github.io/deepseek-harness/reference/tool-execution-pipeline)。

这次我在两个独立的数据目录中分别试了 Web 和 Headless。Web 启动日志用来检查插件是否加载，Headless 的回放记录用来核对工具是否执行。

| 操作 | 实测结果 |
| --- | --- |
| Web 安装后不传开发补丁 | 出现 `[box] ready 12`，带令牌打开页面返回 HTTP 200 |
| Headless 计算 25 件物品的箱数 | 默认 3 箱，覆盖容量为 8 后变为 4 箱 |
| 切换 PTC，仍请求普通工具 | 回放程序报告缺少 `box_count`，退出码为 1 |
| 切换 PTC，改用 `run_code` | 外层调用完成，输出数值 3 和换行符 |
| 卸载 Headless 组合包 | 直接回放退出码为 1，显式加载本地补丁后又得到 3 箱 |

如果已经启动了第 08 篇的本地模型，可以先跳到[本地 PTC 实验](#local-ptc)，完成后再按顺序安装组合包。

## 先让工具离开临时补丁

只靠 `--patch overlay.yml`，下次忘了传参数就没有工具。要安装到指定 profile，先把工具目录做成一个能贡献配置的 npm 包。示例已经备好这三个文件。

- [boxes/package.json](/downloads/dsh-rc1/boxes/package.json) 的 `main` 指向 `index.mjs`，`dsh.bundle.patch` 指向 `./cordis.patch.yml`。本例只验证一个候选版，`engines.dsh` 明确填 `0.4.0-rc.1`。不要沿用[打包原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.zh.md)演示旧版兼容范围的示意值。
- [boxes/cordis.patch.yml](/downloads/dsh-rc1/boxes/cordis.patch.yml) 插入 `id: box-demo`，模块名是包名 `dsh-box-demo`。这里没有写容量，用 Schema 的默认值。
- [boxes/index.mjs](/downloads/dsh-rc1/boxes/index.mjs) 同时用于本地开发和链接安装。没有编译步骤。

```bash
dsh plugin --profile headless add ./boxes
cat "$DSH_HOME/profiles/headless/package.json"
dsh headless --dump-config | grep -A 3 'id: box-demo'
dsh headless --patch replay.yml 装箱
```

这次只保留回放补丁。我的 `dependencies` 里出现了指向本地目录的 `link:` 依赖，`dsh.profile.bundles` 依次列出 base、headless 和 dsh-box-demo，实际输出“需要 3 箱”。pnpm 提示链接包的 peer 依赖可能无法解析。这套工程在父目录显式安装了所需包，运行结果确认了当前路径可用。把链接目录移走就会改变这个条件。

**别漏看 profile 名。** 这里只装到 headless，Web 的清单不受影响。也想核对 Web 时，可以在同一工程临时切换数据目录。看到 `[box] ready 12` 并打开完整地址后，按 Ctrl+C 停止 Web。

```bash
web_home=$(mktemp -d) || exit 1
DSH_HOME="$web_home" dsh plugin --profile web add ./boxes &&
  DSH_HOME="$web_home" dsh web --no-open --host 127.0.0.1 --port 0
```

在同一终端卸载刚才的 Web 测试包。命令前面的变量只对该次进程生效，Headless 继续使用原来的实验目录。

```bash
DSH_HOME="${web_home:?}" dsh plugin --profile web remove dsh-box-demo
```

不要安装用于演示的回放适配器。[profile 启动逻辑](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/profile-boot.ts)

## 覆盖已有配置，别重复注册

```bash
printf '%s\n' '- id: box-demo' '  config:' '    capacity: 8' > eight.yml
dsh headless --patch eight.yml --patch replay.yml 装箱
```

结果变成“需要 4 箱”。移除 `--patch eight.yml` 又回到 3 箱。这里用相同 `id` 修改那一行。若另用 `insert` 加一个不同 ID 的插件行，却在同一作用域注册同名工具，我实测第二个实例报 `tool "box_count" is already registered`。改 YAML 的 ID 无法消除工具名冲突。

我还用独立安装目录复验了[本地模型](/dsh/tool/#local-model)。在组合包已经安装的情况下，用 `dsh headless --patch greet.yml --patch local.yml --json "$question"` 发起相同的 25 件任务，再在 `--json` 前加上 `--patch eight.yml`。两次模型都传入整数 25，结果依次为 3 和 4。这里要求模型服务仍在运行，`question` 和 `LOCAL_ONLY` 已按第 08 篇设置。不要额外插入 `overlay.yml`。

读取顺序可以从最终值倒查。先看命令行补丁，后传的覆盖先传的。再看 `$DSH_HOME/cordis.patch.yml`、profile 目录的 `cordis.patch.yml`，最后检查按顺序叠加的组合包。`--dump-default-config` 仍包含已选组合包，不能同时带 `--patch`。生成的 `cordis.yml` 不用手改。[CLI 参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/reference/README.zh.md)

## 从一条配置跟到一次结果

在[上一篇的事件记录](/dsh/tool/#events)中运行 `grep '"phase":"step_start"' ok.jsonl`，会看到同一轮里的第 1 步和第 2 步。下列源码链接固定在同一次发布。

| 观察点 | 实例里的证据 | 下一步查什么 |
| --- | --- | --- |
| 组合与加载 | `--dump-config` 里有 `box-demo` | 检查[模块路径和依赖](/dsh/develop/)，读启动告警 |
| Cordis 服务 | `inject` 等到 `tools` 后出现 ready | 若一直 pending，核对[服务键和提供方](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/service.zh.md) |
| Agent 和 Session | 这次任务触发两次 `step_start` | [第一步请求工具，第二步读回结果](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/architecture.zh.md)。一轮任务可以有多个步骤 |
| 工具可见性 | 适配器收到的 `tools` | 查[本步声明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/step.ts)、作用域限制和根注册表 |
| 执行策略 | 被拒绝或没有进入工具主体 | 查[执行顺序](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-execution-pipeline.zh.md)里的审批、guard、包装与结果处理 |
| 结果与历史 | 当前值为整数，回放看到文字 | 区分[实时事件与会话记录](/dsh/tool/#events)，按调用 ID 配对 |

如果给团队做库存查询，我会让服务接口约定“可用数量、单位、查询时间”，由提供方负责账号和数据源，由工具负责参数与渲染。这样换仓库系统时可以保留同一套工具验收题。装箱例子只有一条纯计算规则，没必要先拆三份包。[能力分层](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/practice/index.zh.md) · [团队场景](/dsh/team/)

要加审计时，只想知道结果就听 `tools/result`，避免输出整份参数。要在执行前决定是否放行，用 `tools/pre-execute`。需要委托给下一层时调用 `next()`，不要照抄到只负责通知的结果监听器上。审批和权限应由受控策略处理，隐藏渲染文本仍可能留下程序可读的值。[事件签名](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/events.ts)

<a id="ptc"></a>
## 让模型入口从 box_count 变成 run_code

先保留上一节已经安装的组合包。老写法给 `id: tools` 配 `config.mode: ptc`，我在这一版得到 `ValidationError`。看[工具服务定义](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/index.ts#L109-L120)，`mode` 已移除，`maxParallelSubCalls` 也已移到 PTC 注册表。默认 [base 组合包](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/base/cordis.patch.yml) 已经提供两行注册表配置和 Node 运行时，切换时改两个开关。

```yaml
- id: tool-registry-native
  disabled: true
- id: tool-registry-ptc
  disabled: false
```

这就是 [ptc.yml](/downloads/dsh-rc1/ptc.yml)。同一作用域只选一个根注册表。下面的第一条故意让适配器继续寻找普通入口，第二条才切换适配器的调用方式。

```bash
dsh headless --patch ptc.yml --patch replay.yml 装箱
BOX_PTC=1 dsh headless --patch ptc.yml --patch replay.yml --json 装箱
```

第一条报“缺少 box_count”，这句话来自示例适配器检查直接声明的工具列表。第二条的 `tool_call.tool` 是 `run_code`。示例发送固定程序 `inspect(await tools.box_count({ count: 25 }))` 和用途说明。`BOX_PTC` 是本文回放程序自定义的开关，DSH 的切换由 `ptc.yml` 完成。

我收到的 `tool_result.result` 是 `"3\n"`。内层调用得到数值 3，`inspect` 把它显示在外层结果里。普通入口则经过 `output.render` 得到“需要 3 箱”。新增工具若恰好落在模型请求发出之后，还需要等到下一步重新捕获声明。[PTC 实现说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/README.zh.md) · [工具子系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/tools.zh.md)

我在受限的外层环境里还遇到过 `sandbox-unavailable`。当时 macOS 不允许子进程创建 DSH 所需的沙箱。换到支持创建该沙箱的独立测试环境，保留 DSH 自带权限策略后才跑通。看到这个错误先检查运行时和系统限制，别把它当作工具未注册。

<a id="local-ptc"></a>
## 本地模型实测，工具返回 3，为什么回答 1

这一节另用[第 08 篇本地模型实验](/dsh/tool/#local-model)的终端。保持 `llama-server` 在运行，沿用 `run_local`、`question`、`eight.yml` 和未安装装箱包的实验 profile。如果已经按本文开头安装组合包，请先完成[下面的卸载检查](#remove-box)再回来，避免重复注册。运行模型生成的程序时保留 DSH 沙箱和审批，不要在业务目录操作。

```bash
run_local ptc-auto "$question" --patch ptc.yml
grep -F '[lab]' ptc-auto.log
grep -E '"type":"(tool_call|tool_result|final)"' ptc-auto.jsonl
node verify.mjs ptc-auto ptc 25 12
```

最后一条是验证器。在我的这次运行里它**正确地报了失败**。从同一个调用 ID 可以串起四件事。

1. Qwen3 选择了 `run_code`，生成的代码是 `await tools.box_count({ count: 25 });`。
2. `[lab]` 观察到了内层 `box_count` 的实参 `{"count":25}` 和返回值 3。
3. 外层 `tool_result.status` 是 `completed`，但返回给模型的文字只有 `(run_code completed with no output)`。
4. 模型最终回答 1 箱。任务进程退出码仍是 0。

[PTC 的 SDK 提示](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/src/ts-types.ts#L265-L275)要求程序用 `inspect` 展示选中的值。[空输出的处理](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-ptc/src/ptc.ts#L201-L213)解释了上面第三步。程序拿到了整数，模型下一步能读到的却只有一条空输出提示。单独在问题中提醒“用 inspect 输出实际返回值”后，这个模型仍省略了它，容量 12 和 8 两次都答了 15。进一步要求空输出时说明无法确认，模型两次都选择了放弃作答。

### 给出完整程序再做对照

```bash
program='执行以下一行 TypeScript 并只回复实际输出的数字：inspect(await tools.box_count({count:25}))'
run_local ptc12 "$program" --patch ptc.yml && node verify.mjs ptc12 ptc 25 12
run_local ptc8box "$program" --patch eight.yml --patch ptc.yml && node verify.mjs ptc8box ptc 25 8
```

这两次模型都把给出的代码交给 `run_code`。外层结果分别是 `"3\n"` 和 `"4\n"`，最终答复的箱数也正确。第二次回答附带英文解释，没有遵守只给数字的格式。这里验证的是指定程序的执行和读回，不能据此认定模型会自主写对程序。

对这种一次调用就能回答的问题，我会优先用 Native。需要 PTC 时，同时检查内层工具记录、外层可见输出和最终回答。结束后在原终端按[第 08 篇](/dsh/tool/#local-model)末尾的命令关闭本次模型服务。

<a id="remove-box"></a>
## 卸载后再做一次反向检查

```bash
dsh plugin --profile headless remove dsh-box-demo
dsh headless --patch replay.yml 装箱
dsh headless --patch overlay.yml --patch replay.yml 装箱
```

卸载后第一条任务找不到工具，退出码为 1。最后一条明确加载本地文件，又能得到 3 箱。这样可以分清组合包已移除、本地源码仍在这两件事。实测覆盖本地链接安装。没有向 npm 发布，也没有用远程模型测试选工具的概率。

以后升级时，我会先看 `dsh --version`，再查同一标签的[配置目录](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/config-catalog.zh.md)、[内置工具 Schema](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/tool-catalog.zh.md)和[持久化事件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/persistence-catalog.zh.md)。自写插件的生效配置仍要在实际 profile 下导出。然后重跑六个例子和卸载检查，保留发生变化的那条事件。
