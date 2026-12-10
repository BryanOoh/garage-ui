"use client";
// Box plot with limits · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/box-plot-with-limits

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

export type Limits = { lower: number; upper: number };
export type Highlight = { label: string; value: number };
export type Stats = { min: number; p25: number; median: number; p75: number; max: number; count: number };
export type Gap = { label: string; value: number; side: "upper" | "lower"; gap: number; over: boolean };

/** Percentile by linear interpolation between closest ranks (R type 7). */
function quantile(sorted: readonly number[], q: number) {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function statsOf(values: readonly number[]): Stats {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return { min: 0, p25: 0, median: 0, p75: 0, max: 0, count: 0 };
  return {
    min: s[0],
    p25: quantile(s, 0.25),
    median: quantile(s, 0.5),
    p75: quantile(s, 0.75),
    max: s[s.length - 1],
    count: s.length,
  };
}

/** The axis runs over the limits and every value, plus 7% either side. */
export function domain(values: readonly number[], limits: Limits): [number, number] {
  const lo = Math.min(limits.lower, ...values);
  const hi = Math.max(limits.upper, ...values);
  const pad = hi > lo ? (hi - lo) * 0.07 : Math.abs(hi) * 0.01 || 0.01;
  return [lo - pad, hi + pad];
}

/** How close a value is to the nearer limit; a value past a limit is negative. */
function room(v: number, limits: Limits) {
  if (v > limits.upper) return limits.upper - v;
  if (v < limits.lower) return v - limits.lower;
  return Math.min(limits.upper - v, v - limits.lower);
}

/** The highlighted value nearest a limit, and its distance to that limit. */
export function gapOf(highlights: readonly Highlight[], limits: Limits): Gap | null {
  if (!highlights.length) return null;
  const h = highlights.reduce((a, b) => (room(b.value, limits) < room(a.value, limits) ? b : a));
  const side = h.value > limits.upper || (h.value >= limits.lower && limits.upper - h.value <= h.value - limits.lower) ? "upper" : "lower";
  const limit = side === "upper" ? limits.upper : limits.lower;
  return {
    label: h.label,
    value: h.value,
    side,
    gap: Math.abs(limit - h.value),
    over: h.value > limits.upper || h.value < limits.lower,
  };
}

/** The highlights that get a label row: the ones nearest a limit, highest on top. */
export function pickLabelled(highlights: readonly Highlight[], limits: Limits, max = 3): Highlight[] {
  return [...highlights]
    .sort((a, b) => room(a.value, limits) - room(b.value, limits))
    .slice(0, max)
    .sort((a, b) => b.value - a.value);
}

export type TickKey = "lower" | "min" | "p25" | "median" | "p75" | "max" | "upper";

/** Each number once, under its place on the axis; three on a narrow chart. */
export function axisTicks(
  stats: Stats,
  limits: Limits,
  width: number,
  labels: BoxPlotWithLimitsLabels = BOX_PLOT_WITH_LIMITS_LABELS,
): { key: TickKey; value: number; name: string }[] {
  const keys: TickKey[] = width < 480 ? ["lower", "median", "upper"] : ["lower", "min", "p25", "median", "p75", "max", "upper"];
  const at = { ...stats, lower: limits.lower, upper: limits.upper };
  return keys.map((key) => ({ key, value: at[key], name: labels[key] }));
}

const TICK_RANK: TickKey[] = ["lower", "upper", "median", "min", "max", "p25", "p75"];

/** Drops axis numbers that would touch a more important one; returns them in axis order. */
export function spaceTicks<T extends { key: TickKey; x: number }>(ticks: readonly T[], minGap = 40): T[] {
  const kept: T[] = [];
  for (const t of [...ticks].sort((a, b) => TICK_RANK.indexOf(a.key) - TICK_RANK.indexOf(b.key)))
    if (kept.every((k) => Math.abs(k.x - t.x) >= minGap)) kept.push(t);
  return kept.sort((a, b) => a.x - b.x);
}

/** Which way the gap runs: inside the range a reading is below the upper limit
 *  or above the lower one; outside, it is over the upper or under the lower. */
export function gapWord(gap: Gap): "below" | "above" | "over" | "under" {
  if (gap.side === "upper") return gap.over ? "over" : "below";
  return gap.over ? "under" : "above";
}

/** Same readings, highlights and limits give the same key, whatever arrays they came in. */
export function modelKey(values: readonly number[], highlights: readonly Highlight[], limits: Limits): string {
  return `${values.join(",")}|${highlights.map((h) => `${h.label}=${h.value}`).join(",")}|${limits.lower},${limits.upper}`;
}

/** Where the gap words go, as a centre x: over the gap if they fit, else slid along until they
 *  clear every block (a leader line, or any span of text at their height) by 4px, staying within `reach`
 *  px of the gap and inside the chart. Null when there is no such spot. */
export function placeGap(span: readonly [number, number], width: number, blocks: [number, number][], chartW: number, reach = 12): number | null {
  const half = width / 2;
  const clear = half + 4;
  const ok = (c: number) =>
    c - half >= 2 - 1e-6 &&
    c + half <= chartW - 2 + 1e-6 &&
    c + half >= span[0] - reach - 1e-6 &&
    c - half <= span[1] + reach + 1e-6 &&
    blocks.every(([b0, b1]) => c + clear <= b0 + 1e-6 || c - clear >= b1 - 1e-6);
  // The nearest clear spot is the centre or the edge of one of the limits above.
  const centre = (span[0] + span[1]) / 2;
  const tries = [centre, 2 + half, chartW - 2 - half, span[0] - reach - half, span[1] + reach + half, ...blocks.flatMap(([b0, b1]) => [b0 - clear, b1 + clear])];
  let best: number | null = null;
  for (const c of tries) if (ok(c) && (best == null || Math.abs(c - centre) < Math.abs(best - centre))) best = c;
  return best;
}

/** Which row each value label takes (indexes into xs, top row first) and which side of its
 *  leader line it sits. A label must stay inside the chart and clear the leader line of every
 *  value in a row above it. Highest-on-top labels going left are tried first, then lowest-on-top
 *  going right, then every other layout (three labels: 48); the one with fewest clashes wins. */
export function labelRows(xs: readonly number[], labelW: number, chartW: number): { order: number[]; left: boolean[] } {
  const perms = (a: number[]): number[][] =>
    a.length <= 1 ? [a] : a.flatMap((v, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [v, ...p]));
  const byX = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const tries = [
    { order: [...byX].reverse(), left: xs.map(() => true) },
    { order: byX, left: xs.map(() => false) },
  ];
  for (let mask = 0; mask < 1 << xs.length; mask++)
    for (const order of perms(byX)) tries.push({ order, left: xs.map((_, i) => (mask & (1 << i)) > 0) });
  const clashes = ({ order, left }: (typeof tries)[number]) => {
    let n = 0;
    order.forEach((i, row) => {
      const [s0, s1] = left[i] ? [xs[i] - 6 - labelW, xs[i] - 6] : [xs[i] + 6, xs[i] + 6 + labelW];
      if (s0 < 0 || s1 > chartW) n++;
      for (const j of order.slice(0, row)) if (xs[j] >= s0 - 2 && xs[j] <= s1 + 2) n++;
    });
    return n;
  };
  let best = tries[0];
  let least = clashes(best);
  for (const t of tries) {
    const n = clashes(t);
    if (n < least) [best, least] = [t, n];
  }
  return best;
}

/** Unmarked dots: past 150 readings they shrink and fade, or they would hide the box and median. */
/**
 * Where a tooltip `tipW` wide starts (its left edge) beside a dot at `x`: on
 * the side with more room, `pad` clear of the dot, and inside the chart when
 * neither side has room. Beside, not above: above is where the unit labels are.
 */
export function tipX(x: number, tipW: number, chartW: number, pad = 12): number {
  const right = chartW - x - pad;
  const left = x - pad;
  const goRight = tipW <= right && (right >= left || tipW > left);
  const at = goRight ? x + pad : tipW <= left ? x - pad - tipW : right >= left ? x + pad : x - pad - tipW;
  return Math.max(0, Math.min(at, chartW - tipW));
}

export function dotLook(count: number): { r: number; opacity: number } {
  return count > 150 ? { r: 2, opacity: 0.45 } : { r: 3, opacity: 0.85 };
}

/** Where a key moves the reading, as an index into the readings in value order. `start` is
 *  where the arrows begin (the marked value nearest a limit). Page Up and Page Down jump a
 *  tenth of the readings. Null clears; undefined means the key is not the chart's. */
export function nextIndex(key: string, active: number | null, count: number, start: number): number | null | undefined {
  const last = count - 1;
  const jump = Math.max(1, Math.round(count / 10));
  const by = (d: number) => (active == null ? start : Math.min(last, Math.max(0, active + d)));
  switch (key) {
    case "ArrowRight": return by(1);
    case "ArrowLeft": return by(-1);
    case "PageUp": return by(jump);
    case "PageDown": return by(-jump);
    case "Home": return 0;
    case "End": return last;
    case "Escape": return null;
  }
}

/** The chart in one sentence, for screen readers. */
export function describe(
  values: readonly number[],
  limits: Limits,
  highlights: readonly Highlight[],
  format: (v: number, place: "axis" | "label") => string = (v, place) => v.toFixed(place === "axis" ? 2 : 3),
): string {
  const s = statsOf(values);
  const f2 = (v: number) => format(v, "axis");
  const f3 = (v: number) => format(v, "label");
  const head = `Box plot with limits ${f2(limits.lower)} to ${f2(limits.upper)}.`;
  if (!values.length) return `${head} No readings yet.`;
  let out =
    `${head} ` +
    `${s.count} values from ${f2(s.min)} to ${f2(s.max)}, middle half ${f2(s.p25)} to ${f2(s.p75)}, median ${f2(s.median)}.`;
  const gap = gapOf(highlights, limits);
  if (gap) {
    const named = [...highlights].sort((a, b) => b.value - a.value).map((h) => `${h.label} ${f3(h.value)}`);
    out += ` Marked: ${named.join(", ")}. ${gap.label} is ${f3(gap.gap)} ${gapWord(gap)} the ${gap.side} limit.`;
  }
  return out;
}

/**
 * What the tooltip says about one reading. A marked one is titled by its name; any other by its
 * place from the lowest (rank is 1 to count, the order the arrow keys step in), so the title never
 * repeats the first row's word.
 */
export function tipOf(
  p: { v: number; name?: string },
  rank: number,
  count: number,
  limits: Limits,
  stats: Stats,
  t: BoxPlotWithLimitsLabels,
  fmt: (v: number, place: "axis" | "label") => string,
) {
  const note =
    p.v > limits.upper ? t.overUpper : p.v < limits.lower ? t.underLower
      : p.v > stats.p75 ? t.aboveMiddle : p.v < stats.p25 ? t.belowMiddle : t.insideMiddle;
  return {
    title: p.name ?? t.nth(rank, count),
    rows: [
      [t.reading, fmt(p.v, "label")],
      [t.toUpper, fmt(limits.upper - p.v, "label")],
      [t.toLower, fmt(p.v - limits.lower, "label")],
    ] as [string, string][],
    note,
  };
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type BoxPlotWithLimitsLabels = Record<TickKey, string> & {
  /** The tooltip's first row: the value itself. */
  reading: string;
  /** Tooltip title of a value with no name: its place from the lowest, 1 to count. */
  nth: (rank: number, count: number) => string;
  toUpper: string;
  toLower: string;
  /** Tooltip notes. */
  overUpper: string;
  underLower: string;
  aboveMiddle: string;
  belowMiddle: string;
  insideMiddle: string;
  /** The words over the gap line; amount is already formatted. */
  gap: (amount: string, gap: Gap) => string;
  /** The sentence screen readers hear for the whole chart; format is the chart's number format. */
  summary: (values: readonly number[], limits: Limits, highlights: readonly Highlight[], format: (v: number, place: "axis" | "label") => string) => string;
  /** What screen readers hear while status is "loading". */
  loading: string;
};

export const BOX_PLOT_WITH_LIMITS_LABELS: BoxPlotWithLimitsLabels = {
  lower: "Lower",
  min: "Min",
  p25: "25%",
  median: "Median",
  p75: "75%",
  max: "Max",
  upper: "Upper",
  reading: "Reading",
  nth: (rank, count) => {
    const ends = ["th", "st", "nd", "rd"];
    const tens = rank % 100;
    return `${rank}${ends[(tens - 20) % 10] || ends[tens] || ends[0]} lowest of ${count}`;
  },
  toUpper: "To upper limit",
  toLower: "To lower limit",
  overUpper: "Over the upper limit",
  underLower: "Under the lower limit",
  aboveMiddle: "Above the middle half",
  belowMiddle: "Below the middle half",
  insideMiddle: "Inside the middle half",
  gap: (amount, gap) => (gap.over ? `${amount} ${gapWord(gap)} limit` : `${amount} to limit`),
  summary: (values, limits, highlights, format) => describe(values, limits, highlights, format),
  loading: "Box plot with limits. Readings are loading.",
};

export type BoxPlotWithLimitsProps = {
  /** Every reading, the highlighted ones included. */
  values: readonly number[];
  limits: Limits;
  /** Values to mark, each with a name. Up to three get a label row. */
  highlight?: readonly Highlight[];
  /** Number format; "axis" defaults to 2 decimals, "label" to 3. */
  format?: (v: number, place: "axis" | "label") => string;
  /** Your own words for the chart: axis names, tooltip, gap, screen-reader sentence. */
  labels?: Partial<BoxPlotWithLimitsLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** "loading" while the readings are on their way: the limits stay, the rest is a placeholder. */
  status?: "ready" | "loading";
  /** Called with the reading under the pointer, finger or keyboard, and null when none is. */
  onSelect?: (reading: { value: number; label?: string } | null) => void;
};

const H = 166;
const SIDE = 16;
const BAND_Y = 96;
const BAND_H = 26;
const MID = BAND_Y + BAND_H / 2;
const GAP_Y = 74;
/** Label rows: 18px apart, the lowest one 16px above the gap words. */
const ROW_Y = 18;
// The tooltip's top: under the third row of unit labels, so it never covers one.
const TIP_Y = ROW_Y + 2 * 18 + 10;
const GLIDE_MS = 500;
/** A length token read from the chart, in px, else the default. */
function pxOf(el: Element | null, name: string, fallback: number): number {
  const n = el ? parseFloat(getComputedStyle(el).getPropertyValue(name)) : NaN;
  return Number.isFinite(n) ? n : fallback;
}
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

/** What is drawn: `others` are the readings left once each highlight takes its own out. */
export type Model = { values: readonly number[]; others: readonly number[]; hl: readonly Highlight[]; limits: Limits };
type Pt = { x: number; y: number; v: number; name?: string };

export function modelOf(values: readonly number[], hl: readonly Highlight[], limits: Limits): Model {
  return { values, others: othersOf(values, hl), hl, limits: { lower: limits.lower, upper: limits.upper } };
}

/** Part way from a to b. Lists of a different length jump, so the dots always number b's. */
export function mixModel(a: Model, b: Model, t: number): Model {
  const mix = (x: number, y: number) => x + (y - x) * t;
  const mixAll = (x: readonly number[], y: readonly number[]) => (x.length === y.length ? y.map((v, i) => mix(x[i], v)) : y);
  return {
    values: mixAll(a.values, b.values),
    others: mixAll(a.others, b.others),
    hl: b.hl.map((h) => {
      const p = a.hl.find((q) => q.label === h.label);
      return p ? { label: h.label, value: mix(p.value, h.value) } : h;
    }),
    limits: { lower: mix(a.limits.lower, b.limits.lower), upper: mix(a.limits.upper, b.limits.upper) },
  };
}

/** New data glides from what is on screen: dots, box, labels and gap move together. */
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

/** The readings that are not highlighted: each highlight takes one matching reading out. */
function othersOf(values: readonly number[], hl: readonly Highlight[]) {
  const rest = [...values];
  for (const h of hl) {
    const i = rest.findIndex((v) => Math.abs(v - h.value) < 1e-9);
    if (i >= 0) rest.splice(i, 1);
  }
  return rest;
}

const outside = (v: number, l: Limits) => v > l.upper || v < l.lower;
const NONE: Highlight[] = [];

const DEFAULT_FORMAT = (v: number, place: "axis" | "label") => v.toFixed(place === "axis" ? 2 : 3);
/** Longest entrance: last dot (≤820ms) or the labels and gap (900ms). Then the animation classes come off. */
const ENTRANCE_MS = 1200;

export function BoxPlotWithLimits({
  values,
  limits,
  highlight = NONE,
  format,
  labels,
  className,
  replayKey = 0,
  status = "ready",
  onSelect,
}: BoxPlotWithLimitsProps) {
  const t = labels ? { ...BOX_PLOT_WITH_LIMITS_LABELS, ...labels } : BOX_PLOT_WITH_LIMITS_LABELS;
  const fmt = format ?? DEFAULT_FORMAT;
  const wrap = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipRef.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipRef.current, mouse.current));
  const svg = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(0);
  const [still, setStill] = useState(false);
  // The entrance waits until the chart is in view and has its readings, plays once, then is done.
  const [seen, setSeen] = useState(false);
  const [done, setDone] = useState(false);
  const loading = status === "loading";
  const phase = !seen || loading ? "wait" : done ? "done" : "play";
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);
  // Measured widths of the words the layout has to fit (gap words, label rows).
  const [sizes, setSizes] = useState<Record<string, number>>({});

  // The target changes only when the content does, so a parent passing fresh
  // array literals every render doesn't restart the glide (or loop it).
  const key = modelKey(values, highlight, limits);
  const make = () => modelOf(values, highlight, limits);
  const [target, setTarget] = useState<Model>(make);
  const [targetKey, setTargetKey] = useState(key);
  if (key !== targetKey) {
    setTargetKey(key);
    setTarget(make());
  }
  const glided = useGlide(target, still, wrap);
  // While loading, only the limits are known: draw them and a placeholder, no readings.
  const m = loading ? modelOf([], [], limits) : glided;

  // width, reduced motion, and the entrance once the chart is in view
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => setStill(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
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

  // The entrance plays once. Once it is over the animations are removed, so nothing
  // (a hidden tab, a display:none parent, a new dot) can start them again.
  useEffect(() => {
    if (phase !== "play") return;
    const id = setTimeout(() => setDone(true), ENTRANCE_MS);
    return () => clearTimeout(id);
  }, [phase, run]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setDone(false);
  }, [replayKey]);

  const sized = (k: string, s: string) => sizes[k] ?? s.length * 7.2;

  const label = loading ? t.loading : t.summary(values, limits, highlight, fmt);
  const stats = statsOf(m.values);
  const [d0, d1] = domain(m.values.concat(m.hl.map((h) => h.value)), m.limits);
  const L = SIDE;
  const R = Math.max(L + 1, w - SIDE);
  const x = (v: number) => +(L + ((v - d0) / (d1 - d0)) * (R - L)).toFixed(1);

  const others = m.others;
  const look = dotLook(others.length);
  const step = Math.min(22, 440 / Math.max(1, others.length));
  const pts: Pt[] = [
    ...others.map((v, i) => ({ x: x(v), y: MID + ((i * 7) % 13) - 6, v })),
    ...m.hl.map((h) => ({ x: x(h.value), y: MID, v: h.value, name: h.label })),
  ].sort((a, b) => a.v - b.v);

  const labelled = pickLabelled(m.hl, m.limits);
  const rowText = (h: Highlight) => `${h.label} ${fmt(h.value, "label")}`;
  const rowW = Math.max(0, ...labelled.map((h) => sized(`row:${h.label}`, rowText(h))));
  const leaders = labelled.map((h) => x(h.value));
  const rows = labelRows(leaders, rowW, w);

  const gap = gapOf(m.hl, m.limits);
  const gapLayout = (() => {
    if (!gap) return null;
    const a = x(gap.value);
    const b = x(gap.side === "upper" ? m.limits.upper : m.limits.lower);
    const span: [number, number] = [Math.min(a, b), Math.max(a, b)];
    const full = t.gap(fmt(gap.gap, "label"), gap);
    const short = fmt(gap.gap, "label");
    // Leader lines run through the gap words' height (label rows sit above it). The full words
    // go where they clear them by the gap; else the number alone; else the number over the gap,
    // with the leader lines it crosses broken behind it.
    const blocks: [number, number][] = leaders.map((l) => [l, l]);
    const fullAt = placeGap(span, sized("gap", full), blocks, w);
    const shortW = sized("gapShort", short);
    const shortAt = fullAt == null ? placeGap(span, shortW, blocks, w) : null;
    const at = fullAt ?? shortAt ?? Math.min(Math.max((a + b) / 2, 2 + shortW / 2), w - 2 - shortW / 2);
    const knock: [number, number] | null = fullAt == null && shortAt == null ? [at - shortW / 2 - 4, at + shortW / 2 + 4] : null;
    return { span, full, short, words: fullAt != null ? full : short, at, knock, ...gapLook(gap.over) };
  })();

  // Measure the words above once drawn (and again once web fonts load), then lay out with real widths.
  const measureKey = [w, gapLayout?.full, gapLayout?.short, ...labelled.map(rowText)].join("|");
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, number> = {};
      svg.current?.querySelectorAll<SVGTextElement>("[data-measure]").forEach((n) => {
        next[n.dataset.measure!] = n.getComputedTextLength();
      });
      setSizes((prev) => (Object.keys(next).some((k) => !(Math.abs((prev[k] ?? -9) - next[k]) < 0.5)) ? next : prev));
    };
    measure();
    document.fonts?.ready.then(measure);
  }, [measureKey]);

  // Mouse hover, a pen, or a finger: tap a dot, or drag sideways across the chart.
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    let best = -1;
    let bd = Infinity;
    pts.forEach((p, i) => {
      const d = Math.abs(p.x - px) + Math.abs(p.y - py) * 0.3 - (p.name ? 3 : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setByKey(false);
    select(bd <= (e.pointerType === "mouse" ? 16 : 24) ? best : null);
  };

  // One way in for pointer, finger and keyboard, so onSelect hears about every change.
  const select = (i: number | null) => {
    if (i === active) return;
    setActive(i);
    const p = i == null ? null : pts[i];
    onSelect?.(p ? { value: p.v, label: p.name } : null);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!pts.length) return;
    const g = gap ? pts.findIndex((p) => p.name === gap.label) : -1;
    const next = nextIndex(e.key, active, pts.length, g >= 0 ? g : Math.floor(pts.length / 2));
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    select(next);
  };

  const cur = active != null ? pts[active] : null;
  const tip = cur ? tipOf(cur, active! + 1, pts.length, m.limits, stats, t, fmt) : null;
  // the swatch beside the reading: the colour its dot is drawn in
  const tipInk = !cur ? undefined : outside(cur.v, m.limits) ? "var(--_sbp-over)" : cur.name ? "var(--_sbp-highlight)" : "var(--_sbp-dot)";
  // Above the dot is the first choice, but the tooltip (about 113px) is taller than the room over
  // the band (about 91px), so it goes beside the dot, on the side with room. It needs its own
  // width for that, so it is placed after it is drawn.
  const curX = cur?.x;
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (el && curX != null) el.style.left = `${tipX(curX, el.offsetWidth, w, pxOf(el, "--garage-tip-offset", 12))}px`;
  }, [curX, w, active]);
  const sbp = ["sbp", phase === "wait" && !still ? "sbp-wait" : "", phase === "play" && !still ? "sbp-play" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div
      ref={wrap}
      className={sbp}
      role="group"
      aria-label={label}
      aria-busy={loading || undefined}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => select(null)}
    >
      <style href="sbp-box-plot-with-limits" precedence="default">{BOX_PLOT_WITH_LIMITS_CSS}</style>
      {w > 0 && (
        <svg
          ref={svg}
          viewBox={`0 0 ${w} ${H}`}
          width={w}
          height={H}
          aria-hidden="true"
          onPointerMove={onPoint}
          onPointerDown={onPoint}
          onPointerLeave={(e) => e.pointerType === "mouse" && select(null)}
        >
          {gapLayout && (
            <g visibility="hidden">
              <text className="sbp-gap" data-measure="gap">{gapLayout.full}</text>
              <text className="sbp-gap" data-measure="gapShort">{gapLayout.short}</text>
            </g>
          )}
          <g key={run}>
            <rect x={x(m.limits.lower)} y={BAND_Y} width={Math.max(0, x(m.limits.upper) - x(m.limits.lower))} height={BAND_H} rx={5} fill="var(--_sbp-band)" />
            {m.values.length > 0 && (
              <>
                <line x1={x(stats.min)} y1={MID} x2={x(stats.max)} y2={MID} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                <line x1={x(stats.min)} y1={MID - 6} x2={x(stats.min)} y2={MID + 6} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                <line x1={x(stats.max)} y1={MID - 6} x2={x(stats.max)} y2={MID + 6} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                <rect x={x(stats.p25)} y={BAND_Y + 3} width={Math.max(0, x(stats.p75) - x(stats.p25))} height={BAND_H - 6} rx={3} fill="var(--_sbp-box)" stroke="var(--_sbp-box-stroke)" />
                <line x1={x(stats.median)} y1={BAND_Y + 3} x2={x(stats.median)} y2={BAND_Y + BAND_H - 3} stroke="var(--_sbp-median)" style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinecap="round" />
              </>
            )}
            {[m.limits.lower, m.limits.upper].map((v, i) => (
              <line key={i} x1={x(v)} y1={BAND_Y - 5} x2={x(v)} y2={BAND_Y + BAND_H + 5} stroke="var(--_sbp-limit)" style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinecap="round" />
            ))}
            {loading && (() => {
              const a = x(m.limits.lower);
              const span = x(m.limits.upper) - a;
              return (
                <g className="sbp-skel">
                  <line x1={a + span * 0.2} y1={MID} x2={a + span * 0.8} y2={MID} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                  <rect x={a + span * 0.36} y={BAND_Y + 3} width={span * 0.28} height={BAND_H - 6} rx={3} fill="var(--_sbp-box)" stroke="var(--_sbp-box-stroke)" />
                </g>
              );
            })()}
            {others.map((v, i) => (
              <circle
                key={`o${i}`}
                className={`sbp-pt${cur && !cur.name && cur.v === v ? " sbp-on" : ""}`}
                style={{ animationDelay: `${Math.round(i * step)}ms` }}
                cx={x(v)}
                cy={MID + ((i * 7) % 13) - 6}
                r={look.r}
                fill={outside(v, m.limits) ? "var(--_sbp-over)" : "var(--_sbp-dot)"}
                fillOpacity={look.opacity}
              />
            ))}
            {rows.order.map((i, k) => {
              const h = labelled[i];
              const px = leaders[i];
              const row = ROW_Y + k * 18;
              const left = rows.left[i];
              return (
                <g key={h.label} className="sbp-late">
                  {gapLayout?.knock && px >= gapLayout.knock[0] && px <= gapLayout.knock[1] ? (
                    <>
                      {row + 6 < GAP_Y - 14 && <line x1={px} y1={row + 6} x2={px} y2={GAP_Y - 14} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} />}
                      <line x1={px} y1={GAP_Y + 5} x2={px} y2={MID} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} />
                    </>
                  ) : (
                    <line x1={px} y1={row + 6} x2={px} y2={MID} stroke="var(--_sbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-hair,1px)" }} />
                  )}
                  <text data-measure={`row:${h.label}`} x={left ? px - 6 : px + 6} y={row + 4} textAnchor={left ? "end" : "start"} fill="var(--_sbp-text)">
                    <tspan className="sbp-unit">{h.label}</tspan> {fmt(h.value, "label")}
                  </text>
                </g>
              );
            })}
            {gapLayout && (() => {
              const { span, words, at, mark, ink } = gapLayout;
              const g1 = span[0] + 5;
              const g2 = span[1] - 5;
              return (
                <g className="sbp-late">
                  {g2 > g1 && (
                    <>
                      <line x1={g1} y1={82} x2={g2} y2={82} stroke={mark} />
                      <line x1={g1} y1={79} x2={g1} y2={85} stroke={mark} />
                      <line x1={g2} y1={79} x2={g2} y2={85} stroke={mark} />
                    </>
                  )}
                  <text className="sbp-gap" x={at} y={GAP_Y} textAnchor="middle" fill={ink}>
                    {words}
                  </text>
                </g>
              );
            })()}
            {m.hl.map((h, k) => (
              <circle
                key={h.label}
                className={`sbp-pt${cur && cur.name === h.label ? " sbp-on" : ""}`}
                style={{ animationDelay: `${460 + Math.min(k, 3) * 70}ms` }}
                cx={x(h.value)}
                cy={MID}
                r={5}
                fill={outside(h.value, m.limits) ? "var(--_sbp-over)" : "var(--_sbp-highlight)"}
              />
            ))}
            {spaceTicks(
              axisTicks(stats, m.limits, w, t)
                .filter((k) => m.values.length > 0 || k.key === "lower" || k.key === "upper")
                .map((k) => ({ ...k, x: x(k.value) })),
            ).map((k) => (
                <g key={k.key}>
                  <text className="sbp-num" x={k.x} y={142} textAnchor="middle">{fmt(k.value, "axis")}</text>
                  <text className="sbp-name" x={k.x} y={158} textAnchor="middle">{k.name}</text>
                </g>
              ))}
          </g>
        </svg>
      )}
      {cur && tip && (
        <div ref={tipRef} className="sbp-tip" style={{ left: cur.x, top: TIP_Y }} aria-hidden="true">
          <span className="sbp-tip-title">{tip.title}</span>
          {tip.rows.map(([k, v], i) => (
            <span key={k} className="sbp-tip-row">
              <i style={i === 0 ? { background: tipInk } : undefined} />
              {k}
              <em>{v}</em>
            </span>
          ))}
          <small>{tip.note}</small>
        </div>
      )}
      <span className="sbp-sr" aria-live="polite">
        {byKey && tip ? `${tip.title}. ${tip.rows.map(([k, v]) => `${k} ${v}`).join(". ")}. ${tip.note}.` : ""}
      </span>
    </div>
  );
}

