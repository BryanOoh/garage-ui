"use client";
// Line chart · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/line-chart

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

export type Series = { name: string; values: readonly (number | null)[] };
/** A limit line. side "upper" (the default): above it is past the limit. "lower": below it is. */
export type Limit = { value: number; side?: "upper" | "lower" };
export type Measure = (text: string, bold?: boolean) => number;
/** Something that happened at one of the x points: a release, a data change. */
export type ChartEvent = { at: string; label: string };

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Every series cut or padded to the length of x; anything that isn't a finite number becomes a gap. */
export function clean(x: readonly string[], series: readonly Series[]): Series[] {
  return series.map((s) => ({ name: s.name, values: x.map((_, i) => (isNum(s.values[i]) ? (s.values[i] as number) : null)) }));
}

export const isPast = (v: number | null, limit?: Limit) =>
  v != null && limit != null && (limit.side === "lower" ? v < limit.value : v > limit.value);

/** A round step for about `count` ticks: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** The value axis: from zero (lower for negative data) to a round number past every value and the limit.
 *  One tick per 40px of plot height, five at most. */
export function valueAxis(values: readonly number[], limit: number | undefined, plotH: number) {
  const all = limit != null ? [...values, limit] : values;
  const lo0 = Math.min(0, ...all);
  let hi0 = Math.max(0, ...all);
  if (hi0 === lo0) hi0 = lo0 + 1;
  const count = Math.max(1, Math.min(5, Math.floor(plotH / 40)));
  const step = niceStep(hi0 - lo0, count);
  const lo = Math.floor(lo0 / step) * step;
  const hi = Math.ceil(hi0 / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, step, ticks };
}

/** Pushes label centres at least `gap` apart, keeping them between top and bottom where they fit. Same order in, same order out. */
export function spreadLabels(ys: readonly number[], gap: number, top: number, bottom: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = order.map((o) => Math.min(Math.max(o.y, top), bottom));
  for (let k = 1; k < out.length; k++) out[k] = Math.max(out[k], out[k - 1] + gap);
  for (let k = out.length - 1; k >= 0; k--) {
    const limit = k === out.length - 1 ? bottom : out[k + 1] - gap;
    out[k] = Math.max(top, Math.min(out[k], limit));
  }
  const res = new Array<number>(ys.length);
  order.forEach((o, k) => (res[o.i] = out[k]));
  return res;
}

/** Cuts a name with an ellipsis until name and value fit in maxW. */
export function fitName(name: string, value: string, maxW: number, measure: Measure): string {
  const w = (n: string) => measure(n, true) + measure(` ${value}`);
  if (w(name) <= maxW) return name;
  let n = name;
  while (n.length > 1 && w(`${n}…`) > maxW) n = n.slice(0, -1);
  return `${n}…`;
}

/** Cuts text with an ellipsis until it fits in maxW; "" when not even one letter does. */
export function fitText(text: string, maxW: number, measure: Measure): string {
  if (measure(text) <= maxW) return text;
  let t = text;
  while (t.length > 1 && measure(`${t}…`) > maxW) t = t.slice(0, -1);
  return measure(`${t}…`) <= maxW ? `${t}…` : "";
}

