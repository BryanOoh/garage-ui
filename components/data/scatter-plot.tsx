"use client";
// Scatter plot · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/scatter-plot

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/**
 * Where a tooltip goes beside a mouse pointer: its top left 12px right of and
 * below the pointer, flipped to the pointer's left, or above it, where the box
 * would leave the chart, then kept inside. In chart pixels.
 */
export function tipAtPointer(p: { x: number; y: number }, box: { w: number; h: number }, area: { w: number; h: number }, gap = 12): { x: number; y: number } {
  const x = p.x + gap + box.w <= area.w ? p.x + gap : p.x - gap - box.w;
  const y = p.y + gap + box.h <= area.h ? p.y + gap : p.y - gap - box.h;
  return { x: Math.max(0, Math.min(x, area.w - box.w)), y: Math.max(0, Math.min(y, area.h - box.h)) };
}

/** A length token read from the chart, in px, else the default. */
function pxOf(el: Element | null, name: string, fallback: number): number {
  const n = el ? parseFloat(getComputedStyle(el).getPropertyValue(name)) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Moves the tooltip beside the mouse pointer (`at`, in client pixels), inside `chart`. With no pointer (a tap, a key) it stays on its target. */
function followPointer(chart: HTMLElement | null, tip: HTMLElement | null, at: { x: number; y: number } | null) {
  if (!tip) return;
  if (!chart || !at) return void delete tip.dataset.follow;
  tip.dataset.follow = "";
  const c = chart.getBoundingClientRect();
  const parent = tip.offsetParent ?? chart;
  const o = parent.getBoundingClientRect();
  const p = tipAtPointer({ x: at.x - c.left, y: at.y - c.top }, { w: tip.offsetWidth, h: tip.offsetHeight }, { w: c.width, h: c.height }, pxOf(tip, "--garage-tip-offset", 12));
  const left = p.x + c.left - o.left - parent.clientLeft;
  // --tip-x is an inline-start offset, so on a right-to-left page it counts from the right
  const rtl = getComputedStyle(tip).direction === "rtl";
  tip.style.setProperty("--tip-x", `${rtl ? parent.clientWidth - left - tip.offsetWidth : left}px`);
  tip.style.setProperty("--tip-y", `${p.y + c.top - o.top - parent.clientTop}px`);
}

export type Point = { name: string; x: number; y: number };
/** A limit on one axis (y by default). side "upper" (the default): past it is above (or right of) it. "lower": below (or left of) it. */
export type Limit = { value: number; side?: "upper" | "lower"; axis?: "x" | "y" };
export type Measure = (text: string, bold?: boolean) => number;
type Axis = "x" | "y";
type Place = "axis" | "label";
/** Formats a number; step is the axis step, so a default can match its decimals. */
type Format = (v: number, axis: Axis, place: Place, step: number) => string;
type Box = { x0: number; y0: number; x1: number; y1: number };

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Only the points with a finite x and y. */
export function clean(points: readonly Point[]): Point[] {
  return points.filter((p) => p && isNum(p.x) && isNum(p.y)).map((p) => ({ name: String(p.name ?? ""), x: p.x, y: p.y }));
}

export const isPast = (p: Point, limit?: Limit) => {
  if (!limit) return false;
  const v = limit.axis === "x" ? p.x : p.y;
  return limit.side === "lower" ? v < limit.value : v > limit.value;
};

/** A round step for about `count` ticks: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** An axis that spans the values with a little room, with round ticks inside it. Points are positions, not
 *  lengths, so it starts where the data does, not at zero (never below zero for data that isn't), and its
 *  ends need not be ticks: the data fills the plot. Three ticks at least. */
export function niceAxis(values: readonly number[], count: number) {
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 1;
  if (hi === lo) {
    const d = Math.abs(lo) * 0.1 || 1;
    lo -= d;
    hi += d;
  }
  const pad = (hi - lo) * 0.05;
  lo = Math.max(lo >= 0 ? 0 : -Infinity, lo - pad);
  hi += pad;
  let n = Math.max(1, count);
  let step: number;
  let ticks: number[];
  do {
    step = niceStep(hi - lo, n);
    ticks = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) ticks.push(+(k * step).toFixed(10));
    n *= 2;
  } while (ticks.length < 3);
  return { lo, hi, step, ticks };
}

/** The least-squares line through the points, and how closely they follow it (Pearson's r). */
export function fit(points: readonly Point[]): { slope: number; intercept: number; r: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy) };
}

/** How strong a correlation is, in a word: under 0.1 "no clear", under 0.4 "weak", under 0.7 "moderate", else "strong". */
export function linkWord(r: number): string {
  const a = Math.abs(r);
  return a < 0.1 ? "no clear" : a < 0.4 ? "weak" : a < 0.7 ? "moderate" : "strong";
}

/** The order the arrow keys step in: left to right, bottom to top where x is the same. */
export const stepOrder = (points: readonly Point[]) => points.map((_, i) => i).sort((a, b) => points[a].x - points[b].x || points[a].y - points[b].y);

