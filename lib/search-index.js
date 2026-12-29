'use strict';

const { createHash } = require('node:crypto');
const { bucket } = require('../themes/next/source/js/third-party/search/local-search');

// 每个分片独立保存文章编号表，无需预先下载全站目录。正文只存一份，以内容摘要命名。
module.exports = function buildIndex(posts) {
  const routes = [];
  const shards = Array.from({ length: 256 }, () => ({ docs: [], postings: Object.create(null) }));
  for (const post of posts) {
    const data = JSON.stringify(post);
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 20);
    routes.push({ path: 'search/doc/' + hash + '.json', data });
    const seen = new Set();
    function collect(value, title = false) {
      const text = value.toLowerCase();
      for (let i = 0; i < text.length; i++) {
        for (let size = 1; size <= 3 && i + size <= text.length; size++) {
          const key = text.slice(i, i + size);
          if (/\s/.test(key) || seen.has(key)) continue;
          seen.add(key);
          const { docs, postings } = shards[bucket(key)];
          if (docs.at(-1) !== hash) docs.push(hash);
          (postings[key] ||= []).push(title ? -docs.length : docs.length);
        }
      }
    }
    collect(post.title, true);
    collect([...post.tags, ...post.categories].join(' · '));
    for (const [, text] of post.passages) collect(text);
  }
  const version = createHash('sha256').update(routes.map(r => r.path).join('')).digest('hex').slice(0, 16);
  shards.forEach((shard, i) => routes.push({ path: 'search/' + i + '.json', data: JSON.stringify({ version, ...shard }) }));
  return routes;
};
