/* Apply the saved preference before painting. Local-file storage may be unavailable. */
(function () {
  let theme = 'light';
  try { if (localStorage.getItem('binary-orbit-theme') === 'dark') theme = 'dark'; } catch {}
  document.documentElement.dataset.theme = theme;
})();
