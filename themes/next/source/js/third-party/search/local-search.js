/* global CONFIG, NexT */

document.addEventListener('DOMContentLoaded', () => {
  const input = document.querySelector('.search-input');
  const container = document.querySelector('.search-result-container');
  const overlay = document.querySelector('.search-pop-overlay');
  let data, opener, loading;

  function terms(value) {
    return [...new Set(value.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  }

  function marked(text, words) {
    const fragment = document.createDocumentFragment();
    const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp('(' + escaped.join('|') + ')', 'gi');
    text.split(pattern).forEach((part, i) => {
      if (i % 2) {
        const mark = document.createElement('mark');
        mark.className = 'found-text';
        mark.textContent = part;
        fragment.append(mark);
      } else fragment.append(part);
    });
    return fragment;
  }

  function render() {
    if (!data) return;
    const words = terms(input.value);
    if (!words.length) {
      container.textContent = '输入关键词，多个词用空格分隔。';
      return;
    }
    const list = document.createElement('ul');
    list.className = 'search-result-list';
    const score = text => words.filter(word => text.toLowerCase().includes(word)).length;
    const results = [];
    for (const post of data) {
      const titleScore = score(post.title);
      const matches = post.passages.map(([id, text]) => ({ id, text, count: score(text) }))
        .filter(hit => hit.count).sort((a, b) => b.count - a.count);
      const tags = [...post.tags, ...post.categories].join(' · ');
      if (!titleScore && !matches.length && !score(tags)) continue;
      results.push({ post, matches, tags, rank: titleScore + (matches[0]?.count || 0) });
    }
    for (const { post, matches, tags } of results.sort((a, b) => b.rank - a.rank)) {
      const li = document.createElement('li');
      function link(text, hit) {
        const a = document.createElement('a');
        const url = new URL(post.url, location.origin);
        if (hit) {
          url.searchParams.set('q', input.value.trim());
          url.hash = encodeURIComponent(hit.id);
        }
        a.href = url;
        a.append(marked(text, words));
        li.append(a);
        return a;
      }
      link(post.title, matches[0]).className = 'search-result-title';
      if (!matches.length) li.append(tags);
      for (const hit of matches.slice(0, CONFIG.localsearch.top_n_per_article)) {
        const pos = Math.min(...words.map(w => hit.text.toLowerCase().indexOf(w)).filter(n => n >= 0));
        const start = Math.max(0, pos - 32);
        const end = pos + 95;
        link((start ? '…' : '') + hit.text.slice(start, end) + (end < hit.text.length ? '…' : ''), hit);
      }
      list.append(li);
    }
    container.textContent = results.length ? '找到 ' + results.length + ' 篇文章' : '没有找到匹配内容，试试更短的关键词。';
    container.append(list);
    container.scrollTop = 0;
  }

  async function open() {
    opener = document.activeElement;
    NexT.utils.setGutter();
    document.body.classList.add('search-active');
    requestAnimationFrame(() => input.focus());
    if (data || loading) return;
    loading = true;
    container.textContent = '正在加载文章索引…';
    try {
      const response = await fetch(CONFIG.path);
      if (!response.ok) throw new Error(response.status);
      data = await response.json();
      render();
    } catch {
      data = null;
      container.textContent = '索引加载失败，请关闭后重新打开搜索。';
    } finally {
      loading = false;
    }
  }

  function close() {
    if (!document.body.classList.contains('search-active')) return;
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
    for (const node of nodes) {
      if (words.some(w => node.data.toLowerCase().includes(w))) node.replaceWith(marked(node.data, words));
    }
    const target = block.querySelector('.found-text') || block;
    requestAnimationFrame(() => target.scrollIntoView({ block: 'center', inline: 'nearest' }));
  }

  document.querySelectorAll('.popup-trigger').forEach(el => {
    el.addEventListener('click', open);
    el.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) container.querySelector('a')?.click();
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
