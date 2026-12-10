"use client";
// Grouped box plot · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/grouped-box-plot

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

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
export type Group = { name: string; values: readonly number[] };
export type Stats = { min: number; p25: number; median: number; p75: number; max: number; count: number };
/** A group against the limits: its reading nearest a limit (or furthest past one), how far that is, and how many are past. */
export type Room = { value: number; side: "upper" | "lower"; gap: number; over: boolean; past: number };
/** What is selected: a group (i is null) or one of its readings, counted in value order. */
export type Step = { g: number; i: number | null };
type Format = (v: number, place: "axis" | "label") => string;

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
  return { min: s[0], p25: quantile(s, 0.25), median: quantile(s, 0.5), p75: quantile(s, 0.75), max: s[s.length - 1], count: s.length };
}

/** One axis for every group: it runs over the limits and every reading, plus 7% either side. */
export function domain(values: readonly number[], limits: Limits): [number, number] {
  let lo = limits.lower;
  let hi = limits.upper;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const pad = hi > lo ? (hi - lo) * 0.07 : Math.abs(hi) * 0.01 || 0.01;
  return [lo - pad, hi + pad];
}

/** How close a value is to the nearer limit; a value past a limit is negative. */
function room(v: number, limits: Limits) {
  if (v > limits.upper) return limits.upper - v;
  if (v < limits.lower) return v - limits.lower;
  return Math.min(limits.upper - v, v - limits.lower);
}

/** The group's reading with the least room, and the distance from it to that limit. Null for an empty group. */
export function roomOf(values: readonly number[], limits: Limits): Room | null {
  if (!values.length) return null;
  const v = values.reduce((a, b) => (room(b, limits) < room(a, limits) ? b : a));
  const over = v > limits.upper || v < limits.lower;
  const side = v > limits.upper || (v >= limits.lower && limits.upper - v <= v - limits.lower) ? "upper" : "lower";
  return {
    value: v,
    side,
    gap: Math.abs((side === "upper" ? limits.upper : limits.lower) - v),
    over,
    past: values.filter((x) => x > limits.upper || x < limits.lower).length,
  };
}

/** Which way the room runs: inside the limits a reading is below the upper one
 *  or above the lower one; outside, it is over the upper or under the lower. */
export function roomWord(r: Room): "below" | "above" | "over" | "under" {
  if (r.side === "upper") return r.over ? "over" : "below";
  return r.over ? "under" : "above";
}

/** The group to look at when none is named: the one with the least room. -1 when no group has readings. */
export function nearestGroup(groups: readonly Group[], limits: Limits): number {
  let best = -1;
  let least = Infinity;
  groups.forEach((g, i) => {
    const r = roomOf(g.values, limits);
    const signed = r ? (r.over ? -r.gap : r.gap) : Infinity;
    if (signed < least) [best, least] = [i, signed];
  });
  return best;
}

/** A name that has to fit in `max` characters, cut with an ellipsis. */
export function clip(name: string, max: number): string {
  return name.length <= max ? name : `${name.slice(0, Math.max(0, max - 1))}…`;
}

/** Centres for the two limit labels (w0 and w1 wide) under lines at x0 and x1: under their own
 *  line when both fit; parted around the middle, 8px between them, when the limits are close;
 *  always inside 0..chartW. */
export function limitLabels(x0: number, x1: number, w0: number, w1: number, chartW: number): [number, number] {
  const inside = (x: number, w: number) => Math.min(Math.max(x, w / 2), chartW - w / 2);
  let a = inside(x0, w0);
  let b = inside(x1, w1);
  if (b - a < (w0 + w1) / 2 + 8) {
    const mid = (x0 + x1) / 2;
    a = mid - 4 - w0 / 2;
    b = mid + 4 + w1 / 2;
    const shift = Math.max(0, w0 / 2 - a) - Math.max(0, b + w1 / 2 - chartW);
    a += shift;
    b += shift;
  }
  return [a, b];
}

/** Where the tooltip goes, as its top-left corner in the chart: above its row, else below it, when
 *  it fits inside the chart; else beside the point, on whichever side has room; else above the row,
 *  over whatever sits above the chart (a title, the answer). It never covers its own row or point,
 *  and never runs past the chart's bottom, where a frame or the next message would clip it. */
export function placeTip(p: { x: number; rowTop: number; rowH: number; tipW: number; tipH: number; chartW: number; chartH: number; gap?: number }) {
  const { x, rowTop, rowH, tipW, tipH, chartW, chartH, gap = 12 } = p;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const left = clamp(x - tipW / 2, 0, chartW - tipW);
  const above = rowTop - gap - tipH;
  const below = rowTop + rowH + gap;
  if (above >= 0) return { left, top: above };
  if (below + tipH <= chartH) return { left, top: below };
  const top = clamp(rowTop + rowH / 2 - tipH / 2, 0, chartH - tipH);
  if (x + gap + tipW <= chartW) return { left: x + gap, top };
  if (x - gap - tipW >= 0) return { left: x - gap - tipW, top };
  return { left, top: above };
}

/** Standing up, where the tooltip goes: beside the column (x0 to x1) at the point's height, right
 *  first, kept inside the chart; with no room either side, above the point, over whatever sits
 *  above it. It never covers the point, and never runs past the chart's bottom. */
export function placeTipBeside(p: { x0: number; x1: number; y: number; tipW: number; tipH: number; chartW: number; chartH: number; gap?: number }) {
  const { x0, x1, y, tipW, tipH, chartW, chartH, gap = 12 } = p;
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const top = clamp(y - tipH / 2, 0, chartH - tipH);
  if (x1 + gap + tipW <= chartW) return { left: x1 + gap, top };
  if (x0 - gap - tipW >= 0) return { left: x0 - gap - tipW, top };
  return { left: clamp((x0 + x1) / 2 - tipW / 2, 0, chartW - tipW), top: y - gap - tipH };
}

/** Past this many readings a group's dots are dense: smaller and fainter, and its solid box covers its own. */
const DENSE = 150;

/** Unmarked dots. Small at rest, so the boxes read first; a group's dots grow to full size while it is
 *  pointed at (`lifted`), and the reading pointed at one step more. A reading past a limit is always full size. Past 150 readings in a group they are
 *  smaller and fainter again, or they would hide the box and median. */
