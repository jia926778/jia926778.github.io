---
title: DSH 插件开发入门，Web 打开了，为什么工具没加载？
date: 2026-08-18 19:00:37
updated: 2026-12-29 17:10:00
permalink: dsh/develop/
categories: AI
tags: [DSH, AI编程, CLI]
description: 用 npm 单独安装 DSH 0.4.0-rc.1，从第一个插件走到配置热重载，复现路径正确却找不到包的故障。
toc: true
---

我把官方的问候工具放到一个空目录，启动 Web，终端打印了访问地址。往上翻几行，才发现还有一句 `1 entry did not activate`。工具没有加载。把相对路径换成绝对路径，报错一字没变。

[第一个插件](https://deepseek-harness.github.io/deepseek-harness/develop/basic/)有个容易跳过的前提，读者已经准备好了源码仓库。我用的是 **npm 安装的 0.4.0-rc.1**。接下来从空目录开始，先让 Web 加载一个没有外部依赖的插件，再让它计算装箱数。全程不用密钥。

*按[入门原文的修订时间](https://github.com/deepseek-ai/deepseek-harness/commit/8d3674695ba708d90719fad504357c1897fd7fce)归档。2026-12-29 在 macOS、Node.js 26.15.1、npm 12.2.3 上复验。[系列目录](/dsh/) · [下一篇，工具执行](/dsh/tool/) · [打包与框架参考](/dsh/framework/)*

## 先分清三种运行位置

| 手上的东西 | 命令从哪里来 | 要核对的文件 |
| --- | --- | --- |
| 克隆的官方仓库 | 仓库根目录的 `pnpm dsh` 脚本 | 根目录 `package.json`、工作区依赖和构建产物 |
| 本文的独立工程 | `node_modules/.bin/dsh` | 工程的 `package.json` 和锁文件 |
| 已安装到 profile 的组合包 | 使用该 profile 的 DSH | `profiles/<名称>/package.json` 中的依赖和 `dsh.profile.bundles` |

如果要改框架本身，在独立环境检出 `dsh-v0.4.0-rc.1`，按[仓库说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/README.zh.md#run-from-source)依次执行 `pnpm install`、`pnpm run build` 和 `pnpm dsh web`。这个脚本不会替你重新构建。下文实测走第二行，最后一篇再进入第三行。

<a id="lab"></a>
## 建一个退出后不影响日常终端的实验目录

先看 [Node 版本要求](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/apps/cli/package.json)和[安全说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/SAFETY.zh.md)。此版要求 `^24.22.3 || >=26.13.1`。以下命令在 macOS 的新终端执行。先创建临时目录，再进入一个不继承 API Key 的 Bash。保留可找到 Node、npm 的可信 PATH。

```bash
lab=$(mktemp -d) || exit 1
cd "$lab" || exit 1
mkdir home data agents boxes
env -i HOME="$PWD/home" DSH_HOME="$PWD/data" DSH_AGENTS_HOME="$PWD/agents" \
  PATH="$PWD/node_modules/.bin:$PATH" /bin/bash --noprofile --norc
```

等出现新的命令提示符，再执行下一个代码块。目录隔离方便回收数据，宿主插件仍有当前账号的系统权限。试陌生插件建议用无业务凭据的虚拟机。别在含 `.env` 的业务项目下做这个实验。

### 下载三篇文章共用的示例

[项目依赖](/downloads/dsh-rc1/package.json) · [工具代码](/downloads/dsh-rc1/boxes/index.mjs) · [本地回放](/downloads/dsh-rc1/replay.mjs) · [自动检查](/downloads/dsh-rc1/check.mjs)。脚本会逐个保存文件，下载失败就停。先读代码再安装，文件总共只有 11 个。

```bash
base=https://jia926778.github.io/downloads/dsh-rc1
for file in package.json hello.mjs hello.yml overlay.yml \
  boxes/index.mjs boxes/package.json boxes/cordis.patch.yml \
  replay.mjs replay.yml ptc.yml check.mjs
do
  curl -fsSL "$base/$file" -o "$file" || exit 1
done
cat package.json
node -v
npm install --ignore-scripts --no-audit --no-fund || exit 1
command -v dsh
dsh --version
pnpm --version
```

`command -v dsh` 应指向刚建的目录。后两条分别应显示 `0.4.0-rc.1`、`11.28.5`。项目显式安装同版 `dsh-tools`、`dsh-llm` 和 `@deepseek-ai/schemastery@3.21.0`。首次安装后保留 `package-lock.json`，复跑可用 `npm ci --ignore-scripts`。示例只固定直接依赖。

<a id="hello"></a>
## 第一步，只看 apply 有没有执行

[hello.mjs](/downloads/dsh-rc1/hello.mjs) 不导入任何外部包。日志写到标准错误，后续命令可以单独处理标准输出。

```js
export const name = 'hello'
export function apply() {
  console.error('[hello] loaded')
}
```

[hello.yml](/downloads/dsh-rc1/hello.yml) 是一个覆盖文件。`insert` 新增条目，`id` 供后续补丁定位，`name` 指向模块。

```yaml
- insert:
    - id: hello
      name: ./hello.mjs
```

```bash
dsh web --patch ./hello.yml --dump-config
dsh web --patch ./hello.yml --no-open --host 127.0.0.1 --port 0
```

第一条末尾能找到 `id: hello` 和 `file:///…/hello.mjs`。第二条才会执行 `apply`，应看到 `[hello] loaded`。端口 0 让系统分配空闲端口，打开终端显示的**完整地址**。我的实验里只访问根路径得到 401，使用该测试实例输出的带令牌链接得到 200。不要把完整地址贴进故障报告。按 Ctrl+C 停止进程。

### 为什么相对路径也能用

我用相对和绝对两种路径指向同一个文件，导出的插件行相同。原文要求绝对路径，而该版本的 [anchorInsertedPluginNames](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/app-boot/src/index.ts#L565-L576) 会把 `insert` 里以 `./` 或 `../` 开头的模块名锚定到**补丁所在目录**。

举例说，在工程根运行 `--patch ./dev/local.yml`，写在该文件中的 `./hello.mjs` 指向 `dev/hello.mjs`。要回到工程根应写 `../hello.mjs`。裸包名、`import` 语句和业务配置里的普通路径不适用这条转换规则。

我实际遇到的错误是 `ERR_MODULE_NOT_FOUND: Cannot find package '@deepseek-ai/dsh-tools'`。这时加载器已经找到了工具文件。把单独放在外面的工具移进能解析依赖的工程，保持相同的导入语句，才消除了这条错误。可在插件所在目录运行下面的命令检查普通 Node 解析。

```bash
(cd boxes && node --input-type=module -e "console.log(import.meta.resolve('@deepseek-ai/dsh-tools'))")
```

链接安装的包还有宿主 peer 解析规则，最终要以 [profile 实际启动](/dsh/framework/)为准。

## 第二步，让箱容量跟着配置改变

[overlay.yml](/downloads/dsh-rc1/overlay.yml) 指向完整的装箱工具。每箱最多装 12 件，25 件要 3 箱。先核对配置，再试改动。

```yaml
- insert:
    - id: box-demo
      name: ./boxes/index.mjs
      config:
        capacity: 12
```

```bash
dsh web --patch overlay.yml --dump-config-schema > schema.json
grep -A 10 '"capacity"' schema.json
dsh web --patch overlay.yml --no-open --host 127.0.0.1 --port 0
```

看到 `[box] ready 12` 后，用编辑器将 `overlay.yml` 里的 12 改成 8。等看到新日志后再改回 12。我看到了下面的顺序。

```text
[box] ready 12
[box] dispose 12
[box] ready 8
[box] dispose 8
[box] ready 12
```

这是 Cordis 管理插件实例的一个可见过程。工具通过 `ctx.tools.register` 注册，卸载时撤销。自己打开的资源要在 `ctx.effect` 返回的清理函数中关闭。多个异步清理可能重叠，有依赖关系的步骤要在同一个函数里按顺序等待。[生命周期说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/index.zh.md)

我起初每两秒就改回去，没看到中间状态。默认配置监听要等写入稳定，Web 的 `hmr.root: []` 也没有打开整个源码树的监听。改了源码可重启确认，Headless 每次重新启动。查看[热重载实现说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/boot/hmr/README.zh.md)时注意区分配置文件与模块文件。

按 Ctrl+C，确认容量已恢复 12。在同一个终端执行 `node check.mjs`。看到六行“通过”后，接着看[为什么错误参数也能让进程正常退出](/dsh/tool/)。实验结束时输入 `exit` 回到原终端。文件仍在 `$lab`，核对目录后按需保留或清理。
