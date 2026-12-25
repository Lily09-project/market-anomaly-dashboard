/* Runs before the first paint: applies the saved palette and notes whether the home page's static text may show. */
(function () {
  var root = document.documentElement;
  root.dataset.boot = /^#\/.+/.test(location.hash) ? "page" : "home";
  try {
    if (localStorage.getItem("market:theme") !== "light") return;
  } catch (_error) {
    return;
  }
  root.dataset.theme = "light";
  document.querySelector('meta[name="theme-color"]').content = "#faf8f4";
  document.querySelector('meta[name="color-scheme"]').content = "light";
})();
