'use strict';

// npm run build 后执行 node --test test/search.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const posts = require('../public/search.json');
const buildIndex = require('../lib/search-index');
const { candidates, match } = require('../themes/next/source/js/third-party/search/local-search');

const read = path => JSON.parse(fs.readFileSync('public/search/' + path + '.json', 'utf8'));

test('分片检索和完整索引返回同一组文章及前三个段落，覆盖中文、标点、代码、多词和短词', async () => {
  for (const query of ['SAIL-8162', '八组搭配', 'DSH', 'AI', 'a', '的', 'C++', '--help', 'syncPlugins":',
    '工作流 RAG', 'agent python', '😀', '[', '0.4.0-rc.1', '不会出现在正文中的长关键词202612']) {
    const words = query.toLowerCase().split(' ');
    const expected = {};
    for (const post of posts) {
      const score = text => words.filter(w => text.toLowerCase().includes(w)).length;
      const hits = post.passages.filter(([, text]) => score(text))
        .sort((a, b) => score(b[1]) - score(a[1]));
      if (hits.length || score(post.title) || score([...post.tags, ...post.categories].join(' · '))) {
        expected[post.url] = hits.slice(0, 3).map(hit => hit[0]);
      }
    }
    const actual = {};
    for (const id of await candidates(words, read)) {
      const hit = match(read('doc/' + id), words, 3);
      if (hit) actual[hit.post.url] = hit.matches.map(m => m.id);
    }
    assert.deepEqual(actual, expected, query);
  }
});

test('每篇正文分片与原文一致，每个锚点都能在生成的文章中找到', () => {
  const files = fs.readdirSync('public/search/doc');
  const index = new Map(files.map(name => {
    const post = read('doc/' + name.slice(0, -5));
    return [post.url, post];
  }));
  for (const post of posts) {
    assert.deepEqual(index.get(post.url), post);
    const html = fs.readFileSync('public' + decodeURIComponent(post.url) + 'index.html', 'utf8');
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const [id] of post.passages) assert.ok(ids.has(id), post.url + '#' + id);
  }
});

test('分片碰撞、片段顺序错误不会产生假命中，标签和标题可独立命中', async () => {
  const doc = { title: '独立标题', tags: ['仅标签'], categories: ['分类'], url: '/x/',
    passages: [['hit-1', 'abc'], ['hit-2', 'bcd']] };
  const routes = new Map(buildIndex([doc]).map(r => [r.path, JSON.parse(r.data)]));
  for (const word of ['abcd', '独立标题', '仅标签', '分类']) {
    const ids = await candidates([word], n => routes.get('search/' + n + '.json'));
    assert.equal(ids.length, 1);
    const result = match(routes.get('search/doc/' + ids[0] + '.json'), [word], 3);
    assert.equal(Boolean(result), word !== 'abcd');
  }
});

test('新旧部署的分片混用时提示重试，避免误报无结果', async () => {
  await assert.rejects(candidates(['abcdef'], n => ({ version: String(n), docs: [], postings: {} })), /索引版本/);
});

test('十倍文章量下稀有词只读取命中文章，单字搜索仍可找到全部候选', async () => {
  const copies = Array.from({ length: 10 }, (_, i) => posts.map(post => ({
    ...post, url: '/' + i + post.url
  }))).flat();
  const rare = '抽样定位标识qz918254';
  copies.at(-1).passages = [['probe', rare], ...copies.at(-1).passages];
  const files = new Map(buildIndex(copies).map(r => [r.path, r.data]));
  let bytes = 0;
  function load(name) {
    const data = files.get('search/' + name + '.json');
    bytes += Buffer.byteLength(data);
    return JSON.parse(data);
  }
  const ids = await candidates([rare], load);
  assert.equal(ids.length, 1);
  const result = match(load('doc/' + ids[0]), [rare], 3);
  assert.equal(result.matches[0].id, 'probe');
  assert.ok(bytes < Buffer.byteLength(JSON.stringify(copies)) / 10);
  const expected = copies.filter(post => match(post, ['a'], 3)).length;
  assert.equal((await candidates(['a'], load)).length, expected);
});

test('首条预览必须来自首篇候选的原段落，短片段、过期摘要均不得冒充完整匹配', async () => {
  const { previewBucket, firstHit } = require('../themes/next/source/js/third-party/search/local-search');
  const words = ['dsh', '八组搭配', 'sail-8162', 'api', 'a'];
  let verified = 0;
  for (const word of words) {
    const offset = Math.max(0, Math.floor((word.length - 3) / 2));
    const key = word.slice(offset, offset + 3);
    const [id] = await candidates([word], read);
    const partial = read('first/' + previewBucket(key));
    const hit = firstHit(partial, key, word, id);
    const full = match(read('doc/' + id), [word], 3);
    assert.equal(firstHit(partial, key, word, 'stale'), undefined);
    assert.equal(firstHit(partial, key, 'not-' + word + '-in-post', id), undefined);
    if (hit) {
      verified++;
      assert.equal(hit.post.url, full.post.url);
      assert.equal(hit.matches[0].id, full.matches[0].id);
      assert.equal(hit.matches[0].text, full.matches[0].text);
    }
  }
  assert.ok(verified > 0);
});
