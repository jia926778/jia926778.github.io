---
title: uv使用一站式教程
date: 2026-04-13 14:30:00
tags: [环境管理, CLI]
categories: Python
description: 按安装来源选择 uv 的升级与卸载方式，管理解释器、项目与锁文件。
toc: true
---

# uv 安装 / 升级 / 卸载 / 使用 专属详细教程

> 先认清正在运行的 uv 来自哪里，再分别管理工具、解释器、项目环境和缓存。本文的项目迁移和打包实验使用 uv 0.12.0。



***

## 一、全平台安装教程

uv 支持多种安装方式，你可以根据自己的习惯选择，**优先推荐官方一键安装**，最省心。

<span id="1-官方推荐一键安装（跨平台通用，90-用户选这个）"></span>

### 1. 官方独立安装程序

这是官方最推荐的安装方式，自动适配你的系统，无需额外配置。

#### macOS / Linux 系统

打开终端，执行以下命令：



```
curl -LsSf https://astral.sh/uv/install.sh | sh
```

#### Windows 系统

以**普通用户权限**打开 PowerShell（无需管理员），执行以下命令：



```
irm https://astral.sh/uv/install.ps1 | iex
```

### 2. 系统包管理器安装（适合习惯包管理的用户）

如果你习惯用系统包管理器管理软件，可以选择对应命令：



| 系统 / 包管理器        | 安装命令                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| macOS (Homebrew) | `brew install uv`                                                                                      |
| Windows (Winget) | `winget install astral-sh.uv`                                                                          |
| Windows (Scoop)  | `scoop install uv`                                                                                     |
| Debian/Ubuntu、Fedora/RHEL（Linux） | 官方 standalone 脚本 `curl -LsSf https://astral.sh/uv/install.sh \| sh`；或 `pip install uv`。官方现已不提供独立 apt/rpm 仓库，发行版仓库入口以官方文档为准 |

<span id="3-pip-安装（兼容所有已有-Python-环境）"></span>

### 3. pip 安装到指定 Python 环境

先确认解释器归属。受系统包管理器管理的 Python 可能拒绝直接安装，建议使用独立虚拟环境。



```
python -m pip install uv --upgrade
```

### 4. 手动二进制安装（适合自定义部署）

