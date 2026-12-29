---
title: 从源码运行 DSH 0.4.0-rc.1，为什么 Schema 导出返回 1？
date: 2026-08-18 19:00:37
updated: 2026-12-29 19:35:19
permalink: dsh/develop/
categories: AI
tags: [DSH, AI编程, CLI]
description: 独立构建并运行 DSH，按插件 ID 排查 Web 的 6 条分组错误和 Headless 的部分投影警告，附官方验收命令。
toc: true
---

Web 已经能打开，`--dump-config-schema` 仍然返回 1。两件事我在同一份 **DSH 0.4.0-rc.1** 源码里都复现了。查清原因要分别看启动时挂载了什么，以及导出器能把多少配置规则写成 JSON Schema。

这组实验只使用官方仓库的源码、内置组合包和工具。先在空目录构建，再用[真实模型查文件](/dsh/tool/)，再[对照 Native 和 PTC](/dsh/framework/)。如果启动时报缺少服务，可以用同一个实验目录[追踪 Cordis 依赖与生命周期](/dsh/cordis/)。[系列目录](/dsh/)

## DSH 原教程与本次版本

[第一个插件](https://deepseek-harness.github.io/deepseek-harness/develop/basic/) · [插件配置](https://deepseek-harness.github.io/deepseek-harness/develop/basic/config) · [插件与生命周期](https://deepseek-harness.github.io/deepseek-harness/develop/framework/)

上面是持续更新的文档。本文按[入门原文的修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/8d3674695ba708d90719fad504357c1897fd7fce)归档。2026-12-29 从 [dsh-v0.4.0-rc.1 源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/README.zh.md#run-from-source)重新构建，提交 `a27af8b2`。运行环境为 macOS arm64、Node.js 26.15.1、pnpm 11.28.5。[根目录清单](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/package.json)要求 Node.js `^24.22.3 || >=26.13.1`。

<a id="lab"></a>
## 先隔离环境，再执行第一条 DSH 命令

只换工作目录仍可能沿用日常 profile。下面从 macOS 终端进入一个干净的 Bash，单独设置 HOME、DSH 数据目录、Agent 目录和临时目录。先确认可信的 Node、npm、Git 和编译工具可以用。下面的 PATH 按 Apple 芯片的 Homebrew 路径填写。

```bash
lab=$(mktemp -d) || exit 1
cd "$lab" || exit 1
mkdir home data agents tmp
env -i HOME="$PWD/home" DSH_HOME="$PWD/data" DSH_AGENTS_HOME="$PWD/agents" \
  TMPDIR="$PWD/tmp" PATH="$PWD/runtime/node_modules/.bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" \
  /bin/bash --noprofile --norc
```

等新提示符出现，再运行下一段。pnpm 只安装到实验目录。只在新目录里执行这些命令，源码构建会生成产物并在这份检出中安装 Git 钩子。

```bash
npm install --prefix "$PWD/runtime" --ignore-scripts --no-audit --no-fund pnpm@11.28.5 || exit 1
git clone --depth 1 --branch dsh-v0.4.0-rc.1 https://github.com/deepseek-ai/deepseek-harness.git src || exit 1
cd src || exit 1
git rev-parse HEAD
node -v
pnpm --version
pnpm install --frozen-lockfile || exit 1
pnpm run build || exit 1
pnpm --silent dsh --version
```

本次构建汇总为 `12 passed, 0 failed, 0 skipped`，版本输出 `0.4.0-rc.1`。项目脚本调用 `apps/cli/src/bin.ts`，启动时使用已经构建的依赖。后文的 `--silent` 用来避免 pnpm 的脚本提示混进 JSON。所有命令都在 `src` 根目录执行，`../` 指向隔离实验目录。

<a id="hello"></a>
## 分别验证 Web 和 Headless 的入口

```bash
pnpm --silent dsh web --no-open --host 127.0.0.1 --port 0
```

端口 0 让系统选空闲端口。保持终端打开，使用它输出的完整地址访问。实测未登录访问根路径返回 401，带本次登录令牌的地址返回 200 和 HTML。不要公开带令牌的地址。按 Ctrl+C 停止 Web 后继续。

```bash
pnpm --silent dsh headless --dump-config > ../headless.yaml
grep -A 3 'id: agent-default-model' ../headless.yaml
grep -A 2 'id: tool-registry-' ../headless.yaml
cat "$DSH_HOME/profiles/headless/package.json"
```

我看到的 Headless 清单只有 `@deepseek-ai/dsh-base` 和 `@deepseek-ai/dsh-headless` 两个组合包，`dependencies` 为空。默认配置里 Native 开启，PTC 关闭。这一步用于确定模型和工具入口，真实调用留到下一篇。

<a id="schema"></a>
## 为什么能导出 JSON，退出码却是 1

先同时保留命令状态、标准输出和标准错误。不要直接把导出命令接到 `grep`，下游命令成功会让人误判导出成功。导出器会导入模块，检查陌生来源之前先读[CLI 关于导出边界的说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/reference/README.zh.md#config-schema-dump)。

```bash
for profile in web headless; do
  rc=0
  pnpm --silent dsh "$profile" --dump-config-schema > "../$profile.json" 2> "../$profile.log" || rc=$?
  echo "$profile exit=$rc"
  cat "../$profile.log"
  node - "$profile" <<'JS'
const x = require('../' + process.argv[2] + '.json')['x-cordis']
console.log('complete', x.complete, 'entries', x.entries.length)
const byPath = new Map(x.entries.map(e => [e.path, e]))
for (const d of x.diagnostics) {
  const e = byPath.get(d.path)
  console.log(d.level, d.path, e?.id, e?.status)
}
JS
done
```

| 原生 profile | 声明条目 | 错误诊断 | 部分投影 | `complete` / 退出码 |
| --- | ---: | ---: | ---: | --- |
| Web | 239 | 6 | 5 | `false` / 1 |
| Headless | 111 | 0 | 1 | `false` / 1 |

如果输出文件为空，先检查准备、加载与解析阶段的错误。有 JSON 时再查 `x-cordis`。[CLI 源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/src/dump-config-schema.ts#L42-L47)会在打印文档后检查 `complete`。[完整性判断](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/app-boot/src/config-schema/document.ts#L166-L171)还会检查条目状态和同名插件是否拥有多种 Schema。

### Web 的六个位置为什么报错

这次 `/233` 是 `cua-runtime`，`/234` 到 `/238` 依次是 `preset-standard`、`preset-chat`、`preset-ptc`、`preset-minimal`、`preset-cordis`。这些编号随配置顺序变化，排查自己的环境时用上面的脚本查 ID。

- [ComputerUseGroup](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/computer-use/cua/src/runtime-group.ts#L8-L30) 继承了 `Group`，会根据服务可用性调整子项。[AgentPreset](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/preset/agent-preset/src/index.ts#L12-L28) 主动声明了 `EntryGroup.key`，把子插件配置交给预设注册表。
- [Schema 收集器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/app-boot/src/config-schema/collect.ts#L96-L119)发现分组标记后，按对象身份识别原生 Group 和 Include。这两种自定义实现都没通过该判断，于是出现 `unrecognized Loader tree carrier`。[上游测试](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/tests/dump-config-schema.expected.e2e.ts#L210-L230)也明确检查了自定义分组的拒绝行为。
- [收集自身配置和展开子项是分开的](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/app-boot/src/config-schema/collect.ts#L199-L234)。所以五个预设自身的 `status` 仍是 `schema`，整份文档却不完整。请同时核对 `diagnostics` 和 `entries`。不要据此替换实际 Web 预设，替换会改变运行行为。

### Headless 只有警告，为什么也失败

[upstream-skills](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/connector/upstream-skills/src/index.ts#L43-L56) 对 `skillsUrls` 的每一项执行转换函数。JSON Schema 无法复现这段运行时回调，导出器标为 `partial`。它是这次 Headless 的唯一诊断。Web 还涉及 `contactFormUrl` 的正则、`host` 和 `publicUrl` 的转换，以及 `transcriptView` 的宽松校验。

### 用官方注册表单独做一次正向对照

下面临时建一个只检查声明的 profile，只选用仓库自带的 Native 注册表。子 Shell 退出后，原实验的 `DSH_HOME` 恢复。这个最小组合无法承担完整 Agent 任务。

```bash
(
  set -e
  DSH_HOME=$(mktemp -d)
  export DSH_HOME
  folder="$DSH_HOME/profiles/inspect-only"
  mkdir -p "$folder"
  printf '%s\n' '{"name":"dsh-profile-inspect-only","private":true,"dependencies":{},"dsh":{"profile":{"bundles":[]}}}' > "$folder/package.json"
  printf '%s\n' '- insert:' '    - id: tool-registry-native' '      name: "@deepseek-ai/dsh-tool-registry-native"' > "$folder/cordis.patch.yml"
  pnpm --silent dsh inspect-only --dump-config-schema > ../only.json
  node -e "const x=require('../only.json')['x-cordis']; console.log(x.complete, x.entries[0].id, x.entries[0].status)"
)
```

实测输出 `true tool-registry-native schema`，命令退出码 0。它能说明这一项可完整导出，无法代表整份 Web 配置。还可以运行[上游自带的 CLI 专项测试](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/tests/dump-config-schema.expected.e2e.ts)。

```bash
pnpm run test:expected apps/cli/tests/dump-config-schema.expected.e2e.ts
```

本次 11 项全部通过。其中包括对不认识的分组返回部分结果和退出码 1 的用例。需要完整 Schema 的自动化任务应同时要求进程成功且 `complete === true`。如果目的只是检查某项配置有没有生效，先看 `--dump-config`，再看[真实工具调用](/dsh/tool/#events)。不需要修改默认 Web 预设来消除诊断。
