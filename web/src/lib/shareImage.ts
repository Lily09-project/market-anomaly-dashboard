/**
 * Draws a result as one tall PNG, sized for a phone screen or a chat message.
 * Only text and charts already on the page go in: nothing is fetched and nothing leaves the browser.
 */
export interface ShareCard {
  /** File name without the extension. */
  file: string;
  kicker: string;
  title: string;
  figures: { label: string; value: string }[];
  chartTitle?: string;
  note: string;
}

const WIDTH = 1080;
const PAD = 72;
const INNER = WIDTH - 2 * PAD;
/** Marks that may not start a line, and marks that may not end one. */
const CLOSING = /^[，。、；：！？）」』》％%…]$/u;
const OPENING = /[（「『《]$/u;

/**
 * Break text into lines. A line ends after a comma or full stop where it can; inside a longer clause Chinese
 * breaks anywhere, while Latin words and numbers stay whole and no bracket is left hanging.
 */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (more: string) => measure((line + more).trimEnd()) <= width;
  const next = (start: string) => { if (line.trim()) lines.push(line.trimEnd()); line = start.trimStart(); };
  for (const clause of text.match(/[^，。；！？]+[，。；！？]*|[，。；！？]+/gu) ?? []) {
    if (fits(clause)) { line += clause; continue; }
    if (measure(clause.trim()) <= width) { next(clause); continue; }
    const tokens: string[] = [];
    for (const token of clause.match(/[\p{Script=Latin}\p{N}.,:/+\-−–%$]+|\s+|./gu) ?? []) {
      const last = tokens.length - 1;
      if (last >= 0 && (CLOSING.test(token) || OPENING.test(tokens[last]!))) tokens[last] += token;
      else tokens.push(token);
    }
    for (const token of tokens) {
      if (fits(token)) line += token;
      else next(token);
    }
  }
  next("");
  return lines;
}

const COPIED = [
  "fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "stroke-opacity", "opacity",
  "font-family", "font-size", "font-weight", "font-variant-numeric", "text-anchor", "dominant-baseline", "visibility", "display", "vector-effect", "paint-order",
];

/** A picture of an SVG as the page shows it: the stylesheet's values are written onto a copy, since an image cannot see them. */
async function picture(svg: SVGSVGElement, scale: number): Promise<{ image: HTMLImageElement; width: number; height: number }> {
  const box = svg.getBoundingClientRect();
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll<SVGElement>("*")];
  const to = [copy, ...copy.querySelectorAll<SVGElement>("*")];
  from.forEach((element, i) => {
    const style = getComputedStyle(element);
    to[i]!.setAttribute("style", COPIED.map((name) => `${name}:${style.getPropertyValue(name)}`).join(";"));
  });
  const width = box.width * scale, height = box.height * scale;
  if (!copy.hasAttribute("viewBox")) copy.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await image.decode();
  return { image, width, height };
}

