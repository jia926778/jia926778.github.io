---
title: MarkItDown 使用指南
date: 2026-04-20 21:30:00
tags: [文档解析, RAG]
categories: Python
description: 把多种文档转成 Markdown，检查页眉、页脚、水印和表格的保留情况。
toc: true
---

# MarkItDown 使用指南

## 一、MarkItDown 基础使用教程

MarkItDown 是微软开源的 Python 库，核心能力是**将 PDF、Office、图片、音频、网页等异构文档，统一转换为标准化 Markdown 文本**，是 RAG 检索增强、文档批量处理的常用工具。

### 1.1 安装

按[官方安装说明](https://github.com/microsoft/markitdown)选择格式依赖。先用可复制文本的 PDF 验证，再单独测试图片页。

#### 基础安装（核心功能）

```
pip install markitdown
```

#### 完整安装（安装可选依赖）

```
# 可选依赖不包含所有外部服务。扫描件需另验 OCR，音频需检查解码器

pip install "markitdown[all]"
```

#### 按需安装（节省空间）

| 目标格式                      | 安装命令                               |
| ------------------------- | ---------------------------------- |
| PDF 文件                    | `pip install "markitdown[pdf]"`    |
| Office 文档（Word/PPT/Excel） | `pip install "markitdown[docx,pptx,xlsx]"` |
| 图片 OCR（提取图片内文字）           | 单独验证 OCR 引擎，示例见下文    |
| 音频 / 视频（语音转文字）            | `pip install "markitdown[audio-transcription]"`  |
| 网页 / URL 链接               | 核心自带，无需额外安装                        |

我在 Python 3.12 下核对了 MarkItDown 0.1.10 的已发布元数据。此前用的 `office`、`ocr` 和 `audio` 均未列为该版的可选依赖。安装器可能只给出警告，最后仍装好了主包。可以这样检查实际环境。

```bash
python -c "from importlib.metadata import metadata; print(metadata('markitdown').get_all('Provides-Extra'))"
```

### 1.2 核心支持格式

* 文档类：PDF、DOCX、PPTX、XLSX、CSV、TXT、MD、HTML

* 媒体类：图片元数据、可选图像描述与语音转写。需要逐字识别图片时，应单独验证 OCR 和语言支持。

* 网络类：可访问的网页 URL，以及安装对应扩展后的字幕提取。转换 GitHub 网页不会遍历整个代码仓库

* 其他：ZIP 压缩包、JSON、XML 等

### 1.3 基础使用示例

#### 示例 1：本地文件转换

```
from markitdown import MarkItDown

import os

# 初始化实例
md = MarkItDown()

# 动态获取文件路径（避免路径报错）
current_dir = os.path.dirname(os.path.abspath(__file__))
file_path = os.path.join(current_dir, "data", "物流信息.pdf")

# 执行转换
result = md.convert(file_path)

# 核心输出
print("转换后的Markdown内容：")
print(result.text_content)  # 核心：转换后的完整Markdown文本

```

我检查的 DOCX 返回对象有 `text_content`，没有 `file_format`、`duration_ms` 和 `page_count`。耗时可以在转换前后调用 `time.perf_counter()` 计算，PDF 页数用专门的读取器核对。

#### 示例 2：网页 URL 转换

直接抓取网页内容并转为 Markdown：

```
from markitdown import MarkItDown

md = MarkItDown()

result = md.convert("https://example.com")

print(result.text_content)
```

#### 示例 3：图片 OCR 文字提取

先做一次无网络识别实验。这个例子生成一张带字的图片和一份只有图像的 PDF，再用本地模型识别图片。请在新的练习目录运行。

```bash
uv venv --python 3.12
uv pip install --python .venv/bin/python "markitdown[pdf]==0.1.10" rapidocr==3.10.1 onnxruntime==1.32.0 pillow==13.0.0 pypdf==7.4.2
```

保存为 `scan.py`，用 `.venv/bin/python scan.py` 运行。

```python
from PIL import Image, ImageDraw, ImageFont
from rapidocr import RapidOCR

page = Image.new("RGB", (920, 180), "white")
font = ImageFont.load_default(size=76)
ImageDraw.Draw(page).text((32, 32), "SAMPLE 2026", font=font, fill="black")
page.save("sample.png")
page.save("scan.pdf", resolution=150)
result = RapidOCR()("sample.png")
print(result.txts)

from markitdown import MarkItDown
from pypdf import PdfReader

print(len(PdfReader("scan.pdf").pages))
print(repr(MarkItDown().convert("scan.pdf").text_content))
```

我的结果是 `('SAMPLE 2026',)`、1 和空字符串。PDF 能打开，页面也存在，但缺少文本层。这里识别的是原始 PNG。只有扫描 PDF 时要先逐页渲染，再保留页码和识别结果。这个英文样例不能证明中文票据、旋转页面或复杂表格的效果。参考 [RapidOCR 实现](https://github.com/RapidAI/RapidOCR)。

#### 示例 4：音频语音转文字

对于允许送到外部服务的样例，先检查音频解码依赖与处理范围，再安装 `python -m pip install "markitdown[audio-transcription]==0.1.10"`。我核对的 0.1.10 版[音频实现](https://github.com/microsoft/markitdown/blob/main/packages/markitdown/src/markitdown/converters/_transcribe_audio.py)使用了 `recognize_google`，不能假定只在本机运行。下面仅演示接口，本次未向语音服务发送音频。

```python
from markitdown import MarkItDown

print(MarkItDown().convert("public-sample.wav").text_content)
```

### 1.4 进阶用法

#### 自定义初始化参数，优化转换效果

不要根据构造函数接受任意关键字就推断某个功能已经打开。先用上面的纯图片页做反例。文件大小限制应在自己的读取入口检查。需要离线转写时，先单独验证本地引擎，再把转写文本纳入转换流程。

#### Word 页眉和 Excel 公式能保留吗

在新的测试目录准备 Python 3.12 环境，执行 `python -m pip install "markitdown[docx,xlsx]==0.1.10" python-docx==1.2.0 openpyxl==3.1.5`。下面的程序会在当前目录创建两个同名样例文件，请勿覆盖已有数据。

```python
from docx import Document
from openpyxl import Workbook, load_workbook
from markitdown import MarkItDown

book = Workbook()
sheet = book.active
sheet.title = "清单"
sheet.append(["名称", "数量", "合计"])
sheet.append(["螺母", 3, "=B2*2"])
sheet.append(["垫片", 0, 0])
book.create_sheet("说明")["A1"] = "批次一"
book.save("lab.xlsx")

doc = Document()
doc.add_heading("清单核对", level=1)
doc.add_paragraph("零值要保留")
doc.sections[0].header.paragraphs[0].text = "内部页眉"
doc.save("lab.docx")

for cached in (False, True):
    print(load_workbook("lab.xlsx", data_only=cached).active["C2"].value)
for path in ("lab.docx", "lab.xlsx"):
    print(MarkItDown().convert(path).text_content)
```

我拿到的两次 C2 结果是 `=B2*2` 和 `None`。在转换文本里，两个工作表都有，公式所在格却是 `NaN`，下一行的零值保留了。这个样例没有经过电子表格软件重算，不能把缺失的缓存当作实际的 0。Word 正文和标题都在，页眉没有进入正文。在入库前给这些位置留一份明确的期望结果。

可对照 [XLSX 转换实现](https://github.com/microsoft/markitdown/blob/main/packages/markitdown/src/markitdown/converters/_xlsx_converter.py)与 [VS Code 文档预览实验](/tools/office-preview/)。

#### 批量转换文件夹内所有文件

批量处理文件，转换后自动保存为 Markdown 文件：

```python
from markitdown import MarkItDown

import os

# 初始化

md = MarkItDown()
source_dir = "./data"  # 源文件文件夹
output_dir = "./output_md"  # 转换后md保存文件夹

# 创建输出文件夹
os.makedirs(output_dir, exist_ok=True)

# 遍历所有文件
for filename in os.listdir(source_dir):
    file_path = os.path.join(source_dir, filename)
    if os.path.isdir(file_path):
        continue

    try:
        print(f"正在转换：{filename}")
        result = md.convert(file_path)
        # 保存为md文件
        md_filename = os.path.splitext(filename)[0] + ".md"
        with open(os.path.join(output_dir, md_filename), "w", encoding="utf-8") as f:
            f.write(result.text_content)
        print(f"转换完成：{md_filename}")
    except Exception as e:
        print(f"转换失败 {filename}：{str(e)}")
```

***

## 二、文档特殊元素处理：页眉页脚、水印

### 2.1 MarkItDown 原生处理现状

**MarkItDown 原生不支持自动识别、过滤或专门处理页眉页脚、水印及页码**。

由于 PDF 等格式本身**不会在文件结构中明确标记 “页眉 / 页脚 / 水印”**（这些元素在底层通常只是普通的文本或图形对象），MarkItDown 会将它们与正文内容一视同仁地提取并转换为 Markdown。

### 2.2 解决方案

#### 方案一：转换前预处理（推荐，效果最好）

在调用 `md.convert()` 之前，先用专门的库去除文档中的页眉页脚和水印。

##### 针对 PDF 文件（使用 `pdfplumber`）

`pdfplumber` 可以根据文本在页面上的**坐标位置**来判断并剔除页眉页脚。

```python
import pdfplumber
import fitz  # PyMuPDF
import io


def preprocess_pdf(pdf_path, margin=50):
    """
    PDF预处理：去除水印 + 裁剪掉页眉页脚区域
    """
    # 1. 去除水印
    doc = fitz.open(pdf_path)
    for page in doc:
        blocks = page.get_text("dict")["blocks"]
        for block in blocks:
            if "lines" not in block:
                continue
            for line in block["lines"]:
                for span in line["spans"]:
                    # 简单规则：如果是灰色文字或特定关键词，视为水印并移除
                    if (
                        span["color"] == 12632256
                        or "机密" in span["text"]
                        or "内部资料" in span["text"]
                    ):
                        page.add_redact_annot(span["bbox"], fill=(1, 1, 1))
        page.apply_redactions()
    temp_stream = io.BytesIO()
    doc.save(temp_stream)
    doc.close()

    # 2. 裁剪页面，去除页眉页脚
    temp_stream.seek(0)
    with pdfplumber.open(temp_stream) as pdf:
        cleaned_texts = []
        for page in pdf.pages:

            # 定义裁剪区域 (left, top, right, bottom)
            bbox = (50, 50, page.width - 50, page.height - 50)
            cropped_page = page.within_bbox(bbox)
            text = cropped_page.extract_text()
            if text:
                cleaned_texts.append(text)
    return "nn".join(cleaned_texts)
```

##### 针对 Word 文件（使用 `python-docx`）

Word 的页眉页脚存储在特定的节（Section）对象中，可以直接移除。

```PYTHON
from docx import Document

def preprocess_word(word_path, output_path):
    doc = Document(word_path)

    # 1. 删除所有节的页眉页脚
    for section in doc.sections:
        section.header.is_linked_to_previous = False
        section.footer.is_linked_to_previous = False
        for paragraph in section.header.paragraphs:
            paragraph.clear()
        for paragraph in section.footer.paragraphs:
            paragraph.clear()

    # 2. 删除水印
    for section in doc.sections:
        header = section.header
        for shape in header._element.xpath('.//w:drawing'):
            shape.getparent().remove(shape)
    doc.save(output_path)
```

#### 方案二：转换后后处理（基于规则清洗）

如果不想处理原文件，可以在拿到 MarkItDown 的输出后，利用**正则表达式**或**文本规则**清理重复出现的页眉页脚内容。

```python
import re

def clean_markdown_text(md_text):
    cleaned = md_text
    # 1. 移除常见的页码模式
    cleaned = re.sub(r'第s*d+s*页s*/s*共s*d+s*页', '', cleaned)
    cleaned = re.sub(r'Pages*d+s*ofs*d+', '', cleaned, flags=re.IGNORECASE)

    # 2. 移除特定的水印文字
    watermark_keywords = ["机密", "内部资料", "Company Confidential"]
    for keyword in watermark_keywords:
        cleaned = cleaned.replace(keyword, '')
    return cleaned
```

***

## 三、企业级文档清洗完整方案

针对企业文档中常见的乱码、重复内容、无意义符号、多余换行、广告、免责声明等问题，我们采用 **“MarkItDown 转换 + 自定义 Python 脚本后处理 / 预处理”** 的组合方案。

### 3.1 通用文本清洗器

```python
import re
from collections import Counter


class EnterpriseTextCleaner:
    def __init__(self):
        # 定义常见的无意义符号正则
        self.special_chars_pattern = re.compile(
            r'[■□▲△●○◆◇★☆▪▫→←↑↓│┃┆┇┊┋┌┐└┘├┤┬┴┼╭╮╰╯═║╔╗╚╝╠╣╦╩╬]'
        )

        # 定义常见的广告/免责声明关键词
        self.ad_keywords = [
            "扫码关注",
            "限时优惠",
            "点击领取",
            "广告",
            "免责声明",
            "风险提示",
            "本公司不承担",
        ]

        # 定义乱码常见模式
        self.gibberish_pattern = re.compile(r'[uFFFDu0080-u009F]')

    def clean(self, text):
        # 1. 去除乱码
        text = self._remove_gibberish(text)
        # 2. 统一换行符，去除多余空白
        text = self._normalize_whitespace(text)
        # 3. 去除无意义符号
        text = self._remove_special_chars(text)
        # 4. 去除重复段落/句子
        text = self._remove_duplicates(text)
        # 5. 去除广告和免责声明
        text = self._remove_ads_and_disclaimers(text)
        return text

    def _remove_gibberish(self, text):
        """去除乱码和不可见控制字符"""
        text = self.gibberish_pattern.sub('', text)
        text = re.sub(r'[^u4e00-u9fa5a-zA-Z0-9，。！？,.!?s-()（）]{3,}', '', text)
        return text

    def _normalize_whitespace(self, text):
        """统一换行，去除多余空行和空格"""
        text = text.replace('rn', 'n').replace('r', 'n')
        lines = [line.rstrip() for line in text.split('n')]
        cleaned_lines = []
        prev_empty = False
        for line in lines:
            is_empty = len(line.strip()) == 0
            if is_empty and prev_empty:
                continue
            cleaned_lines.append(line)
            prev_empty = is_empty
        return 'n'.join(cleaned_lines).strip()

    def _remove_special_chars(self, text):
        """去除装饰性符号"""
        return self.special_chars_pattern.sub('', text)

    def _remove_duplicates(self, text):
        """去除重复的段落（页眉页脚通常表现为每页重复的段落）"""
        paragraphs = text.split('n')
        counter = Counter([p.strip() for p in paragraphs if len(p.strip()) > 10])
        duplicate_paragraphs = {p for p, cnt in counter.items() if cnt > 2}
        cleaned_paragraphs = []
        for p in paragraphs:
            if p.strip() in duplicate_paragraphs:
                continue
            cleaned_paragraphs.append(p)
        return 'n'.join(cleaned_paragraphs)

    def _remove_ads_and_disclaimers(self, text):
        """基于关键词移除广告和免责声明段落"""
        paragraphs = text.split('n')
        cleaned_paragraphs = []
        for p in paragraphs:
            has_keyword = any(kw in p for kw in self.ad_keywords)
            if not has_keyword:
                cleaned_paragraphs.append(p)
        return 'n'.join(cleaned_paragraphs)
```

### 3.2 完整流水线调用示例

``` python
from markitdown import MarkItDown
import os

# 1. 定义路径
input_file = "./data/企业文档.pdf"
temp_clean_file = "./data/temp_clean.pdf"

# 2. 初始化工具
md = MarkItDown()
cleaner = EnterpriseTextCleaner()

# 3. 流程：先预处理 -> 再转换 -> 最后后处理
print("正在转换文档...")
result = md.convert(input_file)
raw_markdown = result.text_content
print("正在清洗文本...")
final_clean_text = cleaner.clean(raw_markdown)

# 3.3 保存结果
output_path = "./data/企业文档_最终清洗版.md"
with open(output_path, "w", encoding="utf-8") as f:
    f.write(final_clean_text)
print(f"处理完成！结果已保存至：{output_path}")
```

***

## 四、企业痛点处理总结

| 企业痛点          | 处理方式         | 推荐工具                                   |
| ------------- | ------------ | -------------------------------------- |
| **页眉页脚 / 页码** | 预处理（基于坐标裁剪）  | `pdfplumber`, `PyMuPDF`, `python-docx` |
| **水印**        | 预处理（覆盖或移除对象） | `PyMuPDF`, `python-docx`               |
| **乱码 / 控制字符** | 后处理（正则替换）    | Python `re`                            |
| **多余换行 / 空白** | 后处理（文本规范化）   | Python 字符串操作                           |
| **无意义符号**     | 后处理（正则过滤）    | Python `re`                            |
| **重复内容**      | 后处理（频率统计）    | `collections.Counter`                  |
| **广告 / 免责声明** | 后处理（关键词匹配）   | 自定义规则列表                                |
