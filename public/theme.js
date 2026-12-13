// Runs before the first paint, so a saved theme does not flash.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('sweepeq:theme');
  } catch (e) {
    // Storage can be blocked. The system setting decides then.
  }
  var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme =
    saved === 'light' || saved === 'dark' ? saved : dark ? 'dark' : 'light';
})();
