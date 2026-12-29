/* global CONFIG, NexT */

// 构建端和浏览器共用相同的切片规则。保留标点，避免命令、版本号和代码被分词器拆散。
const SearchIndex = (() => {
  function hashKey(key) {
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) & 1023;
    return hash;
  }

  const bucket = key => hashKey(key) & 255;
  const previewBucket = key => hashKey(key);

  // 首、中、尾三个片段只用来排除不可能的文章，长词、乱序和跨行均须回正文核对。
  function keys(word) {
    if (word.length <= 3) return [word];
    const mid = Math.floor((word.length - 3) / 2);
    return [...new Set([word.slice(0, 3), word.slice(mid, mid + 3), word.slice(-3)])];
  }

  async function candidates(words, load) {
    const ids = new Map();
    const parts = words.map(keys);
    const allKeys = new Set(parts.flat());
    let version;
    await Promise.all([...new Set([...allKeys].map(bucket))].map(async n => {
      const shard = await load(n);
      if (version && version !== shard.version) throw new Error('索引版本已变更');
      version = shard.version;
      const { docs, postings } = shard;
      for (const key of allKeys) {
        if (bucket(key) !== n) continue;
        const hits = new Map();
        // 负编号表示标题也含该片段，同分时让标题优先。
        for (const index of postings[key] || []) hits.set(docs[Math.abs(index) - 1], index < 0);
        ids.set(key, hits);
      }
    }));
    const ranks = new Map();
    for (const group of parts) {
      for (const id of ids.get(group[0]).keys()) {
        if (!group.every(k => ids.get(k).has(id))) continue;
        const weight = group.every(k => ids.get(k).get(id)) ? 2 : 1;
        ranks.set(id, (ranks.get(id) || 0) + weight);
      }
    }
    return [...ranks.keys()].sort((a, b) => ranks.get(b) - ranks.get(a));
  }

  function match(post, words, limit) {
    const score = text => {
      const lower = text.toLowerCase();
      return words.reduce((sum, word) => sum + Number(lower.includes(word)), 0);
    };
    const matches = [];
    for (const [id, text] of post.passages) {
      const count = score(text);
      if (!count || (matches.length === limit && matches[limit - 1].count >= count)) continue;
      const pos = matches.findIndex(hit => hit.count < count);
      matches.splice(pos < 0 ? matches.length : pos, 0, { id, text, count });
      if (matches.length > limit) matches.pop();
    }
    const tags = [...post.tags, ...post.categories].join(' · ');
    const rank = score(post.title) + (matches[0]?.count || 0);
    if (rank || score(tags)) return { post, matches, tags, rank };
  }

  // 只在文档摘要和完整关键词均吻合时提前给出可点击的首段。
  function firstHit(preview, key, word, firstId) {
    const hit = preview?.hits[key];
    if (!hit || hit[0] !== firstId || !hit[2].toLowerCase().includes(word)) return;
    return { post: preview.docs[firstId], matches: [{ id: hit[1], text: hit[2] }] };
  }

  return { bucket, previewBucket, keys, candidates, match, firstHit };
})();