/** The point closest to (px, py), if it is within `reach` pixels. */
export function nearest(dots: { cx: number; cy: number }[], px: number, py: number, reach: number): number | null {
  let best: number | null = null;
  let bd = reach * reach;
  dots.forEach((d, i) => {
    const dd = (d.cx - px) ** 2 + (d.cy - py) ** 2;
    if (dd <= bd) {
      bd = dd;
      best = i;
    }
  });
  return best;
}

/** Cuts a name with an ellipsis until name and value fit in maxW. */
export function fitName(name: string, value: string, maxW: number, measure: Measure): string {
  const w = (n: string) => measure(n, true) + measure(` ${value}`);
  if (w(name) <= maxW) return name;
  let n = name;
  while (n.length > 1 && w(`${n}…`) > maxW) n = n.slice(0, -1);
  return `${n}…`;
}

/** Decimal places a set of numbers is written with, three at most. */
export function decimalsOf(values: readonly number[]): number {
  let d = 0;
  for (const v of values) {
    const s = String(v);
    const i = s.indexOf(".");
    if (i >= 0 && !s.includes("e")) d = Math.max(d, s.length - i - 1);
  }
  return Math.min(3, d);
}

const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const HALF = 7; // half a 12px text line, plus a pixel

export type Dot = { i: number; cx: number; cy: number; named: boolean; past: boolean };
export type PointLabel = Box & { i: number; name: string; value: string; x: number; y: number; anchor: "start" | "middle" | "end" };
type Ref = { x1: number; y1: number; x2: number; y2: number; text: string; tx: number; ty: number; anchor: "start" | "end"; box: Box };