如果你想手动控制安装，可以直接从[官方 GitHub Release 页](https://github.com/astral-sh/uv/releases)下载对应系统的二进制文件，解压后把`uv`/`uv.exe`放到系统 PATH 目录下即可。

### 5. 安装验证

安装完成后，**关闭并重新打开终端**，执行以下命令，输出版本号即安装成功：



```
uv --version
```

### 6. 如何判断你的安装方式？

如果你忘了自己是怎么装的 UV，可通过以下命令判断：



```
# macOS/Linux 执行

type -a uv

# Windows PowerShell 执行

Get-Command uv -All
```

路径只提供线索。先核对符号链接和安装记录，比如 `brew list --versions uv` 或 `python -m pip show uv`，再选升级方式。



| 路径特征                                         | 安装方式                   |
| -------------------------------------------- | ---------------------- |
| `~/.local/bin/uv`                            | 官方一键安装                 |
| `/opt/homebrew/bin/uv` 或 `/usr/local/bin/uv` | Homebrew 安装            |
| `C:\Users\XXX\scoop\apps\uv\`                | Scoop 安装               |
| `C:\Program Files\uv\uv.exe`                 | Winget 安装              |
| 包含 `envs\` 或 `venv\` 路径                      | pip 安装在虚拟环境 / Conda 环境 |
| 自定义路径                                        | 手动二进制安装                |



***

## 二、升级 UV（重点：不同安装方式升级命令完全不同！）

使用负责安装的工具升级。`uv self update` 适用于支持自更新的独立安装，包管理器安装的版本可能拒绝执行该命令。

### 1. 官方一键安装的升级

如果你是用官方一键脚本装的，用 UV 自带的自更新命令，一键升级到最新版：



```
uv self update
```

### 2. 包管理器安装的升级

用你安装时用的包管理器来升级：



| 包管理器                | 升级命令                                     |
| ------------------- | ---------------------------------------- |
| Homebrew            | `brew upgrade uv`                        |
| Winget              | `winget upgrade astral-sh.uv`            |
| Scoop               | `scoop update uv`                        |
| APT (Debian/Ubuntu) | `sudo apt update && sudo apt upgrade uv` |
| DNF (Fedora/RHEL)   | `sudo dnf upgrade uv`                    |

### 3. pip 安装的升级

如果你是用 pip 装的，用 pip 升级即可：



```
pip install --upgrade uv
```

### 4. 手动安装的升级

手动下载最新的二进制文件，替换旧的文件即可。

### 升级注意事项



1. 升级后先在分支里运行 `uv lock --check`。提交锁文件变更前检查 CI 的 uv 版本和依赖差异。

2. 如果升级后提示权限错误，**不要用 sudo 执行升级命令**，UV 是用户级工具，sudo 会导致权限混乱，删除旧的安装文件重新安装即可。



***

## 三、按安装来源卸载 uv

### 1. 独立安装程序

先按[官方卸载说明](https://docs.astral.sh/uv/getting-started/installation/#uninstallation)核对路径。以下命令只查询位置，便于区分程序、缓存、解释器和工具。

```bash
# macOS 或 Linux，Windows PowerShell 可用 Get-Command uv, uvx -All
type -a uv uvx
uv cache dir
uv python dir
uv tool dir
uv tool list
```

确认归属后，独立安装只移除对应的 `uv`、`uvx` 可执行文件，检查 shell 配置里是否还引用原路径。保留正在被项目引用的 Python 与工具。

### 2. 包管理器安装的卸载

用包管理器卸载：



| 包管理器                | 卸载命令                            |
| ------------------- | ------------------------------- |
| Homebrew            | `brew uninstall uv`             |
| Winget              | `winget uninstall astral-sh.uv` |
| Scoop               | `scoop uninstall uv`            |
| APT (Debian/Ubuntu) | `sudo apt remove uv`            |
| DNF (Fedora/RHEL)   | `sudo dnf remove uv`            |

### 3. pip 安装的卸载

用 pip 卸载即可：



```
pip uninstall uv
```

### 4. 手动安装的卸载

直接删除你下载的`uv`/`uv.exe`二进制文件即可。

### 5. 检查已有项目

虚拟环境可能依赖由 uv 下载的解释器。删除解释器前，用项目虚拟环境的 Python 运行 `python -c "import sys; print(sys.base_prefix)"`，确认它指向哪里。要释放缓存空间可以单独检查 `uv cache clean --help`，不要把整个用户数据目录当缓存。

***

## 四、核心使用入门（装完就能用）

<span id="1-必做：配置国内镜像源（解决下载慢）"></span>

### 1. 什么时候需要换下载源

先按默认配置运行。下载失败时区分网络、证书、Python 版本不兼容和缺少对应平台的 wheel。我的 uv 0.12.0 不接受旧笔记中的 `uv config set` 子命令。临时指定可信索引可用 `uv add --default-index https://pypi.org/simple requests`。这里只演示官方索引的地址格式，已有企业源时先核对团队要求。

如果全项目都要使用同一个源，按 [uv 索引文档](https://docs.astral.sh/uv/concepts/indexes/)在 `pyproject.toml` 中配置 `[[tool.uv.index]]`。不要提交认证信息。

### 2. 新项目从零开始完整流程



```
# 1. 创建并进入项目文件夹

mkdir my_project && cd my_project

# 2. 初始化UV项目（一键生成标准配置文件）

uv init

# 3. 锁定项目用的Python版本（比如用3.12）

uv python pin 3.12

# 4. 安装依赖（比如requests、pandas）

uv add requests pandas

# 5. 安装开发依赖（比如测试、格式化工具）

uv add --dev pytest black

# 6. 无需激活环境，直接运行代码！

uv run python main.py
```

### 3. 老项目（requirements.txt）迁移流程

先把目录复制到独立工作区。下面的流程假设已有 `requirements.txt` 和入口脚本，没有 `pyproject.toml`。已有项目元数据时，先检查它，跳过初始化。

```bash
uv init --bare --no-workspace --vcs none --python 3.12 --pin-python
uv add -r requirements.txt
uv sync --locked
uv run --locked python -c "import sys; print(sys.executable, sys.version)"
uv run --locked python main.py
```

我在旧项目副本里验证时，`uv init --existing` 会直接报参数不存在。改用 `--bare` 后原来的 `main.py` 仍在，导入测试依赖后也能运行。再次初始化会提示已存在项目。迁移时还要逐条核对原文件中的私有源、可编辑依赖与平台条件。

一个容易漏看的区别是 `requires-python = ">=3.12"` 允许更高版本。我在未固定项目解释器时实际选到了 3.14。需要复现 3.12 时，核对 `.python-version` 和运行时版本。配置值和实际进程的关系也可参考[环境变量实验](/python/dotenv-compose/)。

#### 在另一个环境验证 wheel

在全新的父目录执行下面的命令。此例创建库项目，不把普通脚本项目直接当成可发布包。

```bash
mkdir wheelcase && cd wheelcase
uv init --lib --no-workspace --vcs none --python 3.12
uv build --wheel
uv venv --python 3.12 clean
uv pip install --python clean/bin/python dist/*.whl
cd ..
wheelcase/clean/bin/python -c "import wheelcase; print(wheelcase.__file__)"
```

我得到 `wheelcase-0.1.0-py3-none-any.whl`。在源码目录外导入时，路径指向新环境的 `site-packages`。如果路径仍指向工作目录，先排查同名模块和可编辑安装。重新构建时只选本轮生成的一个 wheel。Windows 上把 `clean/bin/python` 换成 `clean\Scripts\python.exe`。

参考 [uv 项目初始化](https://docs.astral.sh/uv/concepts/projects/init/)和[打包指南](https://docs.astral.sh/uv/guides/package/)。

### 4. 日常高频命令速查



| 场景                 | 命令                     |
| ------------------ | ---------------------- |
| 拉完代码同步环境           | `uv sync`              |
| 安装新依赖              | `uv add 包名`            |
| 运行代码 / 工具          | `uv run python xxx.py` |
| 升级所有依赖             | `uv lock --upgrade`    |
| 查看已安装包             | `uv pip list`          |
| 一键运行临时工具（比如 black） | `uvx black xxx.py`     |



***

## 五、常见问题排查

### 1. 升级后版本还是旧的？

先查 `type -a uv` 或 `Get-Command uv -All`，逐个用绝对路径执行 `--version`。如果升级的是另一份安装，调整所需终端的 PATH 顺序，再打开新终端检查。无需卸载其他项目正在使用的版本。

### 2. 卸载后还有 uv 命令？

核对别名、符号链接和包管理器记录。只有确定了具体安装的归属且不再需要时，才按前面的对应方式卸载。

### 3. 安装 / 升级提示权限错误？

先看报错指向二进制、缓存还是 Python 目录。查看路径所有者与写权限，按负责该文件的包管理器处理。不要把 `~/.local/share/uv` 整体删除，其他项目可能仍在引用其中的解释器。

### 4. Conda 环境里用 UV 有冲突？

避坑：不要在 Conda 的`base`环境里用 UV，Conda 会接管 Python 解释器，容易出冲突。建议用 UV 自己的 Python 版本管理，或者在 Conda 的虚拟环境里用。
