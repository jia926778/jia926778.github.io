---
title: GSAP 动画快了一拍，怎样停在第 2 秒检查？
date: 2026-10-19
updated: 2026-12-29 16:06:00
permalink: tools/gsap-timeline/
categories: 工程实践
tags: [CLI]
description: 用两个不等长的动画片段区分时间与进度，先在 Node.js 里断言数值，再接到网页的进度条。
toc: true
---

设计稿里第一段用两秒走到 80%，第二段用一秒走到 100%。如果把进度条拖到时间轴的正中间，它应该显示多少？

答案是 60%。这里有两个不同的进度，一个是时间走了多少，另一个是界面显示的数值。

## 让动画停下来，先测数值

在新目录执行 `npm init -y` 和 `npm install --save-exact gsap@3.15.1`。以下代码保存为 `check.cjs`。它不需要浏览器，也不会等待三秒。

```js
const { gsap } = require("gsap")
const assert = require("node:assert/strict")
const state = { score: 0 }
const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } })
tl.to(state, { score: 80, duration: 2 })
  .to(state, { score: 100, duration: 1 })

for (const [time, value] of [[0,0], [1,40], [2,80], [2.5,90], [3,100], [0,0]]) {
  tl.seek(time)
  assert.equal(state.score, value)
  console.log(time, state.score)
}
tl.progress(0.5)
assert.equal(state.score, 60)
tl.kill()
```

运行 `node check.cjs`。我特意加了最后一次回到 0 的检查，验证倒回去以后初始值有没有恢复。设置 `ease: "none"` 是为了按时间线性插值。用默认缓动时，不能再假定一秒刚好走完第一段的一半。

## 把时间轴接到页面上

在同一目录新建 `index.html`。这个练习直接读取本地安装包，正式项目按构建工具导入 GSAP。

```html
<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>时间和进度</title>
<style>
  body { max-width: 36rem; margin: 12vh auto; padding: 1rem; font: 18px system-ui; }
  progress, input { display: block; width: 100%; margin: 1.5rem 0; }
  progress { accent-color: #08766b; }
  button { font: inherit; padding: .4rem 1rem; }
</style>
<h1>三秒的工作进度</h1>
<progress id="bar" max="100" value="0" aria-label="完成比例"></progress>
<label>时间（秒）<input id="time" type="range" min="0" max="3" step="0.01" value="0"></label>
<output id="value">0%</output>
<button id="play">重播</button>
<script src="./node_modules/gsap/dist/gsap.min.js"></script>
<script>
  const bar = document.querySelector("#bar")
  const time = document.querySelector("#time")
  const value = document.querySelector("#value")
  const tl = gsap.timeline({ paused: true, defaults: { ease: "none" } })
  tl.to(bar, { value: 80, duration: 2 }).to(bar, { value: 100, duration: 1 })
  function paint() {
    time.value = tl.time()
    value.textContent = Math.round(bar.value) + "%"
  }
  tl.eventCallback("onUpdate", paint)
  time.oninput = () => {
    tl.pause().seek(Number(time.value))
    paint()
  }
  document.querySelector("#play").onclick = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tl.pause().seek(3)
      paint()
    } else {
      tl.restart()
    }
  }
</script>
</html>
```

在这个只放练习文件的目录启动 `python3 -m http.server 8000 --bind 127.0.0.1`，访问 `http://127.0.0.1:8000/`。我在浏览器里分别把滑块设在 2 秒、2.5 秒，读数是 80%、90%，点击重播后到达 100%。按 Ctrl+C 停止服务。

## 排查顺序

- 全程都偏快，先查总时长与 `timeScale`。
- 只有交接点提前，查第二段有没有显式传入重叠的起始位置。
- 拖动时进度条变了，文字没有跟上，检查 `seek` 是否抑制了回调。这里主动调用 `paint()` 让读数和进度条同步。
- 只需要悬停时变颜色或改变透明度，可以先用 CSS 过渡。需要定位、暂停、倒回和联动时，再引入时间线。

参考 [GSAP 时间线文档](https://gsap.com/docs/v3/GSAP/Timeline/)、[seek](https://gsap.com/docs/v3/GSAP/Timeline/seek()/)、[时间线实现](https://github.com/greensock/GSAP/blob/master/src/gsap-core.js)和 [减少动态效果偏好](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)。
