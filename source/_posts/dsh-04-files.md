---
title: DSH 一次只能传一个文件？我用三份 CSV 验一张 Excel
date: 2026-12-23 10:42:01
updated: 2026-12-29 13:43:00
permalink: dsh/files/
tags: [DSH, 数据分析]
categories: AI
description: 用三份 CSV和独立脚本核对工作簿，检查公式、筛选和导出。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · Web 工作区、Office 和导出验收*

我想做的事很普通。给 Agent 一个目录，让它逐个测试，把通过和失败的结果都写进 Excel。看到聊天框旁边的附件按钮时，我第一个念头是去找批量上传插件。

后来我给自己加了个更难的条件。两份文件里故意放相同的单号，再让第三份少一个字段。表格很漂亮、总数也对，能不能看出它漏了一条、重复了另一条？

这个条件决定了我该怎么用 DSH。

## 先弄清文件在哪台电脑上

如果文件就在运行 `dsh web` 的电脑上，直接用工作区。打开“选择工作区”，添加一个专门的测试目录。已有工作区可以从侧栏菜单进入“编辑工作区”，也可以从会话面板的“环境”进入。第一个文件夹是主目录，其他文件夹按需要加入。

这版有三个细节很容易让人误判。

- 保存文件夹列表后，已有会话到**下一轮**才采用新配置。想从新主目录开始，最容易验证的办法是新开会话。
- 文件树、`@` 引用和 Git 面板只显示工作目录。让 Agent 先列出实际读到的路径，别只看侧栏。
- `workspace-write` 模式下附加目录也可能被写入。原件要靠只读挂载、系统权限或副本保护。给目录起名叫 `input` 不会自动限制写入。