export function dotLook(count: number, lifted = false): { r: number; opacity: number } {
  const dense = count > DENSE;
  return { r: (dense ? 1.5 : 2) + (lifted ? 1 : 0), opacity: dense ? 0.45 : 0.85 };
}

/** The box of the group asked about is solid: the first three steps of the solid ramp, deep at the
 *  low end of the value axis and the accent at the high end. No cyan and no pale tip, which belong
 *  to a mark that ends at its value. */
export const RAMP = ["ramp-deep", "ramp-low", "highlight"] as const;
/** The quiet film grain over that box: gray noise laid over it as an overlay, clipped to the box. */
export const GRAIN = { baseFrequency: 1.7, numOctaves: 2, slope: 0.55 };

/** The ramp's line, from the box's 25% edge (`low`) to its 75% edge (`high`), in chart pixels:
 *  up when the boxes stand, to the right when they lie on their side. `across` is the box's middle. */
export function rampLine(vertical: boolean, low: number, high: number, across: number) {
  return vertical ? { x1: across, y1: low, x2: across, y2: high } : { x1: low, y1: across, x2: high, y2: across };
}

/** A reading's colour: red past a limit, white on the solid box of the group asked about (`on`),
 *  where gray would be lost, and gray everywhere else. */
export function dotInk(v: number, limits: Limits, stats: Stats, on: boolean): string {
  if (v > limits.upper || v < limits.lower) return "var(--_gbp-over)";
  return on && v >= stats.p25 && v <= stats.p75 ? "var(--_gbp-dot-on)" : "var(--_gbp-dot)";
}

/** Whether the solid box (`on`) hides a reading: past 150 readings its white dots would pile into a
 *  white block over it, so the box covers the ones inside it. A reading past a limit always shows. */
export function covered(v: number, limits: Limits, stats: Stats, on: boolean): boolean {
  return on && stats.count > DENSE && v >= stats.p25 && v <= stats.p75 && v <= limits.upper && v >= limits.lower;
}

/** Where a key moves the selection. Up and Down change group and land on its summary. Left and
 *  Right step through that group's readings in value order, starting at `starts[g]`, its reading
 *  nearest a limit. Page Up and Page Down jump a tenth of them, Home and End go to the ends.
 *  The first arrow lands on group `focus`. Null clears; undefined means the key is not the chart's. */
export function nextStep(key: string, active: Step | null, counts: readonly number[], starts: readonly number[], focus: number): Step | null | undefined {
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", "Escape"].includes(key)) return undefined;
  if (key === "Escape" || !counts.length) return null;
  const a = active ?? { g: Math.max(0, focus), i: null };
  if (!active && key !== "Home" && key !== "End") return a;
  if (key === "ArrowUp") return { g: Math.max(0, a.g - 1), i: null };
  if (key === "ArrowDown") return { g: Math.min(counts.length - 1, a.g + 1), i: null };
  const last = counts[a.g] - 1;
  if (last < 0) return { g: a.g, i: null };
  if (key === "Home") return { g: a.g, i: 0 };
  if (key === "End") return { g: a.g, i: last };
  if (a.i == null) return { g: a.g, i: starts[a.g] };
  const jump = key.startsWith("Page") ? Math.max(1, Math.round(counts[a.g] / 10)) : 1;
  const d = key === "ArrowRight" || key === "PageUp" ? jump : -jump;
  return { g: a.g, i: Math.min(last, Math.max(0, a.i + d)) };
}

const DEFAULT_FORMAT: Format = (v, place) => v.toFixed(place === "axis" ? 2 : 3);

/** How a group stands against the limits, as the end of a sentence. */
function noteOf(amount: string, r: Room) {
  const where = `${amount} ${roomWord(r)} the ${r.side} limit`;
  return r.over ? `${r.past} past a limit, the furthest ${where}` : `nearest reading is ${where}`;
}

