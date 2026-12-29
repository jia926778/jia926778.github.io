---
title: 接口能连通，为什么还返回 422？用 curl 和 FastAPI 验一次 AI 工具参数
date: 2026-10-19
updated: 2026-12-29 15:41:00
permalink: python/api-contract-curl/
categories: Python
tags: [FastAPI, 后端, CLI]
description: 从一个被写成字符串的数字开始，用四个本地请求区分路径、请求体和业务约束，把故障复现留给下一次回归。
toc: true
---

我给一个工具约定了两个参数，关键词 `query` 和最多返回几条的 `limit`。调试界面里填的是 3，实际发出去的却可能是 `"3"`。如果服务端接受类型转换，这个差异会被悄悄抹平。等换成严格校验的接口，同样的调用就失败了。

用下面这个本地服务，可以只改变一个字段，看清请求到底在哪一步被拒绝。它只处理合成数据，不连接大模型。

## 启动只有一个业务接口的服务

在空目录中准备 Python 3.12 环境。以下命令使用 uv，也可以在已有的独立虚拟环境里安装同样版本。

```bash
uv init --bare --python 3.12 --pin-python
uv add fastapi==0.170.1 pydantic==2.14.4 uvicorn==0.58.0
```

保存为 `app.py`。

```python
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field

app = FastAPI()

class SearchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    query: str = Field(min_length=1)
    limit: int = Field(strict=True, ge=1, le=5)

@app.post("/search")
def search(args: SearchArgs):
    return {"query": args.query, "accepted": args.limit}
```

启动 `uv run uvicorn app:app --host 127.0.0.1 --port 18763`。另开一个终端。下面的例子使用支持 `--json` 的 curl 和 POSIX shell。Windows PowerShell 请先确认调用的是 `curl.exe`，也可以将 JSON 放到文件中，以 `--json @case.json` 发送。

## 只改变一个条件

```bash
url=http://127.0.0.1:18763/search
curl -sS -w '\nHTTP %{http_code}\n' --json '{"query":" docs ","limit":3}' "$url"
curl -sS -w '\nHTTP %{http_code}\n' --json '{"query":"docs","limit":"3"}' "$url"
curl -sS -w '\nHTTP %{http_code}\n' --json '{"query":"docs","limit":6}' "$url"
curl -sS -w '\nHTTP %{http_code}\n' --json '{"query":"docs","limit":3,"debug":true}' "$url"
```

| 输入变化 | 实测 HTTP 状态 | 看响应的哪个位置 |
|---|---:|---|
| 关键词两边有空格，数量为整数 | 200 | `query` 为 `docs`，`accepted` 为 3 |
| 数量变成字符串 | 422 | `detail[0].loc` 指向 `body.limit`，类型是 `int_type` |
| 数量超过上限 | 422 | 仍指向 `limit`，类型变为 `less_than_equal` |
| 多带一个字段 | 422 | 指向 `debug`，类型是 `extra_forbidden` |

这里的 `422` 是这个 FastAPI 示例的默认请求校验响应。实际项目可能有自定义异常处理器。先看服务的 OpenAPI 文档和响应体，再判断应该改调用方还是服务端。只在 `limit` 上配置严格模式，其他字段仍使用各自的规则。

再做一个反例。把第一条请求的 URL 改为 `"$url/missing"`，会得到 404。把端口改成一个确认没有服务监听的本机端口，curl 会报告连接失败，拿不到服务端返回的 HTTP 状态。这三种问题的排查顺序完全不同。

## 把请求交给下一次排障

我会保留一个最小成功样例，再按失败类型各留一个反例。需要在 CI 里检查时，不能只看 curl 的进程退出码。默认情况下，即便收到 422，传输也可能正常结束。

把下面的代码保存为 `check.sh`，在服务运行时执行 `sh check.sh`。

```bash
set -eu
url=http://127.0.0.1:18763/search
body=$(mktemp)
trap 'rm -f "$body"' EXIT
status=$(curl -sS --max-time 5 -o "$body" -w '%{http_code}' \
  --json '{"query":"docs","limit":"3"}' "$url")
test "$status" = 422
python3 - "$body" <<'PY'
import json
import sys
from pathlib import Path
error = json.loads(Path(sys.argv[1]).read_text())["detail"][0]
if error["loc"] != ["body", "limit"] or error["type"] != "int_type":
    raise SystemExit("校验失败的位置或原因发生变化")
print("已确认 limit 拒绝字符串")
PY
```

这里预期的就是 422。若将来服务端悄悄放宽了校验，脚本会以非零状态退出。完成后回到运行 Uvicorn 的终端，按 Ctrl+C 关闭服务。

## 换成 AI 工具调用时，我会比对三份数据

1. 发给模型的工具定义里，`limit` 是否写成了整数，有没有上下限。
2. 模型给出的参数经 SDK 解析后，`limit` 是整数还是字符串。
3. HTTP 客户端最终发出的请求体有没有再做一次字符串化，或者注入额外字段。

给同事复现时，保留脱敏后的请求文件、预期状态码和关键字段即可。GUI 客户端便于探索，脚本便于复跑。含真实授权头、Cookie、用户输入的完整导出不应放进共享仓库。

相关文档包括 [FastAPI 请求体](https://fastapi.tiangolo.com/tutorial/body/)、[Pydantic 严格模式](https://docs.pydantic.dev/latest/concepts/strict_mode/)、[curl 参数手册](https://curl.se/docs/manpage.html#--json)和[站内 FastAPI 手册](/2026/04/28/FastAPI完整学习手册/)。