/** The gap's bracket takes the colour. Past a limit the bracket is red and the words stay ink: red is a mark, never text. */
export const gapLook = (over: boolean) => ({
  mark: over ? "var(--_sbp-over)" : "var(--_sbp-gap)",
  ink: over ? "var(--_sbp-text-strong)" : "var(--_sbp-gap)",
});

// One gray for everything, one accent for the marked values, red only past a
// limit (checked for colour-blind separation in both modes). The chart draws with
// private --_sbp-* copies that read the public --sbp-* first and fall back to these
// defaults, so --sbp-* set on the chart (className) or on any parent wins. sbp-dark,
// or a shadcn-style .dark ancestor, switches the defaults. sbp-theme on a parent
// gives things outside the chart, a legend say, the same public variables.
const LIGHT = {
  band: "#f3f4f6", whisker: "#9ca3af", box: "#e5e7eb", "box-stroke": "#c4c8cf", median: "#111827",
  limit: "var(--garage-text,#374151)", dot: "var(--garage-gray,#8b929c)", highlight: "var(--garage-accent,#2563eb)", gap: "var(--garage-accent,#2563eb)", over: "var(--garage-over,#dc2626)",
  text: "var(--garage-text,#374151)", "text-muted": "var(--garage-text-muted,#6b7280)", "text-strong": "var(--garage-text-strong,#111827)", ring: "#111827",
  "tip-bg": "var(--garage-tip-bg,#ffffff)", "tip-text": "var(--garage-tip-text,#111827)", "tip-border": "var(--garage-tip-border,rgba(17,24,39,.1))",
};
const DARK: typeof LIGHT = {
  band: "#25272b", whisker: "#4b5058", box: "rgba(255,255,255,.07)", "box-stroke": "#4b5058", median: "#f3f4f6",
  limit: "var(--garage-text-dark,#d1d5db)", dot: "var(--garage-gray-dark,#6b7280)", highlight: "var(--garage-accent-dark,#4f8ff7)", gap: "var(--garage-accent-dark,#4f8ff7)", over: "var(--garage-over-dark,#ef4444)",
  text: "var(--garage-text-dark,#d1d5db)", "text-muted": "var(--garage-text-muted-dark,#9ca3af)", "text-strong": "var(--garage-text-strong-dark,#f9fafb)", ring: "#f9fafb",
  "tip-bg": "var(--garage-tip-bg-dark,#232428)", "tip-text": "var(--garage-tip-text-dark,#f3f4f6)", "tip-border": "var(--garage-tip-border-dark,rgba(255,255,255,.08))",
};
const own = (p: typeof LIGHT) => Object.entries(p).map(([k, v]) => `--_sbp-${k}:var(--sbp-${k},${v})`).join(";");
const shared = (p: typeof LIGHT) => Object.entries(p).map(([k, v]) => `--sbp-${k}:${v}`).join(";");

