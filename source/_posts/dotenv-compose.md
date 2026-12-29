---
title: 改了 .env 为什么不生效？从 Python 一直查到 Docker Compose
date: 2026-04-15 13:30:00
updated: 2026-12-29 16:08:00
permalink: python/dotenv-compose/
categories: Python
tags: [环境管理, Docker, 后端]
description: 用同一个测试变量逐层核对文件、进程、Compose 插值和服务配置，避免把密钥打印进日志。
toc: true
---

*[DeepAgents 手册](/2026/04/15/DeepAgents%E5%BC%80%E5%8F%91%E5%AE%9E%E6%88%98%E5%AE%8C%E6%95%B4%E6%89%8B%E5%86%8C/)里已经用过 `load_dotenv()`。本文按那次记录归档，更新时补测了环境变量优先级和 Compose 插值。*

在终端里改了一个值，Python 读到的还是旧值。放进 Compose 项目后，配置里能搜到这个值，服务里却找不到原变量。我用一个叫 `DEMO_MODE` 的无害变量把这两个问题拆开。

## 先确认 Python 从哪里读到值

新建一个空目录，用 Python 3.12 和 python-dotenv 1.2.5。下面的命令使用 POSIX shell。

```bash
uv venv --python 3.12
uv pip install --python .venv/bin/python python-dotenv==1.2.5
printf 'DEMO_MODE=file\n' > .env
```

保存为 `settings_demo.py`。实际项目里请不要输出真实凭据。

```python
import os
from pathlib import Path
from dotenv import dotenv_values, load_dotenv

path = Path(__file__).resolve().with_name(".env")
if not path.is_file():
    raise FileNotFoundError(path)

print("文件", dotenv_values(path)["DEMO_MODE"])
print("启动", os.getenv("DEMO_MODE"))
load_dotenv(path)
print("默认", os.getenv("DEMO_MODE"))
load_dotenv(path, override=True)
print("显式覆盖", os.getenv("DEMO_MODE"))
```

```bash
env -u DEMO_MODE .venv/bin/python settings_demo.py
DEMO_MODE=cli .venv/bin/python settings_demo.py
```

| 启动方式 | 只读文件 | 初始环境 | 默认加载后 | 允许覆盖后 |
|---|---|---|---|---|
| 无同名变量 | file | None | file | file |
| 终端已设 cli | file | cli | cli | file |

`dotenv_values` 可以先单独检查文件。`load_dotenv` 默认保留已有的环境变量，适合部署平台负责注入配置的项目。不要为了让一次调试通过就全局开启 `override=True`。调试器还可能提前注入环境变量，排查时同时检查启动配置。

## Compose 读到了 .env，服务能读到哪个变量

在同一目录创建 `compose.yaml`。这里把两个名字故意写成不同的值。

```yaml
services:
  demo:
    image: busybox:1.37
    environment:
      MARK: ${DEMO_MODE:?missing}
```

```bash
env -u DEMO_MODE docker compose config --format json
DEMO_MODE=cli docker compose config --format json
```

我用 Compose v5.5.1 检查解析结果。`services.demo.environment` 第一次是 `{"MARK":"file"}`，第二次是 `{"MARK":"cli"}`。两次都没有 `DEMO_MODE` 这个键。Compose 取它来生成 `MARK`，服务要读取的是 `MARK`。

想把另一个文件里的键值传给服务时，可以在该服务下使用 `env_file`。如果应用只需要一个键，我更愿意在 `environment` 里明确列出来，避免把整份开发环境一起传进去。故意把 `DEMO_MODE` 设为空字符串再运行，`:?missing` 会在配置解析时报告错误。

## 旧服务还在运行怎么办

1. 先确认运行命令所在目录、所选 Compose 文件、`--env-file` 和当前终端。对涉及密钥的项目，只在可信终端检查目标字段。完整配置可能包含敏感信息。
2. 改的是构建参数、运行环境还是程序自己读取的文件？前两者分别涉及重建镜像和更新容器。挂载文件还取决于程序是否会热加载。
3. 对需要变更的服务，按部署流程重新应用配置。单纯 `restart` 不会把变更后的 Compose 配置写进旧容器。
4. 检查服务内读取的非敏感标志值，并实际调用依赖该配置的功能。

这次实测止于 Python 进程和 Compose 配置解析，没有拉取镜像或重启服务。读者可以先在独立项目复现，再处理 RAGFlow 等多服务项目。

参考 [python-dotenv 实现](https://github.com/theskumar/python-dotenv/blob/main/src/dotenv/main.py)、[Compose 插值](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)、[服务环境变量](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)和 [restart 说明](https://docs.docker.com/reference/cli/docker/compose/restart/)。
