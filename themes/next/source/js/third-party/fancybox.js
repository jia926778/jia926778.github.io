/* global CONFIG, Fancybox */

function loadGallery() {
  if (!document.querySelector('[data-fancybox]') || document.getElementById('gallery-script')) return;
  const { css, js } = CONFIG.fancybox;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = css.url;
  const script = document.createElement('script');
  script.id = 'gallery-script';
  script.src = js.url;
  for (const [element, file] of [[style, css], [script, js]]) {
    if (file.integrity) {
      element.integrity = file.integrity;
      element.crossOrigin = 'anonymous';
    }
  }
  // 委托绑定到文档，PJAX 更换正文后也能处理新图片。
  script.onload = () => Fancybox.bind('[data-fancybox]');
  script.onerror = () => { script.remove(); style.remove(); };
  document.head.append(style, script);
}

document.addEventListener('page:loaded', () => {

  /**
   * Wrap images with fancybox.
   */
  document.querySelectorAll('.post-body :not(a) > img, .post-body > img').forEach(image => {
    const imageLink = image.dataset.src || image.src;
    const imageWrapLink = document.createElement('a');
    imageWrapLink.classList.add('fancybox');
    imageWrapLink.href = imageLink;
    imageWrapLink.setAttribute('itemscope', '');
    imageWrapLink.setAttribute('itemtype', 'http://schema.org/ImageObject');
    imageWrapLink.setAttribute('itemprop', 'url');

    let dataFancybox = 'default';
    if (image.closest('.post-gallery') !== null) {
      dataFancybox = 'gallery';
    } else if (image.closest('.group-picture') !== null) {
      dataFancybox = 'group';
    }
    imageWrapLink.dataset.fancybox = dataFancybox;

    const imageTitle = image.title || image.alt;
    if (imageTitle) {
      imageWrapLink.title = imageTitle;
      // Make sure img captions will show correctly in fancybox
      imageWrapLink.dataset.caption = imageTitle;
    }
    image.wrap(imageWrapLink);
  });

  loadGallery();
});