/** The chart in one sentence per group, for screen readers. */
export function describe(groups: readonly Group[], limits: Limits, format: Format = DEFAULT_FORMAT): string {
  const f2 = (v: number) => format(v, "axis");
  const parts = [`Grouped box plot, ${groups.length} ${groups.length === 1 ? "group" : "groups"} against limits ${f2(limits.lower)} to ${f2(limits.upper)}.`];
  const over: string[] = [];
  for (const g of groups) {
    const r = roomOf(g.values, limits);
    if (!r) {
      parts.push(`${g.name}: no readings.`);
      continue;
    }
    const s = statsOf(g.values);
    if (r.over) over.push(g.name);
    parts.push(
      `${g.name}: ${s.count} ${s.count === 1 ? "reading" : "readings"}, median ${f2(s.median)}, from ${f2(s.min)} to ${f2(s.max)}, ${noteOf(format(r.gap, "label"), r)}.`,
    );
  }
  const near = nearestGroup(groups, limits);
  parts.push(near < 0 ? "No readings yet." : over.length ? `Past a limit: ${over.join(", ")}.` : `Nearest a limit: ${groups[near].name}.`);
  return parts.join(" ");
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type GroupedBoxPlotLabels = {
  /** Under the two limit lines. */
  lower: string;
  upper: string;
  /** A row's number on the right, the room to the nearest limit; amount is already formatted. */
  room: (amount: string, room: Room) => string;
  /** The line under that number: which limit, and which way once a reading is past it. */
  roomNote: (room: Room) => string;
  /** Under a group's name, from 480px wide. */
  count: (readings: number) => string;
  /** In the row of a group with no readings. */
  empty: string;
  /** Tooltip rows for a group. */
  readings: string;
  median: string;
  middle: string;
  range: string;
  /** How the tooltip writes a range. */
  span: (from: string, to: string) => string;
  /** The tooltip's last line for a group. */
  groupNote: (amount: string, room: Room) => string;
  /** Tooltip rows and notes for one reading. */
  reading: string;
  toUpper: string;
  toLower: string;
  overUpper: string;
  underLower: string;
  aboveMiddle: string;
  belowMiddle: string;
  insideMiddle: string;
  /** The sentence screen readers hear for the whole chart; format is the chart's number format. */
  summary: (groups: readonly Group[], limits: Limits, format: Format) => string;
  /** What screen readers hear while status is "loading". */
  loading: string;
};

export const GROUPED_BOX_PLOT_LABELS: GroupedBoxPlotLabels = {
  lower: "Lower",
  upper: "Upper",
  room: (amount) => amount,
  roomNote: (r) => `${r.over ? roomWord(r) : "to"} ${r.side}`,
  count: (n) => `${n} ${n === 1 ? "reading" : "readings"}`,
  empty: "No readings",
  readings: "Readings",
  median: "Median",
  middle: "Middle half",
  range: "Range",
  span: (from, to) => `${from} to ${to}`,
  groupNote: (amount, r) => noteOf(amount, r).replace(/^n/, "N"),
  reading: "Reading",
  toUpper: "To upper limit",
  toLower: "To lower limit",
  overUpper: "Over the upper limit",
  underLower: "Under the lower limit",
  aboveMiddle: "Above the middle half",
  belowMiddle: "Below the middle half",
  insideMiddle: "Inside the middle half",
  summary: (groups, limits, format) => describe(groups, limits, format),
  loading: "Grouped box plot. Readings are loading.",
};

export type GroupedBoxPlotProps = {
  /** One box each, in the order you give them. Every reading of a group goes in its values. */
  groups: readonly Group[];
  /** The same two limits for every group. Given the wrong way round, the smaller one is the lower. */
  limits: Limits;
  /** The name of the group the answer is about, drawn in the accent. Left out, it is the group nearest a limit; null accents none. */
  focus?: string | null;
  /** Number format; "axis" defaults to 2 decimals, "label" to 3. */
  format?: Format;
  /** Your own words for the chart: axis names, tooltip, screen-reader sentence. */
  labels?: Partial<GroupedBoxPlotLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** "loading" while the readings are on their way: the limits and the group names stay, the rest is a placeholder. */
  status?: "ready" | "loading";
  /** Called with the group, and the reading if there is one, under the pointer, finger or keyboard; null when none is. */
  onSelect?: (picked: { group: string; value?: number } | null) => void;
  /** "vertical": boxes stand side by side with the limits across, and lie on their side at a width where
   *  a column is too narrow for its words. "horizontal": always one row per group. */
  orientation?: "vertical" | "horizontal";
};

const TOP = 8;
const BAND_H = 24;
const ROW = 36;
/** Standing up: the room numbers above the plot, the plot, then names and counts under it. */
const PLOT_H = 180;
const V_BOTTOM = 40 + PLOT_H;
/** From this width a group's reading count sits under its name. */
const COUNTS_FROM = 480;
const GUTTER = 10;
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
/** Longest entrance: the last row's last dot. Then the animation classes come off. */
const ENTRANCE_MS = 1400;

/** Entrance timing in ms: each box grows out from its median, `row` after the one above; its dots
 *  start popping in `dots` after its box starts. Fewer rows step further apart. */
export function entrance(groups: number) {
  return { row: Math.min(80, 320 / Math.max(1, groups)), box: 500, dots: 200, total: ENTRANCE_MS };
}

/** The chart's height. Standing up it is the same for any number of groups (counts add a line);
 *  on its side it is a row per group, then the two lines of the axis. */
export function chartHeight(groups: number, orientation: "vertical" | "horizontal" = "vertical", counts = false): number {
  if (orientation === "vertical") return V_BOTTOM + (counts ? 42 : 28);
  return TOP + Math.max(1, groups) * ROW - (ROW - BAND_H) + 48;
}

/** The boxes stand up while every column has room for its words (name, count, room number and
 *  its line), 6px to spare; `words` holds each group's widths, `plotW` the width for the columns. */
export function columnsFit(words: number[][], plotW: number): boolean {
  const col = plotW / Math.max(1, words.length);
  return words.every((ws) => ws.every((x) => x <= col - 6));
}

/** Standing up, left and right move between groups and up and down step through the readings:
 *  the key nextStep would get for the same move on its side. */
export function keyFor(key: string, vertical: boolean): string {
  if (!vertical) return key;
  return ({ ArrowLeft: "ArrowUp", ArrowRight: "ArrowDown", ArrowUp: "ArrowRight", ArrowDown: "ArrowLeft" } as Record<string, string>)[key] ?? key;
}

/** What is drawn: each group's readings in value order, and the limits. */
export type Model = { groups: readonly Group[]; limits: Limits };

export function modelOf(groups: readonly Group[], limits: Limits): Model {
  return {
    groups: groups.map((g) => ({ name: g.name, values: [...g.values].sort((a, b) => a - b) })),
    limits: { lower: limits.lower, upper: limits.upper },
  };
}

/** Same groups, readings and limits give the same key, whatever arrays they came in. */
export function modelKey(groups: readonly Group[], limits: Limits): string {
  return `${groups.map((g) => `${JSON.stringify(g.name)}:${g.values.join(",")}`).join("|")}|${limits.lower},${limits.upper}`;
}

/** Part way from a to b. A group keeps its name and moves if it has as many readings as before; any other jumps. */
export function mixModel(a: Model, b: Model, t: number): Model {
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    groups: b.groups.map((g) => {
      const from = a.groups.find((p) => p.name === g.name);
      return from && from.values.length === g.values.length ? { name: g.name, values: g.values.map((v, i) => mix(from.values[i], v)) } : g;
    }),
    limits: { lower: mix(a.limits.lower, b.limits.lower), upper: mix(a.limits.upper, b.limits.upper) },
  };
}

/** New data glides from what is on screen: dots, boxes, limits and numbers move together. */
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

const NONE: Group[] = [];

