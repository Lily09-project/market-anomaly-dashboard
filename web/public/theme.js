/* Runs before the first paint: applies the saved palette and notes whether the home page's static text may show. */
(function () {
  var root = document.documentElement;
  var home = !/^#\/.+/.test(location.hash);
  root.dataset.boot = home ? "home" : "page";
  try {
    if (JSON.parse(localStorage.getItem("market:watch") || "[]").length) root.dataset.ownList = "";
  } catch (_error) {
    // Storage is blocked or holds something else: the page shows the usual symbols.
  }
  // The last button tapped before the app is here is handed to it (src/lib/takeover.ts).
  addEventListener("click", function (event) {
    if (!event.target.closest) return;
    root.earlyTap = event.target.closest("button");
    // An address with "#main" would be read as a page of that name; the app does the same as this once it is here.
    if (!event.target.closest(".skip-link")) return;
    event.preventDefault();
    document.getElementById("main").focus();
  }, true);
  // A phone paints the first screen of the static home page first; the rest of it follows in the pause before the
  // app arrives (routes/Home.css). The file can arrive in pieces, so the first screen counts once the footer is in.
  requestAnimationFrame(function first() {
    if (document.readyState === "loading" && !document.querySelector("footer")) return requestAnimationFrame(first);
    requestAnimationFrame(function () {
      setTimeout(function () { root.setAttribute("data-painted", ""); });
    });
  });
  // The home page's figures start downloading next to the script instead of after it.
  if (home) {
    ["manifest", "summary", "provenance"].forEach(function (name) {
      var link = document.createElement("link");
      link.rel = "preload";
      link.as = "fetch";
      link.crossOrigin = "";
      link.href = "./data/" + name + ".json";
      document.head.appendChild(link);
    });
  }
  try {
    if (localStorage.getItem("market:theme") !== "light") return;
  } catch (_error) {
    return;
  }
  root.dataset.theme = "light";
  document.querySelector('meta[name="theme-color"]').content = "#faf8f4";
  document.querySelector('meta[name="color-scheme"]').content = "light";
})();