if (typeof document === 'undefined') {
  module.exports = SearchIndex;
} else document.addEventListener('DOMContentLoaded', () => {
  const input = document.querySelector('.search-input');
  const container = document.querySelector('.search-result-container');
  const overlay = document.querySelector('.search-pop-overlay');
  let opener, active, timer, pendingEnter;
  const cache = new Map();
  const batchSize = 6;

  async function read(path, signal) {
    if (cache.has(path)) return cache.get(path);
    const response = await fetch(CONFIG.root + 'search/' + path + '.json', {
      signal, cache: path.startsWith('doc/') ? 'default' : 'no-cache'
    });
    if (!response.ok) throw new Error('搜索资源不可用 ' + response.status);
    const data = await response.json();
    if (signal.aborted) throw signal.reason;
    cache.set(path, data);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    return data;
  }

  function terms(value) {
    return [...new Set(value.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  }

  function patternFor(words) {
    const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp('(' + escaped.join('|') + ')', 'gi');
  }

  function markText(text) {
    const mark = document.createElement('mark');
    mark.className = 'found-text';
    mark.textContent = text;
    return mark;
  }

  function appendResult(list, { post, matches, tags }, query, words, pattern) {
    const li = document.createElement('li');
    function link(text, hit) {
      const a = document.createElement('a');
      const url = new URL(post.url, location.origin);
      if (hit) {
        url.searchParams.set('q', query);
        url.hash = encodeURIComponent(hit.id);
      }
      a.href = url;
      text.split(pattern).forEach((part, i) => a.append(i % 2 ? markText(part) : part));
      li.append(a);
      return a;
    }
    link(post.title, matches[0]).className = 'search-result-title';
    if (!matches.length) li.append(tags);
    for (const hit of matches) {
      const lower = hit.text.toLowerCase();
      const pos = Math.min(...words.map(w => lower.indexOf(w)).filter(n => n >= 0));
      const start = Math.max(0, pos - 32);
      const end = pos + 95;
      link((start ? '…' : '') + hit.text.slice(start, end) + (end < hit.text.length ? '…' : ''), hit);
    }
    list.append(li);
  }

  async function search(query, words, signal) {
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    const list = document.createElement('ul');
    list.className = 'search-result-list';
    const more = document.createElement('button');
    more.className = 'search-more';
    more.textContent = '查看更多匹配';
    more.hidden = true;
    status.textContent = '正在搜索…';
    container.replaceChildren(status, list, more);
    const pattern = patternFor(words);
    let ids, cursor = 0, previewItem;

    // 与倒排分片并发请求。预览网络失败、晚到或未命中时，完整检索继续进行。
    const word = words[0];
    const middle = Math.max(0, Math.floor((word.length - 3) / 2));
    const key = word.slice(middle, middle + 3);
    const preview = words.length === 1
      ? read('first/' + SearchIndex.previewBucket(key), signal).catch(() => null) : null;

    function failed() {
      if (signal.aborted) return;
      cache.clear();
      pendingEnter = false;
      status.textContent = '加载失败，请检查网络后重试。';
      more.textContent = '重新搜索';
      more.hidden = false;
      more.onclick = () => schedule();
    }

    async function showMore() {
      more.hidden = true;
      status.textContent = '正在搜索…';
      try {
        const results = [];
        // 先核对候选原文。片段出现在不同位置时可能是假阳性，不能直接拿来定位。
        while (cursor < ids.length && results.length < batchSize) {
          const group = ids.slice(cursor, cursor + batchSize - results.length);
          const posts = await Promise.all(group.map(id => read('doc/' + id, signal)));
          if (signal.aborted) return;
          cursor += group.length;
          for (const post of posts) {
            const hit = SearchIndex.match(post, words, CONFIG.localsearch.top_n_per_article);
            if (hit) results.push(hit);
          }
        }
        results.sort((a, b) => b.rank - a.rank);
        for (const result of results) {
          if (previewItem && result.post.url === previewItem.post.url) {
            // 保持首条链接的键盘焦点，补齐同一篇文章的其余命中段落。
            const fragment = document.createDocumentFragment();
            appendResult(fragment, result, query, words, pattern);
            list.firstElementChild.append(...Array.from(fragment.firstElementChild.children).slice(2));
            previewItem = null;
          } else appendResult(list, result, query, words, pattern);
        }
        more.hidden = cursor === ids.length;
        const count = list.childElementCount;
        status.textContent = !more.hidden ? '已显示 ' + count + ' 篇文章'
          : count ? '找到 ' + count + ' 篇文章' : '没有找到匹配内容，试试更短的关键词。';
        if (pendingEnter) list.querySelector('a')?.click();
        pendingEnter = false;
      } catch { failed(); }
    }

    try {
      ids = await SearchIndex.candidates(words, n => read(String(n), signal));
      if (signal.aborted) return;
      if (preview && ids.length) {
        preview.then(data => {
          if (signal.aborted || cursor || list.childElementCount || !more.hidden) return;
          previewItem = SearchIndex.firstHit(data, key, word, ids[0]);
          if (previewItem) {
            appendResult(list, previewItem, query, words, pattern);
            status.textContent = '已定位首条匹配，正在核对其余结果…';
            if (pendingEnter) list.querySelector('a').click();
          }
        });
      }
      more.onclick = showMore;
      await showMore();
    } catch { failed(); }
  }

  function cancel() {
    clearTimeout(timer);
    active?.abort();
    pendingEnter = false;
  }

  function schedule(event) {
    cancel();
    const query = input.value.trim();
    const words = terms(query);
    container.scrollTop = 0;
    container.textContent = words.length ? '正在搜索…' : '输入关键词，多个词用空格分隔。';
    if (!words.length || event?.isComposing) return;
    active = new AbortController();
    const { signal } = active;
    // 连续键入时合并请求，粘贴、输入法确认和重新打开搜索无需等待定时器。
    if (event?.inputType === 'insertText' || event?.inputType?.startsWith('delete')) {
      timer = setTimeout(() => search(query, words, signal), 85);
    } else {
      search(query, words, signal);
    }
  }

  function open() {
    opener = document.activeElement;
    NexT.utils.setGutter();
    document.body.classList.add('search-active');
    requestAnimationFrame(() => input.focus());
    schedule();
  }

  function close() {
    if (!document.body.classList.contains('search-active')) return;
    cancel();
    NexT.utils.setGutter('0');
    document.body.classList.remove('search-active');
    opener?.focus({ preventScroll: true });
  }

  function locate() {
    const body = document.querySelector('article .post-body');
    if (!body) return;
    body.querySelectorAll('.found-text').forEach(mark => mark.replaceWith(mark.textContent));
    body.querySelector('.found-block')?.classList.remove('found-block');
    const words = terms(new URLSearchParams(location.search).get('q')?.slice(0, 80) || '');
    if (!words.length || !location.hash) return;
    let block;
    try { block = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return; }
    if (!block || !body.contains(block)) return;
    if (!words.some(w => block.textContent.toLowerCase().includes(w))) {
      block = [...body.querySelectorAll('[id^="hit-"]')].find(el =>
        words.some(w => el.textContent.toLowerCase().includes(w)));
      if (!block) return;
    }
    block.normalize();
    block.classList.add('found-block');
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    // 在连续文本上匹配，再分别标记各节点，保留代码高亮、链接和行内样式。
    const ranges = [...block.textContent.matchAll(patternFor(words))];
    let offset = 0;
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      let start = 0;
      for (const match of ranges) {
        const from = Math.max(0, match.index - offset);
        const to = Math.min(node.length, match.index + match[0].length - offset);
        if (to <= from) continue;
        fragment.append(node.data.slice(start, from), markText(node.data.slice(from, to)));
        start = to;
      }
      offset += node.length;
      if (start) {
        fragment.append(node.data.slice(start));
        node.replaceWith(fragment);
      }
    }
    const target = block.querySelector('.found-text') || block;
    requestAnimationFrame(() => target.scrollIntoView({ block: 'center', inline: 'nearest' }));
  }

  document.querySelectorAll('.popup-trigger').forEach(el => {
    el.addEventListener('click', open);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
  });
  input.addEventListener('input', schedule);
  input.addEventListener('compositionend', schedule);
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const first = container.querySelector('a');
    if (first) first.click();
    else if (active) pendingEnter = true;
  });
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.querySelector('.popup-btn-close').addEventListener('click', close);
  container.addEventListener('click', e => { if (e.target.closest('a')) close(); });
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      open();
    }
    if (e.key === 'Escape') close();
  });
  document.addEventListener('pjax:success', () => { close(); locate(); });
  window.addEventListener('hashchange', locate);
  window.addEventListener('pageshow', locate);
});
