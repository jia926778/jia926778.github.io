'use strict';

const { createHash } = require('node:crypto');
const { bucket, previewBucket } = require('../themes/next/source/js/third-party/search/local-search');

// 每个分片独立保存文章编号表，无需预先下载全站目录。正文只存一份，以内容摘要命名。
module.exports = function buildIndex(posts) {
  const routes = [];
  const shards = Array.from({ length: 256 }, () => ({ docs: [], postings: Object.create(null) }));
  const previews = Array.from({ length: 1024 }, () => ({ docs: {}, hits: Object.create(null) }));
  for (const post of posts) {
    const data = JSON.stringify(post);
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 20);
    routes.push({ path: 'search/doc/' + hash + '.json', data });
    const seen = new Set();
    const titleText = post.title.toLowerCase();
    const bodyKeys = new Set();
    function collect(value, title = false, id) {
      const text = value.toLowerCase();
      for (let i = 0; i < text.length; i++) {
        for (let size = 1; size <= 3 && i + size <= text.length; size++) {
          const key = text.slice(i, i + size);
          if (/\s/.test(key)) continue;
          if (id && !bodyKeys.has(key)) {
            bodyKeys.add(key);
            // 每个片段只带一条短原文。过长的行由正文检索处理，避免重复存储整段长文。
            const { docs, hits } = previews[previewBucket(key)];
            const prior = hits[key];
            if (value.length <= 240 && (!prior || (titleText.includes(key) &&
                !docs[prior[0]].title.toLowerCase().includes(key)))) {
              docs[hash] = { title: post.title, url: post.url };
              hits[key] = [hash, id, value];
            }
          }
          if (seen.has(key)) continue;
          seen.add(key);
          const { docs, postings } = shards[bucket(key)];
          if (docs.at(-1) !== hash) docs.push(hash);
          (postings[key] ||= []).push(title ? -docs.length : docs.length);
        }
      }
    }
    collect(post.title, true);
    collect([...post.tags, ...post.categories].join(' · '));
    for (const [id, text] of post.passages) collect(text, false, id);
  }
  const version = createHash('sha256').update(routes.map(r => r.path).join('')).digest('hex').slice(0, 16);
  shards.forEach((shard, i) => routes.push({ path: 'search/' + i + '.json', data: JSON.stringify({ version, ...shard }) }));
  previews.forEach((preview, i) => routes.push({ path: 'search/first/' + i + '.json', data: JSON.stringify(preview) }));
  return routes;
};