/** The events that land on an x point, one per point (names joined), in x order. */
export function eventsAt(x: readonly string[], events: readonly ChartEvent[] = []) {
  const at = new Map<number, string[]>();
  for (const e of events) {
    const i = x.indexOf(e.at);
    if (i >= 0 && e.label) at.set(i, [...(at.get(i) ?? []), e.label]);
  }
  return [...at.entries()].sort((a, b) => a[0] - b[0]).map(([i, l]) => ({ i, label: l.join(", ") }));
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

/** Formats a number; step is the axis step, so a default can match its decimals. */
type Format = (v: number, place: "axis" | "label", step: number) => string;

export type EndLabel = { key: string; series: number; name: string; value: string; y: number; px: number; py: number };

/** Where everything goes for a given size. Pure, so it is tested without a browser. */
export function layout(opts: {
  x: readonly string[];
  series: readonly Series[];
  limit?: Limit;
  width: number;
  height: number;
  measure: Measure;
  format: Format;
  limitWord: string;
  /** The last point is still being counted: its segment is drawn apart, dashed. */
  partialLast?: boolean;
  events?: readonly ChartEvent[];
}) {
  const { x, series, limit, width: W, height: H, measure, format, limitWord, partialLast = false } = opts;
  const n = x.length;
  const marks = eventsAt(x, opts.events);
  // events get a band of their own above the plot, for their names
  const T = marks.length ? 28 : 10;
  const B = Math.max(T + 1, H - 30);
  const values = series.flatMap((s) => s.values.filter(isNum));
  const axis = valueAxis(values, limit?.value, B - T);
  const yAt = (v: number) => +(B - ((v - axis.lo) / (axis.hi - axis.lo)) * (B - T)).toFixed(1);
  const yTicks = axis.ticks.map((v) => ({ v, y: yAt(v), text: format(v, "axis", axis.step) }));
  const L = Math.max(...yTicks.map((t) => measure(t.text)), 0) + 10;

  // the right column: every line named at its end, and the limit
  type Raw = { key: string; series: number; name: string; value: string; py: number; px: number };
  const raw: Raw[] = [];
  series.forEach((s, k) => {
    let last = -1;
    s.values.forEach((v, i) => isNum(v) && (last = i));
    if (last >= 0) raw.push({ key: `s${k}`, series: k, name: s.name, value: format(s.values[last] as number, "label", axis.step), py: yAt(s.values[last] as number), px: last });
  });
  if (limit) raw.push({ key: "limit", series: -1, name: limitWord, value: format(limit.value, "label", axis.step), py: yAt(limit.value), px: n - 1 });
  const wide = Math.max(0, ...raw.map((r) => measure(r.name, r.series >= 0) + measure(` ${r.value}`)));
  const colW = raw.length ? Math.min(wide, Math.max(48, W * 0.36)) + 2 : 0;
  const R = Math.max(L + 1, W - colW - (raw.length ? 12 : 4));
  const x0 = L + 6;
  const xAt = (i: number) => +(n <= 1 ? (x0 + R) / 2 : x0 + (i * (R - x0)) / (n - 1)).toFixed(1);

  const ys = spreadLabels(raw.map((r) => r.py), 16, T, B);
  const ends: EndLabel[] = raw.map((r, k) => ({
    ...r,
    name: fitName(r.name, r.value, colW, measure),
    y: ys[k],
    px: n ? xAt(r.px) : R,
  }));

  // x labels: as many as fit, counted back from the latest
  const xw = x.map((s) => measure(s));
  const slot = n > 1 ? (R - x0) / (n - 1) : Infinity;
  const every = Math.max(1, Math.ceil((Math.max(0, ...xw) + 12) / slot));
  const xTicks = x
    .map((text, i) => ({ i, text, w: xw[i] }))
    .filter((t) => (n - 1 - t.i) % every === 0)
    .map((t) => ({ i: t.i, text: t.text, x: Math.min(Math.max(xAt(t.i), t.w / 2), W - t.w / 2) }));

  const cut = partialLast && n > 1 ? n - 1 : n;
  const paths = series.map((s) => {
    let d = "";
    let pen = false;
    s.values.slice(0, cut).forEach((v, i) => {
      if (!isNum(v)) return void (pen = false);
      d += `${pen ? "L" : "M"}${xAt(i)},${yAt(v)}`;
      pen = true;
    });
    return d;
  });
  // the segment into a point still being counted
  const tails = series.map((s) => {
    const a = s.values[n - 2];
    const b = s.values[n - 1];
    return cut < n && isNum(a) && isNum(b) ? `M${xAt(n - 2)},${yAt(a)}L${xAt(n - 1)},${yAt(b)}` : "";
  });

  // each event's name starts beside its line and stops before the next one
  const events = marks.map((e, k) => {
    const ex = xAt(e.i);
    const room = (k + 1 < marks.length ? xAt(marks[k + 1].i) - 8 : W) - (ex + 5);
    return { i: e.i, x: ex, label: e.label, text: fitText(e.label, room, measure) };
  });

  return { L, R, T, B, x0, xAt, yAt, yTicks, xTicks, ends, paths, tails, events, limitY: limit ? yAt(limit.value) : null };
}

const list = (a: readonly string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

/** The chart in one sentence, for screen readers. */
export function describe(
  x: readonly string[],
  series: readonly Series[],
  limit?: Limit,
  f: (v: number) => string = String,
  partialLast = false,
  more: { events?: readonly ChartEvent[]; limitWord?: string } = {},
): string {
  const s = clean(x, series);
  const n = x.length;
  const head = `Line chart, ${s.length} ${s.length === 1 ? "line" : "lines"}${n ? `, ${x[0]} to ${x[n - 1]}` : ""}.`;
  if (!s.some((se) => se.values.some(isNum))) return `${head} No values yet.`;
  const parts = s.map((se) => {
    const at = se.values.flatMap((v, i) => (isNum(v) ? [i] : []));
    if (!at.length) return `${se.name}: no values.`;
    const v = se.values as number[];
    const top = at.reduce((a, b) => (v[b] > v[a] ? b : a));
    return `${se.name} from ${f(v[at[0]])} to ${f(v[at[at.length - 1]])}, highest ${f(v[top])} at ${x[top]}.`;
  });
  let out = `${head} ${parts.join(" ")}`;
  if (limit) {
    const word = limit.side === "lower" ? "under" : "over";
    const past = s.flatMap((se) => {
      const at = x.filter((_, i) => isPast(se.values[i], limit));
      return at.length ? [`${se.name} at ${list(at)}`] : [];
    });
    out += ` ${more.limitWord ?? "Limit"} ${f(limit.value)}. ${past.length ? `${word[0].toUpperCase()}${word.slice(1)} it: ${past.join("; ")}.` : `Nothing is ${word} it.`}`;
  }
  const ev = eventsAt(x, more.events);
  if (ev.length) out += ` ${ev.length === 1 ? "Event" : "Events"}: ${list(ev.map((e) => `${e.label} at ${x[e.i]}`))}.`;
  if (partialLast && n) out += ` ${x[n - 1]} is still being counted.`;
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type LineChartLabels = {
  /** Name of the limit line, at its right end. */
  limit: string;
  /** Tooltip value of a gap in the data. */
  noValue: string;
  /** Tooltip note naming the lines past the limit at that point. */
  past: (names: string[], limit: Limit) => string;
  /** After a value in the data table when it is past the limit. */
  pastCell: (limit: Limit) => string;
  /** After the latest point's name when partialLast is set. */
  soFar: string;
  /** Caption and first column heading of the table screen readers can walk through. */
  table: string;
  point: string;
  /** The sentence screen readers hear for the whole chart; f formats a number as the labels do. */
  summary: (
    x: readonly string[],
    series: readonly Series[],
    limit: Limit | undefined,
    f: (v: number) => string,
    partialLast: boolean,
    more: { events?: readonly ChartEvent[]; limitWord?: string },
  ) => string;
};

export const LINE_CHART_LABELS: LineChartLabels = {
  limit: "Limit",
  noValue: "No value",
  past: (names, limit) => `${list(names)} ${limit.side === "lower" ? "under" : "over"} the limit`,
  pastCell: (limit) => `${limit.side === "lower" ? "under" : "over"} the limit`,
  soFar: "so far",
  table: "Every value",
  point: "Point",
  summary: describe,
};

export type LineChartProps = {
  /** The points along the bottom, oldest first: dates, weeks, builds. */
  x: readonly string[];
  /** One entry per line, one value per x. null leaves a gap. */
  series: readonly Series[];
  /** The line the answer is about, drawn in the accent. Defaults to the first series; the rest are gray. */
  focus?: string;
  limit?: Limit;
  /** The latest point is still being counted (this week so far): its segment is dashed and its dot hollow. */
  partialLast?: boolean;
  /** Things that happened at an x point, drawn as a thin line with the name above: a release, a data change. */
  events?: readonly ChartEvent[];
  /** Number format; place is "axis" or "label". Defaults to the decimals your data has. */
  format?: (v: number, place: "axis" | "label") => string;
  /** Your own words for the chart: limit name, tooltip note, screen-reader sentence. */
  labels?: Partial<LineChartLabels>;
  /** Total height in px, axis included. */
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
type Model = { series: readonly Series[]; limit?: Limit };

function mixModel(a: Model, b: Model, t: number): Model {
  const mix = (p: number, q: number) => p + (q - p) * t;
  const same = a.series.length === b.series.length && a.series.every((s, k) => s.values.length === b.series[k].values.length);
  if (!same) return b;
  return {
    series: b.series.map((s, k) => ({
      name: s.name,
      values: s.values.map((v, i) => {
        const p = a.series[k].values[i];
        return v != null && p != null ? mix(p, v) : v;
      }),
    })),
    limit: b.limit && a.limit ? { ...b.limit, value: mix(a.limit.value, b.limit.value) } : b.limit,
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

export function LineChart({ x, series, focus, limit, partialLast = false, events, format, labels, height = 240, className, replayKey = 0 }: LineChartProps) {
  const t = labels ? { ...LINE_CHART_LABELS, ...labels } : LINE_CHART_LABELS;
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
  const key = JSON.stringify([x, series, limit ?? null]);
  const make = (): Model => ({ series: clean(x, series), limit: limit && isNum(limit.value) ? limit : undefined });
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

  // Once the entrance has played, later lines and dots appear without its delay.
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

  const all = target.series.flatMap((s) => s.values.filter(isNum));
  const labelDp = decimalsOf(target.limit ? [...all, target.limit.value] : all);
  const n = x.length;
  const fmt: Format = (v, place, step) => (format ? format(v, place) : v.toFixed(place === "axis" ? decimalsOf([step]) : labelDp));
  const f = (v: number) => fmt(v, "label", 1);
  const lay = w > 0 ? layout({ x, series: m.series, limit: m.limit, width: w, height, measure, format: fmt, limitWord: t.limit, partialLast, events }) : null;
  const label = t.summary(x, series, target.limit, f, partialLast, { events, limitWord: t.limit });
  const eventAt = new Map(eventsAt(x, events).map((e) => [e.i, e.label]));

  const focusIdx = Math.max(0, m.series.findIndex((s) => s.name === focus));
  const order = m.series.map((_, k) => k).filter((k) => k !== focusIdx).concat(m.series.length ? [focusIdx] : []);
  const colour = (k: number) => (k === focusIdx ? "var(--lnc-focus)" : "var(--lnc-line)");
  // A point still being counted is a hollow ring in its line's colour.
  const dot = (k: number, i: number, v: number, r: number, className?: string) => {
    const c = colour(k);
    const open = partialLast && i === n - 1;
    return (
      <circle key={`${className ?? "on"}${k}-${i}`} className={className} cx={lay!.xAt(i)} cy={lay!.yAt(v)} r={r}
        fill={open ? "var(--lnc-surface)" : c} stroke={open ? c : "var(--lnc-surface)"} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} />
    );
  };

  const at = (px: number) => {
    if (!lay || !n) return null;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(lay.xAt(i) - px) < Math.abs(lay.xAt(best) - px)) best = i;
    return best;
  };
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setByKey(false);
    setActive(at(e.clientX - r.left));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!n) return;
    let next: number | null | undefined;
    if (e.key === "ArrowRight") next = active == null ? n - 1 : Math.min(n - 1, active + 1);
    else if (e.key === "ArrowLeft") next = active == null ? n - 1 : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") next = null;
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  const cur = active != null && active < n ? active : null;
  const rows =
    cur == null
      ? []
      : m.series
          .map((s, k) => ({ k, name: s.name, v: s.values[cur] }))
          .sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
  const pastNames = rows.filter((r) => isPast(r.v, m.limit)).map((r) => r.name);
  const note = cur != null && m.limit && pastNames.length ? t.past(pastNames, m.limit) : "";
  const tipLeft = lay && cur != null ? lay.xAt(cur) : 0;
  const tipRight = tipLeft > w / 2;
  const ys = lay ? rows.flatMap((r) => (isNum(r.v) ? [lay.yAt(r.v)] : [])) : [];
  const tipBelow = lay != null && ys.length > 0 && lay.B - Math.max(...ys) > Math.min(...ys) - lay.T;
  const title =
    cur == null ? "" : [x[cur], partialLast && cur === n - 1 ? t.soFar : "", eventAt.get(cur) ?? ""].filter(Boolean).join(", ");
  // the hovered point's name, in a pill on the axis; axis labels it would cover step aside
  const pill = lay && cur != null ? (() => {
    const pw = measure(x[cur], true) + 14;
    return { w: pw, x: Math.min(Math.max(lay.xAt(cur), pw / 2), w - pw / 2) };
  })() : null;
  const covered = (tx: number, text: string) => pill != null && Math.abs(tx - pill.x) < (measure(text) + pill.w) / 2 + 4;
  const cell = (v: number | null, i: number) =>
    v == null ? t.noValue : `${f(v)}${isPast(v, target.limit) ? `, ${t.pastCell(target.limit!)}` : ""}${partialLast && i === n - 1 ? `, ${t.soFar}` : ""}`;
  const cls = ["lnc", phase === "wait" && !still ? "lnc-wait" : "", phase === "play" && !still ? "lnc-play" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div ref={wrap} className={cls} style={{ height }} role="group" aria-label={label} tabIndex={0} onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow} onBlur={() => setActive(null)}>
      <style href="lnc-line-chart" precedence="default">{LINE_CHART_CSS}</style>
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
              <g key={k.v}>
                <line x1={lay.L} x2={lay.R} y1={k.y} y2={k.y} stroke={k.v === 0 ? "var(--lnc-axis)" : "var(--lnc-grid)"} style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
                <text className="lnc-num lnc-y" x={lay.L - 8} y={k.y} dy="0.32em" textAnchor="end">{k.text}</text>
              </g>
            ))}
            {lay.xTicks.map((k) => (
              <text key={k.i} className="lnc-num lnc-x" x={k.x} y={lay.B + 20} textAnchor="middle" opacity={covered(k.x, k.text) ? 0 : 1}>{k.text}</text>
            ))}
            {pill && cur != null && (
              <g className="lnc-pill">
                <rect x={pill.x - pill.w / 2} y={lay.B + 6} width={pill.w} height={20} rx={10} />
                <text x={pill.x} y={lay.B + 20} textAnchor="middle">{x[cur]}</text>
              </g>
            )}
            {lay.limitY != null && (
              <line x1={lay.L} x2={lay.R} y1={lay.limitY} y2={lay.limitY} stroke="var(--lnc-limit)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} strokeDasharray="4 3" className="lnc-late" />
            )}
            {lay.events.map((e) => (
              <g key={`e${e.i}`} className="lnc-late">
                <line x1={e.x} x2={e.x} y1={4} y2={lay.B} stroke="var(--lnc-event)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
                {e.text && <text className="lnc-num" x={e.x + 5} y={12} dy="0.32em">{e.text}</text>}
              </g>
            ))}
            {cur != null && (
              <line x1={lay.xAt(cur)} x2={lay.xAt(cur)} y1={lay.T} y2={lay.B} stroke="var(--lnc-crosshair)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} shapeRendering="crispEdges" />
            )}
            {order.map((k) => (
              <path key={k} className="lnc-line" d={lay.paths[k]} pathLength={1} fill="none" stroke={colour(k)} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {order.map((k) =>
              lay.tails[k] ? (
                <path key={`t${k}`} className="lnc-late" d={lay.tails[k]} fill="none" stroke={colour(k)} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeDasharray="3 4" strokeLinecap="round" />
              ) : null,
            )}
            {order.flatMap((k) =>
              m.series[k].values.map((v, i) =>
                isNum(v) && lay.ends.some((e) => e.series === k && lay.xAt(i) === e.px) ? dot(k, i, v, 4, "lnc-late") : null,
              ),
            )}
            {cur != null &&
              order.map((k) => {
                const v = m.series[k].values[cur];
                return isNum(v) ? dot(k, cur, v, 5) : null;
              })}
            {lay.ends.map((e) => (
              <g key={e.key} className="lnc-late">
                {(Math.abs(e.y - e.py) > 4 || e.px < lay.R - 1) && (
                  <polyline points={`${Math.min(e.px + 7, lay.R + 6)},${e.py} ${lay.R + 6},${e.py} ${lay.R + 10},${e.y}`} fill="none" stroke="var(--lnc-leader)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} />
                )}
                <text x={lay.R + 12} y={e.y} dy="0.32em" className={e.series < 0 ? "lnc-name" : undefined}>
                  <tspan className={e.series < 0 ? undefined : "lnc-strong"}>{e.name}</tspan> {e.value}
                </text>
              </g>
            ))}
          </g>
        </svg>
      )}
      {lay && cur != null && (
        <div ref={tipBox}
          className="lnc-tip"
          style={{
            left: tipLeft,
            top: tipBelow ? lay.B : lay.T,
            transform: `translate(${tipRight ? "calc(-100% - var(--garage-tip-offset,12px))" : "var(--garage-tip-offset,12px)"},${tipBelow ? "-100%" : "0"})`,
          }}
          aria-hidden="true"
        >
          <b>{title}</b>
          {rows.map((r) => (
            <span key={r.k}>
              <i style={{ background: colour(r.k) }} />
              {r.name}
              <em>{r.v == null ? t.noValue : f(r.v)}</em>
            </span>
          ))}
          {note && <small>{note}</small>}
        </div>
      )}
      <span className="lnc-sr" aria-live="polite">
        {byKey && cur != null ? `${title}. ${rows.map((r) => `${r.name} ${r.v == null ? t.noValue : f(r.v)}`).join(". ")}.${note ? ` ${note}.` : ""}` : ""}
      </span>
      {/* a caption sits outside its table's box, so hiding the table alone leaves it on screen */}
      <div className="lnc-sr">
        <table>
        <caption>{t.table}</caption>
        <thead>
          <tr>
            <th scope="col">{t.point}</th>
            {target.series.map((se, k) => (
              <th key={k} scope="col">{se.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {x.map((p, i) => (
            <tr key={i}>
              <th scope="row">{eventAt.has(i) ? `${p}, ${eventAt.get(i)}` : p}</th>
              {target.series.map((se, k) => (
                <td key={k}>{cell(se.values[i], i)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        </table>
      </div>
    </div>
  );
}

// One gray for every line but the one the answer is about, one accent for
// that one (checked for colour-blind separation in both modes). No red: the
// dashed limit line already shows what is past it. Defaults sit in :where() so any class on the chart (className)
// can set the variables; lnc-dark, or a shadcn-style .dark ancestor, switches
// the preset. --lnc-surface is the ring around dots: set it to your background.
export const LINE_CHART_CSS = `
:where(.lnc,.lnc-theme){
  --lnc-grid:var(--garage-grid,#eceef1);--lnc-axis:var(--garage-axis,#c4c8cf);--lnc-line:var(--garage-gray,#8b929c);--lnc-focus:var(--garage-accent,#2563eb);
  --lnc-limit:var(--garage-text,#374151);--lnc-crosshair:#9ca3af;--lnc-leader:#c4c8cf;--lnc-event:#c4c8cf;--lnc-surface:var(--garage-surface,#ffffff);
  --lnc-text:var(--garage-text,#374151);--lnc-text-muted:var(--garage-text-muted,#6b7280);--lnc-text-strong:var(--garage-text-strong,#111827);
  --lnc-tip-bg:var(--garage-tip-bg,#111827);--lnc-tip-text:var(--garage-tip-text,#f9fafb);
}
.lnc{
  position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);
  -webkit-tap-highlight-color:transparent;
}
.lnc:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--lnc-focus);border-radius:var(--garage-radius,8px)}
.lnc svg{display:block;overflow:visible;font:inherit;touch-action:pan-y}
.lnc text{font-size:12px;fill:var(--lnc-text)}
.lnc .lnc-num{fill:var(--lnc-text-muted)}
.lnc .lnc-y,.lnc .lnc-x{font-variant-numeric:tabular-nums}
.lnc .lnc-name{fill:var(--lnc-text-muted)}
.lnc .lnc-strong{font-weight:var(--garage-weight-strong,600);fill:var(--lnc-text-strong)}
.lnc-wait .lnc-line{stroke-dasharray:1 1;stroke-dashoffset:1}
.lnc-wait .lnc-late{opacity:0}
.lnc-play .lnc-line{stroke-dasharray:1 1;animation:lnc-draw var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both}
.lnc-play .lnc-late{animation:lnc-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes lnc-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes lnc-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.lnc-play .lnc-line,.lnc-play .lnc-late{animation:none}}
.lnc-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,140px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border-radius:var(--garage-radius,8px);background:var(--lnc-tip-bg);color:var(--lnc-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 6px 20px rgba(0,0,0,.18))}
.lnc-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.lnc-tip b{font-weight:var(--garage-weight-strong,600)}
.lnc-tip span{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.lnc-tip i{flex:none;width:var(--garage-swatch-line,12px);height:var(--garage-stroke-strong,2px);border-radius:calc(var(--garage-stroke-strong,2px) / 2)}
.lnc-tip em{margin-left:auto;padding-left:var(--garage-value-gap,12px);font-style:normal;font-weight:var(--garage-weight-strong,600)}
.lnc-tip small{font-size:12px;opacity:var(--garage-tip-note,.75);white-space:normal}
.lnc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lnc .lnc-pill rect{fill:var(--lnc-tip-bg)}
.lnc .lnc-pill text{fill:var(--lnc-tip-text);font-weight:var(--garage-weight-strong,600)}
:where(.lnc-dark .lnc,.lnc.lnc-dark,.lnc-dark .lnc-theme,.lnc-theme.lnc-dark,.dark .lnc,.dark .lnc-theme){
  --lnc-grid:var(--garage-grid-dark,#26282c);--lnc-axis:var(--garage-axis-dark,#4b5058);--lnc-line:var(--garage-gray-dark,#6b7280);--lnc-focus:var(--garage-accent-dark,#4f8ff7);
  --lnc-limit:var(--garage-text-dark,#d1d5db);--lnc-crosshair:#6b7280;--lnc-leader:#4b5058;--lnc-event:#4b5058;--lnc-surface:var(--garage-surface-dark,#1a1b1e);
  --lnc-text:var(--garage-text-dark,#d1d5db);--lnc-text-muted:var(--garage-text-muted-dark,#9ca3af);--lnc-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --lnc-tip-bg:var(--garage-tip-bg-dark,#f9fafb);--lnc-tip-text:var(--garage-tip-text-dark,#111827);
}
@media (forced-colors:active){
.lnc{--garage-tip-note:1!important}
.lnc,.lnc-theme{--lnc-grid:GrayText!important;--lnc-axis:CanvasText!important;--lnc-line:CanvasText!important;--lnc-focus:Highlight!important;--lnc-limit:CanvasText!important;--lnc-crosshair:CanvasText!important;--lnc-leader:CanvasText!important;--lnc-event:CanvasText!important;--lnc-surface:Canvas!important;--lnc-text:CanvasText!important;--lnc-text-muted:CanvasText!important;--lnc-text-strong:CanvasText!important;--lnc-tip-bg:Canvas!important;--lnc-tip-text:CanvasText!important}
.lnc{forced-color-adjust:none}
.lnc-tip{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.lnc .lnc-pill rect{stroke:CanvasText}
}
`;
