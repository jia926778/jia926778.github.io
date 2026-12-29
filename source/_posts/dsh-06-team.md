---
title: 团队还在用 Codex、WorkBuddy，DSH 怎么接进来？
date: 2026-11-13 10:12:30
updated: 2026-12-29 18:08:25
permalink: dsh/team/
tags: [DSH, Skill, Agent]
categories: AI
description: 从技能同步到 Matrix 机器人，区分已验证的功能与团队试点设计。
toc: true
---

*2026-12-29 复核 · DeepSeek Harness 0.4.0-rc.1 · 一个外贸团队的试点设计*

假设客服收到一句话，“我买的这台机器能切换到西班牙语吗？”

做销售的同事可能先找商品页，售后想要序列号，研发知道同一个系列还有几种不同的硬件。假如把这三个人的聊天记录全堆进一个库，下一位同事能得到三种答法。真正值得复用的是，什么时候必须追问、用什么证据判断、哪些承诺需要人工确认。

这也是我想把 DSH 当成 Agent 底座时，最想先做通的一件事。员工可以继续用自己熟悉的工具。我想让他们拿到同一套经过审核的处理步骤，同时让每个人只能查自己有权看的数据。

以下是我会试点的方案。代码依据来自本版上游，ERP、身份服务和配额网关都没有在真实公司环境上线。[官方安全说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/SAFETY.zh.md)仍把 DSH 标为开发者预览，明确提示尚未经过安全审计，不能按生产就绪软件看待。

## 第一件交付物，一份能被同事纠错的 Skill

先选一个受控的演示规则。以下内容仅用于试点，实际售后条款要由业务负责人确认。

```markdown
---
name: language-change-triage
description: 当客户询问设备能否切换显示语言时，整理证据、缺失信息和待审核草稿。
---

先找客户最后一次明确更正的序列号。缺失时只列出需要补充的信息。
有序列号时，使用当前操作者获准使用的只读设备查询工具。
核对销售 SKU、设备形态、当前语言和目标语言。资料冲突时交给人工。
按“证据来源、缺失字段、建议动作、草稿”输出。
无法查询时明确写出未核实的项目。不要改设备状态，不要发信。
```

我会把它放进试验项目的 `.agents/skills/language-change-triage/SKILL.md`。先在 DSH 的标准 Web 预设里确认技能名称、实际来源路径和内容，再到团队选择的第二个客户端复验。目录里存的是方法。库存、价格、保修状态和客户归属由业务系统实时回答。

**我会给测试版留一个认得出的标记。** 在它的输出约定里加一句“在末尾注明试点 v2”，只发布给两名试用者。他们各自开新会话，看能否加载新版本。第三个人应该仍看到旧版。再撤回测试版，看两名试用者是否都能恢复。这一步能找出旧副本、缓存和同名覆盖问题。

DSH 的文件技能提供方有如下默认查找顺序，另有 Agent 预设层和内置来源需要核对。

| 顺序 | 来源 |
| --- | --- |
| 1 | 项目 `.dsh/skills` |
| 2 | 项目 `.agents/skills` |
| 3 | 配置的 `customSkillDirs` |
| 4 | `$DSH_HOME/skills` |
| 5 | `$DSH_AGENTS_HOME/skills`，通常为 `~/.agents/skills` |

