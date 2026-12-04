// Small dependency-free SVG time chart with an average line, a trend line,
// highlighted above-average points and a hover tooltip.

const SVG_NS = "http://www.w3.org/2000/svg";
const el = (name, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
export const formatCount = (v) => (v < 1000 ? String(Math.round(v)) : compact.format(v));
const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const dateFmtLong = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" });

function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function dateTicks(min, max, width) {
  const count = Math.max(2, Math.min(6, Math.floor(width / 110)));
  const span = max - min || 86400000;
  return Array.from({ length: count }, (_, i) => new Date(min + (span * i) / (count - 1)));
}

/**
 * opts: { points: [{x: Date, y: number, outlier: bool, post}], average, trend: [{x, y}],
 *         metricLabel, describe(post) -> html-free lines, onSelect(post) }
 */
export function renderTimeChart(container, opts) {
  container.replaceChildren();
  const { points } = opts;
  if (!points.length) {
    const p = document.createElement("p");
    p.className = "chart-empty";
    p.textContent = opts.emptyText || "No data to chart.";
    container.append(p);
    return;
  }

  const width = Math.max(320, container.clientWidth || 640);
  const height = 260;
  const m = { top: 12, right: 16, bottom: 28, left: 52 };
  const pw = width - m.left - m.right;
  const ph = height - m.top - m.bottom;

  const xs = points.map((p) => +p.x);
  let xMin = Math.min(...xs);
  let xMax = Math.max(...xs);
  if (xMin === xMax) { xMin -= 86400000; xMax += 86400000; }
  const pad = (xMax - xMin) * 0.02;
  xMin -= pad; xMax += pad;
  const yTicks = niceTicks(Math.max(...points.map((p) => p.y), opts.average || 0));
  const yMax = yTicks[yTicks.length - 1];

  const sx = (d) => m.left + ((+d - xMin) / (xMax - xMin)) * pw;
  const sy = (v) => m.top + ph - (v / yMax) * ph;

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`, width, height, class: "chart-svg",
    role: "img", "aria-label": `${opts.metricLabel} over time. The table below lists every value.`,
  });

  // Grid + y axis labels
  const grid = el("g", { class: "grid" });
  for (const t of yTicks) {
    grid.append(el("line", { x1: m.left, x2: width - m.right, y1: sy(t), y2: sy(t), class: t === 0 ? "baseline" : "gridline" }));
    const label = el("text", { x: m.left - 8, y: sy(t), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" });
    label.textContent = formatCount(t);
    grid.append(label);
  }
  for (const d of dateTicks(xMin + pad, xMax - pad, pw)) {
    const label = el("text", { x: sx(d), y: height - 8, class: "tick", "text-anchor": "middle" });
    label.textContent = dateFmt.format(d);
    grid.append(label);
  }
  svg.append(grid);

  // Average line
  if (opts.average > 0) {
    const y = sy(opts.average);
    svg.append(el("line", { x1: m.left, x2: width - m.right, y1: y, y2: y, class: "avg-line" }));
  }

  // Trend line
  if (opts.trend?.length > 1) {
    const d = opts.trend.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("");
    svg.append(el("path", { d, class: `trend-line${opts.animate ? " draw-in" : ""}`, pathLength: 1 }));
  }

  // Points: regular first, above-average on top
  const dots = el("g");
  const ordered = [...points].sort((a, b) => Number(a.outlier) - Number(b.outlier));
  ordered.forEach((p, i) => {
    const dot = el("circle", {
      cx: sx(p.x), cy: sy(p.y), r: p.outlier ? 6 : 4,
      class: `${p.outlier ? "dot dot-outlier" : "dot"}${opts.animate ? " pop-in" : ""}`,
    });
    if (opts.animate) dot.style.animationDelay = `${250 + i * 12}ms`;
    dots.append(dot);
  });
  svg.append(dots);

  // Hover layer
  const crosshair = el("line", { y1: m.top, y2: m.top + ph, class: "crosshair", visibility: "hidden" });
  const focusRing = el("circle", { r: 9, class: "focus-ring", visibility: "hidden" });
  svg.append(crosshair, focusRing);
  const hit = el("rect", { x: m.left, y: m.top, width: pw, height: ph, class: "hit" });
  svg.append(hit);

  const tooltip = document.createElement("div");
  tooltip.className = "tooltip";
  tooltip.hidden = true;

  const nearest = (evt) => {
    const rect = svg.getBoundingClientRect();
    const scale = width / rect.width;
    const mx = (evt.clientX - rect.left) * scale;
    const my = (evt.clientY - rect.top) * scale;
    let best = null;
    let bestD = Infinity;
    for (const p of points) {
      const dx = sx(p.x) - mx;
      const dy = (sy(p.y) - my) * 0.35; // favour x so thin vertical stacks are reachable
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = p; }
    }
    return { best, scale, rect };
  };

  const hide = () => {
    tooltip.hidden = true;
    crosshair.setAttribute("visibility", "hidden");
    focusRing.setAttribute("visibility", "hidden");
    hit.style.cursor = "default";
  };

  hit.addEventListener("pointermove", (evt) => {
    const { best: p, scale } = nearest(evt);
    if (!p) return hide();
    const cx = sx(p.x);
    const cy = sy(p.y);
    crosshair.setAttribute("x1", cx);
    crosshair.setAttribute("x2", cx);
    crosshair.setAttribute("visibility", "visible");
    focusRing.setAttribute("cx", cx);
    focusRing.setAttribute("cy", cy);
    focusRing.setAttribute("visibility", "visible");
    hit.style.cursor = opts.onSelect && p.post.permalink ? "pointer" : "default";

    tooltip.replaceChildren();
    const lines = opts.describe(p);
    lines.forEach((line, i) => {
      const div = document.createElement("div");
      div.className = i === 0 ? "tt-title" : line.strong ? "tt-strong" : "tt-line";
      div.textContent = typeof line === "string" ? line : line.text;
      tooltip.append(div);
    });
    tooltip.hidden = false;
    const left = cx / scale;
    const top = cy / scale;
    const tw = tooltip.offsetWidth;
    const cw = container.clientWidth;
    tooltip.style.left = `${Math.min(Math.max(0, left - tw / 2), cw - tw)}px`;
    tooltip.style.top = `${Math.max(0, top - tooltip.offsetHeight - 14)}px`;
  });
  hit.addEventListener("pointerleave", hide);
  hit.addEventListener("click", (evt) => {
    const { best } = nearest(evt);
    if (best && opts.onSelect) opts.onSelect(best.post);
  });

  container.append(svg, tooltip);
}

export { compact, dateFmtLong };