export function GroupedBoxPlot({
  groups = NONE,
  limits: given,
  focus,
  format,
  labels,
  className,
  replayKey = 0,
  status = "ready",
  onSelect,
  orientation = "vertical",
}: GroupedBoxPlotProps) {
  // Limits given the wrong way round are read the right way: the smaller one is the lower limit.
  const limits = given.lower <= given.upper ? given : { lower: given.upper, upper: given.lower };
  const t = labels ? { ...GROUPED_BOX_PLOT_LABELS, ...labels } : GROUPED_BOX_PLOT_LABELS;
  const fmt = format ?? DEFAULT_FORMAT;
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  // ids for the solid box's ramp and grain, unique to this chart on the page
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rampId = `gbp-ramp-${uid}`;
  const grainId = `gbp-grain-${uid}`;
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipEl.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipEl.current, mouse.current));
  const [w, setW] = useState(0);
  const [still, setStill] = useState(false);
  // The entrance waits until the chart is in view and has its readings, plays once, then is done.
  const [seen, setSeen] = useState(false);
  const [done, setDone] = useState(false);
  const loading = status === "loading";
  const phase = !seen || loading ? "wait" : done ? "done" : "play";
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<Step | null>(null);
  const [byKey, setByKey] = useState(false);
  // Measured widths of the words the layout has to fit (names, the numbers on the right, the axis).
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [tipSize, setTipSize] = useState({ w: 170, h: 120, gap: 12 });

  // The target changes only when the content does, so a parent passing fresh
  // array literals every render doesn't restart the glide (or loop it).
  const key = modelKey(groups, limits);
  const make = () => modelOf(groups, limits);
  const [target, setTarget] = useState<Model>(make);
  const [targetKey, setTargetKey] = useState(key);
  if (key !== targetKey) {
    setTargetKey(key);
    setTarget(make());
  }
  const glided = useGlide(target, still, wrap);
  // While loading, only the limits and the names are known: draw them and a placeholder per row.
  const m: Model = loading ? { groups: target.groups.map((g) => ({ name: g.name, values: [] })), limits: target.limits } : glided;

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
  const label = loading ? t.loading : t.summary(groups, limits, fmt);
  const lim = m.limits;
  const n = m.groups.length;

  const rows = m.groups.map((g) => ({ name: g.name, values: g.values, stats: statsOf(g.values), room: roomOf(g.values, lim) }));
  const near = nearestGroup(m.groups, lim);
  const accent = focus === undefined ? near : focus === null ? -1 : m.groups.findIndex((g) => g.name === focus);
  const roomText = rows.map((r) => (r.room ? t.room(fmt(r.room.gap, "label"), r.room) : ""));
  const noteText = rows.map((r) => (r.room ? t.roomNote(r.room) : ""));
  const counts = w >= COUNTS_FROM;
  const countText = rows.map((r) => (counts && r.stats.count ? t.count(r.stats.count) : ""));
  const timing = entrance(n);
  const loText = fmt(lim.lower, "axis");
  const hiText = fmt(lim.upper, "axis");
  const fullW = rows.map((r, i) => sized(`name:${i}`, r.name));

  // Standing up, the limit numbers take a gutter on the left and every group a column. The boxes
  // stand while each column has room for its words; else the chart lies on its side for this width.
  const gutter = Math.ceil(Math.max(sized("lo", loText), sized("loName", t.lower), sized("hi", hiText), sized("hiName", t.upper))) + 14;
  const words = rows.map((r, i) => [
    fullW[i],
    countText[i] ? sized(`count:${i}`, countText[i]) : 0,
    roomText[i] ? sized(`room:${i}`, roomText[i]) : 0,
    noteText[i] ? sized(`note:${i}`, noteText[i]) : 0,
    !loading && !r.stats.count ? sized("empty", t.empty) : 0,
  ]);
  const vertical = orientation === "vertical" && (w === 0 || columnsFit(words, w - gutter));
  const H = vertical ? chartHeight(n, "vertical", counts) : chartHeight(n, "horizontal");
  const [d0, d1] = domain(m.groups.flatMap((g) => g.values), lim);
  const share = (v: number) => (v - d0) / (d1 - d0);

  // On its side: names on the left (a long one is cut to 28% of the width), the room numbers on the
  // right, the plot between them. ponytail: the cut is by share of the measured width, so it can
  // miss by a character or two; clip the column with a clipPath if that ever shows.
  const cap = Math.round(w * 0.28);
  const names = rows.map((r, i) => (vertical || fullW[i] <= cap ? r.name : clip(r.name, Math.max(1, Math.floor((r.name.length * cap) / fullW[i]) - 1))));
  const nameW = Math.min(cap, Math.max(0, ...fullW, ...countText.map((s, i) => (s ? sized(`count:${i}`, s) : 0))));
  const roomW = Math.max(0, ...roomText.map((s, i) => sized(`room:${i}`, s)), ...noteText.map((s, i) => sized(`note:${i}`, s)));
  const L = vertical ? gutter : nameW > 0 ? Math.ceil(nameW) + GUTTER : 2;
  const R = vertical ? w : Math.max(L + 1, w - Math.ceil(roomW) - GUTTER);
  const colW = (R - L) / Math.max(1, n);

  // Every mark is drawn in two coordinates: `at` along the value axis and `across` the group's band,
  // so the boxes stand up or lie down with the same code. ponytail: one transform for marks; the labels
  // are laid out per orientation, as they differ.
  const val = (v: number) => +(vertical ? V_BOTTOM - share(v) * PLOT_H : L + share(v) * (R - L)).toFixed(1);
  const band = (g: number) => {
    if (!vertical) return { a0: TOP + g * ROW, a1: TOP + g * ROW + BAND_H, box: BAND_H - 6, jitter: 1 };
    const cx = L + (g + 0.5) * colW;
    const bw = Math.min(colW - 10, 56);
    const box = Math.min(36, bw - 6);
    return { a0: cx - bw / 2, a1: cx + bw / 2, box, jitter: Math.min(box / 2 - 2, 10) / 6 };
  };
  const mid = (g: number) => {
    const b = band(g);
    return (b.a0 + b.a1) / 2;
  };
  const P = (at: number, across: number) => (vertical ? { x: across, y: at } : { x: at, y: across });
  const seg = (at0: number, ac0: number, at1: number, ac1: number) => {
    const a = P(at0, ac0);
    const b = P(at1, ac1);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  const box = (at0: number, at1: number, ac0: number, ac1: number) => {
    const a = P(Math.min(at0, at1), ac0);
    const b = P(Math.max(at0, at1), ac1);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
  };
  // Readings come in value order, so a spread stepped by index lines them up in slants: scramble it.
  const dotAcross = (g: number, i: number) => mid(g) + ((Math.imul(i ^ (i >>> 3), 0x45d9f3b) >>> 0) % 13 - 6) * band(g).jitter;
  const aLo = val(lim.lower);
  const aHi = val(lim.upper);
  const lastBand = band(Math.max(1, n) - 1);
  const bottom = vertical ? V_BOTTOM : lastBand.a1;

  // Limit labels: under the lines on its side, in the left gutter standing up.
  const [loAt, hiAt] = vertical
    ? limitLabels(aHi, aLo, 30, 30, H).reverse()
    : limitLabels(aLo, aHi, Math.max(sized("lo", loText), sized("loName", t.lower)), Math.max(sized("hi", hiText), sized("hiName", t.upper)), Math.max(1, R + GUTTER - 6));

  // Measure the words above once drawn (and again once web fonts load), then lay out with real widths.
  const measureKey = [w, accent, t.lower, t.upper, t.empty, loText, hiText, ...rows.map((r) => r.name), ...roomText, ...noteText, ...countText].join("|");
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, number> = {};
      svg.current?.querySelectorAll<SVGTextElement>("[data-measure]").forEach((node) => {
        next[node.dataset.measure!] = node.getComputedTextLength();
      });
      setSizes((prev) => (Object.keys(next).some((k) => !(Math.abs((prev[k] ?? -9) - next[k]) < 0.5)) ? next : prev));
    };
    measure();
    document.fonts?.ready.then(measure);
  }, [measureKey]);

  // What is selected, if it is still there after the data changed.
  const row = active && !loading ? rows[active.g] : undefined;
  const cur = active && row ? { g: active.g, i: active.i != null && active.i < row.values.length ? active.i : null } : null;
  const curRow = cur ? rows[cur.g] : null;

  const tip = (() => {
    if (!cur || !curRow) return null;
    const s = curRow.stats;
    if (cur.i == null) {
      const f2 = (v: number) => fmt(v, "axis");
      return {
        title: curRow.name,
        at: s.count ? val(s.median) : (aLo + aHi) / 2,
        rows: s.count
          ? [
              [t.readings, String(s.count)],
              [t.median, f2(s.median)],
              [t.middle, t.span(f2(s.p25), f2(s.p75))],
              [t.range, t.span(f2(s.min), f2(s.max))],
            ]
          : [],
        note: curRow.room ? t.groupNote(fmt(curRow.room.gap, "label"), curRow.room) : t.empty,
      };
    }
    const v = curRow.values[cur.i];
    return {
      title: curRow.name,
      at: val(v),
      rows: [
        [t.reading, fmt(v, "label")],
        [t.toUpper, fmt(lim.upper - v, "label")],
        [t.toLower, fmt(v - lim.lower, "label")],
      ],
      note: v > lim.upper ? t.overUpper : v < lim.lower ? t.underLower : v > s.p75 ? t.aboveMiddle : v < s.p25 ? t.belowMiddle : t.insideMiddle,
    };
  })();

  const tipKey = tip ? [tip.title, ...tip.rows.flat(), tip.note].join("|") : "";
  // the swatch beside the first row: the colour its box or its dot is drawn in
  const tipInk = !cur || !curRow ? undefined
    : cur.i == null ? (cur.g === accent ? "var(--_gbp-highlight)" : "var(--_gbp-box-stroke)")
    : curRow.values[cur.i] > lim.upper || curRow.values[cur.i] < lim.lower ? "var(--_gbp-over)" : "var(--_gbp-dot)";
  // The tooltip is measured, so it can be kept inside the chart.
  useLayoutEffect(() => {
    const el = tipEl.current;
    if (el) {
      const gap = pxOf(el, "--garage-tip-offset", 12);
      setTipSize((p) => (Math.abs(p.w - el.offsetWidth) < 1 && Math.abs(p.h - el.offsetHeight) < 1 && p.gap === gap ? p : { w: el.offsetWidth, h: el.offsetHeight, gap }));
    }
  }, [tipKey]);
  const tipAt = (() => {
    if (!tip || !cur) return null;
    const b = band(cur.g);
    const size = { tipW: tipSize.w, tipH: tipSize.h, chartW: w, chartH: H, gap: tipSize.gap };
    return vertical ? placeTipBeside({ x0: b.a0, x1: b.a1, y: tip.at, ...size }) : placeTip({ x: tip.at, rowTop: b.a0, rowH: BAND_H, ...size });
  })();

  // One way in for pointer, finger and keyboard, so onSelect hears about every change.
  const select = (next: Step | null) => {
    if (next?.g === active?.g && next?.i === active?.i) return;
    setActive(next);
    const r = next ? rows[next.g] : null;
    onSelect?.(next && r ? (next.i == null ? { group: r.name } : { group: r.name, value: r.values[next.i] }) : null);
  };

  // Mouse hover, a pen, or a finger: a dot reads one reading, anywhere else in a group's column or row reads the group.
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    if (loading) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const [at, across] = vertical ? [py, px] : [px, py];
    const g = vertical ? (px < L ? -1 : Math.floor((px - L) / colW)) : Math.floor((py - TOP + (ROW - BAND_H) / 2) / ROW);
    setByKey(false);
    if (g < 0 || g >= rows.length) return select(null);
    let best: number | null = null;
    let bd = e.pointerType === "mouse" ? 12 : 20;
    rows[g].values.forEach((v, i) => {
      if (covered(v, lim, rows[g].stats, g === accent)) return;
      const d = Math.abs(val(v) - at) + Math.abs(dotAcross(g, i) - across) * 0.3;
      if (d < bd) [best, bd] = [i, d];
    });
    select({ g, i: best });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (loading) return;
    const starts = rows.map((r) => (r.room?.side === "lower" ? 0 : r.values.length - 1));
    const next = nextStep(keyFor(e.key, vertical), cur, rows.map((r) => r.values.length), starts, accent >= 0 ? accent : near);
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    select(next);
  };

  const gbp = ["gbp", phase === "wait" && !still ? "gbp-wait" : "", phase === "play" && !still ? "gbp-play" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div
      ref={wrap}
      className={gbp}
      style={{ height: H }}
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
      <style href="gbp-grouped-box-plot" precedence="default">{GROUPED_BOX_PLOT_CSS}</style>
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
          {accent >= 0 && (
            <defs>
              <filter id={grainId} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
                <feTurbulence type="fractalNoise" baseFrequency={GRAIN.baseFrequency} numOctaves={GRAIN.numOctaves} seed={7} result="t" />
                <feColorMatrix in="t" type="saturate" values="0" result="g" />
                <feComponentTransfer in="g" result="n">
                  <feFuncR type="linear" slope={GRAIN.slope} intercept={(1 - GRAIN.slope) / 2} />
                  <feFuncG type="linear" slope={GRAIN.slope} intercept={(1 - GRAIN.slope) / 2} />
                  <feFuncB type="linear" slope={GRAIN.slope} intercept={(1 - GRAIN.slope) / 2} />
                  <feFuncA type="linear" slope={0} intercept={1} />
                </feComponentTransfer>
                <feBlend in="n" in2="SourceGraphic" mode="overlay" result="b" />
                <feComposite in="b" in2="SourceGraphic" operator="in" />
              </filter>
            </defs>
          )}
          <g visibility="hidden">
            {rows.map((r, i) => (
              <text key={i} className={i === accent ? "gbp-strong" : undefined} data-measure={`name:${i}`}>{r.name}</text>
            ))}
            {roomText.map((s, i) => (
              <text key={i} className="gbp-room" data-measure={`room:${i}`}>{s}</text>
            ))}
            {noteText.map((s, i) => (
              <text key={i} data-measure={`note:${i}`}>{s}</text>
            ))}
            {countText.map((s, i) => (
              <text key={i} data-measure={`count:${i}`}>{s}</text>
            ))}
            <text data-measure="empty">{t.empty}</text>
            <text className="gbp-num" data-measure="lo">{loText}</text>
            <text data-measure="loName">{t.lower}</text>
            <text className="gbp-num" data-measure="hi">{hiText}</text>
            <text data-measure="hiName">{t.upper}</text>
          </g>
          <g key={run}>
            {rows.map((r, g) => {
              const s = r.stats;
              const on = g === accent;
              const b = band(g);
              const c = mid(g);
              const half = b.box / 2;
              const look = dotLook(s.count, cur?.g === g);
              const step = Math.min(22, 440 / Math.max(1, s.count));
              // The box, whiskers and median grow out from the median, one group after another.
              const o = P(val(s.median), c);
              const grow = { transformOrigin: `${o.x}px ${o.y}px`, animationDelay: `${Math.round(g * timing.row)}ms` };
              const growClass = vertical ? "gbp-grow-y" : "gbp-grow";
              const skel = (k: number) => aLo + (aHi - aLo) * k;
              return (
                <g key={g} className={`gbp-row${cur && cur.g !== g ? " gbp-dim" : ""}`}>
                  <rect {...box(aLo, aHi, b.a0, b.a1)} rx={5} fill="var(--_gbp-band)" />
                  {s.count > 0 && (
                    <g className={growClass} style={grow}>
                      <line {...seg(val(s.min), c, val(s.max), c)} stroke="var(--_gbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                      <line {...seg(val(s.min), c - 5, val(s.min), c + 5)} stroke="var(--_gbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                      <line {...seg(val(s.max), c - 5, val(s.max), c + 5)} stroke="var(--_gbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                      {on ? (
                        <>
                          {/* The group asked about: a solid box, its ramp running along the value axis, the grain over it. */}
                          <linearGradient id={rampId} gradientUnits="userSpaceOnUse" {...rampLine(vertical, val(s.p25), val(s.p75), c)}>
                            {RAMP.map((name, k) => (
                              <stop key={name} offset={k / (RAMP.length - 1)} style={{ stopColor: `var(--_gbp-${name})` }} />
                            ))}
                          </linearGradient>
                          <rect className="gbp-solid" {...box(val(s.p25), val(s.p75), c - half, c + half)} rx={3} fill={`url(#${rampId})`} filter={`url(#${grainId})`} />
                        </>
                      ) : (
                        <rect className="gbp-box" {...box(val(s.p25), val(s.p75), c - half, c + half)} rx={3} />
                      )}
                    </g>
                  )}
                  {loading && (
                    <g className="gbp-skel">
                      <line {...seg(skel(0.2), c, skel(0.8), c)} stroke="var(--_gbp-whisker)" style={{ strokeWidth: "var(--garage-stroke-line,1.5px)" }} strokeLinecap="round" />
                      <rect className="gbp-box" {...box(skel(0.36), skel(0.64), c - half, c + half)} rx={3} stroke="var(--_gbp-box-stroke)" />
                    </g>
                  )}
                  {!loading && s.count === 0 && (
                    <text className="gbp-muted" {...P((aLo + aHi) / 2, c)} dy={4} textAnchor="middle">{t.empty}</text>
                  )}
                  {r.values.map((v, i) => {
                    // a covered reading still shows while the keyboard is on it, with its ring
                    if (covered(v, lim, s, on) && !(cur?.g === g && cur.i === i)) return null;
                    const p = P(val(v), dotAcross(g, i));
                    return (
                      <circle
                        key={i}
                        className={`gbp-pt${cur?.g === g && cur.i === i ? " gbp-on" : ""}`}
                        style={{ animationDelay: `${Math.round(g * timing.row + timing.dots + i * step)}ms` }}
                        cx={p.x}
                        cy={p.y}
                        r={cur?.g === g && cur.i === i ? look.r + 1 : v > lim.upper || v < lim.lower ? dotLook(s.count, true).r : look.r}
                        fill={dotInk(v, lim, s, on)}
                        fillOpacity={look.opacity}
                      />
                    );
                  })}
                  {s.count > 0 && (
                    <g className={growClass} style={grow}>
                      {/* The box's outline and the median go over the dots, so a crowd of them cannot bury the box. */}
                      <rect
                        className={`gbp-edge${on ? " gbp-focus" : ""}${cur?.g === g && cur.i == null ? " gbp-on" : ""}`}
                        {...box(val(s.p25), val(s.p75), c - half, c + half)}
                        rx={3}
                      />
                      <line {...seg(val(s.median), c - half, val(s.median), c + half)} stroke="var(--_gbp-median)" style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinecap="round" />
                    </g>
                  )}
                  {vertical ? (
                    <>
                      {r.room && (
                        <g className="gbp-late">
                          <text className="gbp-room" x={c} y={14} textAnchor="middle" fill={roomInk(!!r.room?.over, on)}>{roomText[g]}</text>
                          <text className="gbp-muted" x={c} y={28} textAnchor="middle">{noteText[g]}</text>
                        </g>
                      )}
                      <text className={on ? "gbp-strong" : "gbp-text"} x={c} y={V_BOTTOM + 20} textAnchor="middle">{names[g]}</text>
                      {countText[g] && <text className="gbp-muted" x={c} y={V_BOTTOM + 34} textAnchor="middle">{countText[g]}</text>}
                    </>
                  ) : (
                    <>
                      <text className={on ? "gbp-strong" : "gbp-text"} x={0} y={countText[g] ? c - 3 : c + 4}>{names[g]}</text>
                      {countText[g] && <text className="gbp-muted" x={0} y={c + 11}>{countText[g]}</text>}
                      {r.room && (
                        <g className="gbp-late">
                          <text className="gbp-room" x={w} y={c - 3} textAnchor="end" fill={roomInk(!!r.room?.over, on)}>{roomText[g]}</text>
                          <text className="gbp-muted" x={w} y={c + 11} textAnchor="end">{noteText[g]}</text>
                        </g>
                      )}
                    </>
                  )}
                </g>
              );
            })}
            {[aLo, aHi].map((a, i) => (
              <line
                key={i}
                {...(vertical ? { x1: L - 6, y1: a, x2: w, y2: a } : { x1: a, y1: TOP - 5, x2: a, y2: bottom + 5 })}
                stroke="var(--_gbp-limit)"
                style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }}
                strokeLinecap="round"
              />
            ))}
            {vertical ? (
              <>
                <text className="gbp-text gbp-num" x={L - 12} y={hiAt - 3} textAnchor="end">{hiText}</text>
                <text className="gbp-muted" x={L - 12} y={hiAt + 11} textAnchor="end">{t.upper}</text>
                <text className="gbp-text gbp-num" x={L - 12} y={loAt - 3} textAnchor="end">{loText}</text>
                <text className="gbp-muted" x={L - 12} y={loAt + 11} textAnchor="end">{t.lower}</text>
              </>
            ) : (
              <>
                <text className="gbp-text gbp-num" x={loAt} y={bottom + 22} textAnchor="middle">{loText}</text>
                <text className="gbp-muted" x={loAt} y={bottom + 38} textAnchor="middle">{t.lower}</text>
                <text className="gbp-text gbp-num" x={hiAt} y={bottom + 22} textAnchor="middle">{hiText}</text>
                <text className="gbp-muted" x={hiAt} y={bottom + 38} textAnchor="middle">{t.upper}</text>
              </>
            )}
          </g>
        </svg>
      )}
      {tip && tipAt && (
        <div ref={tipEl} className="gbp-tip" style={tipAt} aria-hidden="true">
          <span className="gbp-tip-title">{tip.title}</span>
          {tip.rows.map(([k, v], i) => (
            <span key={k} className="gbp-tip-row">
              <i style={i === 0 ? { background: tipInk } : undefined} />
              {k}
              <em>{v}</em>
            </span>
          ))}
          <small>{tip.note}</small>
        </div>
      )}
      <span className="gbp-sr" aria-live="polite">
        {byKey && tip ? `${[tip.title, ...tip.rows.map(([k, v]) => `${k} ${v}`), tip.note].join(". ")}.` : ""}
      </span>
    </div>
  );
}

