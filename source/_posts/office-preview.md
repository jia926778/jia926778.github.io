---
title: VS Code 打开 Office 文件时，怎么判断是扩展冲突还是内容没读全？
date: 2026-10-19
updated: 2026-12-29 16:09:00
permalink: tools/office-preview/
categories: 工程实践
tags: [VS Code, 文档解析, Markdown]
description: 在两个空目录里检验扩展安装与文件关联，拿一份带公式的工作簿区分预览、编辑和文本提取。
toc: true
---

双击一份 Markdown，突然出现了所见即所得编辑器。换到 Excel，另一个预览器又接管了文件。我的排查习惯是先看哪个扩展声明了这个后缀，再用已知答案的文件检查内容。

## 在独立目录安装两款扩展

下面用 macOS 的 VS Code 1.151.1 演示。已经配置好 `code` 命令的 Linux 用户可以用 `code` 替换应用内路径。运行前确认使用的是桌面版 CLI。两个目录参数要在**每一次调用**中带上。

```bash
lab=$(mktemp -d) || exit 1
codebin="/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
vsc_lab() {
  "$codebin" --user-data-dir "$lab/data" --extensions-dir "$lab/ext" "$@"
}
vsc_lab --version
vsc_lab --list-extensions
vsc_lab --install-extension trkbt10.aurochs-office-viewer@0.12.2
vsc_lab --install-extension cweijan.vscode-office@4.2.3
vsc_lab --list-extensions --show-versions
```

我实际安装时使用完整 ID，让市场解析版本，再用最后一条命令记录版本。上面把当时解析出的版本写出来，方便复现。若指定版本已下架，先核对市场页和发布者。

| 实测安装包 | 扩展清单中的声明 | 适合先试的场景 |
|---|---|---|
| [aurochs Office Viewer](https://marketplace.visualstudio.com/items?itemName=trkbt10.aurochs-office-viewer) 0.12.2 | DOC、DOCX、XLS、XLSX、PPT、PPTX、PDF 均有编辑器声明 | 旧格式和新格式混放的文档 |
| [Office Viewer](https://marketplace.visualstudio.com/items?itemName=cweijan.vscode-office) 4.2.3 | 包含 DOCX、XLSX、PDF，另有 Markdown 编辑器 | 想在一个扩展里处理多种文件 |

不要仅凭市场显示名选扩展。可以用下面的脚本直接列出刚安装的包声明了什么。

```bash
python3 - "$lab/ext" <<'PY'
import json
import sys
from pathlib import Path
for file in Path(sys.argv[1]).glob("*/package.json"):
    data = json.loads(file.read_text(encoding="utf-8"))
    for editor in data.get("contributes", {}).get("customEditors", []):
        patterns = [s["filenamePattern"] for s in editor["selector"]]
        print(data["name"], editor["viewType"], patterns)
PY
```

两款都能匹配 DOCX、XLSX 和 PDF。这说明有多个候选，不能单凭后缀断定谁会实际打开文件。用户关联、工作区设置和已选默认编辑器都会影响选择。

## 文件打开方式变了，怎样恢复

先创建 `samples` 目录，将自制测试文档放进去，用 `vsc_lab --new-window ./samples` 打开。在文件标签页的右键菜单选择 **Reopen Editor With…**，先试一次其他编辑器。确认后再选择默认打开方式。

只想编辑 Markdown 源码时，可选文本编辑器，再用内置的 **Markdown: Open Preview to the Side** 并排预览。若要把设置限定在样例项目，可以把下面的映射合并进它的 `.vscode/settings.json`。已有其他关联时保留原来的键。

```json
{
  "workbench.editorAssociations": {
    "*.md": "default"
  }
}
```

想单独比较某个扩展，重新生成一对临时目录，只安装其中一款。不要在各个窗口共用同一扩展目录后把结果当成独立对照。测试完关闭临时窗口，正常启动原来的 VS Code 即可。

## 用什么文件验收

我的样例表有一行数量 3，合计公式 `=B2*2`，下一行数量 0，另有一个说明页。先逐项检查工作表数量、中文、零值和合计，再用同一份文件做 [MarkItDown 文本提取实验](/2026/04/20/MarkItDown使用教程/)。我在提取结果里得到了 `NaN`，这时要检查公式是否有缓存值。

本次实测覆盖安装、版本、文件关联清单和文档提取。图形菜单按官方说明整理，未逐格式检查视觉还原、宏或外部请求。扩展目录隔离也无法限制扩展对其他文件的访问，先用非敏感副本。

参考 [VS Code CLI](https://code.visualstudio.com/docs/configure/command-line)、[自定义编辑器](https://code.visualstudio.com/api/extension-guides/custom-editors)、[Markdown 预览](https://code.visualstudio.com/docs/languages/markdown)、[aurochs 源码](https://github.com/trkbt10/aurochs)和 [Office Viewer 源码](https://github.com/cweijan/vscode-office)。
