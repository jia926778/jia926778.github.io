---
title: VS Code 里 Python 能运行，为什么 F5 和 pytest 读不到同一个文件？
date: 2026-10-19
updated: 2026-12-29 15:42:00
permalink: python/debug-pytest/
categories: Python
tags: [VS Code, 环境管理, CLI]
description: 用一个找不到 JSON 文件的例子，核对 uv 解释器、调试入口和工作目录，再让 pytest 在临时目录重现问题。
toc: true
---

在项目根目录跑脚本一切正常，换到另一个终端就报 `FileNotFoundError`。同一份代码在 VS Code 里按 F5 能读到文件，测试任务里却找不到。碰到这种情况，我先把三样东西打印出来，分别是 Python 路径、工作目录和最终打开的文件。

## 造一个能稳定复现的例子

下面用 macOS 或 Linux 终端。Windows 也可以直接在编辑器里创建同名目录和文件。示例使用 Python 3.12，已安装 [uv](/2026/04/13/uv_安装升级卸载使用教程/) 的读者可以在一个新目录中准备环境。

```bash
uv init --bare --python 3.12 --pin-python path-lab
cd path-lab
uv add --dev pytest
mkdir data
echo '{"count": 7}' > data/sample.json
```

在根目录创建 `report.py`。先故意保留一个依赖当前目录的写法。

```python
import json
import sys
from pathlib import Path

def read_count():
    path = Path("data/sample.json")
    print(sys.executable, Path.cwd(), path.resolve(), sep="\n")
    return json.loads(path.read_text(encoding="utf-8"))["count"]

if __name__ == "__main__":
    print(read_count())
```

先从根目录执行 `uv run python report.py`，最后一行应该是 `7`。再换个目录，但继续使用同一个解释器。

```bash
(cd data && ../.venv/bin/python ../report.py)
```

第二次会去找 `data/data/sample.json`。包能正常导入，失败的是文件路径。重新安装 Python 解决不了这个问题。

## F5 要调试谁

用 VS Code 打开 `path-lab` 整个文件夹，安装 Microsoft 的 Python 和 Python Debugger 扩展。通过命令面板里的 `Python: Select Interpreter` 选择项目的 `.venv`。新开一个终端，运行 `python -c "import sys; print(sys.executable)"` 和上面的第一行比对。

在 `.vscode/launch.json` 中合并这个配置。如果项目已有其他启动项，只把对象追加到 `configurations` 数组。

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "核对报表路径",
      "type": "debugpy",
      "request": "launch",
      "program": "${workspaceFolder}/report.py",
      "cwd": "${workspaceFolder}",
      "console": "integratedTerminal"
    }
  ]
}
```

在 `return` 行打断点，选“核对报表路径”再按 F5。依次看 `sys.executable`、`Path.cwd()`、`path.resolve()` 和 `path.exists()`。把 `cwd` 改成 `"${workspaceFolder}/data"` 再运行一次，就能在编辑器里做同一个对照。完成后恢复原来的 `cwd`。

如果项目平时用 `python -m package.report` 启动，就把 `program` 换成 `"module": "package.report"`。不要同时指定两个入口，也别把左边当前选中的测试文件当成服务入口。

## 修掉隐含依赖，再让测试换目录

先决定文件属于谁。随脚本一起分发的样例可以相对脚本定位。用户传入的路径则可以约定相对调用目录解析。下面保留这两种行为，把 `report.py` 中的函数换成这段。

```python
def read_count(path=None):
    if path is None:
        path = Path(__file__).resolve().parent / "data" / "sample.json"
    return json.loads(Path(path).read_text(encoding="utf-8"))["count"]
```

在旁边放一个 `test_report.py`。第一个测试应先在旧函数上跑一次，确认它能抓住刚才的问题。

```python
import pytest
from report import read_count

def test_default_elsewhere(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert read_count() == 7

def test_custom_file(tmp_path):
    sample = tmp_path / "custom.json"
    sample.write_text('{"count": 0}', encoding="utf-8")
    assert read_count(sample) == 0

def test_missing_file(tmp_path):
    with pytest.raises(FileNotFoundError):
        read_count(tmp_path / "missing.json")
```

```bash
uv run python -m pytest -q
```

我用 Python 3.12.13 和 pytest 9.2.0 复现了目录错误，修正后这三个测试都通过。第二个测试特意用了 `0`，可以发现把合法的零值替换成默认值的错误。编辑器步骤按[官方调试说明](https://code.visualstudio.com/docs/python/debugging)整理，实测范围是命令行和测试样例。

## 临时文件和测试缓存分开处理

`tmp_path` 给每个测试一个独立目录。`.pytest_cache` 保存上一次失败的测试等信息。修改缓存位置不会改变业务文件的读取路径。

想把缓存放进项目的临时区，可以在现有 `pyproject.toml` 对应表里合并以下设置，不要重复声明同名表。

```toml
[tool.pytest.ini_options]
cache_dir = ".tmp/pytest-cache"
```

如果还要指定测试临时目录，我会给每次执行一个全新的空目录。在 POSIX 终端可以这样运行。

```bash
mkdir -p .tmp
run_dir=$(mktemp -d .tmp/pytest-run.XXXXXX) &&
  uv run python -m pytest -q --basetemp="$run_dir"
```

**pytest 会清空指定的基础临时目录。** 不要传项目根目录、共享缓存或留着上次失败证据的目录。仅当 `.tmp/` 全部是临时产物时，才把它加入项目忽略规则。

最后在 VS Code 执行 `Python: Configure Tests`，选择 pytest 和正确的测试目录。命令行通过、测试面板找不到用例时，先检查发现测试用的解释器和路径。看到汇总后也要确认进程正常退出。

参阅 [VS Code 测试配置](https://code.visualstudio.com/docs/python/testing)、[pytest 临时目录说明](https://docs.pytest.org/en/stable/how-to/tmp_path.html)和 [uv 项目指南](https://docs.astral.sh/uv/guides/projects/)。
