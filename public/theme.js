// Runs before the first paint, so a saved theme does not flash.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('sweepeq:theme');
  } catch (e) {
    // Storage can be blocked. The system setting decides then.
  }
  var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  var theme = saved === 'light' || saved === 'dark' ? saved : dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  // The colour of the browser's own bars on a phone.
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#09090b' : '#ffffff';
})();