/** Where everything goes for a given size. Pure, so it is tested without a browser. */
export function layout(opts: {
  points: readonly Point[];
  highlight?: readonly string[];
  limit?: Limit;
  trend?: boolean;
  width: number;
  height: number;
  measure: Measure;
  format: Format;
  names: { x: string; y: string };
  words: { limit: string; trend: (r: number) => string };
}) {
  const { highlight = [], limit, trend = false, width: W, height: H, measure, format, names, words } = opts;
  const pts = clean(opts.points);
  const named = new Set(highlight);
  const T = 24; // the y axis name sits above the plot
  const B = Math.max(T + 20, H - 40); // x ticks, then the x axis name, below it
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const yAxis = niceAxis(limit && limit.axis !== "x" ? [...ys, limit.value] : ys, Math.max(2, Math.min(6, Math.floor((B - T) / 40))));
  const yTicksRaw = yAxis.ticks.map((v) => ({ v, text: format(v, "y", "axis", yAxis.step) }));
  const L = Math.max(0, ...yTicksRaw.map((t) => measure(t.text))) + 10;
  const R = Math.max(L + 20, W - 8);
  const xAxis = niceAxis(limit?.axis === "x" ? [...xs, limit.value] : xs, Math.max(4, Math.min(8, Math.floor((R - L) / 72))));
  const xAt = (v: number) => +(L + ((v - xAxis.lo) / (xAxis.hi - xAxis.lo)) * (R - L)).toFixed(1);
  const yAt = (v: number) => +(B - ((v - yAxis.lo) / (yAxis.hi - yAxis.lo)) * (B - T)).toFixed(1);
  const yTicks = yTicksRaw.map((t) => ({ ...t, y: yAt(t.v) }));

  // bottom ticks: every one if they fit, else every second, third...
  const all = xAxis.ticks.map((v) => {
    const text = format(v, "x", "axis", xAxis.step);
    const w = measure(text);
    return { v, text, w, x: Math.min(Math.max(xAt(v), w / 2), W - w / 2) };
  });
  let every = 1;
  const pick = () => all.filter((_, k) => k % every === 0);
  while (every < all.length && pick().some((t, k, a) => k > 0 && t.x - t.w / 2 < a[k - 1].x + a[k - 1].w / 2 + 8)) every++;
  const xTicks = pick().map(({ v, text, x }) => ({ v, text, x }));

  const dots: Dot[] = pts.map((p, i) => ({ i, cx: xAt(p.x), cy: yAt(p.y), named: named.has(p.name), past: isPast(p, limit) }));
  const dotBox = (d: Dot): Box => ({ x0: d.cx - 5, y0: d.cy - 5, x1: d.cx + 5, y1: d.cy + 5 });
  const namedBoxes = dots.filter((d) => d.named).map(dotBox);
  const placed: Box[] = [];
  const inside = (b: Box) => b.x0 >= L - 2 && b.x1 <= W && b.y0 >= T - 6 && b.y1 <= B;

  let limitLine: Ref | null = null;
  if (limit) {
    const ax: Axis = limit.axis === "x" ? "x" : "y";
    const text = `${words.limit} ${format(limit.value, ax, "label", ax === "x" ? xAxis.step : yAxis.step)}`;
    const w = measure(text);
    if (ax === "y") {
      const y = yAt(limit.value);
      // above the line's right end, then below it, then the left end; not on a named point
      const tries = [[R, y - 9, "end"], [R, y + 9, "end"], [L, y - 9, "start"], [L, y + 9, "start"]] as const;
      const boxOf = ([tx, ty, a]: (typeof tries)[number]): Box => ({ x0: a === "end" ? tx - w : tx, y0: ty - HALF, x1: a === "end" ? tx : tx + w, y1: ty + HALF });
      const [tx, ty, anchor] = tries.find((c) => inside(boxOf(c)) && !namedBoxes.some((o) => hit(o, boxOf(c)))) ?? tries.find((c) => inside(boxOf(c))) ?? tries[0];
      limitLine = { x1: L, y1: y, x2: R, y2: y, text, tx, ty, anchor, box: boxOf([tx, ty, anchor]) };
    } else {
      const x = xAt(limit.value);
      const right = x + 4 + w <= W;
      const ty = T + HALF;
      limitLine = {
        x1: x, y1: T, x2: x, y2: B, text, tx: right ? x + 4 : x - 4, ty, anchor: right ? "start" : "end",
        box: right ? { x0: x + 4, y0: ty - HALF, x1: x + 4 + w, y1: ty + HALF } : { x0: x - 4 - w, y0: ty - HALF, x1: x - 4, y1: ty + HALF },
      };
    }
    placed.push(limitLine.box);
  }

  // The named points: name and values beside each, on the first free side (right, left, above, below).
  // Where none is free the values go (the tooltip and table keep them), then the label moves a line further out.
  const namedDots = dots.filter((d) => d.named).sort((a, b) => a.cx - b.cx || b.cy - a.cy);
  const labels: PointLabel[] = [];
  for (const d of namedDots) {
    const p = pts[d.i];
    const full = `${format(p.x, "x", "label", xAxis.step)}, ${format(p.y, "y", "label", yAxis.step)}`;
    const others = namedDots.filter((o) => o !== d).map(dotBox);
    const clashes = (b: Box) => [...placed, ...others].filter((o) => hit(o, b)).length;
    const tries = (value: string, dys: readonly number[]): PointLabel[] => {
      const name = fitName(p.name, value, W - L - 4, measure);
      const w = measure(name, true) + (value ? measure(` ${value}`) : 0);
      const mid = Math.min(Math.max(d.cx - w / 2, L), W - w);
      const at = (x: number, y: number, anchor: PointLabel["anchor"], x0: number): PointLabel =>
        ({ i: d.i, name, value, x, y, anchor, x0, x1: x0 + w, y0: y - HALF, y1: y + HALF });
      return [
        ...(dys.includes(0) ? [at(d.cx + 8, d.cy, "start", d.cx + 8), at(d.cx - 8, d.cy, "end", d.cx - 8 - w)] : []),
        ...dys.filter(Boolean).flatMap((dy) => [
          at(mid, d.cy + dy, "start", mid),
          at(d.cx + 4, d.cy + dy, "start", d.cx + 4),
          at(d.cx - 4, d.cy + dy, "end", d.cx - 4 - w),
        ]),
      ];
    };
    const near = [0, -15, 15];
    const far = [-30, 30];
    const tiers = [tries(full, near), tries("", near), tries(full, far), tries("", far)];
    const best =
      tiers.flat().find((b) => inside(b) && clashes(b) === 0) ??
      [...tiers.flat().filter(inside), ...tiers[0]].sort((a, b) => clashes(a) - clashes(b))[0];
    labels.push(best);
    placed.push(best);
  }

  let trendLine: (Ref & { r: number }) | null = null;
  const f = trend ? fit(pts) : null;
  if (f) {
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const yOf = (x: number) => Math.min(B, Math.max(T, yAt(f.intercept + f.slope * x)));
    const [x1, y1, x2, y2] = [xAt(lo), +yOf(lo).toFixed(1), xAt(hi), +yOf(hi).toFixed(1)];
    const text = words.trend(f.r);
    const w = measure(text);
    // A name that clears the line: above a rising line it runs left from its anchor (the line falls away
    // there), below it runs right; mirrored for a falling line. Tried at the ends first, then along the line,
    // a line further out last. Of the free spots the one over the fewest points wins; never on a label or a
    // named point. With no free spot the name is left out: the line stays, and the legend and sentence say it.
    const up = f.slope >= 0 ? -1 : 1;
    const tries = [1, 0, 0.75, 0.25, 0.5].flatMap((at) => {
      const px = x1 + (x2 - x1) * at;
      const py = y1 + (y2 - y1) * at;
      return ([["end", up], ["start", -up]] as const).flatMap(([anchor, side]) => {
        const x0 = Math.min(Math.max(anchor === "end" ? px - w : px, L), W - w);
        return [1, 2.4].map((far) => {
          const ty = py + 10 * far * side;
          return { near: far === 1, tx: anchor === "end" ? x0 + w : x0, ty, anchor, box: { x0, y0: ty - HALF, x1: x0 + w, y1: ty + HALF } };
        });
      });
    });
    // a name pushed in from the edge can still slide across the line
    const across = (b: Box) => {
      for (let x = Math.max(b.x0, x1); x <= Math.min(b.x1, x2); x += 2) {
        const y = y1 + ((y2 - y1) * (x - x1)) / (x2 - x1 || 1);
        if (y >= b.y0 && y <= b.y1) return true;
      }
      return false;
    };
    const free = (b: Box) => inside(b) && !across(b) && ![...placed, ...namedBoxes].some((o) => hit(o, b));
    // of the free spots beside the line (a line further out only if none is free), the one over the fewest points
    const covers = (b: Box) => dots.filter((d) => hit(dotBox(d), b)).length;
    const least = (ts: typeof tries) => ts.reduce<(typeof tries)[number] | undefined>((a, t) => (!a || covers(t.box) < covers(a.box) ? t : a), undefined);
    const open = tries.filter((t) => free(t.box));
    const c = least(open.filter((t) => t.near)) ?? least(open) ?? { tx: 0, ty: 0, anchor: "end" as const, box: { x0: 0, y0: 0, x1: 0, y1: 0 }, gone: true };
    trendLine = { x1, y1, x2, y2, text: "gone" in c ? "" : text, tx: c.tx, ty: c.ty, anchor: c.anchor, box: c.box, r: f.r };
    placed.push(trendLine.box);
  }

  return { L, R, T, B, xAt, yAt, xTicks, yTicks, dots, labels, trendLine, limitLine, xName: { x: R, y: H - 4, text: names.x }, yName: { x: 0, y: 10, text: names.y } };
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The chart in one sentence, for screen readers: the ranges, the link, the named points, the limit. */
export function describe(
  points: readonly Point[],
  names: { x: string; y: string },
  highlight: readonly string[] = [],
  limit?: Limit,
  f: (v: number, axis: Axis) => string = (v) => String(v),
): string {
  const pts = clean(points);
  const n = pts.length;
  if (!n) return "Scatter plot, no points yet.";
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let out = `Scatter plot of ${n} ${n === 1 ? "point" : "points"}. ${names.x} from ${f(Math.min(...xs), "x")} to ${f(Math.max(...xs), "x")}, ${names.y} from ${f(Math.min(...ys), "y")} to ${f(Math.max(...ys), "y")}.`;
  const line = fit(pts);
  if (line) {
    const word = linkWord(line.r);
    out +=
      word === "no clear"
        ? ` No clear link between ${names.x} and ${names.y} (r ${line.r.toFixed(2)}).`
        : ` ${names.y} tends to ${line.r > 0 ? "rise" : "fall"} with ${names.x}, a ${word} link (r ${line.r.toFixed(2)}).`;
  }
  const side = limit?.side === "lower" ? "under" : "over";
  for (const name of highlight) {
    const p = pts.find((q) => q.name === name);
    if (p) out += ` ${name}: ${f(p.x, "x")}, ${f(p.y, "y")}${isPast(p, limit) ? `, ${side} the limit` : ""}.`;
  }
  if (limit) {
    const ax: Axis = limit.axis === "x" ? "x" : "y";
    const k = pts.filter((p) => isPast(p, limit)).length;
    const head = `${names[ax]} limit ${f(limit.value, ax)}`;
    out += k ? ` ${head}: ${k} ${k === 1 ? "point" : "points"} ${side} it.` : ` ${head}. Nothing is ${side} it.`;
  }
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type ScatterPlotLabels = {
  /** Name of the limit line, before its value. */
  limit: string;
  /** Name of the trend line at its end, from the correlation r. */
  trend: (r: number) => string;
  /** Tooltip note and table cell for a point past the limit. */
  past: (limit: Limit) => string;
  /** Tooltip note when other points sit on the same spot. */
  more: (n: number) => string;
  /** Caption of the table screen readers can walk through, and its first column. */
  table: string;
  point: string;
  /** The sentence screen readers hear for the whole chart; f formats a number as the labels do. */
  summary: (points: readonly Point[], names: { x: string; y: string }, highlight: readonly string[], limit: Limit | undefined, f: (v: number, axis: Axis) => string) => string;
};

export const SCATTER_PLOT_LABELS: ScatterPlotLabels = {
  limit: "Limit",
  trend: (r) => `${cap(linkWord(r))} link, r ${r.toFixed(2)}`,
  past: (limit) => `${limit.side === "lower" ? "under" : "over"} the limit`,
  more: (n) => `${n} more here`,
  table: "Every point",
  point: "Name",
  summary: describe,
};

export type ScatterPlotProps = {
  /** One entry per point: a name for the tooltip and two numbers. */
  data: readonly Point[];
  /** What x and y measure, written on the axes: "Price per night", "Guest rating". */
  xName?: string;
  yName?: string;
  /** The point or points the question names: drawn in the accent, each with its name and values beside it. */
  highlight?: string | readonly string[];
  /** A limit on y (or x): points past it turn red. */
  limit?: Limit;
  /** Draws the least-squares line through the points, named with how strong the link is. */
  trend?: boolean;
  /** Number format; axis is "x" or "y", place is "axis" or "label". Defaults to the decimals your data has. */
  format?: (v: number, axis: Axis, place: Place) => string;
  /** Your own words for the chart: limit and trend names, tooltip notes, the table, the screen-reader sentence. */
  labels?: Partial<ScatterPlotLabels>;
  /** Total height in px, axes included. */
  height?: number;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

const GLIDE_MS = 500;
/** A curve token read from the chart (cubic-bezier() or linear), as progress over time from 0 to 1. */
function curveOf(el: Element | null, name: string, fallback: string): (x: number) => number {
  const v = (el ? getComputedStyle(el).getPropertyValue(name).trim() : "") || fallback;
  if (v === "linear" || v.startsWith("linear(")) return (x) => x;
  const named: Record<string, string> = { ease: "cubic-bezier(.25,.1,.25,1)", "ease-in": "cubic-bezier(.42,0,1,1)", "ease-out": "cubic-bezier(0,0,.58,1)", "ease-in-out": "cubic-bezier(.42,0,.58,1)" };
  const p = (named[v] ?? v).match(/^cubic-bezier\(([^)]*)\)$/)?.[1].split(",").map(Number);
  if (!p || p.length !== 4 || p.some((n) => !Number.isFinite(n))) return curveOf(null, name, fallback);
  const [x1, y1, x2, y2] = p;
  const at = (a: number, b: number, t: number) => 3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t;
  const slope = (a: number, b: number, t: number) => 3 * a * (1 - t) * (1 - t) + 6 * (b - a) * (1 - t) * t + 3 * (1 - b) * t * t;
  return (x) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - (at(x1, x2, t) - x) / d));
    }
    return at(y1, y2, t);
  };
}
const SETTLE = "cubic-bezier(.22,1,.36,1)";
/** A duration token read from the chart ("0.5s" or "500ms"), else the default. */
function msOf(el: Element | null, name: string, fallback: number): number {
  const v = el ? getComputedStyle(el).getPropertyValue(name).trim() : "";
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : n * 1000) : fallback;
}
const REACH = 24; // hover picks the nearest point within this many pixels

