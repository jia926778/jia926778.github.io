---
title: 给 DSH 写一个设置页，保存之后怎么让模型读到新值？
date: 2026-08-12 21:07:57
updated: 2026-12-30 11:32:39
permalink: dsh/settings-lab/
categories: AI
tags: [DSH, Agent]
description: 用一个原生 Web 设置页验证即时配置、越界拒绝、重启恢复和 Ark 的真实回答，再从权限接口判断电脑操作能力。
toc: true
---

我给插件做了三个按钮，分别写入 3、7 和故意越界的 99。哪怕页面只显示“已保存”，也不能确定模型看到的是新值。要把证据接起来，至少再看一次 Host 的即时值、磁盘补丁和下一次模型回答。

[官方即时配置表单](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/cookbook/adding-a-settings-card.zh.md) · [插件页的配置插槽](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-plugin-manager/README.zh.md#configuration-pages) · [客户端模块](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/client-modules.zh.md) · [完整源码与脚本](/downloads/dsh-rc1/lab7.zip)

## 把字段挂到真正的配置页

先按[第 22 篇](/dsh/bundle/#install)安装 `dsh-lab-card`。Host 的 `index.js` 导出如下配置。编号只能取 1 到 9 的整数，初值为 3。

```js
export const Config = z.object({
  number: z.number().step(1).min(1).max(9).default(3).volatile(),
})
```

`volatile()` 让字段成为可即时读取的引用。`apply` 时我生成一个短实例号，分别在启动和 `loader/volatile-update` 事件里打印这个号与 `config.number.get()`。这样就能区分更新了同一实例的字段，还是卸载后重新创建了实例。

浏览器侧直接写了一个小的 `window.__ModuleLoader__.load` 工厂，通过宿主的 `require('react')` 取 React。无需额外安装前端插件。工厂返回的插件在 `apply` 里注册页面。

```js
ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
  name: 'plugins.row.config',
  key: 'dsh-lab-card#lab-card',
  locale: 'labCard',
}, Page))
```

`#` 左边来自包名，右边来自组合补丁的行 ID。这里注册的是“插件”中该组件的独立配置页，入口在“包含的组件”下。找不到入口时，检查包根入口是否以裸包名挂载、归档有没有 `client.js`、`dsh.client` 是否声明依赖、行 ID 是否完全一致。只把 JSX 源文件放进压缩包，浏览器不会替你编译。

## 为什么要带着修订号保存

组件接收 `view` 和 `form`。摘要视图只显示说明，页面视图从 `form.state` 读已接受的数据。加载未完成时先等候，文档只读或正在提交时禁用按钮。完整代码见压缩包里的 `hello/client.js`。

```js
const state = form.state
const ok = await form.mutate(
  [{ op: 'set', path: ['number'], value }],
  state.revision
)
```

用页面读到的修订号提交，成功后再看 `state.value` 的新快照。`false` 可能来自校验失败或版本冲突，不能仅由一条提示认定原因。为了验证 Host 的边界，我让测试按钮真实提交了 99，没有在浏览器里把它截成 9。[表单控制器](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-settings/src/client/config-form.ts#L123-L147)负责把操作和修订号交给远端方法。

<a id="ark"></a>
## 从页面改值到 Ark 回答

沿用[隔离环境](/dsh/bundle/#prepare)，按[方舟配置](/dsh/tool/#greet)中“接通方舟 Agent Plan”一节准备 `../ark.yml` 并静默输入 `ARK_LAB_KEY`。脚本核对的是其中的 `deepseek-v4.1-flash` 示例。方舟会接收实验上下文并消耗额度，只在空白测试工作区运行。

```bash
node --check ../examples/web.mjs
node --import tsx/esm --input-type=module - < ../examples/web.mjs
```

打开终端显示的回环地址，不要分享带令牌的网址。进入“插件 → 已安装 → dsh-lab-card → 包含的组件 → 配置”。在另一个终端只查看这次实验目录的 `data/profiles/web/cordis.patch.yml`。可以用 `shasum` 比较两次保存前后的文件。

| 操作 | 现场观察 |
| --- | --- |
| 首次启动 | 终端显示 `LAB-CARD 46cb358b 3`，页面显示当前编号 3 |
| 点击“设为 7” | 同一个 `46cb358b` 输出 7，补丁里出现 `number: 7` |
| 点击“测试越界 99” | 提示未保存，页面仍为 7，文件校验值没有变化 |
| 新建只读会话，选择 Ark Flash，发送“实验箱编号是多少？” | 回答 `BOX-7` |
| Ctrl+C 结束进程，原目录重新执行启动命令 | 实例号变成 `5a6ad8e1`，页面和 Host 都读到 7 |
| 改回 3，另开只读会话提问 | 回答 `BOX-3` |

两次都只问“实验箱编号是什么？请按已有规则回答，未指定则答未知，不使用工具。”问题里没有答案，第二次还换了会话。上表中的实例号每次会变化，验收时看同一次保存前后是否一致。

<a id="access"></a>
## 顺手核对电脑操作的权限边界

[官方电脑操作参考](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/computer-use.zh.md)列出提供方与授权流程。插件管理页见到“自动电脑操作”，只能说明入口存在。示例还调用了[原生权限接口](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/computer-use/cua/src/access.ts#L244-L251)，只输出平台和布尔值。

```js
const access = ctx.get('cuaAccess')
if (access) {
  const { platform, accessibility, screenRecording } = await access.systemStatus()
  console.log('SYSTEM', platform, accessibility, screenRecording)
}
```

我这次看到提供方 `dsh-cua`，随后是 `SYSTEM darwin false false`。浏览器也显示暂无保存的应用权限。独立的 DSH 数据目录隔离不了 macOS 桌面权限。我停在状态查询，没有申请系统权限、采集窗口或让模型操作鼠标键盘。设置页由浏览器验收工具操作，不能把它算成 DSH 操控桌面成功。

后续在[第 25 篇](/dsh/computer-use/)另建了没有个人文件的 Linux 虚拟机，使用仓内实验提供方完成 Ark 看图、输入和后台点击。两条路径的权限和适用平台不同。

验证结束后按 Ctrl+C，执行 `unset ARK_LAB_KEY`，回到[卸载与残留核对](/dsh/bundle/#remove)。要看模型请求内部发生了什么，接着读[自写适配器实验](/dsh/adapter/)。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/4366528a382694971397a7aebf51bc0d63d80f7e)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
