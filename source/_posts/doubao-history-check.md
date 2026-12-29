---
title: 豆包 CLI 导出后，怎样确认拿到了对话正文？
date: 2026-12-14
updated: 2026-12-29 16:12:00
permalink: ai/doubao-history-check/
categories: AI
tags: [CLI, 知识管理, AI编程]
description: 分清会话目录、主会话和本地摘要，用一个离线 Python 脚本识别空回复、缺字段与重复正文。
toc: true
---

某个标题正好和我写过的文章一样，可以在清单里勾选“已整理”吗？有一次我只看到“Python 调试”四个字，根本无从判断讨论的是断点、工作目录，还是测试发现的问题。现在我把会话列表和导出正文分开处理。

## 先看这版 CLI 的实际能力

我检查了 [@bytedance/doubao-cli](https://www.npmjs.com/package/@bytedance/doubao-cli) 2.42.1 的 npm 包和 macOS arm64 发行清单，校验下载包的 SHA-256 后读取了包内 `resources/js_app/cli-help.txt`。以下命令按这份帮助整理。没有使用真实账号验证登录、翻页和完整导出。

如果已经安装，先执行 `doubao --version` 和 `doubao --help`。新装时按发布者的 [npm 说明](https://www.npmjs.com/package/@bytedance/doubao-cli) 确认平台、安装脚本和二进制来源。只解压 npm 包或禁用它的安装脚本，拿到的可能只有启动器。

在自己的授权账号上操作时，我会先准备一个只有本人可读的目录，放在博客和同步目录以外。以下是 POSIX 终端示例。

```bash
umask 077
work=$(mktemp -d) || exit 1
echo "$work"
doubao auth status --verify
doubao --list --limit 5 --json > "$work/first.json"
```

尚未登录时先按 `doubao login` 的提示完成认证。确认列表里是自己的目标会话后，再分别导出目录和一条正文。以下文件名仅为示例。

```bash
doubao --list --all --json > "$work/catalog.json"
doubao --export "替换成选中的会话ID" > "$work/one.json"
```

- `--list` 默认最多列出 50 条未归档会话。`--all` 与 `--limit` 不同时用。需要分批时查 `--cursor`。
- `--export` 的帮助描述为主会话问答数组，元素包含 `query` 和 `response`。不要把 `--list` 的输出参数直接加到导出命令上。
- 主会话文本不能证明附件、分支、归档内容也都已经备份。临时目录也会被系统清理，确认需要保留的资料后，另行妥善保存。

## 离线检查一条导出记录

下面的例子只用 Python 标准库。把它保存为 `check_export.py`，脚本只输出数量、可疑行号与重复关系，不输出问答内容。

```python
import json
import sys
from pathlib import Path

rows = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8-sig"))
if not isinstance(rows, list) or not rows:
    raise SystemExit("不是非空问答数组")

seen = {}
issues = []
for number, row in enumerate(rows, 1):
    if not isinstance(row, dict):
        issues.append((number, "元素格式异常"))
        continue
    pair = (row.get("query"), row.get("response"))
    if not all(isinstance(x, str) and x.strip() for x in pair):
        issues.append((number, "缺少文本或存在空值"))
        continue
    if pair in seen:
        print("问答相同", seen[pair], number)
    else:
        seen[pair] = number

print("原始条数", len(rows), "不同的完整问答", len(seen))
for issue in issues:
    print(*issue)
if issues:
    raise SystemExit(1)
```

创建一个合成文件 `case.json`。

```json
[
  {"query":"断点不生效","response":"核对解释器"},
  {"query":"断点不生效","response":"核对工作目录"},
  {"query":"断点不生效","response":"核对解释器"},
  {"query":"断点不生效","response":""}
]
```

运行 `python3 check_export.py case.json`。第 1、3 条相同，第 2 条有独立信息，第 4 条要回查。结果为 4 条记录、2 组不同的完整问答，程序退出码为 1。移除练习文件中最后一项并修正逗号，再运行应当成功。

想检查实际导出，可把参数换成 `"$work/one.json"`。若新版改用了结构化消息，这个严格的检查器会提示复核。先看字段定义，再决定怎样提取文本。不能把所有非字符串都当成垃圾删掉。

### 只想看 JSON 能不能解析

有时我还没走到会话核对这一步，文件本身就有问题。先在本地运行 `python3 -m json.tool case.json > /dev/null`。在 POSIX 终端中，合法 JSON 会正常退出，语法错误则会给出行列位置。一个合法的空数组同样能通过语法检查，但过不了上面的正文检查。

需要格式化时，另存到新文件。不要把输入输出写成相同路径，重定向可能在程序读取前就截断文件。处理真实问答时，也无需把原文粘贴到在线格式化工具。

## 什么时候可以写进知识库

完全相同的问答在不同上下文可能有不同作用，脚本不会删记录。我会给候选摘录补上软件版本、前置条件、复现命令、失败现象和最终验证结果，再和[现有笔记按问题对照](/ai/obsidian-note-review/)。缺正文时只登记题名，不让 AI 根据标题补写所谓的历史结论。

读取 JSON 可以先查 [Python JSON 文档](https://docs.python.org/3/library/json.html)。原始导出可能包含密钥和业务信息，格式化和去重优先在本地进行。
