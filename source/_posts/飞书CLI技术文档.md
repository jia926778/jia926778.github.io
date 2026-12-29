---
title: 飞书CLI技术文档
date: 2026-05-17 20:20:00
tags: [CLI, Agent]
categories: AI
description: 从安装、授权到命令查询，区分飞书 CLI 中用户与应用的操作范围。
toc: true
---

# 飞书CLI技术文档


## 简介

我会先在命令行查一次今天的日程，再决定要不要把这步交给 Agent。这个例子可以分清三个问题：程序有没有装好、当前是谁的身份、这个身份究竟能看哪些数据。

下文命令对照 [larksuite/cli 官方仓库](https://github.com/larksuite/cli) 的个人使用流程整理。未连接组织账号实测。企业集中管理密钥与代用户授权时，先看仓库的企业集成指引。

## 快速安装

```bash
npx @larksuite/cli@latest install
lark-cli --help
```

首次试用可以跟随官方安装器。团队部署时记下实际版本，固定同一版本再核对命令。CLI 与 Agent 技能分别安装，技能只提供使用说明，不能代替用户授权。

## 基础配置

```bash
lark-cli config init
lark-cli auth login
lark-cli auth status
lark-cli calendar +agenda --as user
```

按引导选择应用与登录域，只授予当前任务需要的权限。个人日程用用户身份。机器人加入测试群后可以按机器人权限操作，不能据此推断它能读到个人日程。不要把授权码、应用密钥或签名密钥写入项目文件。

## 核心命令速查

同一个日历用例有三种入口。第一条面向常见任务，第二条列出 API 资源，第三条用于对照底层路径。三者的返回对象不同。

```bash
lark-cli calendar +agenda
lark-cli calendar calendars list
lark-cli api GET /open-apis/calendar/v4/calendars
lark-cli schema calendar.events.instance_view
```

### 消息与群组

先检查接收者和身份。下面只预览请求，`oc_xxx` 是占位符。预览通过也不能作为消息送达的凭据。

```bash
lark-cli im +messages-send --as bot --chat-id oc_xxx --text "演示提醒" --dry-run
```

### 文档、表格与团队资源

我用下表定位[官方技能目录](https://github.com/larksuite/cli/tree/main/skills)，再用 `lark-cli schema` 查本机提供的操作与参数。技能名与 CLI 的子命令可能不同，不能直接拼接。

| 任务 | 先看哪个 Skill | 容易拿错的参数或结果 |
| --- | --- | --- |
| 云文档 | `lark-doc` | 创建、读取和更新时区分文档链接、对象标识与正文格式 |
| 电子表格 | `lark-sheets` | 区分工作簿、工作表和写入范围，先读目标单元格 |
| 多维表格 | `lark-base` | 记录、字段与视图各有标识，更新前先读列定义 |
| 日历与会议 | `lark-calendar`、`lark-meeting` | 事件时间范围、时区和会议材料访问权限 |
| 任务管理 | `lark-task` | 确认负责人、任务列表及完成状态 |
| 云空间 | `lark-drive` | 上传位置、文件标识、共享权限范围 |
| 通讯录 | `lark-contact` | 同名用户需二次确认，限制导出字段 |

## 进阶使用技巧

### 脚本集成、批量操作和定时任务

脚本调用前先查看一次响应结构，不要假定所有子命令都返回数组。批量导出时分别记录对象 ID、页游标、写入路径和失败原因。断点恢复只重跑未完成项。定时任务要确认运行账号、凭据可用期、工作目录和时区，先在测试空间手动跑一次。

## AI Agent 集成

官方技能安装命令会修改全局技能目录。需要接入时，先检查目标工具和已有同名技能，再决定安装范围。

```bash
npx skills add larksuite/cli -y -g
```

我会先要求 Agent 只读列出今天的日程和信息来源。接着让它起草提醒，显示目标群、消息文本和发送身份，等我确认。发送前不要把多次重试直接套在写入命令外层，先核对上一次是否已经成功。

## 故障排除

- 找不到命令时，用 `lark-cli --help` 核对实际安装，再对照当前版本的命令树。
- 授权成功却读不到数据时，核对当前租户、用户或机器人身份、授权范围和对象共享权限。
- 预览与执行结果不一致时，先查请求目标、返回码和业务回执。分享排障记录前去掉个人标识和凭据。

## 相关资源

- [GitHub 开源仓库](https://github.com/larksuite/cli)

- [官方网站](https://www.feishu.cn/feishu-cli)

- [官方文档](https://open.feishu.cn/document/mcp_open_tools/feishu-cli-let-ai-actually-do-your-work-in-feishu)

- [NPM 包](https://www.npmjs.com/package/@larksuite/cli)
