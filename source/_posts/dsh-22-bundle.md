---
title: 从一个 apply 到可安装的 DSH 插件，怎么证明打包没漏文件？
date: 2026-08-06 17:28:40
updated: 2026-12-30 09:21:15
permalink: dsh/bundle/
categories: AI
tags: [DSH, Agent]
description: 给一个实验箱编上号码，打成 tgz 后装进隔离 Web profile，检查实际加载、卸载和遗留配置。
toc: true
---

我把第一次验收放在源码目录外。一个插件在开发目录里能找到 `client.js`，换到读者手里的压缩包，可能只剩 Host 入口。要查清楚，先列出归档文件，再让原生 CLI 从归档安装，最后看浏览器能不能打开自己写的页面。

[官方开发入门](https://deepseek-harness.github.io/deepseek-harness/develop/basic/) · [rc.1 第一个插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cordis-tutorial/01-first-plugin.zh.md) · [打包安装原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/publish.zh.md) · [下载本组三篇的示例源码](/downloads/dsh-rc1/lab7.zip)

<a id="prepare"></a>
## 在哪里运行

用[第 07 篇的隔离 Bash](/dsh/develop/#lab)建立**全新的实验目录**，按那里的命令构建官方 `dsh-v0.4.0-rc.1`。这一步会指定独立的 `HOME`、`DSH_HOME`、`DSH_AGENTS_HOME` 和 `TMPDIR`。留在 `src`，把压缩包放到上一级再解压。我的环境是 macOS、Node 26.15.1、pnpm 11.28.5。除非明确写了切换目录，以下命令都从源码根目录运行。

```bash
test "$(git rev-parse HEAD)" = a27af8b2726eccfcbdbffc1c79b5100248bb81bc || exit 1
test "$DSH_HOME" = "$(dirname "$PWD")/data" || exit 1
unzip -n ../lab7.zip -d ..
node --check ../examples/hello/index.js
node --check ../examples/hello/client.js
```

如果系统把 `/var` 解析到 `/private/var`，应核对目录实际位置。不要为了通过检查而把已有用户目录软链接进来。打包安装不需要模型密钥，等页面和适配器实验时再配方舟。

## 第一个插件做一件可观察的事

打开 `examples/hello/index.js`。模块的 `name` 为 `lab-card`，`inject` 声明依赖 `systemPrompt`。Cordis 调用 `apply(ctx, config)` 时生成一个短实例号，输出实例号和当前编号，接着注册系统指令。下面是决定模型能读到什么的部分。

```js
ctx.systemPrompt.section({
  name: 'lab:parcel', order: 100, interpolate: false,
  text: () => '当用户询问实验箱编号时，只答 BOX-' + config.number.get(),
  retirement: '实验箱编号规则已撤销。',
})
```

初值为 3。用回调在组装指令时读取 `.get()`，下一次请求才能看到设置变化。若只在 `apply` 内先读一个常量，页面保存成功也可能继续答旧编号。[第 19 篇](/dsh/goal/#prompt)解释了指令的作用域和撤销。

| 文件 | 少了会怎样 |
| --- | --- |
| `package.json` | `dsh.bundle.patch` 声明要合成的配置，`dsh.client` 和 `exports["./client"]` 声明客户端。缺少组合声明时，安装普通依赖不会激活配置 |
| `cordis.patch.yml` | `insert` 声明 `id: lab-card` 和 `name: dsh-lab-card`，前者是行标识，后者是可解析的裸包名 |
| `index.js` | Host 没有 `apply`、字段约束和指令注册 |
| `client.js` | 即使 Host 已运行，也没有自写的设置组件 |

<a id="install"></a>
## 验收真正的 tgz

命令把归档放在源码与示例目录之外。安装目标是隔离 profile。示例只依赖宿主共享的 Schemastery，不让 pnpm 自动补装另一份 peer。

```bash
mkdir -p ../packed
(
  cd ../examples/hello || exit 1
  npm pack --ignore-scripts --pack-destination ../../packed
)
pkg="$PWD/../packed/dsh-lab-card-0.1.0.tgz"
tar tf "$pkg"
pnpm --silent dsh plugin --profile web add "$pkg" \
  --offline --ignore-scripts --config.auto-install-peers=false
grep 'dsh-lab-card' "$DSH_HOME/profiles/web/package.json"
pnpm --silent dsh web --dump-config > ../web.dump
grep -A2 'id: lab-card' ../web.dump
```

我看到压缩包里恰好有上面四个文件。安装输出为 `downloaded 0, added 1`，同时有 peer 提示。检查 profile，依赖指向 `file:…tgz`，组合列表也出现 `dsh-lab-card`。最终配置里查到这条记录以后，我还在实际 Web 进程看到了 `LAB-CARD` 和初值 3。缺失模块、无法启动时先停在此处，不能只凭安装退出码判断兼容。

**现在先去[第 23 篇](/dsh/settings-lab/)完成页面和 Ark 回读，再回到这里卸载。** 如果只关心源码仓库里的 TypeScript 包，另见[第 24 篇](/dsh/adapter/)。

<a id="remove"></a>
## 卸载后为什么还提示找不到条目

结束 Web 进程，确认仍在同一个实验 Bash。下面的检查故意把命令输出和诊断分开。

```bash
unset ARK_LAB_KEY
pnpm --silent dsh plugin --profile web remove dsh-lab-card
pnpm --silent dsh web --dump-config > ../after.yml 2> ../after.log
cat ../after.log
grep -A3 'id: lab-card' "$DSH_HOME/profiles/web/cordis.patch.yml"
```

本例踩到两个坑。这个版本的 `pnpm remove` 拒绝 `--offline`，不要把安装参数全搬过来。第二个坑出现在改过设置以后。包和有效配置都已不含实验组件，但用户补丁仍保存着 `id: lab-card`、`name: dsh-lab-card` 和 `config.number: 3`，启动时出现 `entry "lab-card" not found`。

我先备份实验 profile 的 `cordis.patch.yml`，核对后只删除对应的四行，保留其它条目。再次导出，诊断文件为零字节。重启 Web 后，内置组件依然在，示例入口消失，浏览器也不再请求它的客户端资源。若从未改过设置，可能根本没有这段补丁。

这次走完了本地归档安装和卸载。没有发布到 npm，也没有测试从陌生仓库下载并执行构建脚本。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/20acfdb71d6cac1f8167f2b693c83d2b3d6c0b46)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
