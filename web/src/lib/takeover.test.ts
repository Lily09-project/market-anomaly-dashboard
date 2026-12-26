import { beforeEach, expect, it, vi } from "vitest";
import { takeOver } from "./takeover";

const PAGE = `<button aria-label="切換">a</button><input id="find"><details><summary>更多</summary></details><button>找</button>`;
let root: HTMLElement;
const draw = (html = PAGE) => () => { root.innerHTML = html; };

beforeEach(() => {
  document.body.innerHTML = `<div id="root"><div data-prerendered>${PAGE}</div></div>`;
  root = document.getElementById("root")!;
});

it("hands an early tap, typed words, focus and an open menu to the live page", () => {
  const field = root.querySelector("input")!;
  field.focus();
  field.value = "2330";
  root.querySelector("details")!.open = true;
  document.documentElement.earlyTap = root.querySelectorAll("button")[1];
  const clicked = vi.fn(), typed = vi.fn();
  takeOver(root, () => {
    draw()();
    root.querySelectorAll("button")[1]!.addEventListener("click", clicked);
    root.querySelector("input")!.addEventListener("input", (event) => typed((event.target as HTMLInputElement).value));
  });
  expect(root.querySelector("[data-prerendered]")).toBeNull();
  expect(clicked).toHaveBeenCalledOnce();
  expect(typed).toHaveBeenCalledWith("2330");
  expect(root.querySelector("details")!.open).toBe(true);
  expect(document.activeElement).toBe(root.querySelector("input"));
  expect(document.documentElement.earlyTap).toBeUndefined();
});

it("does nothing extra when nobody touched the page, or when the live page is a different one", () => {
  takeOver(root, draw());
  expect(document.activeElement).toBe(document.body);
  document.body.innerHTML = `<div id="root"><div data-prerendered>${PAGE}</div></div>`;
  root = document.getElementById("root")!;
  document.documentElement.earlyTap = root.querySelectorAll("button")[1];
  const clicked = vi.fn();
  takeOver(root, () => {
    root.innerHTML = "<button>重新載入</button><button>別的</button>";
    root.querySelectorAll("button").forEach((button) => button.addEventListener("click", clicked));
  });
  expect(clicked).not.toHaveBeenCalled();
});

it("draws a page that had no static version", () => {
  root.innerHTML = "<p>載入中</p>";
  takeOver(root, draw("<h1>頁面</h1>"));
  expect(root.textContent).toBe("頁面");
});
