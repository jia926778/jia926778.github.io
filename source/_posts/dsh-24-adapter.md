---
title: 给 DSH 新增一个 Package，怎样追到 Ark 的一次工具调用？
date: 2026-07-14 22:23:53
updated: 2026-12-30 09:21:15
permalink: dsh/adapter/
categories: AI
tags: [DSH, Agent]
description: 在独立源码树注册 LLM Adapter，按流、分片和调用 ID 核对随机文件内容，区分工具请求、回答与会话标题。
toc: true
---

如果模型答对了文件里的内容，怎么知道请求经过了自己写的适配器？我先给它一个独立的提供方名 `parcel-lab`，再让脚本当场生成随机代号。只有在这个路由上看到工具参数，沿同一次调用找到读取结果，最后收到完全相同的代号，实验才算通过。

[新增 Package 原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-package.zh.md) · [新增 LLM Adapter 原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-an-llm-adapter.zh.md) · [子系统索引](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/README.zh.md) · [下载补丁、脚本及测试清单](/downloads/dsh-rc1/lab7.zip)

<a id="package"></a>
## 先让新包在干净检出里构建

按[第 22 篇的准备步骤](/dsh/bundle/#prepare)单独开一个空白实验目录，解压示例，停在 `src`。不需要安装上一节的设置插件。`llm-lab.patch` 是针对 rc.1 的本地实验补丁，可以先用 `git apply --stat` 看清改动。不要在日常 DSH 或有未提交修改的仓库里应用。

```bash
set -eu
test "$(git rev-parse HEAD)" = a27af8b2726eccfcbdbffc1c79b5100248bb81bc
test "$DSH_HOME" = "$(dirname "$PWD")/data"
test -z "$(git status --porcelain)"
git apply --check ../examples/llm-lab.patch
git apply ../examples/llm-lab.patch
pnpm install --frozen-lockfile
pnpm --silent run constraints
pnpm --silent run verify-subsystem-pages
pnpm --silent run verify-tsconfig-paths
pnpm --silent run typecheck
pnpm --silent run build
test -s packages/experimental/llm-lab/lib/index.js
```

自己从零写包时，有三处容易被最小示例省掉。

1. **包放在哪儿？** 我先放进 `packages/llm`，触发了[产品运行时依赖检查](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/check-workspace-constraints.ts#L573-L591)。独立实验不该强制内置产品加载。按[实验包约定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/AGENTS.md)把整个目录放到 `packages/experimental/llm-lab`，在 `scripts/experimental-package-policy.ts` 的包名映射中登记它。只在实验进程加载构建产物。
2. **谁编译它？** 对照相邻的 Host 包写 `package.json`、`tsconfig.json` 和 `tsdown.config.ts`，把 Cordis 与 llm 列为共享依赖和开发依赖。在 `tsconfig.host.json` 补工程引用，运行 `pnpm run gen-tsconfig-paths`。新增包时需同步锁文件，我用 `pnpm install --prefer-offline --no-frozen-lockfile` 更新并确认只多出 9 行本地工作区记录。读者拿到的补丁已含这些记录。
3. **为何能编译还过不了检查？** 照抄 `private: true` 与这次仓库的包元数据约束冲突。补丁按同目录结构提供 `publishConfig.access`、`repository.directory`、多语言资源及中英文说明，并同步目录、翻译记录和 `gen-config-catalog`、`gen-plugin-packages` 的输出。包名沿用仓内命名规则，仅用于本地实验，**不要执行发布命令**。

<a id="route"></a>
## 把请求交给一个新路由

打开 `packages/experimental/llm-lab/src/index.ts`。下面是注册入口，依赖由 Cordis 提供。

```ts
export const inject = ['llm']
export function apply(ctx: Context): void {
  ctx.llm.registerAdapter(['parcel-lab'], new LabAdapter(ctx.llm))
}
```

`LabAdapter` 继承 `LlmAdapter`。`listModels` 只留下 `deepseek-v4.1-flash`，把返回值的提供方改成实验名。`resolveModel` 先查取消信号，再校验型号。`stream` 拒绝未支持的 `stop` 选项，接着逐块转发。核心写法如下，完整计数与终止检查见补丁。

```ts
for await (const chunk of this.runtime.stream({ ...options, provider: 'ark-lab' })) {
  yield chunk
}
```

`provider` 必须写在展开参数之后，否则外层名称会覆盖上游名称，请求可能再次落回自己。这里实测的是新 Adapter 的注册、路由和流处理。方舟的鉴权、网络和协议转换仍由原生 `llm-pi-ai` 负责。[运行时的派发过程](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm/src/index.ts#L198-L292)解释了为什么同一请求能被两层观察到。

<a id="stream"></a>
## 沿一次 read 找回随机代号

按[第 08 篇的方舟配置](/dsh/tool/#greet)原样创建 `../ark.yml`，在隔离 Bash 中静默输入并导出 `ARK_LAB_KEY`。真实调用会消耗额度。实验只生成一行随机文本，请勿改用私人文件。

```bash
(
  trap 'unset ARK_LAB_KEY' EXIT
  node --import tsx/esm --input-type=module - < ../examples/adapter.mjs
)
unset ARK_LAB_KEY
```

脚本用 `runProfile` 启动 headless 服务，在随机目录里创建只读 Agent。先核对模型列表、错误型号的 `UNSUPPORTED_OPTION` 和预先取消的请求，再写 `label.txt`。提示只要求使用 `read` 读取并回答一行代号。这里指定了工具，验证的是模型生成参数和完成调用的能力。

| 观察位置 | 这次实际看到什么 |
| --- | --- |
| `llm/stream` 只保留 `parcel-lab` | 第一轮以 `tool-calls` 结束，收到 9 个 `tool-call-delta`。块数随请求变化 |
| `block-end` → `tool/call` | 按流内 `index` 拼接 `argumentsDelta`，再用调用 ID 串起完整参数和会话事件。只有一次 `read`，路径解析到实验文件 |
| `tool/result` → `assistant/message` | 同一 ID 的结果含随机的 `TULIP-` 加八位十六进制字符，最终回答去掉首尾空白后逐字匹配 |
| 流结束 | 正文与 `session-title` 各有一次 `stop`。每条观测流都在结束前收到 `usage`，结束后没有新块 |

第一次我用字符串相等判断增量和完整参数，实验失败。对照[原生转换代码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/src/stream.ts#L302-L320)和[组装逻辑](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm/src/assembler.ts#L69-L86)，这次差别只有冒号后的空格。

```text
{"file_path": "label.txt"}
{"file_path":"label.txt"}
```

脚本保留原串比较结果，对这一步的两份 JSON 分别解析后深比较。数字变字符串、字段缺失和无效 JSON 三个反例都必须失败。完整块到会话工具调用仍要求原串一致。第二次失败发生在 `agent.whenIdle()` 返回之后，当时自动标题还在生成。现在按 `purpose` 区分流，等已经开始的各条流退出后再判断。单独一个标题的 `stop` 不能证明正文完成。[流式子系统原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/llm-streaming.zh.md)

<a id="checks"></a>
## 哪些结论可以复跑

下载包的 `tests7.txt` 列出 17 个上游测试文件。退出带密钥的环境后，在同一实验源码目录运行以下命令。它们验证本地行为，真实 Ark 调用由上面的脚本单独验证。

```bash
unset ARK_LAB_KEY
pnpm exec vitest run $(cat ../examples/tests7.txt)
```

本次专项测试通过 705 例。仓库全量检查还有一个独立问题，`rescope-vendor:check` 指向 `packages/experimental/liveshare/tests/preset-surface.spec.ts` 的旧名称。没有应用补丁的同一提交也能复现。我保留了原检查和原文件，不能据此宣称整个上游仓库通过全部检查。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/3d0ad3db3e4002c565f7d592a152429e306843f7)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