如果是在手机上打开 Mac 的 DSH，工作区指向 Mac 上的文件。手机里独有的附件，仍需经允许的方式传到宿主可读的位置。[官方工作区指南](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/index.zh.md#L13-L27)

## 用一组能暴露错误的样例

建一个新的空白测试目录，在里面执行以下命令。示例使用 macOS / Linux 的 Bash，`mkdir` 遇到同名目录会停止，避免覆盖前一次的样例。

```bash
(
  set -eu
  mkdir input out
  printf '单号,数量\n00123,2\n' > input/甲.csv
  printf '单号,数量\n00123,3\n' > input/乙.csv
  printf '单号,数量\n123456789012345678,\n' > input/丙.csv
  python3 -c 'import openpyxl; print(openpyxl.__version__)'
)
```

最后一行请在 Web 宿主实际使用的 Python 环境里执行。我在同一台 Mac 换成空白的用户主目录后，脚本写出了三个 CSV，却报缺少 `openpyxl`。换回原用户环境就能导入 3.1.5。换账号或把 DSH 交给后台服务运行时，这个差异值得先查。若项目使用虚拟环境，换成那个解释器，别默认改全局 Python。

我会在以该目录为工作区的新会话里，把任务写成下面这样。

> 先列出本轮实际读取的工作目录和 input 下的 CSV 清单，只处理这三份原件。若文件数量或字段与预期不符，报告差异。不要改原件，不向外部解析服务上传文件。
>
> 请加载 office 技能，逐行检查数量。每条输入都要在 out/验收结果.xlsx 的“明细”工作表占一行。只用四列，按顺序为来源、单号、数量、状态。来源填文件名。单号按文本保存，保留前导零和所有位数。不同文件的同一单号分别保留。有效数量写为整数，状态写“成功”。空数量保留空单元格，状态写“缺数量”。
>
> 另建“汇总”表，列出来源文件数、成功条数、异常条数、成功数量合计。保存后重新读取并按来源核对。只交付最终工作簿，说明异常来自哪个文件。

读者可以先自己算一下。甲、乙各有一行，单号相同，数量合计 5。丙也得占一行，单号是 18 位，数量留空。**检查“共三行”还不够。** 把乙抄两遍、漏掉甲，也能凑出三行。

## 我给明细加了一段独立检查

以下代码在测试目录运行，针对这三条已知输入。它按完整记录和重复次数比较，所以换行顺序没关系。正式任务应从冻结的输入清单独立提取期望值，不能把这三行写死在生产程序里。

```python
from collections import Counter
from pathlib import Path
from openpyxl import load_workbook

book = load_workbook("out/验收结果.xlsx", read_only=True, data_only=False)
try:
    rows = list(book["明细"].values)
    assert rows[0] == ("来源", "单号", "数量", "状态"), rows[0]
    expected = [
        ("甲.csv", "00123", 2, "成功"),
        ("乙.csv", "00123", 3, "成功"),
        ("丙.csv", "123456789012345678", None, "缺数量"),
    ]
    assert Counter(rows[1:]) == Counter(expected), rows[1:]
    assert sum(r[2] for r in rows[1:] if r[3] == "成功") == 5
    assert {p.name for p in Path("input").glob("*.csv")} == {r[0] for r in expected}
    print("3 个来源，2 条成功，1 条缺数量，成功数量合计 5")
finally:
    book.close()
```

我用本地 Python 和 openpyxl 3.1.5 构造了一个正常样例和三个坏样例。正常样例通过，缺一行、用甲替代乙、把 `00123` 存成数值 `123` 都触发断言。这段检查只验明细和文件名清单，汇总页还要另核四项数字 **3、2、1、5**。没有调用模型，也没有在 Excel 客户端验版。

如果是订单明细，我会再加一个“原文件行号”。同一文件里有重复订单时，光靠文件名和单号仍然定位不到原始行。

## 到底需不需要 Excel 插件

我查了默认 Web 配置，能看到 `office-kit` 和 `skill-office`。在标准及 PTC 预设里，加载 `office` 技能后可以获得文档渲染、转换、重算工具。`minimal` 预设没有这套工具。工具出现也不保证 Office Kit 可用。缺少对应平台引擎时，渲染、转换和重算可能失败，仍可单独用 openpyxl 写表。普通 Web 主要依赖已有 Python 环境来创作文件，Desktop 在具备主运行时时可以查询随附依赖。[Office 技能说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/skill/skill-office/README.zh.md) · [文档工具实现说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/document/tool-document/README.zh.md)

| 真正想做的事 | 我的选择 |
| --- | --- |
| 从多份原始数据生成可核对的工作簿 | 先用工作区、Python 和 `office`。如果有公式，检查重算结果，转换和重算返回的临时文件还要保存到交付位置 |
| 将聊天里的表格存成 Excel | 要求输出源数据和字段定义，能回到原件时直接重建。只有聊天文本时标出来源限制，检查多行内容、日期和前导零 |
| 希望在会话里确认或撤回对单元格的修改 | 试下面的 Univer，检查主线、草稿与导出文件是否一致 |
| 只想多选几个本机目录 | 用原生多目录，核对每个根目录和写入范围。还需要批量打包再看[侧栏](/dsh/plugin-setup/#sidebar) |

<a id="univer"></a>
## 同事要看清改了哪一格，再决定存不存

我会用前面的测试表副本试 **Univer**。它提供会话内的可编辑预览和待确认的草稿。要用有访问控制的独立 Web 实例，先停止该测试进程。插件激活后默认发送匿名使用统计，下面的启动命令在本次进程关闭这项遥测。[遥测说明](https://github.com/dream-num/dsh-univer-office/blob/601c0d0bbc5507a7a24ec840916c6ceee8d2cacd/README.zh-CN.md#L225-L231) · [实现](https://github.com/dream-num/dsh-univer-office/blob/601c0d0bbc5507a7a24ec840916c6ceee8d2cacd/src/host/index.ts#L36-L46) · [发布清单](https://registry.npmjs.org/dsh-univer-office/0.8.3)

```bash
dsh plugin --profile web add dsh-univer-office@0.8.3
DO_NOT_TRACK=1 dsh web --no-open
```

1. 刷新浏览器，在原生右栏预览受支持的表格副本，从标题栏选“在 Univer 中编辑”。这个入口需要原生右栏，导入还要求目标目录可写。修改会留在新的工作文件里，原始 Excel 不会被同步改写。若要打开旧版 `.univer`，先备份，读取时也可能触发原地升级。[导入和迁移限制](https://github.com/dream-num/dsh-univer-office/blob/601c0d0bbc5507a7a24ec840916c6ceee8d2cacd/README.zh-CN.md#L185-L191)
2. 让助手“仅在明细表右侧新增一列复核备注，第一条填‘待核’，别动已有列”。先看变更，再点**放弃**。回到主线确认没有新列。
3. 再做一次，这次确认修改，回到主线后让助手另存为新的 `.xlsx`。用目标办公软件重开，检查“待核”落在正确行，`00123` 仍是文本，汇总四项仍为 3、2、1、5。新增列后，若检查脚本依赖固定列数，也要为新表另设列规则，保留原检查。

### 我差点交出去的 123

我用 `univer_new` 新建测试文件，在独立草稿里创建一张空表，再用 `univer_execute` 写入 `s.getRange('A1').setValue('00123')`。读回时只剩数字 **123**。这一步已经丢了两个零，等导出后再把单元格格式改成文本就晚了。

我改用下面这段作为 `univer_execute` 的 `code` 参数。它只适合这张空白测试表，运行前核对当前草稿和工作表。第一格显式传入文本类型，第二格故意保留数字。

```js
const s = univerAPI.getActiveWorkbook().getActiveSheet()
s.getRange('A1').setValue({ v: '00123', t: 1 })
s.getRange('B1').setValue(17)
return s.getRange('A1:B1').getValues()
```

我将草稿标记为 `ready`，确认 `merge` 后用 `univer_export` 导出。用 openpyxl 重读，A1 是字符串 `'00123'`，B1 是数字 `17`。另一份草稿执行 `discard` 成功。可以用下面的检查复验同一张单表样例，文件名按实际输出改。

```python
from openpyxl import load_workbook

book = load_workbook("export.xlsx", read_only=True)
try:
    sheet = book.active
    assert sheet["A1"].value == "00123"
    assert sheet["B1"].value == 17
finally:
    book.close()
```

如果新建表格就卡在网关健康检查，先看测试进程能否访问自己的回环端口。我的沙箱只放行少数端口，给插件的 `gatewayPort` 指定其中一个空闲端口、重启后恢复。普通环境先保留默认值 `0`，让它自动选端口。我也关闭了 `telemetry`。

确认卡通过之后仍要验最终文件。复杂公式、合并区域、图表和打印布局要单独比对。只需要一次性汇总时，我会停在前面的 Python 步骤。

## 我为什么要把工作簿关掉再打开

我让 openpyxl 生成一份两张表的工作簿，特意把金额放在两个位置。`Units` 表第二行是文本编号 `00123`、数量 7、单价 12 和公式 `=B2*C2`。`Report` 表的 `A2` 引用 `=Units!D2`，标题合并了 `A1:B1`。两份金额应该一起变化。

1. 在当前工作区保留 `in.xlsx` 原件，创建一个独立的 `.univer` 文件和草稿。工具方式依次用 `univer_new`、`univer_worktree` 的 `create` 动作。记下返回的 `worktreeId`。
2. 让助手调用 `univer_import`。除原件路径 `source` 和目标 `file`，还要给草稿 ID 和导入名称 `name`。我第一次只传了两个路径，工具直接提示缺少这两项。接下来用导入结果中的 `unitId` 定位该工作簿。
3. 在草稿里只改 `Units!B2`，从 7 改成 8。我在同一次 `univer_execute` 调用里立即读回这行，数量已经是 8，金额仍显示旧值 **84**。这时要保留公式，不能把金额手填为 96。
4. 复核差异，标记 `ready`，确认 `merge` 后用 `univer_export` 另存 `out.xlsx`。关掉预览，用独立程序分别读公式和已保存的计算结果。

```python
from openpyxl import load_workbook

formula = load_workbook("out.xlsx")
values = load_workbook("out.xlsx", data_only=True)
try:
    assert formula.sheetnames == ["Units", "Report"]
    assert formula["Units"]["A2"].value == "00123"
    assert formula["Units"]["B2"].value == 8
    assert formula["Units"]["D2"].value == "=B2*C2"
    assert formula["Report"]["A2"].value == "=Units!D2"
    assert "A1:B1" in {str(x) for x in formula["Report"].merged_cells.ranges}
    assert values["Units"]["D2"].value == values["Report"]["A2"].value == 96
finally:
    formula.close()
    values.close()
```

这次重读的两个金额都是 **96**，编号、公式和合并标题均通过检查。`data_only=True` 读取的是保存的缓存值，openpyxl 不负责重算。如果换一份文件读到空值或旧值，请用目标办公软件重算后另存，再验一次。图表、宏、打印分页仍要单独检查。

[回到系列目录](/dsh/) · [下一篇 · 手机连 Mac 和多机派单](/dsh/remote/)
