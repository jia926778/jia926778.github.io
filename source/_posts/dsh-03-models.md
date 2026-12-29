---
title: 在 DSH 里选到了模型，钱从哪儿扣？
date: 2026-12-25 10:52:24
updated: 2026-12-29 13:42:00
permalink: dsh/models/
tags: [DSH, 大模型]
categories: AI
description: 区分订阅、API 和代理服务，用账单与请求记录核对模型费用。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · 方舟 Agent Plan、百炼、OpenCode Go 与 ChatGPT*

如果我只想确认方舟套餐能不能用，我会先关掉模型选择器，去看服务商的用量页。

同一款模型可以出现在两个接入地址下。哪怕模型名字一模一样，一条线路走 Agent Plan，另一条就可能按量扣费。DSH 还允许手动填入模型 ID，能在列表看到它，只说明有这项配置。[DSH 模型指南](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/providers.zh.md#L27-L44) · [方舟套餐接入](https://docs.volcengine.com/docs/ark/agent-plan-personal-deepseek-harness?lang=zh)

我会分开问三个问题。账号有没有权利用这条接口？DSH 发的是哪一种协议？这一笔在账单里算哪种额度？

## 如果已经有 ChatGPT 订阅，还需要买什么

我的场景是平时已经用 ChatGPT 做开发，另外拿 DSH 学插件、调工具。这个阶段我倾向于先花少量按量费用跑出一份基准，再决定要不要加订阅。能省下来的钱取决于一次任务重试多少次、上下文有多长、能不能顺利调用工具。

| 已有资源 | 在 DSH 里先尝试的入口 | 要核实的限制 |
| --- | --- | --- |
| ChatGPT Plus | 需要 OpenAI API 时核对 API 组织、凭据和用量 | Plus 与 API 分账。账号授权类客户端有各自支持范围，不能把网页登录当成通用 API Key。[OpenAI 说明](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus) |
| DeepSeek API | 设置 → 模型 → DeepSeek API | 模型调用按 token 计费，独立调用 Search、Fetch API 另按次计算。适合先测每项任务成本。[定价说明](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) |
| 火山方舟 Agent Plan | 自定义模型 API，单独命名套餐线路 | 认准套餐专属 Key、接入模式与端点。[方舟接入指南](https://docs.volcengine.com/docs/ark/agent-plan-personal-deepseek-harness?lang=zh) |
| 百炼 Token Plan 国内版 | 个人 `qwen-token-plan-individual-cn`，团队 `qwen-token-plan-cn` | 使用对应版本的 Key。个人与团队的数据使用约定不同，密钥不可跨员工共享。[接入说明](https://help.aliyun.com/zh/model-studio/deepseek-harness) · [使用规范](https://help.aliyun.com/zh/model-studio/token-plan-permissions-and-usage) |
| OpenCode Go | 先试内置 `opencode-go`，和 `opencode` 分开选 | Go 是付费方案。检查 `Use balance`，超出套餐后可能继续扣余额。上游还列出 DSH 部分模型路径缺会话信息。[官方说明](https://opencode.ai/docs/console/go/#known-problematic-clients) |

百炼的个人版使用规范写明，输入与生成内容会用于服务改进与模型优化。客户资料、未公开代码和内部报价我会先过公司的数据要求。免费模型也逐个看地区、使用期限和数据政策。[OpenCode 模型说明](https://opencode.ai/docs/console/models/#free-models)

## 先靠原生自定义 API 接通方舟

如果只接一条套餐线路，我会让它有自己的名称、密钥和账单记录。这样升级后遇到 401 或 404，可以分别查账号、模型 ID 和地址。

1. 从方舟 Agent Plan 控制台取得套餐专属 Key，记下有权限的模型 ID。不要把密钥发给聊天窗口。
2. 在 DSH 的“设置 → 模型 → 添加模型提供商”切到“自定义模型 API”。用小写 Provider ID，例如 `ark-plan-chat`。ID 会写进会话和凭据引用，选定后不方便改名。
3. 选下面的一种协议和对应基础地址。填入专属 Key 和模型 ID，保存。若模型发现为空，核对 ID 后可以手填。
4. 新建会话，明确选中这个提供商和模型。旧会话可能仍沿用原来的模型。
5. 发送一个不含业务数据的测试，让它先回答一句话，再读取一份测试文件。到方舟核对同一时间段的套餐用量及按量账单。计量延迟时先等记录出现。

| DSH 协议 | 北京区 Agent Plan 基础 URL |
| --- | --- |
| OpenAI Chat Completions | `https://ark.cn-beijing.volces.com/api/plan/v3` |
| OpenAI Responses | `https://ark.cn-beijing.volces.com/api/plan/v3` |
| Anthropic Messages | `https://ark.cn-beijing.volces.com/api/plan` |

这些是基础地址，别再自行拼接完成请求的路径。DSH 的自定义入口还支持 Gemini API，每个提供商选一种协议。需要比较两种协议时，建立两个名称不同的配置，避免改坏已验证的路线。[DSH 模型指南](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/providers.zh.md#L27-L44) · [方舟套餐文档](https://docs.volcengine.com/docs/ark/agent-plan-personal-deepseek-harness?lang=zh) · [方舟后付费接入](https://docs.volcengine.com/docs/ark/ai-tools-deepseek-harness?lang=zh)

我会把测试请求时间、提供商 ID、协议和预期账单栏记在一起。套餐栏没有变化时，先查实际会话绑定、辅助调用和计量延迟，别用一批长任务反复试扣。

## OpenCode 的两个看似矛盾的信号

DSH 源码里有 [`opencode` 和 `opencode-go`](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/src/provider-data.generated.ts#L35-L41)，两者都能读取 `OPENCODE_API_KEY`。仓库还有一条[针对 Go 的测试](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/llm-pi-ai/tests/adapter.spec.ts#L196-L215)，验证在 Chat Completions 路径、有会话 ID 时会带上 `x-opencode-session`。

与此同时，OpenCode 把 DSH 列入[部分请求路径仍有问题的客户端](https://opencode.ai/docs/console/go/#known-problematic-clients)。这两件事可以同时成立。一条带会话 ID 的模拟测试，覆盖不了所有模型、协议和后台任务。

我会在“设置 → 模型”里选 OpenCode Go，保存这个账号允许使用的凭据，开新会话并明确选该线路。固定同一模型，分别做一句话问答、读一个样例文件、接着追问文件里第二个数字。若某一步失败，先记录返回状态、实际协议及脱敏后的错误信息，再查这次请求是否有会话标识。只要普通推理和工具调用都能完成、账也对得上，就没有加转接层的必要。

<a id="search"></a>
## 找得到网页和读得到正文，是两次调用

在 **插件 → 官方 → 网页搜索与获取** 中分别看两项。随附配置的网页获取默认从本机直接请求。搜索自动选择时，DeepSeek 模型用服务端搜索，其他模型走 DeepSeek Search API。后者和 Fetch API 可以分别选计费方式。先核对已有设置，显式配置会影响实际选择。[官方设置与计费](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/ui-settings-web-search/README.zh.md#L26-L30)

我的基准问题是“搜到 DeepSeek Harness 的 0.4.0-rc.1 发布页，打开原文，找一项工作区迁移变化并给出处”。先核对搜索结果，再检查实际读取的网页，对照[官方发布记录](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)。如果给的是搜索摘要，先排查网页获取。

**需要多个引擎、回退或每轮检索上限**时，再试 Free Search。它可能接管未指定或仍为官方默认的搜索与获取提供方。安装前记下两项原值，先确认检索词和页面地址可以发给选中的服务。名称中的 Free 无法保证引擎、模型和上游 API 都免费。[接管条件](https://github.com/DDDMUC/dsh-free-search/blob/e1198c902fc7b7d4cc72bcb1b3ca2605d55f3a09/README.md#L70) · [实现](https://github.com/DDDMUC/dsh-free-search/blob/e1198c902fc7b7d4cc72bcb1b3ca2605d55f3a09/src/server/index.js#L2188-L2241) · [发布清单](https://registry.npmjs.org/dsh-free-search/1.7.1)

```bash
dsh plugin --profile web add dsh-free-search@1.7.1
```

1. 按[单包试装流程](/dsh/plugin-setup/#trial)启用并刷新，打开“插件 → 已安装 → free-search → web-search-free”。只启用获准的引擎，逐项检查回退顺序和抓取设置。先关掉不需要的并行检索和工具。
2. 在“抓取与性能”中把每轮搜索和抓取次数分别设成 1，保存。聊天框的 `/free-search-engine` 改的是首选引擎，回退仍可能把请求交给另一家。[设置说明](https://github.com/DDDMUC/dsh-free-search/blob/e1198c902fc7b7d4cc72bcb1b3ca2605d55f3a09/docs/settings.md#L60-L70)
3. 新会话重复上面的基准问题，查看 `web_search` 和 `web_fetch` 实际使用的服务与链接，再试同一轮追加一次搜索。检查第二次是否被限制，下一轮能否恢复。工具调用次数和底层网络请求次数可能不同。
4. 要退回原生，先恢复 `web` 下 `searchProvider` 和 `fetchProvider` 原有的值或原来的未指定状态。停用并移除新增包，重启后核对两栏都能解析，再做一遍同题测试。

### 我选了 Bing，结果却来自 Exa

在空白配置里，`web.searchProvider` 写成了 `ddg`，`fetchProvider` 是 `fs-quality-fetch`。我又从 DSH 搜索接口明确指定 Bing，查询 `DeepSeek Harness github`，限制三条。响应注明 Bing 没有返回有效结果，随后改用 Exa。最终 `engine` 和 `provider` 都是 `exa`，缓存未命中。返回的三条结果包括项目首页、发布页和用户指南。

这意味着**引擎回退会改变检索词的接收方**。不要只看设置页。第一次用公开词做测试，核对结果中的 `engine`、`provider` 和回退说明。只允许一家接收请求时，先停用其他引擎，确认失败时不会继续转交。

我接着让同一实例获取 GitHub 项目主页，网络环境把域名解析到了 `198.18.0.0/15` 网段。插件的 SSRF 防护拦截了这次访问。此时可以引用搜索结果的标题和链接，不能据此说已经读到了全文。请检查运行 DSH 的主机上的 DNS、代理和网络策略，保留地址保护。**本轮确认搜索与回退可用，正文抓取没有通过。** 每轮搜索与抓取上限都能设为 1，是否拦住第二次调用仍要单独测。

<a id="cost"></a>
## 我怎样判断侧栏里的一笔钱靠不靠谱

只看一次对话用了多少 token，我会先看会话里的用量。要跨模型比较成本趋势，才试 Cost Meter。它监听调用流，用模型返回的用量和费率估算费用。[实现](https://github.com/Han-1413141/dsh-cost-meter/blob/1477cb6a8e13eeaf61011728222b71ec581b67ed/lib/index.js#L4968-L4988) · [发布清单](https://registry.npmjs.org/dsh-cost-meter/1.9.140)

```bash
dsh plugin --profile web add dsh-cost-meter@1.9.140
```

启用后刷新，在“设置 → 费用 → 显示 → 侧栏 → 侧栏布局”选出用量和费用。先用本地统计，不绑定额外账号。固定模型发两次内容相同的短请求，逐次记下输入、缓存命中和输出用量。挑一次按服务商当天的费率手算，再对照面板和实际账单。统计为零时先查模型别名、是否回传用量、费率有没有命中。**面板估算不能代替限额控制**，更不能证明请求免费。[显示设置](https://github.com/Han-1413141/dsh-cost-meter/blob/1477cb6a8e13eeaf61011728222b71ec581b67ed/README.zh-CN.md) · [逐人预算怎么控制](/dsh/team/)

**我用本地模型核对了一次账本。** 在一个全新的实例中，我给 DSH 的自定义 API 选择 OpenAI 兼容的 Chat Completions 协议，填入本机 llama.cpp 服务的 `/v1` 地址和实际加载的模型别名。该实例只使用 Qwen3-1.7B，提供方 ID 为 `test-local`，模型别名为 `qwen3`。把显示小数位设为 4 后，开一个空会话问“17 加 25 等于多少”。

模型回答 42。此时我还没发第二条消息，`test-local:qwen3` 在账本里已经有 **2 次调用**，输入 11,133、输出 25，另有 3 个缓存读取 token，金额为 0。会话事件里同时出现了标题请求。核对时先按提供方和模型过滤，再把主回答和辅助请求拆开。我的本地模型没有配置商业价格，这组数字只用来核对调用与用量。

## 我还会检查谁给对话起了标题

把主模型换成本地模型后，看到云端还有请求，我会先看以下三处。

- **设置 → 模型 → 辅助模型。** 自动模式默认先查账号的 DeepSeek Flash，再查 API Key 对应的 Flash。只有候选目录都没匹配时才用主模型。适配器报错或推理失败会停止这次操作。[候选匹配规则](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/auxiliary-model/README.zh.md#L50)
- **各任务的插件设置。** 会话标题、时间线报告和使用模型的翻译默认可走辅助模型，时间线可能带上对话历史。自动审查默认用主模型，改动它还会影响工具授权判断。
- **设置 → 通用设置 → 数据管理。** 这版在使用官方模型 API 时额外上传 Session Log 的开关默认开启。符合条件的请求可能带会话事件和环境信息。关闭后，任务本身需要的输入仍会发送给所选模型。

[官方迁移说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/auxiliary-models/guide.zh.md) · [模型与日志设置](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/guide/providers.zh.md#L45-L64)

我给自己留的验收表只有一行，跑每个候选时各填一份。

| 任务 | 实际提供商与模型 | 工具调用是否完成 | 主请求和辅助请求 | 套餐变化 | 余额变化 |
| --- | --- | --- | --- | --- | --- |
| 在无敏感样例里找出失败测试并解释 | 待记 | 待记 | 分开记录 | 待对账 | 待对账 |

服务商接入部分依据官方文档、代码和发布包，两个插件分别用了公开检索词和[本地推理服务](/dsh/plugin-setup/#local)测试。没有用真实密钥请求，也没有代替读者验证扣费。碰到串账时，保留请求时间、模型 ID 和脱敏请求标识就够排第一轮，别公开整份日志。

[回到系列目录](/dsh/) · [下一篇 · 从一批文件到一张能对账的 Excel](/dsh/files/)
