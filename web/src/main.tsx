import { StrictMode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import App from "./App";
import { createLoader } from "./lib/data";
import { takeOver } from "./lib/takeover";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/layout.css";
import "./styles/theme.css";
import "./styles/visual.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");
const loader = createLoader(import.meta.env.BASE_URL);
const html = document.documentElement;
let started = false;
const start = () => {
  if (started) return;
  started = true;
  takeOver(root, () => flushSync(() => createRoot(root).render(
    <StrictMode>
      <App loader={loader} />
    </StrictMode>,
  )));
};

// The home page is already on screen as static HTML (scripts/prerender.mjs). Taking over only once its data has been
// verified means the same page replaces itself, with nothing blank in between. A failed check takes over too and shows
// the error; so does a link followed before the data is here.
if (html.dataset.boot === "home" && root.querySelector("[data-prerendered] h1")) {
  window.addEventListener("hashchange", () => {
    delete html.dataset.boot;
    start();
  }, { once: true });
  void Promise.allSettled([loader.load("summary.json"), loader.load("provenance.json")]).then(start);
} else {
  start();
}
