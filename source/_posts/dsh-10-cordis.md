---
title: DSH 的插件为什么一直在等待？用 Cordis 追一次服务卸载和恢复
date: 2026-07-15 18:08:28
updated: 2026-12-29 19:35:19
permalink: dsh/cordis/
categories: AI
tags: [DSH, AI编程]
description: 从一条权限报错追到 subprocess，亲手观察 Fiber 的等待、重新激活和销毁，再比较五种事件分发方式。
toc: true
---

只拿掉一个 `subprocess` 服务，Headless 却先报缺少 `permissionPresets`。如果只读第一行，很容易去改权限配置，或误以为模型接入有问题。此时模型连问题都没收到。

下面用 **DSH 0.4.0-rc.1** 的内置组件复现。按[第 07 篇](/dsh/develop/#lab)进入独立 Bash，完成构建，留在 `src` 根目录。全篇不用密钥。实验使用 Node.js 26.15.1，直接加载仓库锁定的 Cordis，无需额外安装插件。

[官方开发教程](https://deepseek-harness.github.io/deepseek-harness/develop/framework/) · [服务与依赖](https://deepseek-harness.github.io/deepseek-harness/develop/framework/service) · [事件系统](https://deepseek-harness.github.io/deepseek-harness/develop/framework/events) · [rc.1 生命周期原文](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/index.zh.md) · [系列目录](/dsh/)

## 从最后几行往上找缺失的服务

先在临时目录做一个只供反例使用的覆盖文件。保持只读模式，预期退出码为 1。后面正常运行的命令都不带这份覆盖。

```bash
printf '%s\n' '- id: subprocess' '  disabled: true' > ../no-subprocess.yml
pnpm --silent dsh headless --patch ../no-subprocess.yml \
  --permission-mode read-only --json hello
```

我得到 `headless --permission-mode requires the permissionPresets service`，后面还有六条 `pending`。把其中三条连起来看就能找到原因。

| 没启动的配置项 | 在等什么 | 影响 |
| --- | --- | --- |
| bash-sandbox | subprocess | 沙箱内执行命令的 shell 服务没就绪 |
| permission | shell | Headless 无法应用所选权限预设 |
| tool-fs-search | subprocess | 同时影响文件搜索，和权限报错有共同原因 |

另外三项是 `cli-account`、`tool-bash`、`ptc-runtime`。排查时先读完整的等待列表，找到多个分支共同依赖的服务，撤掉实验覆盖后再走[正常工具调用](/dsh/tool/#events)。不要为了消除第一行报错而取消只读限制。

**怎么读源码**　配置项的 `id` 标识一次装配，`name` 指向加载的模块，`inject` 里的名字指向服务。比如[文件搜索](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/fs/tool-fs-search/src/index.ts#L50-L51)把 `tools`、`systemPrompt`、`subprocess`、`workingDirectory` 都列为必需依赖。可选的 `spillStore` 在使用处用 `ctx.get()` 探测，缺席时不会因为这一项卡在加载前。分组的 `isolate` 还能让同名服务有不同实例，核查时要确认消费方所在的上下文能看到它。

<a id="fiber"></a>
## 一次挂载能激活几次

[工具注册表测试](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/tests/registry-composition.spec.ts#L24-L34)给了一个很小的装配例子。我调整一下挂载顺序，先挂只依赖 `tools` 的 [Native 注册表](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tool-registry-native/src/index.ts#L10-L12)，再给它提供 [Tools](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/core/tools/src/index.ts#L107-L110)。`Context` 是取服务和订阅事件的入口，`Fiber` 代表这一次挂载。下面的数字名称表只对应[这个版本的枚举顺序](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/vendor/cordis/src/fiber.ts#L182-L189)。

```bash
node --import tsx/esm --input-type=module <<'JS'
import { Context } from '@deepseek-ai/cordis'
import Data from '@deepseek-ai/dsh-session-data-persisted'
import Projection from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as Native from '@deepseek-ai/dsh-tool-registry-native'

const ctx = new Context()
const names = ['PENDING','LOADING','ACTIVE','FAILED','DISPOSED','UNLOADING']
try {
  await ctx.plugin(Data)
  await ctx.plugin(Projection)
  await ctx.plugin(SystemPrompt, {})
  const c = await ctx.plugin(Native)
  const show = async () => {
    await c.await()
    console.log('检查', c.uid, names[c.state])
  }
  ctx.on('internal/status', (f, old) => {
    if (f === c) console.log(names[old], '→', names[f.state])
  })
  await show()
  const p = await ctx.plugin(Tools)
  await show()
  c.ctx.on('ping', () => console.log('收到'))
  c.ctx.effect(() => () => console.log('清理'))
  ctx.emit('ping')
  await p.dispose()
  await show()
  await ctx.plugin(Tools)
  await show()
  ctx.emit('ping')
  await c.dispose()
  await show()
} finally {
  await ctx.fiber.dispose()
}
JS
```

| 观察点 | 同一个消费方的状态 | 我看到的现象 |
| --- | --- | --- |
| 先挂 Native | PENDING | 等待本次装配稳定，仍然缺少 tools |
| 补上 Tools | LOADING → ACTIVE | 第一次 ping 打印“收到” |
| 卸载 Tools | UNLOADING → PENDING | 打印一次“清理”，消费方的 uid 保留 |
| 再挂 Tools | LOADING → ACTIVE | 原 uid 恢复工作，第二次 ping 没有旧监听器响应 |
| 显式销毁消费方 | UNLOADING → DISPOSED | uid 变成 null |

这里有个[原文简写](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/framework/index.zh.md#L38)容易让人误判。它把失去服务描述为走到 `DISPOSED`。沿着 [Fiber 的状态计算](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/vendor/cordis/src/fiber.ts#L638-L655)看，仍保留身份、没有活动实例也没有错误时会回到 `PENDING`。若是 `FAILED`，先查初始化或配置错误。`await ctx.plugin(...)` 也可能返回一个仍在等待的 Fiber。

监听器属于注册它的上下文。这里的 `ping` 注册在消费方上，外部只注册一次。真实插件每次激活都会重新执行自己的初始化代码，应该在里面注册当次需要的监听器。自行打开的连接、计时器或文件监视器要用 `ctx.effect` 返回释放函数。长时间观察状态的监听器挂在外层，最后随根上下文一起释放。

[组合与热重载](https://deepseek-harness.github.io/deepseek-harness/develop/cordis-tutorial/06-composition-and-hmr)也涉及这套清理关系。上面的操作直接卸载提供方，验证的是依赖变化。[Headless 组合](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/headless/cordis.patch.yml)默认关闭 HMR，不能用一次 Headless 启动来证明保存文件会自动重载。

<a id="dispatch"></a>
## 事件监听器返回 false 能拦住后续处理吗

把问题缩小到两个返回值。先返回 `false`，然后返回数字 `0`，最后一个监听器还能执行吗？

```bash
node --import tsx/esm --input-type=module <<'JS'
import { Context } from '@deepseek-ai/cordis'
const ctx = new Context()
try {
  const off = ctx.on('probe', () => false)
  ctx.on('probe', () => 0)
  ctx.on('probe', () => '末尾')
  console.log(ctx.bail('probe'), await ctx.serial('probe'))
  off()
  let n = 0
  ctx.on('tick', async () => { await Promise.resolve(); n++ })
  ctx.emit('tick')
  console.log(n)
  await ctx.parallel('tick')
  console.log(n)
  ctx.on('wrap', next => '[' + next() + ']')
  console.log(ctx.waterfall('wrap', () => 'ok'))
  ctx.on('bad', next => { next(); next() })
  try { ctx.waterfall('bad', () => {}) }
  catch (e) { console.log(e.message) }
} finally {
  await ctx.fiber.dispose()
}
JS
```

第一行输出两个 `0`。两种模式都越过了 `false`，在 `0` 处停止。随后计数依次为 0 和 2，两次广播各触发一次异步累加。最后得到 `[ok]` 和 `next() called multiple times`。

| 入口 | 什么时候用 | 调用方要留意 |
| --- | --- | --- |
| emit | 同步发出通知 | 不等监听器返回的 Promise，不能用它保证异步保存完成 |
| parallel | 等多个独立任务都结束 | 等到全部结算，再汇总抛出的错误 |
| bail | 同步找第一个有决定意义的结果 | 只有 false、null、undefined 会放行，空字符串也会停止 |
| serial | 逐项等待异步判断 | 停止条件和 bail 相同，顺序会影响结果 |
| waterfall | 包住后面的逻辑或提前返回 | 不调用 next 即短路，每层最多调用一次 |

[分发实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/vendor/cordis/src/events.ts#L224-L316) · [返回值判定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/vendor/cordis/src/events.ts#L8-L14) · [事件 API](https://deepseek-harness.github.io/deepseek-harness/reference/cordis-api/events)

这几个演示事件只存在于当前进程。要核查真实任务，可以监听 `session/event`，再按会话 ID 和日志序号找具体记录。下一篇在[方舟刚读完文件时追加两条输入](/dsh/agent/#steer)，观察分发后它们分别在哪一轮被处理。

*按[官方生命周期教程的首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/6af61c6f4e89dedeec5b60886eed16144a37cf10)归档，2026-12-29 复核。*