/** The host's font and the two weights the CSS draws with: a --garage-weight token set above the chart wins. */
type Font = { family: string; regular: string; strong: string };
const FONT: Font = { family: "sans-serif", regular: "400", strong: "600" };
function fontOf(el: Element): Font {
  const cs = getComputedStyle(el);
  return {
    family: cs.fontFamily,
    regular: cs.getPropertyValue("--garage-weight").trim() || FONT.regular,
    strong: cs.getPropertyValue("--garage-weight-strong").trim() || FONT.strong,
  };
}

let canvas: CanvasRenderingContext2D | null | undefined;
/** Text width at 12px in the chart's own font, plus 2px to spare. */
function measureIn(font: Font): Measure {
  return (s, bold) => {
    if (canvas === undefined) canvas = document.createElement("canvas").getContext("2d");
    if (!canvas) return s.length * 7;
    canvas.font = `${bold ? font.strong : font.regular} 12px ${font.family}`;
    return canvas.measureText(s).width + 2;
  };
}
type Model = { points: readonly Point[]; limit?: Limit };

function mixModel(a: Model, b: Model, t: number): Model {
  const mix = (p: number, q: number) => p + (q - p) * t;
  if (a.points.length !== b.points.length) return b;
  return {
    points: b.points.map((p, i) => ({ name: p.name, x: mix(a.points[i].x, p.x), y: mix(a.points[i].y, p.y) })),
    limit: b.limit && a.limit && a.limit.axis === b.limit.axis ? { ...b.limit, value: mix(a.limit.value, b.limit.value) } : b.limit,
  };
}