export const BOX_PLOT_WITH_LIMITS_CSS = `
:where(.sbp){${own(LIGHT)}}
:where(.sbp-dark .sbp,.sbp.sbp-dark,.dark .sbp){${own(DARK)}}
:where(.sbp-theme){${shared(LIGHT)}}
:where(.sbp-dark .sbp-theme,.sbp-theme.sbp-dark,.dark .sbp-theme){${shared(DARK)}}
.sbp{
  position:relative;height:${H}px;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);
  -webkit-tap-highlight-color:transparent;
}
.sbp:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--_sbp-highlight);border-radius:var(--garage-radius,8px)}
.sbp svg{display:block;overflow:visible;font:inherit;touch-action:pan-y}
.sbp text{font-size:12px}
.sbp .sbp-unit{font-weight:var(--garage-weight-strong,600);fill:var(--_sbp-text-strong)}
.sbp .sbp-gap{font-weight:var(--garage-weight-strong,600)}
.sbp .sbp-num{fill:var(--_sbp-text);font-variant-numeric:tabular-nums}
.sbp .sbp-name{fill:var(--_sbp-text-muted)}
.sbp .sbp-pt{transition:fill var(--garage-duration-state,.15s) ease}
.sbp .sbp-pt.sbp-on{stroke:var(--_sbp-ring);stroke-width:var(--garage-stroke-strong,2px);fill-opacity:1}
.sbp-wait .sbp-pt,.sbp-wait .sbp-late{opacity:0}
.sbp-play .sbp-pt{transform-box:fill-box;transform-origin:50% 50%;animation:sbp-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.sbp-play .sbp-late{animation:sbp-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes sbp-pop{from{transform:scale(.4);opacity:0}}
@keyframes sbp-fade{from{opacity:0}}
.sbp .sbp-skel{animation:sbp-pulse var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
@keyframes sbp-pulse{from{opacity:var(--garage-pulse,.35)}}
@media (prefers-reduced-motion:reduce){.sbp-play .sbp-pt,.sbp-play .sbp-late,.sbp .sbp-skel{animation:none}}
.sbp-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--_sbp-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--_sbp-tip-bg);color:var(--_sbp-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.sbp-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.sbp-tip-title{opacity:var(--garage-tip-note,.6)}
.sbp-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.sbp-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.sbp-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.sbp-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.sbp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (forced-colors:active){
.sbp{--garage-dim:1!important;--garage-tip-note:1!important}
.sbp{forced-color-adjust:none;--_sbp-band:Canvas!important;--_sbp-whisker:CanvasText!important;--_sbp-box:Canvas!important;--_sbp-box-stroke:CanvasText!important;--_sbp-median:CanvasText!important;--_sbp-limit:CanvasText!important;--_sbp-dot:CanvasText!important;--_sbp-highlight:Highlight!important;--_sbp-gap:Highlight!important;--_sbp-over:LinkText!important;--_sbp-text:CanvasText!important;--_sbp-text-muted:CanvasText!important;--_sbp-text-strong:CanvasText!important;--_sbp-ring:CanvasText!important;--_sbp-tip-bg:Canvas!important;--_sbp-tip-text:CanvasText!important;--_sbp-tip-border:CanvasText!important}
.sbp-theme{--sbp-band:Canvas!important;--sbp-whisker:CanvasText!important;--sbp-box:Canvas!important;--sbp-box-stroke:CanvasText!important;--sbp-median:CanvasText!important;--sbp-limit:CanvasText!important;--sbp-dot:CanvasText!important;--sbp-highlight:Highlight!important;--sbp-gap:Highlight!important;--sbp-over:LinkText!important;--sbp-text:CanvasText!important;--sbp-text-muted:CanvasText!important;--sbp-text-strong:CanvasText!important;--sbp-ring:CanvasText!important;--sbp-tip-bg:Canvas!important;--sbp-tip-text:CanvasText!important;--sbp-tip-border:CanvasText!important}
}
`;
