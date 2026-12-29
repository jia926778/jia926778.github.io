'use strict';

// 已发布链接继续可用，旧文章和别名不进入搜索、订阅或标签计数。
const previousTags = {
  'AI编程': 'AI-编程工具 BDD Codex OpenCode 代码审查 多工具协作 多工具协同 编码工具',
  'Agent': 'Agent服务 LangChain ReAct 产品观察 企业架构 决策方法 多角色 工作台 工作流 工具调用 工程边界 框架选型 答案治理 编排 认知 趋势 选型',
  'CLI': 'argparse',
  'Claude-Code': 'Claude Everything-Claude-Code',
  'DSH': 'Cordis DeepSeek-Harness 团队协作 多设备 技能平台 插件',
  'Git': 'gitignore 协作纪律 提交证据',
  'Hexo': '博客搭建',
  'MCP': 'FastMCP 浏览器自动化',
  'RAG': 'Agentic-RAG GraphRAG RAGFlow 分块 嵌入模型 数据栈 检索 知识图谱 语义层',
  'VS-Code': 'VSCode 快捷键',
  '上下文工程': 'Token优化 代码图谱 代码地图 前缀缓存 大仓 记忆 长期记忆',
  '可观测性': '云原生监控 可观测 审计',
  '合规': '分发 变现 爬虫合规 版权',
  '后端': 'API调试 Webhook 幂等 桌面交付 缓存 超时 连接池 重试',
  '多模态': 'AI视频 MiniMind-O 内容生产 工具链',
  '大模型': 'LLM Transformer 大模型框架 显卡 显存 本地部署 注意力机制 硬件选型',
  '安全': 'WAF 供应链 弱口令 授权 渗透测试 版本自查 防守',
  '微调': 'LoRA',
  '数据分析': 'Data-Wrangler 大数据处理',
  '数据库': 'PostgreSQL扩展',
  '文档解析': 'MarkItDown MinerU OCR 文档识别',
  '环境管理': 'UV conda',
  '知识管理': 'AI学习 做中学 分层 回源 复核纪律 思维模型 治理 知识库 自学 自测 证据',
  '评测': 'RAG-系统评估 工程指标 证据治理 评估 金标 验收',
  '部署': 'DIY ESP32 NAT 内网 容器编排 嵌入式 工程工具 桥接 端口转发 运维 运维排查',
  '面试': '技术岗 求职 简历 自我介绍 表达 面试题'
};

hexo.extend.generator.register('legacy-links', function(locals) {
  const routes = {
    '2026/12/29/DSH架构认知与插件选型备忘': 'dsh',
    '2026/12/29/DSH升级运维与团队技能平台落地备忘': 'dsh/upgrade',
    'tags/AI': 'categories/AI',
    'tags/Python': 'categories/Python',
    'tags/Java': 'categories/Java',
    'categories/工具与基础': 'categories/工程实践',
    'categories/工具与基础/page/2': 'categories/工程实践/page/2'
  };
  const live = new Set(locals.tags.map(tag => tag.slug));
  for (const [slug, names] of Object.entries(previousTags)) {
    for (const name of names.split(' ')) {
      if (!live.has(name)) routes['tags/' + name] = live.has(slug) ? 'tags/' + slug : 'tags';
    }
  }
  return Object.entries(routes).map(([path, dest]) => {
    const url = this.config.root + dest + '/';
    return {
      path: path + '/index.html',
      data: '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>文章已归并</title>' +
        '<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=' + url +
        '"><a href="' + url + '">前往新地址</a></html>'
    };
  });
});
