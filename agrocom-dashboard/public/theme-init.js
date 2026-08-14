// Разрешает тему СИНХРОННО до первой отрисовки — иначе тёмный дашборд моргает
// белым (FOUC). Вынесено из инлайн-скрипта в index.html намеренно: прод отдаётся
// под CSP `script-src 'self'` (см. backend/Caddyfile), где инлайн-скрипты
// блокируются, и тема не применялась. Отдельный файл покрывается 'self' без
// хэшей и nonce — то есть правку этого кода не нужно дублировать в CSP.
(function () {
  try {
    var stored = localStorage.getItem('agrocom_theme');
    var theme = (stored === 'light' || stored === 'dark')
      ? stored
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    var html = document.documentElement;
    html.classList.remove('light', 'dark');
    html.classList.add(theme);
    // Set color-scheme so system UI (scrollbar, form controls) match
    html.style.colorScheme = theme;
  } catch (e) {
    /* fallback to default dark */
  }
})();