/** New data glides from what is on screen. */
function useGlide(target: Model, still: boolean, el: { current: Element | null }): Model {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (still) {
      from.current = target;
      return;
    }
    const start = from.current;
    if (start === target) return;
    // at least 1ms, so a 0s token lands on the next frame instead of dividing by zero
    const ms = Math.max(1, msOf(el.current, "--garage-duration-move", GLIDE_MS));
    const ease = curveOf(el.current, "--garage-ease-settle", SETTLE);
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      const m = k === 1 ? target : mixModel(start, target, ease(k));
      from.current = m;
      setShown(m);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, still, el]);
  return still ? target : shown;
}

export function ScatterPlot({ data, xName = "x", yName = "y", highlight, limit, trend = false, format, labels, height = 280, className, replayKey = 0 }: ScatterPlotProps) {
  const t = labels ? { ...SCATTER_PLOT_LABELS, ...labels } : SCATTER_PLOT_LABELS;
  const wrap = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipBox.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipBox.current, mouse.current));
  const [font, setFont] = useState(FONT);
  const [w, setW] = useState(0);
  const [still, setStill] = useState(false);
  const [phase, setPhase] = useState<"wait" | "play" | "done">("wait");
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);

  // The target changes only when the content does, so fresh array literals
  // on every parent render don't restart the glide.
  const key = JSON.stringify([data, limit ?? null]);
  const make = (): Model => ({ points: clean(data), limit: limit && isNum(limit.value) ? limit : undefined });
  const [target, setTarget] = useState<Model>(make);
  const [targetKey, setTargetKey] = useState(key);
  if (key !== targetKey) {
    setTargetKey(key);
    setTarget(make());
  }
  const m = useGlide(target, still, wrap);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setFont(fontOf(el));
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => setStill(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPhase("play");
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
      io.disconnect();
    };
  }, []);

  // Once the entrance has played, later points appear without its delay.
  useEffect(() => {
    if (phase !== "play") return;
    const id = setTimeout(() => setPhase("done"), 1200);
    return () => clearTimeout(id);
  }, [phase, run]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  // Measured text, so labels never collide.
  const measure = measureIn(font);

  const pts = target.points;
  const hl = highlight == null ? [] : Array.isArray(highlight) ? highlight : [highlight];
  const dp = (axis: Axis) => decimalsOf([...pts.map((p) => p[axis]), ...(target.limit && (target.limit.axis ?? "y") === axis ? [target.limit.value] : [])]);
  const dpx = dp("x");
  const dpy = dp("y");
  const fmt: Format = (v, axis, place, step) => (format ? format(v, axis, place) : v.toFixed(place === "axis" ? decimalsOf([step]) : axis === "x" ? dpx : dpy));
  const f = (v: number, axis: Axis) => fmt(v, axis, "label", 1);
  const names = { x: xName, y: yName };
  const lay = w > 0 ? layout({ points: m.points, highlight: hl, limit: m.limit, trend, width: w, height, measure, format: fmt, names, words: { limit: t.limit, trend: t.trend } }) : null;
  const label = t.summary(data, names, hl, target.limit, f);
  const order = stepOrder(pts);

  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    if (!lay) return;
    const r = e.currentTarget.getBoundingClientRect();
    setByKey(false);
    setActive(nearest(lay.dots, e.clientX - r.left, e.clientY - r.top, REACH));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!order.length) return;
    const at = active == null ? -1 : order.indexOf(active);
    const start = order.find((i) => hl.includes(pts[i].name)) ?? order[0];
    let next: number | null | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = at < 0 ? start : order[Math.min(order.length - 1, at + 1)];
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = at < 0 ? start : order[Math.max(0, at - 1)];
    else if (e.key === "Home") next = order[0];
    else if (e.key === "End") next = order[order.length - 1];
    else if (e.key === "Escape") next = null;
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  const cur = lay && active != null && active < lay.dots.length ? lay.dots[active] : null;
  const p = cur ? m.points[cur.i] : null;
  const shared = cur && lay ? lay.dots.filter((d) => d !== cur && Math.abs(d.cx - cur.cx) < 3 && Math.abs(d.cy - cur.cy) < 3).length : 0;
  const note = p && isPast(p, m.limit) ? t.past(m.limit!) : "";
  const tipRight = cur != null && cur.cx > w / 2;
  const tipBelow = cur != null && lay != null && cur.cy < (lay.T + lay.B) / 2;
  // the point's values in pills on both axes; tick labels they would cover step aside
  const pills = lay && cur && p ? (() => {
    const xt = fmt(p.x, "x", "label", 1);
    const yt = fmt(p.y, "y", "label", 1);
    const xw = measure(xt, true) + 14;
    const yw = Math.min(measure(yt, true) + 14, Math.max(lay.L - 2, measure(yt, true) + 14));
    return { xt, yt, xw, yw, x: Math.min(Math.max(cur.cx, xw / 2), w - xw / 2), y: cur.cy };
  })() : null;
  const coveredX = (tx: number, text: string) => pills != null && Math.abs(tx - pills.x) < (measure(text) + pills.xw) / 2 + 4;
  const coveredY = (ty: number) => pills != null && Math.abs(ty - pills.y) < 18;
  const cell = (q: Point, axis: Axis) => `${f(q[axis], axis)}${target.limit && (target.limit.axis ?? "y") === axis && isPast(q, target.limit) ? `, ${t.past(target.limit)}` : ""}`;
  const colour = (d: Dot) => (d.past ? "var(--scp-over)" : d.named ? "var(--scp-highlight)" : "var(--scp-dot)");
  const cls = ["scp", phase === "wait" && !still ? "scp-wait" : "", phase === "play" && !still ? "scp-play" : "", className ?? ""].filter(Boolean).join(" ");
  // gray first, then red, then the named points on top
  const drawn = lay ? [...lay.dots].sort((a, b) => +a.named - +b.named || +a.past - +b.past) : [];

  return (
    <div ref={wrap} className={cls} style={{ height }} role="group" aria-label={label} tabIndex={0} onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow} onBlur={() => setActive(null)}>
      <style href="scp-scatter-plot" precedence="default">{SCATTER_PLOT_CSS}</style>
      {lay && (
        <svg
          viewBox={`0 0 ${w} ${height}`}
          width={w}
          height={height}
          aria-hidden="true"
          onPointerMove={onPoint}
          onPointerDown={onPoint}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        >
          <g key={run}>
            {lay.yTicks.map((k) => (
              <g key={`y${k.v}`}>
                <line x1={lay.L} x2={lay.R} y1={k.y} y2={k.y} stroke="var(--scp-grid)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
                <text className="scp-num" x={lay.L - 8} y={k.y} dy="0.32em" textAnchor="end" opacity={coveredY(k.y) ? 0 : 1}>{k.text}</text>
              </g>
            ))}
            {lay.xTicks.map((k) => (
              <g key={`x${k.v}`}>
                <line x1={lay.xAt(k.v)} x2={lay.xAt(k.v)} y1={lay.T} y2={lay.B} stroke="var(--scp-grid)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
                <text className="scp-num" x={k.x} y={lay.B + 18} textAnchor="middle" opacity={coveredX(k.x, k.text) ? 0 : 1}>{k.text}</text>
              </g>
            ))}
            <line x1={lay.L} x2={lay.R} y1={lay.B} y2={lay.B} stroke="var(--scp-axis)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
            <text className="scp-axis-name" x={lay.yName.x} y={lay.yName.y} dy="0.32em">{lay.yName.text}</text>
            <text className="scp-axis-name" x={lay.xName.x} y={lay.xName.y} textAnchor="end">{lay.xName.text}</text>
            {lay.limitLine && (
              <g className="scp-late">
                <line x1={lay.limitLine.x1} x2={lay.limitLine.x2} y1={lay.limitLine.y1} y2={lay.limitLine.y2} stroke="var(--scp-limit)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} strokeDasharray="4 3" />
                <text className="scp-halo scp-muted" x={lay.limitLine.tx} y={lay.limitLine.ty} dy="0.32em" textAnchor={lay.limitLine.anchor}>{lay.limitLine.text}</text>
              </g>
            )}
            {cur && (
              <path className="scp-guide" d={`M${lay.L},${cur.cy}H${cur.cx}V${lay.B}`} fill="none" stroke="var(--scp-crosshair)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
            )}
            {drawn.map((d) => (
              <circle
                key={d.i}
                className={d.named || d.past ? "scp-mark" : "scp-mark scp-dot"}
                style={{
                  animationDelay: `${Math.round(((d.cx - lay.L) / Math.max(1, lay.R - lay.L)) * 400)}ms`,
                  strokeWidth: d.named ? "var(--garage-stroke-strong,2px)" : "var(--garage-stroke-line,1.5px)",
                }}
                cx={d.cx}
                cy={d.cy}
                r={d.named ? 5 : 4}
                fill={colour(d)}
                stroke="var(--scp-surface)"
              />
            ))}
            {lay.trendLine && (
              <g className="scp-late">
                <line x1={lay.trendLine.x1} y1={lay.trendLine.y1} x2={lay.trendLine.x2} y2={lay.trendLine.y2} stroke="var(--scp-trend)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                {lay.trendLine.text && (
                  <text className="scp-halo scp-muted" x={lay.trendLine.tx} y={lay.trendLine.ty} dy="0.32em" textAnchor={lay.trendLine.anchor}>{lay.trendLine.text}</text>
                )}
              </g>
            )}
            {lay.labels.map((b) => (
              <text key={b.i} className="scp-halo scp-late" x={b.x} y={b.y} dy="0.32em" textAnchor={b.anchor}>
                <tspan className="scp-strong">{b.name}</tspan>
                {b.value && <tspan className="scp-muted"> {b.value}</tspan>}
              </text>
            ))}
            {cur && <circle cx={cur.cx} cy={cur.cy} r={6} fill={colour(cur)} stroke="var(--scp-text-strong)" style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} />}
            {pills && (
              <g className="scp-pill">
                <rect x={pills.x - pills.xw / 2} y={lay.B + 4} width={pills.xw} height={20} rx={10} />
                <text x={pills.x} y={lay.B + 18} textAnchor="middle">{pills.xt}</text>
                <rect x={Math.max(0, lay.L - 4 - pills.yw)} y={pills.y - 10} width={pills.yw} height={20} rx={10} />
                <text x={Math.max(0, lay.L - 4 - pills.yw) + pills.yw / 2} y={pills.y} dy="0.32em" textAnchor="middle">{pills.yt}</text>
              </g>
            )}
          </g>
        </svg>
      )}
      {lay && cur && p && (
        <div ref={tipBox}
          className="scp-tip"
          style={{
            left: cur.cx,
            top: cur.cy,
            transform: `translate(${tipRight ? "calc(-100% - var(--garage-tip-offset,12px))" : "var(--garage-tip-offset,12px)"},${tipBelow ? "var(--garage-tip-offset,12px)" : "calc(-100% - var(--garage-tip-offset,12px))"})`,
          }}
          aria-hidden="true"
        >
          <span className="scp-tip-title">{p.name}</span>
          <span className="scp-tip-row">
            <i style={{ background: colour(cur) }} />
            {xName}
            <em>{f(p.x, "x")}</em>
          </span>
          <span className="scp-tip-row">
            <i style={{ background: colour(cur) }} />
            {yName}
            <em>{f(p.y, "y")}</em>
          </span>
          {note && <small>{note}</small>}
          {shared > 0 && <small>{t.more(shared)}</small>}
        </div>
      )}
      <span className="scp-sr" aria-live="polite">
        {byKey && p ? `${p.name}. ${xName} ${f(p.x, "x")}. ${yName} ${f(p.y, "y")}.${note ? ` ${note}.` : ""}${shared ? ` ${t.more(shared)}.` : ""}` : ""}
      </span>
      {/* a caption sits outside its table's box, so hiding the table alone leaves it on screen */}
      <div className="scp-sr">
        <table>
          <caption>{t.table}</caption>
          <thead>
            <tr>
              <th scope="col">{t.point}</th>
              <th scope="col">{xName}</th>
              <th scope="col">{yName}</th>
            </tr>
          </thead>
          <tbody>
            {order.map((i) => (
              <tr key={i}>
                <th scope="row">{pts[i].name}</th>
                <td>{cell(pts[i], "x")}</td>
                <td>{cell(pts[i], "y")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// One gray for every point, one accent for the points the question names,
// red only past the limit (checked for colour-blind separation in both modes).
// Gray points are see-through and ringed in the surface colour, so a crowd
// reads as a darker patch and each point keeps its edge. Defaults sit in
// :where() so any class on the chart (className) can set the variables;
// scp-dark, or a shadcn-style .dark ancestor, switches the preset.
// --scp-surface is the ring around points: set it to your background.
export const SCATTER_PLOT_CSS = `
:where(.scp,.scp-theme){
  --scp-grid:var(--garage-grid,#eceef1);--scp-axis:var(--garage-axis,#c4c8cf);--scp-dot:#6b7280;--scp-dot-opacity:.8;--scp-highlight:var(--garage-accent,#2563eb);--scp-over:var(--garage-over,#dc2626);
  --scp-trend:#4b5563;--scp-limit:var(--garage-text,#374151);--scp-crosshair:#9ca3af;--scp-surface:var(--garage-surface,#ffffff);
  --scp-text:var(--garage-text,#374151);--scp-text-muted:var(--garage-text-muted,#6b7280);--scp-text-strong:var(--garage-text-strong,#111827);
  --scp-tip-bg:var(--garage-tip-bg,#ffffff);--scp-tip-text:var(--garage-tip-text,#111827);--scp-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.scp{
  position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);
  -webkit-tap-highlight-color:transparent;
}
.scp:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--scp-highlight);border-radius:var(--garage-radius,8px)}
.scp svg{display:block;overflow:visible;font:inherit;touch-action:pan-y}
.scp text{font-size:12px;fill:var(--scp-text)}
.scp .scp-num{fill:var(--scp-text-muted);font-variant-numeric:tabular-nums}
.scp .scp-axis-name{fill:var(--scp-text)}
.scp .scp-muted{fill:var(--scp-text-muted)}
.scp .scp-strong{font-weight:var(--garage-weight-strong,600);fill:var(--scp-text-strong)}
.scp .scp-halo{paint-order:stroke;stroke:var(--scp-surface);stroke-width:var(--garage-halo,4px);stroke-linejoin:round}
.scp .scp-dot{fill-opacity:var(--scp-dot-opacity)}
.scp .scp-mark{transform-box:fill-box;transform-origin:center}
.scp-wait .scp-mark,.scp-wait .scp-late{opacity:0}
.scp-play .scp-mark{animation:scp-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.scp-play .scp-late{animation:scp-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes scp-pop{from{opacity:0;transform:scale(.4)}}
@keyframes scp-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.scp-play .scp-mark,.scp-play .scp-late{animation:none}}
.scp-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--scp-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--scp-tip-bg);color:var(--scp-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.scp-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.scp-tip-title{opacity:var(--garage-tip-note,.6)}
.scp-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.scp-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.scp-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.scp-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.scp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.scp .scp-pill rect{fill:var(--scp-text-strong)}
.scp .scp-pill text{fill:var(--scp-surface);font-weight:var(--garage-weight-strong,600)}
:where(.scp-dark .scp,.scp.scp-dark,.scp-dark .scp-theme,.scp-theme.scp-dark,.dark .scp,.dark .scp-theme){
  --scp-grid:var(--garage-grid-dark,#26282c);--scp-axis:var(--garage-axis-dark,#4b5058);--scp-dot:#9ca3af;--scp-dot-opacity:.7;--scp-highlight:var(--garage-accent-dark,#4f8ff7);--scp-over:var(--garage-over-dark,#ef4444);
  --scp-trend:#c4c8cf;--scp-limit:var(--garage-text-dark,#d1d5db);--scp-crosshair:#6b7280;--scp-surface:var(--garage-surface-dark,#1a1b1e);
  --scp-text:var(--garage-text-dark,#d1d5db);--scp-text-muted:var(--garage-text-muted-dark,#9ca3af);--scp-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --scp-tip-bg:var(--garage-tip-bg-dark,#232428);--scp-tip-text:var(--garage-tip-text-dark,#f3f4f6);--scp-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
@media (forced-colors:active){
.scp{--garage-tip-note:1!important}
.scp,.scp-theme{--scp-grid:GrayText!important;--scp-axis:CanvasText!important;--scp-dot:CanvasText!important;--scp-highlight:Highlight!important;--scp-over:LinkText!important;--scp-trend:CanvasText!important;--scp-limit:CanvasText!important;--scp-crosshair:CanvasText!important;--scp-surface:Canvas!important;--scp-text:CanvasText!important;--scp-text-muted:CanvasText!important;--scp-text-strong:CanvasText!important;--scp-tip-bg:Canvas!important;--scp-tip-text:CanvasText!important;--scp-tip-border:CanvasText!important}
.scp{forced-color-adjust:none}
.scp .scp-pill rect{stroke:CanvasText}
}
`;