/** `stage` holds the chart (and its legend) rendered at phone width, so its text stays readable in the picture. */
export async function drawCard(card: ShareCard, site: { name: string; address: string; accent: string }, stage: HTMLElement | null): Promise<Blob> {
  const theme = getComputedStyle(document.documentElement);
  const color = (name: string) => theme.getPropertyValue(name).trim();
  const [paper, ink, muted, line, accent] = ["--bg", "--ink", "--muted", "--line-strong", site.accent].map(color) as [string, string, string, string, string];
  const family = getComputedStyle(document.body).fontFamily;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas unavailable");
  const font = (size: number, weight: number) => { context.font = `${weight} ${size}px ${family}`; };
  const wrap = (text: string, size: number, weight: number, width = INNER) => { font(size, weight); return wrapText(text, width, (part) => context.measureText(part).width); };

  const charts = stage ? [...stage.querySelectorAll<SVGSVGElement>("svg.chart, svg[data-share]")] : [];
  const drawn = await Promise.all(charts.map((chart) => picture(chart, INNER / chart.getBoundingClientRect().width)));
  const legend = stage ? await Promise.all([...stage.querySelectorAll<HTMLElement>(".legend li")].map(async (item) => {
    const svg = item.querySelector("svg"), swatch = item.querySelector(".legend-swatch, [data-swatch]");
    return { text: item.textContent?.trim() ?? "", mark: svg && (await picture(svg, 1.8)), fill: swatch && getComputedStyle(swatch).backgroundColor, edge: swatch && parseFloat(getComputedStyle(swatch).borderTopWidth) > 0 ? getComputedStyle(swatch).borderTopColor : null };
  })) : [];

  // The same steps run twice: once to learn the height, once to draw.
  const paint = (visible: boolean): number => {
    let y = PAD;
    const write = (text: string, x: number, size: number, weight: number, fill: string) => {
      if (!visible) return;
      font(size, weight);
      context.fillStyle = fill;
      context.textBaseline = "top";
      context.fillText(text, x, y);
    };
    if (visible) { context.fillStyle = accent; context.fillRect(0, 0, WIDTH, 14); }
    write(site.name, PAD, 30, 700, accent);
    y += 62;
    write(card.kicker, PAD, 34, 400, muted);
    y += 62;
    for (const text of wrap(card.title, 62, 700)) { write(text, PAD, 62, 700, ink); y += 84; }
    y += 28;
    const columns = 2, gap = 40, cell = (INNER - gap) / columns;
    for (let i = 0; i < card.figures.length; i += columns) {
      const row = card.figures.slice(i, i + columns).map((figure) => ({ label: wrap(figure.label, 28, 400, cell), value: wrap(figure.value, 48, 700, cell) }));
      if (visible) { context.fillStyle = line; context.fillRect(PAD, y, INNER, 2); }
      const top = y + 24;
      let bottom = top;
      row.forEach((figure, column) => {
        const x = PAD + column * (cell + gap);
        y = top;
        for (const text of figure.label) { write(text, x, 28, 400, muted); y += 40; }
        for (const text of figure.value) { write(text, x, 48, 700, ink); y += 64; }
        bottom = Math.max(bottom, y);
      });
      y = bottom + 16;
    }
    if (drawn.length) {
      y += 16;
      if (card.chartTitle) for (const text of wrap(card.chartTitle, 32, 700)) { write(text, PAD, 32, 700, ink); y += 48; }
      for (const chart of drawn) {
        if (visible) context.drawImage(chart.image, PAD, y, chart.width, chart.height);
        y += chart.height + 12;
      }
      let x = PAD;
      for (const item of legend) {
        font(26, 400);
        const mark = item.mark ? item.mark.width + 14 : item.fill ? 38 : 0;
        const width = mark + context.measureText(item.text).width;
        if (x > PAD && x + width > WIDTH - PAD) { x = PAD; y += 42; }
        if (visible && item.mark) context.drawImage(item.mark.image, x, y + 15 - item.mark.height / 2, item.mark.width, item.mark.height);
        if (visible && item.fill) {
          context.fillStyle = item.fill;
          context.fillRect(x, y + 3, 24, 24);
          if (item.edge) { context.strokeStyle = item.edge; context.lineWidth = 2; context.strokeRect(x + 1, y + 4, 22, 22); }
        }
        write(item.text, x + mark, 26, 400, muted);
        x += width + 36;
      }
      if (legend.length) y += 60;
    }
    if (visible) { context.fillStyle = line; context.fillRect(PAD, y, INNER, 2); }
    y += 28;
    for (const text of wrap(card.note, 26, 400)) { write(text, PAD, 26, 400, muted); y += 40; }
    y += 8;
    for (const text of wrap(site.address, 26, 700)) { write(text, PAD, 26, 700, accent); y += 40; }
    return y + PAD - 16;
  };

  canvas.width = WIDTH;
  canvas.height = Math.ceil(paint(false));
  context.fillStyle = paper;
  context.fillRect(0, 0, canvas.width, canvas.height);
  paint(true);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/png"));
}

/** Phones get the system share sheet; everything else, and any phone that refuses, downloads the file. */
export async function deliver(blob: Blob, name: string): Promise<"shared" | "saved" | "cancelled"> {
  const file = new File([blob], name, { type: "image/png" });
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved";
}
