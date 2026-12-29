---
title: 给 Codex 和 Claude Code 接同一个 MCP 工具，如何确认它真的能用？
date: 2026-10-19
updated: 2026-12-29 16:10:00
permalink: ai/mcp-two-clients/
categories: AI
tags: [MCP, AI编程, CLI]
description: 用一组库存数据区分工具注册、连接、调用成功和业务错误，附可独立运行的 Python 客户端。
toc: true
---

给 AI 编程工具接上库存查询后，我最关心的有两件事。查到 0 时，它会不会把“没库存”当作接口失败？输入一个不存在的商品编号，它又会不会拿一个正常的 0 敷衍过去？

我把这两个问题做成了一个完全在本机运行的实验。先验证协议和工具，再把同一个进程交给两个客户端配置。全程不用模型密钥。

## 第一步，给工具准备三个答案

在新的练习目录中执行以下命令。我使用 macOS、Python 3.12 和官方 Python SDK 1.30.0。示例用的是 `mcp.server.fastmcp`，另装的 `fastmcp` 是不同的发行包。

```bash
uv venv --python 3.12 mcp-lab
uv pip install --python mcp-lab/bin/python "mcp==1.30.0"
```

保存为 `server.py`。用标准输入输出传输时，普通日志写到标准错误，避免把调试输出混进协议消息。

```python
from mcp.server.fastmcp import FastMCP

app = FastMCP("shelf")

@app.tool()
def remaining(sku: str) -> int:
    """查询演示库存。"""
    values = {"A": 7, "B": 0}
    if sku not in values:
        raise ValueError("未知编号")
    return values[sku]

if __name__ == "__main__":
    app.run(transport="stdio")
```

直接执行服务器后一直等待是正常的。下面的客户端会自己启动它，不用事先占用一个终端或开端口。

## 第二步，直接查工具列表和返回值

在同一目录保存 `check.py`。

```python
import asyncio
import sys
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

async def main():
    path = Path(__file__).with_name("server.py").resolve()
    server = StdioServerParameters(command=sys.executable, args=[str(path)])
    async with stdio_client(server) as (reader, writer):
        async with ClientSession(reader, writer) as session:
            await session.initialize()
            tools = await session.list_tools()
            assert "remaining" in {t.name for t in tools.tools}
            for sku, expected in [("A", "7"), ("B", "0"), ("X", None)]:
                result = await session.call_tool("remaining", {"sku": sku})
                if expected is None:
                    assert result.isError and "未知编号" in result.content[0].text
                else:
                    assert not result.isError and result.content[0].text == expected
                print(sku, result.isError, result.content[0].text)

asyncio.run(main())
```

运行 `mcp-lab/bin/python check.py`。请使用正常解释器模式，`-O` 会移除断言。

| 编号 | 实测 isError | 核验的含义 |
|---|---|---|
| A | False | 返回 7，正常路径 |
| B | False | 返回 0，合法的空库存 |
| X | True | 错误文字包含“未知编号” |

我还会故意把 B 的期望值写成 1，确认脚本以非零状态退出。能够列出工具只证明发现阶段成功，还需要真的调用一次。

## 第三步，在隔离配置里分别接入

我使用 Codex CLI 0.180.0、Claude Code 2.1.358。先按 [Codex CLI](https://developers.openai.com/codex/cli/) 和 [Claude Code](https://code.claude.com/docs/en/overview) 的说明安装对应客户端。下面的命令适用于已经能在终端执行 `codex` 和 `claude` 的环境。先运行 `codex mcp add --help` 和 `claude mcp add --help` 对照版本。

把下面一段放在同一终端执行。用子 shell 限定临时配置的作用域，先检查正在使用的两个目录。若客户端由组织托管，还要遵守托管策略。

```bash
(
  set -eu
  lab=$(mktemp -d)
  export CODEX_HOME="$lab/codex"
  export CLAUDE_CONFIG_DIR="$lab/claude"
  mkdir "$CODEX_HOME" "$CLAUDE_CONFIG_DIR"
  py="$PWD/mcp-lab/bin/python"
  file="$PWD/server.py"
  test -x "$py" && test -f "$file" || exit 1
  echo "$lab"
  codex mcp add shelf -- "$py" "$file"
  codex mcp get shelf
  claude mcp add --scope local --transport stdio shelf -- "$py" "$file"
  claude mcp get shelf
  claude mcp remove --scope local shelf
  codex mcp remove shelf
)
```

我看到 Codex 回显启用状态、传输方式、解释器和脚本路径。Claude Code 还显示了 `Connected`。两边都能移除刚才注册的条目。这里的 `local` 属于 Claude Code 的项目私有配置。Codex 这次写入临时 `CODEX_HOME` 下的用户配置，两边的作用域不同。

## 换个实现，客户端测试能复用吗

为了确认工具契约和实现分开了，我又用 [MoonBit](https://www.moonbitlang.com/download) 编译了一次相同的查询逻辑。这个实验用 `moon 0.1.20261218`、Node.js 26.15.1 和前面的 Python SDK。MoonBit 负责编译业务计算，Python 仍然负责 MCP 协议。

在练习目录执行 `moon new --user demo --name stock stock`。进入 `stock`，把 `cmd/main/moon.pkg` 改成下面的内容。

```text
import {
  "moonbitlang/core/env",
}

pkgtype(kind: "executable")
```

同目录的 `main.mbt` 内容如下。

```text
fn main {
  let args = @env.args()
  match args.last() {
    Some("A") => println("7")
    Some("B") => println("0")
    _ => println("UNKNOWN")
  }
}
```

在 `stock` 运行 `moon build --target js`，检查输出的 `main.js`。我这版可以这样复制到新的对照目录，保留原实验。

```bash
mkdir ../alternate
cp _build/js/debug/build/cmd/main/main.js ../alternate/stock.js
cp ../check.py ../server.py ../alternate/
cd ..
node alternate/stock.js B
```

应当输出 0。接着只替换 `alternate/server.py` 中 `remaining` 的函数体，保留装饰器和参数类型。

```python
    import subprocess
    from pathlib import Path

    js = Path(__file__).resolve().with_name("stock.js")
    result = subprocess.run(
        ["node", str(js), sku], capture_output=True, text=True,
        timeout=3, check=True
    )
    value = result.stdout.strip()
    if value == "UNKNOWN":
        raise ValueError("未知编号")
    return int(value)
```

运行 `mcp-lab/bin/python alternate/check.py`。实测三种结果都和原来一致。如果客户端启动进程时没有继承 Node.js 的路径，需先确认它的 `PATH`。这里每次调用都开新进程，适合做对照测试，高频查询还要测进程启动开销。

## 配好了却用不起来，先查哪层

1. 客户端找不到服务。核对当前项目、配置目录和注册名称，特别留意从另一个工作树启动的窗口。
2. 能读配置却连不上。直接用配置里那支 Python 执行 `check.py`，检查依赖和脚本绝对路径。移动过的虚拟环境可能需要重建。
3. 工具可见但调用失败。对照工具参数、`isError` 和业务值，分别跑已知成功、零值和非法输入。
4. 工具调用成功，回答仍错。另行记录模型实际选择的工具和参数。本轮没有调用在线模型，不能据此评价自动选择工具的准确率。

进一步可看 [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)、[Codex 命令实现](https://github.com/openai/codex/blob/main/codex-rs/cli/src/mcp_cmd.rs)、[Claude Code 的 MCP 配置说明](https://code.claude.com/docs/en/mcp)。
