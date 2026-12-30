---
title: DSH 自动电脑操作实测，Ark 点了确认，应用真的收到了吗？
date: 2026-09-12 16:41:12
updated: 2026-12-30 11:33:22
permalink: dsh/computer-use/
categories: AI
tags: [DSH, Agent]
description: 在独立 Ubuntu 虚拟机里让 Ark 识别随机数字、输入并后台点击，再用 GTK 回执、窗口状态和 DSH 截图附件交叉验证。
toc: true
---

在[设置页实验](/dsh/settings-lab/#access)里，我看到了 `dsh-cua`，但 macOS 的两项系统权限都没开。要继续查模型能否看图、输入、点击和核对结果，我做了一个只存在于虚拟机里的小窗口。它每次启动都在白色画布上画五个随机数字，下面只有一个输入框和一个 Confirm 按钮。

先试一个一定会失败的答案。数字只从 2 到 9 中选择，所以 `00000` 必错。驱动报告成功输入五个字符，又报告后台点击成功。重新读取窗口时却得到 `REJECTED`，应用自己的记录是 `matched: false`。这两个“成功”只说明操作已送达。

[rc.1 用户指南](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/computer-use.zh.md) · [计算机操作子系统](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/subsystems/computer-use.zh.md) · [原生驱动实验包](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/computer-use-cua-driver-native/README.zh.md) · [下载窗口、脚本与复跑说明](/downloads/dsh-rc1/desktop-lab.zip)

## 先选对提供方

[默认 Web 组合](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/bundle/web-app/cua.patch.yml#L1-L23)按平台启用组件。把 Linux 的 `DISPLAY` 指向虚拟屏幕，并不会让 macOS 的辅助程序出现在 Linux 上。

| 入口 | 适用范围 | 本次能说明什么 |
| --- | --- | --- |
| Web 内置自动电脑操作 | 官方指南列出 macOS 14 及以上、Windows 11 x64。Windows ARM64 另有辅助程序要求 | 保留日常 Mac 原有权限，未操作个人桌面 |
| `cua-driver-native` | rc.1 源码的 `packages/experimental` 目录，显式挂载；依赖锁定为 `@trycua/cua-driver@0.28.0` | 用 Ubuntu ARM64 的原生二进制驱动虚拟 X11 桌面 |
| `cua-mcp` | 向外部 MCP 客户端提供工具，profile 本身不跑模型回合 | 未用这条路径验证 Ark |

[共享服务](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/computer-use/computer-use/src/index.ts#L28-L43)只允许一个提供方占用注册位置。我从 `headless` 开始，挂载仓内的 `dsh-computer-use` 和 `dsh-experimental-computer-use-cua-driver-native`。驱动是该包已声明的上游依赖，没有从市场安装其他 DSH 插件，也没有改动框架源码。这条实验路径不能说明默认 Web 的 macOS 授权弹窗或 Windows 输入已通过验证。

<a id="isolate"></a>
## 把桌面也放进隔离环境

这次用了 Lima 2.2.0 和一份空白 Ubuntu 24.04.4 ARM64 基础镜像，分配 3 核、5 GiB 内存、22 GiB 虚拟盘。宿主不挂载个人目录，不共享剪贴板，不转发 SSH 代理。虚拟机里创建普通用户 `labuser`，只运行测试应用和 DSH。每轮都新建 `DSH_HOME`、`DSH_AGENTS_HOME`、临时目录和空工作区。

下载包的 `README.md` 把宿主机、虚拟机管理员、虚拟机普通用户的命令分开列出。先在空白虚拟机里安装 Xvfb、Openbox、AT-SPI、D-Bus、GTK 和 Python 的 Cairo 绑定。用 Node 26.15.1 与 pnpm 11.28.5 在 `/lab/src` 对固定提交做冻结安装。不要漏装可选依赖，Linux ARM64 的原生驱动就在其中。

```bash
pnpm install --frozen-lockfile
export DSH_CLIENT_COMMIT_HASH=a27af8b2726eccfcbdbffc1c79b5100248bb81bc
pnpm --silent run build:native-system
pnpm --silent run build:lib:host
```

我第一次只跑 Host 构建，遇到两个不同问题。源码归档不含 `.git`，打包脚本执行 `git rev-parse HEAD` 失败。按[构建环境的读取规则](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/client-build-environment.ts#L53-L63)显式传入下载时的真实提交号。另一处错误来自 Session 的文件锁，缺少 `bin/glibc/system.node`。在虚拟机中安装 `gcc` 和 `libc6-dev`，按[原生构建顺序](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/scripts/build.ts#L182-L197)先编译当前平台的模块。

`start.sh` 在虚拟机里检查挂载、用户和显示器占用情况。它用 `xvfb-run` 启动 `:97`，关闭 X11 的 TCP 监听，再用 `dbus-run-session` 启动窗口管理器和应用。启动时出现 `Parcel Lab`、窗口大小为 `540×360`，说明测试目标已创建。这里没有把 Mac 的屏幕作为输入。

<a id="ark"></a>
## 让 Ark 获得图像和最少的工具

[模型输入声明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/src/catalog.ts#L743-L753)决定图像能否进入这个路由。只填写模型名称不够。方舟预检时，`doubao-seed-2.0-code` 在本次 Agent Plan 入口返回 `UnsupportedModel`，所以改用[方舟列出的模型](https://docs.volcengine.com/docs/ark/agent-plan-personal-feature-release?lang=zh) `doubao-seed-2.1-pro`。不同套餐和时期的可用型号可能不同。

```yaml
api: anthropic-messages
baseURL: http://127.0.0.1:19427
apiKeyEnv: ARK_LAB_KEY
models:
  - id: doubao-seed-2.1-pro
    name: Ark Vision
    input: [text, image]
    contextWindow: 65536
    maxTokens: 2048
```

这里的回环地址只在示例运行期间有效。宿主运行 `relay.cjs`，用 SSH 反向转发连接虚拟机，给实验进程一个临时票据。真实密钥只在宿主端用于向方舟的 `/api/plan/v1/messages` 发请求。转发器不生成工具调用，也不替模型回答。运行会向方舟发送测试截图、工具记录和上下文并消耗额度。

[提供方源码](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/computer-use-cua-driver-native/src/index.ts#L89-L145)从驱动读取工具目录，再加上 `cua_driver_native__` 前缀。本例用 `tool-registry-native.allow` 只放出 `list_apps`、`list_windows`、`get_window_state`、`type_text`、`press_key` 和 `click`。宿主进程也检查出站工具清单。只读文件权限无法保护桌面输入，所以还需要空白虚拟机。

<a id="proof"></a>
## 如何区分驱动正常和任务完成

在虚拟机 `/lab` 运行 `bash start.sh negative`。它直接使用锁定的驱动做反例，不调用 Ark。这一步的固定坐标只适用示例窗口。三次运行都得到了开头的拒绝结果。无障碍树能列出输入框、确认按钮和状态文本，初始树里没有画布数字。

再回到宿主机的独立目录，按压缩包说明静默输入凭据，执行 `node relay.cjs`。正向实验没有把数字、坐标、进程号或窗口号写入提示。模型需要自己找窗口、取图、输入、确认并读取结果。



| 检查点 | 两轮真实 Ark 实验的结果 |
| --- | --- |
| 找窗口 | 模型调用 `list_windows`，返回唯一的 Parcel Lab。两次运行的 PID 不同 |
| 观察 | `get_window_state` 同时返回文字和图像。下一次发往方舟的请求里有一块图像，响应为 HTTP 200 |
| 输入 | `type_text` 通过 AT-SPI 输入了 5 个字符。应用记录 `changed`，只保存长度 |
| 提交 | `click` 使用后台投递。应用的确认回调两次都写下 `matched: true` |
| 回读 | 点击后再次取得窗口状态。最后一次发往方舟的请求含两块图像，模型回答 `ACCEPTED`。第二轮另有断言，要求确认后的窗口文本也出现 `ACCEPTED` |
| 持久化 | 每轮从 DSH 附件存储读回两张 540×360 的 PNG。第二轮分别是 15,144 和 16,868 字节 |

第二轮完整的工具顺序如下。`agent.mjs` 依据同一 Session 的 `callId` 配对调用与结果，再从独立应用的 `events.jsonl` 核对输入和确认回调。这里没有使用模型回放数据。

```text
list_windows
get_window_state  →  text + image
type_text         →  5 characters
click             →  background
get_window_state  →  text + image
```

第一轮多走了两步。模型先用元素索引和快照标识输入，驱动返回 `element_token is stale`。它又读了一次窗口，确认输入框仍为空，然后根据截图坐标再次输入。第一次报错的具体原因没有单独复现，不能断定是等待时间过长。根据[驱动使用说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/computer-use-cua-driver-native/src/index.ts#L38-L45)，新快照会使旧的元素标识失效。遇到这类错误先读当前状态，尤其是提交、购买或发送按钮，不能直接重试。

## 自己复跑时先查哪一步

- **只返回文字。** 查 `include_screenshot`、路由的 `input` 和附件存储。再看[工具结果的投影逻辑](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/mcp/mcp-client/src/tools.ts#L418-L449)。不能仅凭工具名称里有“截图”就认定图片进了模型请求。
- **能看到图，点完没变化。** 检查窗口号、最新截图、控件状态和应用端回执。示例的错误输入会稳定触发这一分支。
- **窗口显示成功，脚本仍失败。** 对照调用与返回、确认后的状态文字、图片能否从附件存储读回，以及最终答案。验收要求这几项都通过。
- **只想复核官方样例。** [原生 SDK 检查](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/experimental/computer-use-cua-driver-native/tests/native.e2e.ts)测注册、无提示权限查询和卸载。本次这项通过，另有 5 个文件共 29 个专项用例通过。它们与上面的 Ark 操作分开统计。

结束后先确认转发进程退出，再停止并删除本轮虚拟机。即使没有保存截图文件，DSH 的会话和附件存储也可能留有画面。下载包只收录源码与说明，不含截图、会话、真实密钥、SSH 配置或虚拟磁盘。

*按[官方原文首次提交](https://github.com/deepseek-ai/deepseek-harness/commit/af4ad05845219691bef9b633f91cbd96cb89772e)归档，2026-12-30 用 0.4.0-rc.1 复核。* [系列目录](/dsh/) · [文档对照表](/dsh/reference/)
