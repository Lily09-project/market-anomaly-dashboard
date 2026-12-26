import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliver, drawCard, wrapText } from "./shareImage";

const measure = (text: string) => [...text].length;

describe("text in a saved picture", () => {
  it("breaks Chinese anywhere and keeps every character", () => {
    const text = "今天最適合出門的時段是下午兩點到五點";
    const lines = wrapText(text, 7, measure);
    expect(lines.join("")).toBe(text);
    expect(Math.max(...lines.map(measure))).toBeLessThanOrEqual(7);
  });

  it("keeps numbers and Latin words whole", () => {
    expect(wrapText("賺了 1,234,567 元", 9, measure)).toEqual(["賺了", "1,234,567", "元"]);
  });

  it("never starts a line with a closing mark", () => {
    for (let width = 3; width < 14; width++) {
      for (const line of wrapText("每 100 場贏 64 場，平手很少。（模型估計）", width, measure)) expect(line).not.toMatch(/^[，。）]/);
    }
  });

  it("prefers to break after a comma, and leaves no open bracket at the end", () => {
    expect(wrapText("10 萬元變成 36.5 萬元，賺 264.9%", 20, measure)).toEqual(["10 萬元變成 36.5 萬元，", "賺 264.9%"]);
    expect(wrapText("現在值三十六萬五千元（賺很多）", 11, measure)).toEqual(["現在值三十六萬五千元", "（賺很多）"]);
  });

  it("returns nothing for empty text", () => {
    expect(wrapText("", 10, measure)).toEqual([]);
  });
});

/** A drawing surface that remembers what was written on it; each character is half its font size wide. */
function surface(blob: Blob | null = new Blob(["png"], { type: "image/png" })) {
  const texts: { text: string; x: number; y: number }[] = [];
  const pictures: number[] = [];
  let size = 0;
  const context = {
    set font(value: string) { size = Number(/(\d+)px/.exec(value)![1]); },
    measureText: (text: string) => ({ width: [...text].length * size / 2 }),
    fillText: (text: string, x: number, y: number) => texts.push({ text, x, y }),
    drawImage: (_image: unknown, _x: number, y: number) => pictures.push(y),
    fillRect: vi.fn(), strokeRect: vi.fn(),
  };
  const canvas = { width: 0, height: 0 };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    Object.defineProperty(canvas, "width", { get: () => this.width, configurable: true });
    Object.defineProperty(canvas, "height", { get: () => this.height, configurable: true });
    return context as unknown as CanvasRenderingContext2D;
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(blob));
  return { texts, pictures, canvas, strokes: context.strokeRect };
}

const SITE = { name: "站名", address: "example.test/site", accent: "--accent" };
const CARD = {
  file: "result", kicker: "如果當時買了", title: "10 萬元變成 36.5 萬元，賺 264.9%", chartTitle: "每天的價值", note: "過去不代表以後。",
  figures: [{ label: "投入的錢", value: "10 萬元" }, { label: "現在的價值", value: "36.5 萬元" }, { label: "買進日", value: "2023-12-25" }],
};

describe("drawing the picture", () => {
  beforeEach(() => {
    vi.stubGlobal("Image", class { src = ""; decode = () => Promise.resolve(); });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return (this.closest(".legend") ? { width: 28, height: 10 } : { width: 440, height: 220 }) as DOMRect;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

  it("writes every line of the card once, from top to bottom, inside the picture", async () => {
    const { texts, canvas } = surface();
    expect((await drawCard(CARD, SITE, null)).type).toBe("image/png");
    const written = texts.map((t) => t.text).join("");
    for (const text of [SITE.name, CARD.kicker, CARD.title, ...CARD.figures.flatMap((f) => [f.label, f.value]), CARD.note, SITE.address]) {
      expect(written.replace(/\s/g, "")).toContain(text.replace(/\s/g, ""));
    }
    expect(texts.filter((t) => t.text === CARD.kicker)).toHaveLength(1);
    // Without a chart there is nothing for its title to describe.
    expect(written).not.toContain(CARD.chartTitle);
    expect(canvas.width).toBe(1080);
    expect(Math.max(...texts.map((t) => t.y))).toBeLessThan(canvas.height);
    expect(texts.at(-1)!.text).toBe(SITE.address);
  });

  it("puts each chart and its legend between the figures and the note", async () => {
    document.body.innerHTML = `<div id="stage"><svg class="chart"><line /></svg><svg data-share viewBox="0 0 4 2"></svg>
      <ul class="legend"><li><svg></svg>收盤價</li><li><i data-swatch style="background-color: rgb(1, 2, 3); border: 1px solid red"></i>平穩</li><li>${"很長的說明".repeat(20)}</li></ul></div>`;
    const { texts, pictures, canvas, strokes } = surface();
    await drawCard(CARD, SITE, document.getElementById("stage"));
    const at = (text: string) => texts.find((t) => t.text.startsWith(text))!.y;
    // Two charts and the one legend mark that is a drawing.
    expect(pictures).toHaveLength(3);
    expect(at(CARD.chartTitle)).toBeLessThan(pictures[0]!);
    expect(pictures[0]!).toBeLessThan(pictures[1]!);
    expect(at("收盤價")).toBeGreaterThan(pictures[1]!);
    expect(at("平穩")).toBe(at("收盤價"));
    expect(at("很長")).toBeGreaterThan(at("平穩"));
    expect(at(CARD.note)).toBeGreaterThan(at("很長"));
    expect(strokes).toHaveBeenCalledTimes(1);
    expect(canvas.height).toBeGreaterThan(at(SITE.address));
  });

  it("says so when the browser cannot draw", async () => {
    surface(null);
    await expect(drawCard(CARD, SITE, null)).rejects.toThrow("no picture");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(drawCard(CARD, SITE, null)).rejects.toThrow("canvas unavailable");
  });
});

describe("handing the picture over", () => {
  const blob = new Blob(["png"], { type: "image/png" });
  const phone = (coarse: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
  let clicked: string[];
  beforeEach(() => {
    clicked = [];
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => "blob:picture");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "canShare");
    Reflect.deleteProperty(navigator, "share");
  });
  const sheet = (share: () => Promise<void>) => {
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
  };

  it("downloads on a computer, even one that could share", async () => {
    phone(false);
    sheet(() => Promise.resolve());
    expect(await deliver(blob, "result.png")).toBe("saved");
    expect(clicked).toEqual(["result.png"]);
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:picture");
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("opens the share sheet on a phone; closing it saves nothing", async () => {
    phone(true);
    sheet(() => Promise.resolve());
    expect(await deliver(blob, "result.png")).toBe("shared");
    sheet(() => Promise.reject(new DOMException("closed", "AbortError")));
    expect(await deliver(blob, "result.png")).toBe("cancelled");
    expect(clicked).toEqual([]);
  });

  it("downloads when a phone has no share sheet or refuses", async () => {
    phone(true);
    expect(await deliver(blob, "result.png")).toBe("saved");
    sheet(() => Promise.reject(new DOMException("no gesture", "NotAllowedError")));
    expect(await deliver(blob, "result.png")).toBe("saved");
    expect(clicked).toEqual(["result.png", "result.png"]);
  });
});
