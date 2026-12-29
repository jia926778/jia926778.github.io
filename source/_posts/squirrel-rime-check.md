---
title: macOS 鼠须管配置没生效？先用临时目录验证 Rime 补丁
date: 2026-10-19
updated: 2026-12-29 15:40:00
permalink: tools/squirrel-rime-check/
categories: 工程实践
tags: [环境管理]
description: 用一个候选数从 5 改到 7 的例子，分清系统输入源、输入方案、用户配置和部署产物。先做隔离实验，再决定要不要动自己的词库。
toc: true
---

鼠须管出问题，我会先看自己卡在哪一步。有时 macOS 根本没有列出输入源，有时可以切换但找不到想用的拼音方案，还有时输入正常，只有配置里改过的候选数不生效。三种情况要看的地方不同。

## 先定位故障

| 现象 | 第一个检查点 | 如何判断下一步 |
|---|---|---|
| 系统列表里找不到鼠须管 | 在系统设置的“键盘”中查看可用输入源 | 确认安装来源及当前平台要求，按安装提示处理重新登录 |
| 已切到鼠须管，方案列表里没有目标方案 | 检查配置和实际安装的方案文件 | 对照方案 ID 和部署记录，别只看中文显示名 |
| 能打字，候选数没变化 | 检查补丁文件及部署后的配置 | 先验证补丁能否被当前版本编译 |
| 只在一个应用里不正常 | 在另一个普通文本框输入相同内容 | 核对应用输入状态、快捷键及输入法的应用配置 |

以下只排第三种问题，不需要替换输入法程序，也不需要下载整套第三方词库。

## 在空目录里改一次候选数

实测环境是 macOS，应用包 `CFBundleVersion` 为 `1.1.2`。这个安装包附带了 `rime_deployer`。先确认路径，直接运行不带参数的程序会列出用法。

```bash
base="/Library/Input Methods/Squirrel.app/Contents"
"$base/MacOS/rime_deployer"
```

如果文件不存在，或帮助里没有 `--build` 的三个目录参数，到这里停下，改用当前版本的官方说明。以下代码在一个子 shell 中运行，临时目录创建失败会退出。它只读取应用自带的共享方案，把输出写到新目录。

```bash
(
  set -eu
  base="/Library/Input Methods/Squirrel.app/Contents"
  lab=$(mktemp -d)
  echo "$lab"
  mkdir "$lab/build"
  printf 'patch:\n  "menu/page_size": 7\n' > "$lab/default.custom.yaml"
  grep -n page_size "$base/SharedSupport/default.yaml"
  "$base/MacOS/rime_deployer" --build \
    "$lab" "$base/SharedSupport" "$lab/build"
  grep -n page_size "$lab/build/default.yaml"
)
```

我这里共享配置里是 `page_size: 5`，部署成功后临时目录里是 `page_size: 7`。这个差异能说明此版本识别了补丁。当前登录会话的输入法仍使用原来的配置，屏幕上的候选栏不会跟着这个实验改变。

## 如何应用到日常配置

先从鼠须管菜单打开用户配置目录，备份整个目录，尤其要保留已有的自定义文件和用户词典。若目录里已经有 `default.custom.yaml`，请在已有的 `patch` 映射下合并键值，避免重复定义两次 `patch`。

```yaml
patch:
  "menu/page_size": 7
```

保存后从菜单执行重新部署。选回正在用的输入方案，在普通文本框里输入一个候选充足的音节，观察第一页实际能显示多少候选，再试翻页。

- 若编译产物仍是旧值，检查文件名、缩进和部署报错，确认编辑的是正在使用的用户目录。
- 若默认配置已更新，但某个方案仍不同，继续看这个方案自己的配置是否覆盖了同一项。`build` 目录里的文件会在下次部署时重新生成，修改应写回自定义配置。
- 要撤回时，只还原本次改过的自定义项，再重新部署。别用一套新下载的目录覆盖原来的用户词库。

我实测到临时目录的配置合成为止，没有改动正在使用的输入源和词库。各版本的菜单与安装步骤可以查 [Rime 下载页](https://rime.im/download/)、[鼠须管仓库](https://github.com/rime/squirrel)和 [Rime 定制指南](https://github.com/rime/home/wiki/CustomizationGuide)。
