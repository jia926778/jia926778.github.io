---
title: DSH（DeepSeek Harness）架构认知与插件选型备忘
date: 2026-12-29 10:20:00
tags: [DSH, DeepSeek Harness, Agent, 插件, Cordis, AI 编程工具]
categories: Agent
toc: true
---

# DSH（DeepSeek Harness）架构认知与插件选型备忘

> 本文整理自多轮关于 DSH 的讨论，并以官方仓库、npm 注册表与官方文档站回源核对。DSH 当前处于 developer preview 阶段，版本与接口迭代很快，文中出现的版本号、命令与能力清单均以官方当前页面为准；第三方社区插件的包名、最新版本、兼容范围与仓库地址于 2026-12-29 从 npm 注册表回读，注册表未收录的标注为 GitHub 源码安装或待核实，不构成安装推荐。

## 一、DSH 是什么

DeepSeek Harness（命令名 `dsh`，下称 DSH）是 DeepSeek AI 开源的 Agent 运行时（agent harness）。它的核心设计是"一切皆插件"（everything-is-a-plugin），底层基于 Cordis 框架构建，官方设计论述见论文《A Programming Paradigm for Spatiotemporal Composability》。

需要先建立的认知：

- **定位是 Agent 运行时底座**：它负责会话、工具调用、插件装配、工作区与权限策略，而不是某一个固定的聊天界面或单点工具。
- **当前仍是预览阶段**：官方明确标注为 developer preview，快速迭代，**会存在兼容性破坏性变更**。把它作为长期项目底座时，要把"升级可能带动插件适配"纳入预期。
- **开源许可**：仓库采用 MIT License；第三方依赖及其许可证以官方第三方声明为准。

官方资料入口：

- 源码仓库：`deepseek-ai/deepseek-harness`
- 文档站：`deepseek-harness.github.io/deepseek-harness`
- 社区反馈：GitHub Discussions；插件仓库可打 `dsh-plugin` 话题便于检索

## 二、最小运行方式

### 2.1 从 npm 运行

装好 Node.js 后，可直接用 npx 拉起 Web 界面：

```bash
npx @deepseek-ai/dsh web
```

- Web UI 默认监听 `http://127.0.0.1:3080`，本地启动会自动打开浏览器；
- 通过 SSH 启动时只打印主机地址（本地转发地址由 SSH 客户端或编辑器持有）；
- 加 `--no-open` 可只启动服务、不自动打开浏览器。

### 2.2 从源码运行

从仓库检出后：