根目录下一层的 `名称/SKILL.md` 或平铺的 `名称.md` 才符合这个提供方的发现规则。把文件放在 `skills/售后/改语言/SKILL.md`，只等刷新也没用，默认提供方不会递归发现这个层级。`disable-model-invocation` 控制模型一侧，`user-invocable` 控制用户一侧。其他客户端怎么解释同一字段要独立复验。[文件技能说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/skill/skill-filesystem/README.zh.md#L36-L85) · [扫描实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/skill/skill-filesystem/src/index.ts#L358-L377) · [技能注册表](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/skill/skill/README.zh.md)

## 本机也装了 DSH，能自动学会我在其他 IDE 里做的事吗

我会把“自动沉淀”拆成四步。每一步都有能单独失败的地方。

| 环节 | 可先做的最小版本 | 哪种情况要停下来 |
| --- | --- | --- |
| 获取候选 | 员工主动选一段已脱敏的案例，附上来源和适用范围 | 没有授权导出，或涉及不可共享的客户、凭据、私有代码 |
| 提炼规则 | 生成候选 Skill、正例、反例和修改理由 | 把一次特批误写成常规政策 |
| 审核发布 | 业务负责人审规则，IT 审脚本和工具权限，保留上版 | 没有责任人、版本或撤回办法 |
| 分发验证 | 同步获批版本到各客户端支持的目录，记录实际加载路径 | 本地同名版本遮住公共版，或旧版无法恢复 |

本机 DSH 能观察技能目录变化。这个机制不会自动获得 VS Code 里的 CodeArts、CodeBuddy、Claude Code 或其他应用的私有会话。要增加自动化，逐个查客户端有没有获准使用的导出、事件或扩展接口。缺少证据时保留主动提交。员工使用 Codex 时，没必要为了收集案例再把对话手动重演给 DSH。

我会从一个有评审和版本记录的 Git 仓库开始。团队确实需要按部门检索、审核和分权后，再比较 [SkillHub](https://github.com/iflytek/skillhub) 等注册中心。注册中心处理发布和获取，员工端仍需安装或同步步骤。

<a id="sync"></a>
## 第二台机器怎样拿到审核过的技能

只有一个仓库时，我倾向于把技能和测试样例一起放项目里。遇到多台机器希望在界面预览差异、挑选拉回的内容，才考虑 Sync。先做一次本地目录同步。确认文件范围后，再决定是否需要 Git。[功能与默认策略](https://github.com/weibaohui/dsh-sync/blob/d41c82090b169599ffa677ac64fc9e384d21d188/README.md) · [实现](https://github.com/weibaohui/dsh-sync/blob/d41c82090b169599ffa677ac64fc9e384d21d188/src/index.js#L760-L785) · [发布清单](https://registry.npmjs.org/@weibaohui%2fdsh-sync/0.5.0)

**我会先换一个干净的系统测试用户**。默认技能来源包括 `~/.dsh/skills`、`~/.agents/skills` 和 `~/agents/skills`。扫描还会跟随符号链接。即使换了 DSH 数据目录，也可能收进另一个客户端的私有技能。设置和插件清单默认也可能加入备份，设置文件按整份传出。

```bash
dsh plugin --profile web add @weibaohui/dsh-sync@0.5.0
```

1. 依照[试装步骤](/dsh/plugin-setup/#trial)重启，先不填远端凭据。进入同步设置，关闭自动同步、设置、插件清单和会话，仅留技能。检查三处目录和所有链接实际指向，只放前面的演示技能。不要在首轮使用“覆盖·远端为准”。
2. 只开启本地目录，选一个空目录。下面列出 `config.sync` 里与本地同步有关的字段，用来对照界面里的选项。不要拿这几行覆盖整份配置。

```json
{
  "autoSync": false,
  "syncSettings": false,
  "syncPlugins": false,
  "syncSkills": true,
  "syncSessions": false,
  "webdavEnabled": false,
  "gitEnabled": false,
  "localEnabled": true,
  "localDir": "~/mirror"
}
```

3. **手动同步一次**。我只放了一个叫 `isolated` 的演示技能，目标目录里出现了 `backup/<实例ID>/skills/dsh/isolated/SKILL.md`。打开副本对照正文，再清点是否混入其他目录。若这里就出现私有内容，先停掉同步，回查来源和链接。
4. **留意“快照”按钮。** 我没有填写 Git 仓库和令牌，调用 `/dsh-sync/api/snapshot/run` 时即使指定 `cloud: false`，仍收到“未配置仓库或令牌”。要离线保留一份技能，用上一步的本地目录同步，另存一份已核对的副本。

### 同步显示成功，为什么另一端还看不到

我在同一台 Mac 起了两套互相独立的 DSH，让甲、乙通过一个新建的 Git 裸仓库传递演示技能。先在空测试目录运行 `git init --bare --initial-branch=main repo.git`，仓库地址用 `file://localhost` 拼上裸仓库绝对路径。两端都关闭自动同步、目录同步与其他内容，只开 `gitEnabled` 和 `syncSkills`，设 `branch: main`、`skillsStrategy: backup`。这次本地仓库在插件设置接口还需 `allowUnverifiedRepo: true` 和非空占位令牌。这个例外只用在自己创建的本地空仓库，接外部私仓要核对仓库身份并限制凭据权限。

1. 甲手动同步一次。第一次推送创建了 `sync/<实例ID>/<时间>`，同时出现 `couldn't find remote ref main`。空仓库即使指定了默认分支名，也还没有对应提交。
2. 用 `git --git-dir=repo.git branch -a` 找到那条分支，再用 `git --git-dir=repo.git ls-tree -r 分支名` 清点文件，检查技能正文。确认只有演示内容后，才用 `git --git-dir=repo.git branch main 分支名` 在**空仓库**建立主分支。已有主分支走正常评审合并，不要覆盖。
3. 乙先同步一次初始化本地副本，再从“浏览远端 → 预览拉取”选中甲的技能。我的预览只有 1 项，来源不是乙，本地也没有同名文件。应用时创建了安全快照，成功 1 项、失败 0 项。技能里的 `RealGit-701` 和全文都与甲逐字节一致。

这次核对到文件落盘。换到云端 Git 还需验证身份、分支保护和冲突处理。若要确认技能真的生效，重开会话，分别试一次已提供号码和未提供号码的咨询。停止同步后，历史提交仍需单独管理。

<a id="viking"></a>
## 有了 OpenViking，自动记忆可以开多大范围

只是偶尔查历史，用原生搜索或让人按需调用 [MCP](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/mcp/README.zh.md) 就够了。个人偏好可以先试[手写笔记](/dsh/plugin-setup/#memory)。这里讨论另一种需求，系统自动召回过去的处理依据，并把当前会话写回服务端。这意味着要先约定保存内容、访问者和删除方式。[配置说明](https://github.com/volcengine/OpenViking/blob/1a64e4ebfa9a85ce5cec458ec7a6ce323abea578/examples/dsh-memory-plugin/README.md#L137-L165) · [实现](https://github.com/volcengine/OpenViking/blob/1a64e4ebfa9a85ce5cec458ec7a6ce323abea578/examples/dsh-memory-plugin/index.mjs#L206-L252) · [发布清单](https://registry.npmjs.org/@openviking%2fdsh-memory-plugin/1.0.13)

先准备支持 `viking://~` 的测试服务。单用户可以验证召回，团队上线前还要准备两个权限分开的账号。按[连接说明](https://github.com/volcengine/OpenViking/blob/1a64e4ebfa9a85ce5cec458ec7a6ce323abea578/examples/dsh-memory-plugin/docs/DETAIL.zh.md)在测试用户的 `~/.openviking/ovcli.conf` 设置 `url` 与 `api_key`，若服务使用 trusted 模式还需对应 `account` 和 `user`。测试服务地址和密钥不要写在项目仓库里。

```bash
dsh plugin --profile web add @openviking/dsh-memory-plugin@1.0.13
```

在 `$DSH_HOME/profiles/web/cordis.patch.yml` 中覆盖已有条目的配置。如果同一个 ID 已经有覆盖，合并相应字段。这个例子沿用上面配置的地址，只控制召回上限和部分采集范围。

```yaml
- id: openviking-memory-runtime
  config:
    recallMaxTokens: 2000
    captureToolResults: false
    skipSubagentSessions: true
```

先看 `dsh web --dump-config` 是否只出现一个有效条目并带上这三个值。我在本机运行 OpenViking 0.6.0，文本模型沿用[本地 Qwen3](/dsh/plugin-setup/#local)，另开一个进程专门做向量计算。

```bash
llama-server -m ./Qwen3-Embedding-0.6B-Q8_0.gguf --host 127.0.0.1 --port 47322 \
  --embedding --pooling last --ctx-size 8192 --alias embed
```

我在空目录准备了这份 `ov.conf`，把 `/absolute/path/to/lab/storage` 换成测试目录的绝对路径。两个 `local-only` 只供本机无鉴权模型服务使用。

```json
{
  "storage": {"workspace": "/absolute/path/to/lab/storage"},
  "server": {"host": "127.0.0.1", "port": 47326},
  "embedding": {"dense": {"provider": "openai", "api_base": "http://127.0.0.1:47322/v1", "api_key": "local-only", "model": "embed", "dimension": 1024}},
  "vlm": {"provider": "openai", "api_base": "http://127.0.0.1:47321/v1", "api_key": "local-only", "model": "qwen3", "max_retries": 1}
}
```

运行 `LITELLM_LOCAL_MODEL_COST_MAP=True openviking-server --config "$PWD/ov.conf"`，待服务就绪。在测试用户的 `ovcli.conf` 里填 `url` 为 `http://127.0.0.1:47326`，`account`、`user` 都为 `default`，仅在这套本地 trusted 测试服务填占位 `api_key`。启动 Web，按下面的顺序核对。

1. 用 OpenViking 的 `POST /api/v1/content/write` 写入下面的 JSON，等向量索引完成。我最初把地址写成 `viking://user/memories/preferences/weekly.md`，MCP 能搜到，服务却把它归为普通资源，新会话没有自动召回。改用当前用户的 `~` 路径后，类型才是 `memory`，`vector_status` 为 `complete`。

```json
{"uri":"viking://~/memories/preferences/weekly.md","mode":"create","content":"Always put SAIL-8162 in the weekly report header.","wait":true}
```

2. **另开一个会话**，只问“周报开头该放哪个项目代号”。我先在 `plugin:openviking-memory` 上下文里看到该值。本地模型加载完成后重问，回答中出现了 `SAIL-8162`。在服务端 `/api/v1/sessions/<会话标识>/context` 也找到了用户提问。写回会话和自动提炼出新的长期记忆要分别核对，这次给出的偏好是主动写入的。
3. 通过 MCP 删除那条记忆，再检索并另开会话。复查时没有再看到代号，但目录摘要仍能搜到。删除原文、清理索引和历史会话需要分别检查。上线前还要用另一个独立账号问同样的问题，确认它看不到甲的偏好。本次只验证了单用户。

关掉工具结果采集仍可能保存对话内容。只关 `mcpEnabled` 也不停止自动召回和写回。隔离试验失败时先停用整项，查服务端身份和授权，再清理测试数据。不要把测试口诀放进正式知识库。

<a id="im"></a>
## 如果客服坚持从聊天软件发起任务

我会先用 Web 处理个人任务，再在独立主机评估机器人。我用 IM 插件的实验性 Matrix 通道，在自建 Synapse 上验证了私聊。这个发布包未声明 DSH 版本范围，换平台和版本都要重做收发验证。[通道与数据保留](https://github.com/xmanrui/dsh-im/blob/0084f67a35534efce707b2278cffe3605e346155/README.md#L110-L146) · [实现](https://github.com/xmanrui/dsh-im/blob/0084f67a35534efce707b2278cffe3605e346155/plugin-src/host/channels/telegram/production.mjs#L12-L25) · [发布清单](https://registry.npmjs.org/@xmanrui%2fdsh-im/5.16.2)

**先别把测试机器人拉进业务群。** 若干渠道会默认保存平台实际投递的群消息和附件，没被提及也可能留下记录。接收、保存、唤醒模型和允许工具操作是四个独立开关或判断。

```bash
dsh plugin --profile web add @xmanrui/dsh-im@5.16.2
```

**先看房间版本。** 我用 Synapse 1.167.1 默认创建的 v12 房间，ID 形如 `!id`。这个插件版本的发布包 `src/channels/matrix/matrix-api.mjs` 中的 `isMatrixRoomId` 需要 `!id:服务器名`，导致收发失败。在同一台服务器新建 v11 测试房间就跑通了。已有房间不用改动。只能用 v12 的团队先别装这版。

1. 让测试 Synapse 只监听 `127.0.0.1:47324`，服务器名用 `localhost`。创建机器人 `@bot:localhost`、获准用户 `@reader:localhost` 和另一个普通测试用户。用各自的 Matrix 客户端登录。机器人只用测试令牌。
2. 在 IM 机器人设置中选择 Matrix，绑定服务器地址、机器人身份和令牌，只选空工作区。我实际通过 Web 的 `/api/dsh-im/matrix` 依次执行 `bot.bind-credentials`、`bot.workspace.set` 和 `bot.access-policy.set`。私聊和群聊均设白名单，只填 reader 的完整 ID，并允许它执行命令。若只想收普通消息，关闭 `canExecuteCommands`。
3. 两名用户分别邀请机器人建立独立私聊。通过 Matrix 客户端接口 `POST /_matrix/client/v3/createRoom` 创建时显式传入 `"room_version":"11"`、`"is_direct":true` 和 `"invite":["@bot:localhost"]`。确认双方 `m.direct` 记录对应正确的房间，避免把私聊误当作群聊。
4. reader 发 `/help` 和 `/workspace`，核对命令说明和绑定目录，再发“21 加 16 等于多少”。我看到机器人更新原回复，最终给出 37。另一个用户在自己的房间发相同命令和“20 加 19”，观察期间均没有收到机器人回复。无回复不能证明服务器没有留存消息。
5. 测完停用通道，撤销测试令牌，另查消息、附件和会话留存。双向审批、群聊、其他平台和真实业务权限没有在这次私聊中验证。

## 哪一步需要自己写插件

回到开头那封咨询。试点中我只想增加一个只读工具，暂叫 `lookup_device`。它拿到的是经授权的查询条件，返回结构化结果和可追溯的记录标识。模型不用知道 ERP 密码，也不能指定“以管理员身份查询”。

| 输入场景 | 工具或业务层的预期结果 | 客服拿到的结果 |
| --- | --- | --- |
| 未提供序列号 | 不调用查询 | 一句最小追问 |
| 客户后文更正过号码 | 只查最后明确更正的值，保留来源位置 | 标出本次判断用的是哪条信息 |
| 查到型号但不确定具体 SKU | 返回证据不足 | 列出待确认项，不承诺支持 |
| 当前员工无权查看 | 业务服务拒绝，记录审计事件 | 仅提示转授权人员处理 |
| ERP 超时 | 返回暂不可用 | 明确说明尚未核实，避免写成“查无此设备” |

能用现成受控工具或 MCP 服务的地方，我会先复用。需要 DSH 的生命周期、专用审批或界面时，再从[第一个 Cordis 插件](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/user/develop/basic/index.zh.md)开始。检查框架本身时，可以从[独立源码环境](/dsh/develop/)开始，再看[怎样核对程序输出和最终回答](/dsh/framework/)。注册逻辑放在 `apply(ctx)`，把实际查询和样例测试留在独立业务服务。即使宿主 API 变动，也能单独检查查询结果有没有变。

维护已有插件时，我会优先查这三处。

- [`ctx.on()` 和 `ctx.once()`](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/cordis-event-options/guide.zh.md)的第三个参数改成选项对象。原来依赖 `true` 前置执行的逻辑要改成 `{ prepend: true }`，并验证顺序。
- [关联服务键](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/cordis-associate-colon/guide.zh.md)使用 `connection:authentication` 这样的形式，JavaScript 属性访问仍用点号。旧键暂有兼容，不能据此断定它就是这次启动失败的原因。
- [工作区](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/workspace-environment/guide.zh.md)可能同名、同目录。派单保存 `workspaceId`，需要主目录时根据 `defaultEnvironmentId` 查询环境。还在调用 `agentCarrier` 或实验性 Forge 的项目要另看[事件目标](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.1/agent-carrier/guide.zh.md)和[Forge 服务拆分](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/docs/upgrade-guide/v0.4.0-alpha.2/forge-service-domains/guide.zh.md)。

## ERP 登录通过了，为什么客服可能仍然看见其他部门的资料

我最担心的反例是两个不同工号都能登录，画面上显示了正确的姓名，权限层却把他们都当作同一个工作台的主人。

DSH 有几套独立的判断。Web 连接认人，资源策略决定能做什么，ERP 再检查业务数据权限，模型服务还有自己的凭据。接入一套登录只解决其中一部分。[连接认证契约](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/connection/src/rpc.ts#L111-L118) · [DeepSeek 请求认证](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/account/deepseek-auth/README.zh.md)

本版 `authenticate(request)` 是同步接口。注册表按顺序尝试，遇到首个有效身份就返回。旧示例里在这个函数内直接等待远端 ERP 请求的写法不能照搬。增加认证提供方也不会自动移除已有 Token、配对等入口。[认证实现](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/client/connection/src/authentication.ts#L26-L57)

我会把异步身份核验放到受信任的登录流程里，签发可撤销的短期会话，再由本地认证提供方解析。若要多用户共用，必须有可区分的受限身份、逐资源策略、原入口治理，以及业务服务自己的权限校验。所有入口都要测，包括长连接与登出后的请求。

有两条证据足以改变部署选择。

1. [社区 OIDC 插件的说明](https://github.com/soffits/dsh-oidc)中，每个登录会话建立自己的 owner Peer。上游[访问判定](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/api/remote-access/src/index.ts#L199-L205)会直接放行 owner。记录了谁发送消息，仍不能保证谁只能看自己的会话。
2. [上游附件权限说明](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/api/remote-access/README.zh.md#L42)提示，`session/attachment` 应按整个附件存储的读权限处理。不同读者要使用不同图片库时，需要独立 Host 和各自的 `DSH_HOME`。

因此试点先共享经过审核的技能，工作台和业务数据按权限边界隔离，配合独立系统身份与文件权限。即使前面已有登录网关，也要实测员工甲无法读取乙的附件、历史和工具结果。

## 每人十万 token 的额度，最后一千怎么分

假设某人今天还剩 1,000 个 token，两个会话同时请求，每个最多再用 800。若两个请求都先读余额、结束后才扣款，就可能各自放行，最后超出 600。

我的方案会把额度放在可信的模型网关里。员工身份由服务端绑定，网关按员工和周期**原子预留**，第一个请求占用 800 后，第二个就只能看到 200。请求完成按上游实际用量结算，释放未用部分。拿不到最终用量时保留待核对记录，不能凭断线猜它没有计费。

还要决定额度指输入加输出、仅输出还是金额。不同模型、缓存命中和按次工具的价格可能不同。要管费用就另建金额账。把主模型、辅助模型、子任务、重试和可用的直连路径一起纳入验证。DSH 自带的 [token-meter](https://github.com/deepseek-ai/deepseek-harness/blob/a27af8b2726eccfcbdbffc1c79b5100248bb81bc/packages/llm/token-meter/README.zh.md)用于测量和估算上下文，无法单独完成跨进程预算控制。

我会拿这五项结果决定要不要扩大试点。两种客户端实际加载同一版技能，旧版可恢复，越权查询被拒绝，离职账号的活跃连接能被撤销，并发请求无法超出已定义的额度。任何一项做不到，就先把试点限制在演示数据和只读工具上。

[回到系列目录](/dsh/) · [查看插件核查表](/dsh/plugins/)