/** The room words are never red: ink past a limit (the mark shows it), the accent on the group asked about. */
export const roomInk = (over: boolean, on: boolean) => (on && !over ? "var(--_gbp-highlight)" : "var(--_gbp-text-strong)");

// One gray for everything, one accent for the box of the group to look at (a solid ramp that
// ends in the accent, its dots white), red only past a
// limit (checked for colour-blind separation in both modes). The chart draws with
// private --_gbp-* copies that read the public --gbp-* first and fall back to these
// defaults, so --gbp-* set on the chart (className) or on any parent wins. gbp-dark,
// or a shadcn-style .dark ancestor, switches the defaults. gbp-theme on a parent
// gives things outside the chart, a legend say, the same public variables.
const LIGHT = {
  band: "#f3f4f6", whisker: "#9ca3af", box: "#e5e7eb", "box-stroke": "#c4c8cf", median: "#111827",
  limit: "var(--garage-text,#374151)", dot: "var(--garage-gray,#8b929c)", "dot-on": "#ffffff", highlight: "var(--garage-accent,#2563eb)", over: "var(--garage-over,#dc2626)",
  "ramp-deep": "var(--garage-ramp-deep,#4347c9)", "ramp-low": "var(--garage-ramp-low,#3f52e0)",
  text: "var(--garage-text,#374151)", "text-muted": "var(--garage-text-muted,#6b7280)", "text-strong": "var(--garage-text-strong,#111827)", ring: "#111827",
  "tip-bg": "var(--garage-tip-bg,#ffffff)", "tip-text": "var(--garage-tip-text,#111827)", "tip-border": "var(--garage-tip-border,rgba(17,24,39,.1))",
};
const DARK: typeof LIGHT = {
  band: "#25272b", whisker: "#4b5058", box: "rgba(255,255,255,.07)", "box-stroke": "#4b5058", median: "#f3f4f6",
  limit: "var(--garage-text-dark,#d1d5db)", dot: "var(--garage-gray-dark,#6b7280)", "dot-on": "#ffffff", highlight: "var(--garage-accent-dark,#4f8ff7)", over: "var(--garage-over-dark,#ef4444)",
  "ramp-deep": "var(--garage-ramp-deep-dark,#3d46c2)", "ramp-low": "var(--garage-ramp-low-dark,#4a5fe6)",
  text: "var(--garage-text-dark,#d1d5db)", "text-muted": "var(--garage-text-muted-dark,#9ca3af)", "text-strong": "var(--garage-text-strong-dark,#f9fafb)", ring: "#f9fafb",
  "tip-bg": "var(--garage-tip-bg-dark,#232428)", "tip-text": "var(--garage-tip-text-dark,#f3f4f6)", "tip-border": "var(--garage-tip-border-dark,rgba(255,255,255,.08))",
};
const own = (p: typeof LIGHT) => Object.entries(p).map(([k, v]) => `--_gbp-${k}:var(--gbp-${k},${v})`).join(";");
const shared = (p: typeof LIGHT) => Object.entries(p).map(([k, v]) => `--gbp-${k}:${v}`).join(";");

