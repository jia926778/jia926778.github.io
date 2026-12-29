'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');

// 仅在这些本地 defer 脚本按原顺序连续出现时合并。主题选项变化时保留原标签。
const files = [
  'utils.js', 'sidebar.js', 'next-boot.js', 'pjax.js',
  'third-party/search/local-search.js', 'third-party/fancybox.js'
];
const tags = files.map(file => '<script src="' + hexo.config.root + 'js/' + file + '" defer></script>');
const pattern = new RegExp(tags.map(tag => tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'));
let bundle;

hexo.extend.generator.register('site-scripts', function() {
  const data = files.map(file => readFileSync(join(this.theme_dir, 'source/js', file), 'utf8')).join('\n;\n');
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
  const path = 'js/site-' + hash + '.js';
  bundle = '<script src="' + this.config.root + path + '" defer></script>';
  return { path, data };
});

hexo.extend.filter.register('after_render:html', html => {
  if (!bundle) return html;
  const end = html.indexOf('</head>');
  if (end < 0) return html;
  return html.slice(0, end).replace(pattern, bundle) + html.slice(end);
});
