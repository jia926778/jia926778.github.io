---
title: OpenClaw 和 Hermes 的配置改到哪里了？先在空目录做一次回读
date: 2026-05-17 19:30:00
updated: 2026-12-29 16:11:00
permalink: ai/agent-config-check/
categories: AI
tags: [Agent, CLI, 环境管理]
description: 用同一套检查步骤找出配置文件，测试合法值、非法值与恢复默认值，记录两次安装遇到的实际问题。
toc: true
---

*我在[claude-tap 技术文档](/2026/05/17/claude-tap%E6%8A%80%E6%9C%AF%E6%96%87%E6%A1%A3/)里最早记过怎样启动 Hermes Agent。本文按那份文档的日期归档，OpenClaw 和 Hermes 的配置对照在更新日实测。*

试新版本时，我希望知道自己改了哪份配置，失败后原值还在不在。为此我把 OpenClaw 和 Hermes 放在两个空目录里，不启动网关，不接消息平台，也不填模型密钥。

以下为 macOS arm64 上的终端实验。用的是全新测试目录和独立进程环境。改配置目录只能隔离这些文件，有凭据的机器上跑陌生代码还需要额外的系统隔离。

## 先确认安装方式

| 工具 | 本次依据 | 复现时先检查 |
|---|---|---|
| OpenClaw | npm 版 2026.12.23，Node.js 26.15.1 | `npm view openclaw@2026.12.23 engines` |
| Hermes Agent | [源码快照 8a39ac3](https://github.com/NousResearch/hermes-agent/tree/8a39ac3a4efeeccbbadb02f5e14744cc9970a79a)，Python 3.14.6 | `hermes --version`、代码提交和实际解释器 |

我遇到两个坑。第一个是用 npm 省略可选依赖时，OpenClaw 仍然能打印版本，但写入配置提示缺少 macOS 原生检查支持。在隔离目录补齐同版本可选依赖后，重新用空目录写配置，这条警告才消失。

第二个是 Hermes 的源码包。普通 `uv pip install .` 被这个提交的构建流程主动拒绝。使用现成客户端的读者请走[官方安装说明](https://hermes-agent.nousresearch.com/docs/getting-started/installation)。要复现源码测试，可在空目录用下面的开发方式。

```bash
git clone https://github.com/NousResearch/hermes-agent.git hermes-lab
cd hermes-lab
git switch --detach 8a39ac3a4efeeccbbadb02f5e14744cc9970a79a
uv venv --python 3.14 .venv
uv pip install --python .venv/bin/python -e .
.venv/bin/hermes --version
```

我用的是同一提交的源码归档，版本输出带 `unknown`，所以记录了归档提交。`pyproject.toml` 中能解析的 Python 版本范围比开发者注释里的支持范围宽，复现时选了 3.14。

## OpenClaw，试一次失败的写入

在另一个空目录执行以下命令。这里采用局部安装，仅检查配置子命令，不注册系统服务。正式使用请核对[官方安装说明](https://docs.openclaw.ai/install)。

```bash
npm install --prefix "$PWD" --include=optional --ignore-scripts openclaw@2026.12.23
(
  set -eu
  lab=$(mktemp -d)
  export OPENCLAW_HOME="$lab"
  export OPENCLAW_STATE_DIR="$lab/state"
  export OPENCLAW_CONFIG_PATH="$lab/demo.json"
  mkdir "$OPENCLAW_STATE_DIR"
  cli="$PWD/node_modules/.bin/openclaw"
  "$cli" --version
  "$cli" config file
  "$cli" config set gateway.port 19001 --strict-json
  "$cli" config validate
  if "$cli" config set gateway.port '"bad"' --strict-json; then
    echo "意外接受了字符串端口"
    exit 1
  fi
  "$cli" config get gateway.port
)
```

先看 `config file` 指向的文件。我的第一次写入通过，第二次提示期望数字，实际收到字符串，退出码为 1。随后读取仍是 19001。这里只能确认配置文件的状态，没有任何服务开始监听 19001。

## Hermes，验证取消设置以后读到什么

回到上面的 Hermes 源码目录。如果已经使用官方方式安装，把下面的 `cli` 赋值换成对应可执行文件路径。

```bash
(
  set -eu
  lab=$(mktemp -d)
  export HERMES_HOME="$lab"
  test -d "$HERMES_HOME"
  cli="$PWD/.venv/bin/hermes"
  "$cli" config path
  "$cli" config get display.compact
  "$cli" config set display.compact true
  "$cli" config get display.compact
  "$cli" config unset display.compact
  "$cli" config get display.compact
)
```

我的配置路径在临时目录下，文件名是 `config.yaml`。设置后返回 `true`，取消后返回 `false`。这里读到的是解析后的有效值。删除显式配置后，默认值仍可能存在。

## 拿这套方法排查日常环境

- 终端和后台服务结果不同，先比较实际运行用户、启动环境和配置路径。两个进程的 `HOME` 可能不同。
- 设置值能回读，行为没有变化，查生效条件。先查运行进程是否读了这一份文件，再决定是否需要重新加载。
- 原项目已有自定义值时，记录变更前的值和来源。`unset` 恢复默认行为，未必能还原以前的自定义值。

这两个实验没有验证模型调用、记忆同步、消息渠道或自启动。进一步可查 [OpenClaw 配置命令](https://docs.openclaw.ai/cli/config)、[环境变量](https://docs.openclaw.ai/help/environment)和 [Hermes 配置实现](https://github.com/NousResearch/hermes-agent/blob/8a39ac3a4efeeccbbadb02f5e14744cc9970a79a/hermes_cli/config.py)。
