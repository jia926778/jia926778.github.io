---
title: DSH 能跳到函数定义吗？用 clangd 跟一次跨文件调用
date: 2026-07-28 18:06:07
updated: 2026-12-30 09:21:15
permalink: dsh/lsp/
categories: AI
tags: [DSH, Agent]
description: 从 main.c 的调用点追到头文件，核对 Ark 的工具参数、LSP 的坐标和真实返回。附五组原生实验和 Web 入口。
toc: true
---

我只告诉模型调用点在 `main.c` 第 2 行第 25 列，没告诉它头文件名。它连续调用两次 `lsp`，第一次拿到 `defs.h:1:19`，第二次拿到函数签名。这个结果能复核，因为调用点、语言服务器和模型各自看到的坐标都可以查。

[官方 LSP 原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/lsp.zh.md) · [stdio 提供方](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/lsp-stdio/README.zh.md) · [工具实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/tool-lsp/src/index.ts) · [开发入门](https://deepseek-harness.github.io/deepseek-harness/develop/basic/)

<a id="lab"></a>
## 准备第 18–21 篇的实验

在 macOS 上用[第 07 篇的隔离 Bash](/dsh/develop/#lab)检出并构建 `dsh-v0.4.0-rc.1`，留在 `src`。提交须为 `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`。在[第 08 篇](/dsh/tool/#greet)找到“接通方舟 Agent Plan”，只执行创建 `../ark.yml`、静默输入和导出 `ARK_LAB_KEY` 的步骤。脚本会核对文件内容，使用 `ark-lab` 下的 `deepseek-v4.1-flash`。模型会接收实验上下文和工具返回，调用会消耗额度。只用合成文件。

下载[实验脚本](/downloads/dsh-rc1/lab23.mjs)到 `src` 上一级，读完再运行。这里用标准输入让 Node 从源码根目录解析模块。每次启动都新建工作区、DSH 数据目录和 Agent 目录。请在同一个隔离 Bash 里定义函数。

```bash
node --check ../lab23.mjs
dsh_case23() {
  node --import tsx/esm --input-type=module - "$1" < ../lab23.mjs
}
/usr/bin/clangd --version
dsh_case23 lsp
```

只有这一项需要现成的 `/usr/bin/clangd`。我用的是 Apple clangd 21。没有该命令时先停在版本检查，其他实验可独立运行。脚本使用官方 `runProfile`，Headless 由脚本接管发问和等待，关闭一次性 runner，设置只读和各自的工具列表。没有安装第三方 DSH 插件。自动场景要求断言通过并正常退出，Web 由人操作。全部完成后执行 `unset ARK_LAB_KEY`，退出实验 Bash。不要公开带有本地访问令牌的启动地址或会话日志。

## 为什么在默认配置里找不到工具

我分别检查了 `pnpm --silent dsh headless --dump-config` 和 `pnpm --silent dsh web --dump-config`。在这份干净检出里，两份配置都没列出 LSP 三个包。把 `lsp` 写进工具白名单也不会替你启动服务器。脚本在本次进程的 `case.yml` 里用 `insert` 装配源码构建出的三个 `lib/index.js`。

| 原生包 | 实际负责的事 | 怎么判断到了这一层 |
| --- | --- | --- |
| [lsp](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/lsp/src/index.ts) | 根据文件扩展名选择提供方 | 查 `main.txt` 得到 `LSP_UNAVAILABLE`，还没启动 clangd |
| [lsp-stdio](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/lsp-stdio/src/index.ts) | 把 `.c` 和 `.h` 映射到语言 `c`，按工作区启动 clangd | 服务直接查询返回头文件 URI 和零基范围 |
| [tool-lsp](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/lsp/tool-lsp/src/index.ts) | 接收模型参数，取得会话工作目录并转换坐标 | `tool/call` 中出现 `goToDefinition` 和 `hover` |

本例把 `servers.clangd.command` 固定为已核对的本地程序，参数为 `--background-index=false` 和 `--clang-tidy=false`。语言服务需要本地文件和子进程能力，只在可信实验目录运行。不要把读代码的权限等同于隔离任意语言服务器的能力。

## 用两行 C 代码排除坐标偏移

脚本生成的 `main.c` 保留原来的空格。改变缩进后要重数列号。

```c
#include "defs.h"
int main(void) { return score(2); }
```

同目录的 `defs.h` 只写一行。

```c
static inline int score(int x) { return x+7; }
```

对比这三处数据。工具按从 1 开始的 UTF-16 位置计数，服务按从 0 开始的位置计数。如果行首有表情符号，编辑器显示宽度还可能和 UTF-16 单元数不同。

| 位置 | 输入或输出 |
| --- | --- |
| Ark 发出的工具调用 | `{"operation":"goToDefinition","file_path":"main.c","line":2,"character":25}` |
| 脚本直接调用 `ctx.get('lsp').query` | `position: {line: 1, character: 24}`，返回范围起点 `{line: 0, character: 18}` |
| 工具返回模型 | `defs.h:1:19`。同一调用点执行 `hover` 得到 `static inline int score(int x)` |

如果有工具调用却没有位置，先检查光标是否落在 `score` 上。遇到 `LSP_UNAVAILABLE` 则先查后缀映射。这个例子只验证定义和悬停，不能据此推断大型项目的引用检索完整性。

<a id="pack"></a>
## 本地能运行，打成包又是什么样

在另一个没有密钥的隔离 Bash 中，或在下列子 Shell 里执行。这里打包的对象是已有服务包。

```bash
(
  unset ARK_LAB_KEY
  mkdir -p ../bundle
  cd packages/lsp/lsp || exit 1
  pnpm --silent pack --pack-destination ../../../../bundle
  tar tf ../../../../bundle/deepseek-ai-dsh-lsp-0.4.0-rc.1.tgz
)
```

压缩包里有 `lib/index.js`、类型声明和 `locale/zh.json`。pnpm 11.28.5 的 `pack` 在这里拒绝 `--ignore-scripts`，我检查了这个固定版本的包没有打包生命周期脚本才执行。不要对陌生包照搬。官方[发布教程](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.zh.md)还涉及带组合清单的 bundle 和 profile 安装。本例没有发布或安装这个包。另一个[自写插件实验](/dsh/bundle/#install)演示如何从压缩包安装并验收。下一步可以用同一环境查[系统提示词和长期目标](/dsh/goal/)。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/ba3125234a4e968d19220eeac10642c41524fc19)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