export const GROUPED_BOX_PLOT_CSS = `
:where(.gbp){${own(LIGHT)}}
:where(.gbp-dark .gbp,.gbp.gbp-dark,.dark .gbp){${own(DARK)}}
:where(.gbp-theme){${shared(LIGHT)}}
:where(.gbp-dark .gbp-theme,.gbp-theme.gbp-dark,.dark .gbp-theme){${shared(DARK)}}
.gbp{
  position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);
  -webkit-tap-highlight-color:transparent;
}
.gbp:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--_gbp-highlight);border-radius:var(--garage-radius,8px)}
.gbp svg{display:block;overflow:visible;font:inherit;touch-action:pan-y}
.gbp text{font-size:12px}
.gbp .gbp-text{fill:var(--_gbp-text)}
.gbp .gbp-num{font-variant-numeric:tabular-nums}
.gbp .gbp-muted{fill:var(--_gbp-text-muted)}
.gbp .gbp-strong{font-weight:var(--garage-weight-strong,600);fill:var(--_gbp-text-strong)}
.gbp .gbp-room{font-weight:var(--garage-weight-strong,600)}
.gbp .gbp-box{fill:var(--_gbp-box)}
.gbp .gbp-edge{fill:none;stroke:var(--_gbp-box-stroke);stroke-width:var(--garage-stroke-hair,1px)}
.gbp .gbp-edge.gbp-focus{stroke:none}
.gbp .gbp-edge.gbp-on{stroke:var(--_gbp-ring);stroke-width:var(--garage-stroke-strong,2px)}
.gbp .gbp-pt{transition:fill var(--garage-duration-state,.15s) ease,r var(--garage-duration-state,.15s) ease}
.gbp .gbp-row{transition:opacity var(--garage-duration-state,.15s) ease}
.gbp .gbp-dim{opacity:var(--garage-dim,.35)}
.gbp .gbp-pt.gbp-on{stroke:var(--_gbp-ring);stroke-width:var(--garage-stroke-strong,2px);fill-opacity:1}
.gbp-wait .gbp-pt,.gbp-wait .gbp-late,.gbp-wait .gbp-grow,.gbp-wait .gbp-grow-y{opacity:0}
.gbp-play .gbp-grow{transform-box:view-box;animation:gbp-grow var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.gbp-play .gbp-grow-y{transform-box:view-box;animation:gbp-grow-y var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
@keyframes gbp-grow{from{transform:scaleX(0)}}
@keyframes gbp-grow-y{from{transform:scaleY(0)}}
.gbp-play .gbp-pt{transform-box:fill-box;transform-origin:50% 50%;animation:gbp-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.gbp-play .gbp-late{animation:gbp-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes gbp-pop{from{transform:scale(.4);opacity:0}}
@keyframes gbp-fade{from{opacity:0}}
.gbp .gbp-skel{animation:gbp-pulse var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
@keyframes gbp-pulse{from{opacity:var(--garage-pulse,.35)}}
@media (prefers-reduced-motion:reduce){.gbp-play .gbp-pt,.gbp-play .gbp-late,.gbp .gbp-skel,.gbp-play .gbp-grow,.gbp-play .gbp-grow-y{animation:none}.gbp .gbp-row,.gbp .gbp-pt{transition:none}}
.gbp-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);box-sizing:border-box;width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:min(100%,var(--garage-tip-max-width,240px));padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--_gbp-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--_gbp-tip-bg);color:var(--_gbp-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.gbp-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.gbp-tip-title{opacity:var(--garage-tip-note,.6)}
.gbp-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.gbp-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.gbp-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.gbp-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.gbp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (forced-colors:active){
.gbp{--garage-dim:1!important;--garage-tip-note:1!important}
.gbp{forced-color-adjust:none;--_gbp-band:Canvas!important;--_gbp-whisker:CanvasText!important;--_gbp-box:Canvas!important;--_gbp-box-stroke:CanvasText!important;--_gbp-median:CanvasText!important;--_gbp-limit:CanvasText!important;--_gbp-dot:CanvasText!important;--_gbp-dot-on:CanvasText!important;--_gbp-ramp-deep:Highlight!important;--_gbp-ramp-low:Highlight!important;--_gbp-highlight:Highlight!important;--_gbp-over:LinkText!important;--_gbp-text:CanvasText!important;--_gbp-text-muted:CanvasText!important;--_gbp-text-strong:CanvasText!important;--_gbp-ring:CanvasText!important;--_gbp-tip-bg:Canvas!important;--_gbp-tip-text:CanvasText!important;--_gbp-tip-border:CanvasText!important}
.gbp-theme{--gbp-band:Canvas!important;--gbp-whisker:CanvasText!important;--gbp-box:Canvas!important;--gbp-box-stroke:CanvasText!important;--gbp-median:CanvasText!important;--gbp-limit:CanvasText!important;--gbp-dot:CanvasText!important;--gbp-dot-on:CanvasText!important;--gbp-ramp-deep:Highlight!important;--gbp-ramp-low:Highlight!important;--gbp-highlight:Highlight!important;--gbp-over:LinkText!important;--gbp-text:CanvasText!important;--gbp-text-muted:CanvasText!important;--gbp-text-strong:CanvasText!important;--gbp-ring:CanvasText!important;--gbp-tip-bg:Canvas!important;--gbp-tip-text:CanvasText!important;--gbp-tip-border:CanvasText!important}
.gbp .gbp-solid{fill:Canvas;filter:none}
.gbp .gbp-edge.gbp-focus{stroke:Highlight}
}
`;
