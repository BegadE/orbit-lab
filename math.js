/* Static and dynamic LaTeX, with single-line display equations that fit their panel. */
(function () {
  'use strict';
  const options = { throwOnError: false, strict: 'error', trust: false, output: 'htmlAndMathml' };
  function inline(tex) {
    return `<span class="math math-inline">${window.katex.renderToString(tex, options)}</span>`;
  }
  function set(element, tex) {
    if (element.dataset.tex === tex && element.querySelector('.katex')) return;
    element.dataset.tex = tex;
    window.katex.render(tex, element, { ...options, displayMode: element.hasAttribute('data-display') });
  }
  function fit() {
    for (const element of document.querySelectorAll('.equation [data-display]')) {
      if (!element.getClientRects().length) continue;
      element.style.fontSize = '';
      const content = element.querySelector('.katex-html');
      if (!content) continue;
      const available = element.clientWidth - 2;
      const width = content.getBoundingClientRect().width;
      if (available > 0 && width > available) {
        const base = parseFloat(getComputedStyle(element).fontSize);
        element.style.fontSize = `${base * available / width}px`;
      }
    }
  }
  window.LabMath = { inline, set, fit };
  for (const element of document.querySelectorAll('[data-tex]')) set(element, element.dataset.tex);
  document.fonts.ready.then(fit);
  window.addEventListener('resize', fit);
  document.querySelector('.method')?.addEventListener('toggle', () => {
    fit(); document.fonts.ready.then(fit);
  });
})();