```bash
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

开发模式可用 `pnpm run dev:web`，在源码改动时一并构建、服务与重建客户端产物。

### 2.3 运行时版本与 Node 要求

DSH 的 npm 包为 `@deepseek-ai/dsh`。宿主与 Node 的兼容范围以包内 `engines` 声明为准；截至 2026-12-29，注册表中宿主处于 0.4.0-rc.1 这一预览线，Node 要求为 `^24.22.3 || >=26.13.1`。由于预览阶段标签可能一天内多次推进，**不要把"最新版"写死**，升级前用注册表回读当前标签与版本号，再对照 `engines` 要求检查本机 Node。

## 三、Profile 与插件分层模型

理解 DSH 的结构，关键是区分"启动器、Profile、插件组合包"三层。

### 3.1 启动器与 Profile

`dsh` 是唯一受支持的 Node 应用启动器。一个 Profile 由多个插件组合包的 patch 层按顺序叠加，再在其上应用用户自己的覆盖配置。SDK 与 ACP（Agent Client Protocol）在 DSH 体系里同样是 Profile，而不是独立的公开可执行命令。

常用入口：

- `dsh <名称>` 或 `dsh --profile <名称>`：启动位于 `$DSH_HOME/profiles/<名称>` 的 Profile；
- `dsh --profile <名称> --from-default-profile <模板>`：用随附模板的全新副本新建或重置一个 Profile；
- `dsh plugin --profile <名称> <pnpm 参数>`：把参数转发给该 Profile 目录里的 pnpm，完成插件的增删改查。

`desktop` 名称预留给 Electron 桌面端持有的 Profile，CLI 会拒绝针对它的启动、配置导出与插件管理。

### 3.2 Profile 目录里有什么

一个 Profile 目录通常包含：

- `package.json`：记录树外插件依赖，以及 Profile 清单（manifest `dsh.profile`）与其有序的组合包（bundles）列表；
- `cordis.patch.yml`：用户自己的 patch 覆盖层。

不启动服务即可检查组合后的配置树：`--dump-config`、`--dump-default-config`、`--dump-config-schema` 分别用于查看配置值、默认配置与配置 schema。

### 3.3 插件与 Skill 的边界

- **插件（Plugin）**：运行时扩展，可注册工具、服务、界面面板、事件监听与配置项，直接作用于 Harness 的运行循环。
- **Skill**：可被 Agent 调用的业务能力包，通常由某个插件注册提供；它更偏"可复用的任务方法与知识"，而不是运行时本身。

选型时不要把"装了一个 Skill 包"和"改了 Harness 运行时"混为一谈。

## 四、模型接入

### 4.1 内置与第三方提供商

在 Web 界面"设置 → 模型"中，除原生 DeepSeek 外，DSH 自带若干第三方提供商（如 Anthropic、OpenAI、Kimi/Moonshot、智谱 GLM 等），填入对应 API 密钥即可保存使用。模型变更会在下一次请求时生效，不需要重启服务。

### 4.2 自定义模型 API

对于中转站、公司网关、自建服务器，或已安装目录中不存在的提供商，可切换到"自定义模型 API"，填写：

- Provider ID：小写字母开头，在请求与已保存会话中永久标识该提供商，改名需新建后删除旧条目；
- 基础 URL（Base URL）；
- API 协议；
- 凭据（API Key 或环境变量引用）；
- 至少一个模型。

官方支持的 API 协议有四种：OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Gemini API。**一个提供商只使用一种协议**；同一网关同时提供两种协议时，需要分别建两个提供商。

### 4.3 凭据与配置文件

- 密钥保存在 `$DSH_HOME/.credentials.yaml`，设置页只保留脱敏后的凭据引用；密钥本身只写、不可回显或局部编辑。
- 模型与协议相关的覆盖配置写在 `$DSH_HOME/profiles/<Profile>/cordis.patch.yml`，Web Profile 对应路径为 `$DSH_HOME/profiles/web/cordis.patch.yml`，也可在设置页顶部直接打开该文件编辑。
- "获取可用模型"是探测网关公开列表的便利手段，并非保证；探测失败或列表为空时，手动填写模型 ID 即可，效果等价。

### 4.4 套餐能否接入的判断标准

判断一个模型套餐能不能接进 DSH，看两点：

1. 是否提供**独立的 API Key**；
2. 是否提供**标准协议的 Base URL 端点**（OpenAI 兼容、Anthropic Messages、Responses 或 Gemini API 之一）。

只有 C 端网页或 APP 订阅、不含 API 额度的套餐，无法作为 API 提供商接入；API 调用多为按量计费，具体额度与价格以各平台当前页面为准。

### 4.5 免费模型与聚合接入的路线与风险

讨论中出现过几类"接入免费或共享模型"的做法，按稳妥程度排列：

- **本地桥接型**：在本机桥接已登录的编程助手后端，由 DSH 调用本机服务。相对最稳，不伪装客户端身份。
- **协议伪造型**：模拟特定客户端的指纹或 TLS 行为。风险较高，上游一旦调整接口即可能失效，且可能违反服务条款。
- **远程同步型**：通过第三方后端共享密钥中转。需要额外评估后端可信度与密钥泄露面。

需要注意：免费额度通常存在 IP 限流，可用性、模型范围与条款都可能被上游单方调整；这类接入不属于稳定生产方案，更适合个人试用与验证。

## 五、插件生态与选型原则

### 5.1 生态分层

按来源可分为：官方基础运行时包、官方连接器、社区公共插件、项目内私有插件。社区条目数量很大且更新快，静态清单或旧手册里的安装命令、版本号很容易过时，判断兼容性要回到插件当前的发布说明与包声明。

### 5.2 兼容性校验机制

DSH 在安装与启动时，会按插件声明的 `engines.dsh` 范围（未声明时按 DSH peer 范围）与当前运行时版本核对：

- 声明范围不包含当前宿主版本时，安装会被直接拒绝，而不仅是警告；
- 确需使用旧插件时，可由用户显式确认做精确版本豁免；这种豁免是精确绑定，宿主或插件一旦升级就可能失效，需要自担崩溃风险。

### 5.3 选型原则

把 DSH 当作项目底座时，插件选型建议遵循以下顺序：

1. **警惕"接管式"插件**：优先选择明确声明不接管 Harness 的规划与执行循环、不新增独立运行时、宿主升级无需维护代码分叉的插件。凡是试图替代原生规划、执行或会话管理的插件，都会显著抬高底座的脆弱性。
2. **从最小集合起步**：先装一个编排类插件 + 一个上下文治理类插件，跑通核心任务流后，再按实际缺口引入浏览器、看板、权限等能力。一次性堆叠大量插件会放大兼容性排查成本。
3. **先核兼容再安装**：安装前在插件 npm 页面或仓库 `package.json` 中确认 `engines.dsh` 是否覆盖当前宿主版本；只声明了更早候选版的插件，在当前版本上属于"未声明兼容"，生产环境需自行验证。
4. **同类只选一个**：不同看板、侧边栏类插件可能存在界面入口冲突，先选定一个再评估替代。
5. **按实际痛点选，不按榜单装**：先判断当前最痛的是哪一类——记不住上下文、界面管不过来、缺某项能力、还是成本看不见；只为对应缺口引入插件。一次只加一个变量，实际用满一周再回答"有没有它是否明显更慢、是否引入新的不确定性"，留下或卸载后再评估下一个，避免一次堆叠后无法判断是哪个插件在起作用、出问题也无法定位。

### 5.4 能力类别地图（按需求选，不按榜单装）

讨论中涉及的能力方向，可归为几类：

- **编排与多执行者**：规划与执行分离、强模型调度 + 轻量模型执行、子代理协作与隔离工作区；
- **上下文治理**：长会话的摘要折叠、检查点落盘、压缩后回注；
- **浏览器动作**：让 Agent 可操作网页的工具桥接，支持增量观察以控制上下文体积；
- **任务看板**：任务认领、评审与真实会话联动；
- **权限与自动模式**：在维持安全边界的前提下减少手动确认；
- **技能管理**：在界面内创建、安装、更新与检索技能包；
- **远程与多主机**：跨设备任务派发与状态同步（详见运维与落地篇）。

### 5.5 社区插件清单（2026-12-29 npm 回源）

下表按能力类别整理讨论中出现过的第三方插件，包名、latest 版本、`engines.dsh` 范围与仓库均来自当日 npm 注册表回读；"未声明"表示包内未填写 `engines.dsh`，兼容走 DSH peer 范围，需启动实测。仓库为 `owner/repo` 简写，安装前请以注册表与仓库当前发布说明为准。

**编排与多执行者**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| dsh-orch-mode | 0.2.5 | >=0.3.0-rc.1 <0.5.0-0 | JfanLiu/dsh-orch-mode |
| dsh-agy-native | 0.2.0 | 未声明 | weijiafu14/dsh-agy-native |
| dsh-fleet | 0.1.0 | 未声明 | scriptsnet/dsh-fleet |
| dsh-agent-teams | 0.23.1 | >=0.2.2-rc.2 | inorilzy/dsh-agent-teams |
| @nanmicoder/dsh-agent-teams | 0.1.34 | >=0.1.2-alpha.2 | NanmiCoder/dsh-agent-teams |
| @vergilgao/dsh-auto-review-enhanced | 0.1.0 | >=0.3.0-rc.1<0.5.0 \|\| >=0.4.0-0<0.5.0 | VergilGao/dsh-auto-review-enhanced |

**上下文与记忆**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| @thestreamcode/dsh-memory | 2.0.0 | ^0.4.0-rc.1 | TheStreamCode/dsh-memory |
| @openviking/dsh-memory-plugin | 1.0.13 | 未声明 | volcengine/OpenViking |
| billion-context | 0.1.219 | 未声明 | ranxianglei/billion-context |

**浏览器动作、看板、预设与权限**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| @tea-agent/dsh-browser | 0.7.1 | ^0.2.2-rc.5 \|\| ^0.3.0-rc.1 \|\| ^0.4.0-alpha.1 | 注册表未填仓库 |
| dsh-taskboard | 0.11.0 | >=0.2.2-rc.3 | cloader/dsh-taskboard |
| @suhan-dsh/taskboard | 0.1.2 | 未声明 | ElonYsuhan/suhan-dsh-forge |
| dsh-agent-preset-codex | 0.4.0 | >=0.3.0-rc.5<0.4.0-0 \|\| >=0.4.0-rc.1<0.5.0-0 | jclikegoodtea/dsh-agent-preset-codex |
| dsh-agent-preset-claude | 0.4.0 | 同上 | jclikegoodtea/dsh-agent-preset-claude |
| dsh-auto-mode | 0.1.1 | 未声明 | Nuo-cl/dsh-auto-mode |
| @supaaa/dsh-persistent-mode | 0.6.0 | >=0.3.0-rc.2 <0.5.0-0 | 注册表未填仓库 |

**远程、多主机与终端**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| dsh-remote-agent | 0.9.12 | 未声明 | zbzbhs/dsh-remote-agent |
| @winlin926/dsh-carry | 1.4.0 | 含 0.4.0-rc.1 | winlin926/dsh-carry |
| dsh-onenat | 0.3.3 | 未声明 | toddpan/dsh-onenat |
| dsh-workspace-mesh | 0.5.0 | >=0.3.0-rc.1 <0.4.0（不含 0.4.0-rc.1） | ChenXu233/dsh-workspace-mesh |
| dsh-tui | 0.2.19 | 未声明 | MashedPotato817/dsh-tui |

**技能管理与团队平台**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| dsh-skill-studio | 0.3.1 | 未声明 | zhengjy01/dsh-skill-studio |
| dsh-skills-hub | 0.3.2 | 未声明 | jasonguide/dsh-skills-hub |
| dsh-workbench | 0.16.1 | 未声明 | lee259/dsh-workbench |
| dsh-company-collab | 1.4.2 | 未声明 | MZHuangJie/dsh-company-collab |
| dsh-sync | 0.1.3 | 未声明 | ZhenHuangLab/dsh-sync |

**工具桥接与子代理**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| dsh-subagent-plus | 0.2.0 | >=0.2.0-rc.1 <0.4.0 | GeerMrc/dsh-subagent-plus |
| dsh-connect-workbuddy | 5.43.10 | >=0.1.7-rc.1 <0.5.0-0 | dingminhua/dsh-connect-workbuddy |
| dsh-codebuddy-models | 0.2.1 | 未声明 | evlon/dsh-codebuddy-models |
| dsh-plugin-codex-coding | 0.2.2 | >=0.2.2-rc.5 <0.3.0（旧线） | ygzhang-lab/dsh-plugin-codex-coding |

**模型、视觉与提示词**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| @liustack/modlens | 3.28.1 | 未声明 | liustack/modlens |
| dsh-prompt-enhance | 0.4.0 | >=0.1.1-rc.2 <0.5.0-0 | rongxingda/dsh-prompt-enhance |
| dsh-prompt-enhancer | 1.2.2 | 未声明 | MCJF28/dsh-prompt-enhancer |
| @ebony-vinyl/dsh-our-free-model | 3.2.8 | 未声明 | Ebony-Vinyl/dsh-our-free-model |
| dsh-get-it-for-free | 3.8.2 | ^0.3.0-rc.1 | hulibuld/dsh-get-it-for-free |

**界面套件与工具箱（本机已装）**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| @linxin666/dsh-web-all | 0.4.41 | 未声明 | zhu1090093659/dsh-web |
| dsh-better-sidebar | 0.37.0 | >=0.4.0-rc.1 <0.5.0 | omdsh-dev/DSH-better-sidebar |
| @changfenhuang/dsh-genui | 0.22.0 | >=0.4.0-alpha.1 <0.4.1-0 | omdsh-dev/dsh-genui |
| dshmarket | 1.89.1 | >=0.1.0-rc.7 | dsh-market/dsh-market |
| deep-toolbox | 0.1.4 | 未声明 | JoblessJoe/deep-toolbox |
| @amaster.ai/dsh-langfuse | 0.1.55 | 未声明 | TGYD-helige/dsh-plugins |
| dsh-auto-review | 0.17.4 | >=0.3.0-rc.4<0.5.0-0 \|\| >=0.4.0-alpha.1<0.5.0-0 | PerryLink/dsh-auto-review |
| dsh-volcengine-provider | 0.2.34 | >=0.2.1-rc.4 | KouzakiUmi/dsh-volcengine-provider |
| dsh-opencode-native | 0.4.2 | >=0.3.0-rc.5 <0.5.0-0 | wait-more/dsh-opencode-native |

**文件、工作区与表格**

| 包名 | latest | engines.dsh | 仓库 |
| --- | --- | --- | --- |
| @achasoft/dsh-add-assets | 0.3.0 | 未声明 | navid-kianfar/dsh-add-assets |
| @tom2012/dsh-file-tree | 0.1.1 | >=0.2.1-rc.2 | zbc0315/dsh-file-tree |
| @yuchengpersonal/dsh-workspace-folders | 0.3.2 | ^0.3.0-rc.3 | yuchengpersonal/dsh-workspace-folders |
| @best-sandbox/dsh | 0.11.3 | 列到 0.3.0-rc.4 | bestlyg/best.git |
| dsh-at-file | 0.6.3 | 未声明 | 注册表未填仓库 |
| @iggylove/dsh-sheets | 1.0.0 | >=0.2.2-0 <0.3.0-0（旧线） | iggypcnfsky/dsh-sheets |

**停滞或旧线，不建议在当前宿主使用**

| 包名 | latest | engines.dsh | 判断 |
| --- | --- | --- | --- |
| dsh-lark-channel | 0.0.7 | 未声明 | 停在早期，omdsh-dev/dsh-lark |
| deepseek-idesign | 1.0.0-beta.30 | >=0.2.2-rc.3 <0.2.3-0 | beta 旧线 |
| @tt-a1i/archify-dsh | 1.2.0 | 未声明 | 面向 0.2.2-rc.5，tt-a1i/archify |

**注册表未收录（讨论转述，需 GitHub 核实）**：dsh-infinite-context、dsh-context-checkpoint、dsh-enhance-suite、@iflytek/skillhub、dsh-agent-sync、dsh-skill-studio-plus、dsh-wb、dsh-enterprise-expert-workspace、dsh-tablekeeper、dsh-md-table-export、dsh-plugin-ops-lite、dsh-file-to-chat。这些条目在 npm 未查到，可能以 GitHub 源码安装、改名或已下架处理，安装前务必回仓库核对当前兼容声明。

### 5.6 版本断层现象

宿主快速迭代时，为旧版本线编写的插件在新版本线上可能无法加载，一个构建通常只服务一条宿主线。因此会出现这样的断层：部分插件已跟进新宿主，部分仍锁在旧线，个别插件事实上停止维护。选型时若某能力在当前宿主上找不到兼容版本，建议观望官方或作者的适配声明，而不是强行豁免旧版本。

## 六、风险插件的定性边界

有一类社区插件以"绕过模型内容安全限制"为目的（俗称破甲/越狱类），通常通过宿主补丁注入与提示词注入实现。这类项目需要明确以下风险：

- **非官方、无背书**：不在官方维护范围内，代码与供应链都需自行审查；历史上曾出现过同名仿冒包，不能仅凭包名判断真伪；
- **条款与账号风险**：绕过内容限制可能违反模型或平台服务条款，存在账号受限风险；
- **稳定性风险**：补丁直接改宿主文件，宿主升级后可能失效，甚至导致启动崩溃。

本文的立场是：**这类插件不进入生产环境，也不作为可复用方法沉淀**；这里仅作风险识别与边界记录，不提供安装与配置细节。此外，非官方渠道分发的远程客户端或安装包存在窃取 API Key 的风险，获取客户端应回到官方仓库发布页或社区话题渠道核对。

## 七、复核纪律

DSH 预览阶段迭代快，历史讨论中记录的版本号、插件清单、配置字段容易过时。落地时建议遵循：

- 版本与命令以 npm 注册表回读结果与官方文档站为准，旧笔记中的版本号仅作历史参考；
- 第三方插件先核 `engines.dsh` 兼容范围，再看发布说明与最近更新时间；
- 大版本升级前先备份本地存储与配置，在隔离 Profile 中验证插件兼容后再切回日常工作区；
- 任何"免费聚合"类接入都先评估条款、限流与密钥泄露面，不作为生产依赖。

## 参考口径

- 官方仓库与文档站见本文第一节；命令、Profile 模型、模型协议与兼容字段以官方当前文档为准。
- 本文未点名的第三方插件名称、版本与仓库，均来自历史讨论转述，未逐一回源核实，不构成安装推荐。
