/**
 * The home page is on screen as static HTML before the app is here, and it looks finished. What a reader does in
 * that moment must not be lost: public/theme.js notes the last button tapped, and this hands it, whatever was typed
 * and whatever was opened to the same control of the live page. Links need no help, they work without the app.
 */
const CONTROLS = "button, input, summary";

declare global {
  interface HTMLElement { earlyTap?: Element | null }
}

/** Draw the live page over the static one. `draw` must have put it in `root` by the time it returns. */
export function takeOver(root: HTMLElement, draw: () => void): void {
  const page = document.documentElement;
  const still = [...root.querySelectorAll<HTMLElement>(`[data-prerendered] :is(${CONTROLS})`)];
  const tapped = page.earlyTap ? still.indexOf(page.earlyTap as HTMLElement) : -1;
  const focused = still.indexOf(document.activeElement as HTMLElement);
  const typed = still.map((element) => (element instanceof HTMLInputElement ? element.value : ""));
  const opened = still.map((element) => element.tagName === "SUMMARY" && (element.parentElement as HTMLDetailsElement).open);
  delete page.earlyTap;
  draw();
  if (still.length === 0) return;
  const live = [...root.querySelectorAll<HTMLElement>(CONTROLS)];
  const name = (element: HTMLElement) => element.getAttribute("aria-label") ?? element.id + element.textContent;
  /** The same control on the live page; nothing when the page turned out to be a different one. */
  const same = (index: number) => {
    const [before, after] = [still[index], live[index]];
    return before && after && before.tagName === after.tagName && name(before) === name(after) ? after : undefined;
  };
  opened.forEach((open, index) => {
    if (open) same(index)?.parentElement?.setAttribute("open", "");
  });
  same(focused)?.focus({ preventScroll: true });
  typed.forEach((value, index) => {
    const field = value ? same(index) : undefined;
    if (!field) return;
    // React listens to the event, and only believes a value set the way the browser sets it.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  same(tapped)?.click();
}
