'use strict';

const buildIndex = require('../lib/search-index');
const { parseDocument, DomUtils } = require('htmlparser2');

// 用同一组正文元素生成锚点与索引，避免把高亮代码的行号当成搜索结果。
function blocks(html) {
  const doc = parseDocument(html, { withStartIndices: true });
  return DomUtils.findAll(node => {
    if (/^(h[1-6]|p|li|dt|dd|th|figcaption)$/.test(node.name)) return true;
    if (node.name === 'td') return !['gutter', 'code'].includes(node.attribs.class);
    return node.attribs.class === 'line' &&
      node.parent?.parent?.attribs?.class === 'code';
  }, doc.children);
}

hexo.extend.filter.register('after_post_render', post => {
  if (post.layout !== 'post') return post;
  let start = 0;
  const parts = [];
  blocks(post.content).forEach((node, i) => {
    if (node.attribs.id) return;
    const pos = node.startIndex + 1 + node.name.length;
    parts.push(post.content.slice(start, pos), ' id="hit-' + i + '"');
    start = pos;
  });
  post.content = parts.join('') + post.content.slice(start);
  return post;
}, 100);

hexo.extend.generator.register('passages', function(locals) {
  const posts = locals.posts.sort('-date').map(post => {
    const passages = [];
    for (const node of blocks(post.content)) {
      if (!node.attribs.id) continue;
      const text = node.children
        .filter(child => !['p', 'ul', 'ol', 'figure', 'table'].includes(child.name))
        .map(child => DomUtils.textContent(child)).join('').trim();
      if (text) passages.push([node.attribs.id, text]);
    }
    return {
      title: post.title,
      url: encodeURI(this.config.root + post.path.replace(/^\/+/, '')),
      tags: post.tags.map(tag => tag.name).sort(),
      categories: post.categories.map(category => category.name),
      passages
    };
  });
  posts.sort((a, b) => a.url.localeCompare(b.url, 'en'));
  // 已发布的旧页面仍使用完整索引，新页面只请求命中分片。
  return [{ path: this.config.search.path, data: JSON.stringify(posts) }, ...buildIndex(posts)];
});
