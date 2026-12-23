"use client";
// Line chart · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/line-chart

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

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

/**
 * Moves the tooltip beside the mouse pointer (`at`, in client pixels), inside `chart`. It keeps to one side of both the
 * pointer and `read` (the x read and its points' heights, in the drawing's pixels), so it never covers those points or
 * the hover line; where neither side has room it sits above the points and the pointer, or under them. Where it would reach below `floor` (the plot's bottom in the drawing's pixels) it slides up beside the pointer, so it
 * covers neither the x labels and the pill under the point nor the line. With no pointer (a tap, a key) it stays on its
 * target.
 */
function followPointer(chart: HTMLElement | null, tip: HTMLElement | null, at: { x: number; y: number } | null, floor?: number, read?: { x: number; ys: number[] }) {
  if (!tip) return;
  if (!chart || !at) return void delete tip.dataset.follow;
  tip.dataset.follow = "";
  const c = chart.getBoundingClientRect();
  const parent = tip.offsetParent ?? chart;
  const o = parent.getBoundingClientRect();
  const gap = pxOf(tip, "--garage-tip-offset", 12);
  const p = tipAtPointer({ x: at.x - c.left, y: at.y - c.top }, { w: tip.offsetWidth, h: tip.offsetHeight }, { w: c.width, h: c.height }, gap);
  const svg = chart.querySelector(":scope > svg")?.getBoundingClientRect();
  if (svg && read) {
    const px = at.x - c.left, cx = svg.left - c.left + read.x, w = tip.offsetWidth, h = tip.offsetHeight;
    const right = Math.max(px, cx) + gap, left = Math.min(px, cx) - gap - w;
    if (right + w <= c.width) p.x = right;
    else if (left >= 0) p.x = left;
    else if (read.ys.length) {
      const py = at.y - svg.top, above = svg.top - c.top + Math.min(py, ...read.ys) - gap - h;
      p.y = above >= 0 ? above : svg.top - c.top + Math.max(py, ...read.ys) + gap;
    }
  }
  if (svg && floor != null) p.y = Math.max(0, Math.min(p.y, svg.top - c.top + floor - tip.offsetHeight));
  const left = p.x + c.left - o.left - parent.clientLeft;
  // --tip-x is an inline-start offset, so on a right-to-left page it counts from the right
  const rtl = getComputedStyle(tip).direction === "rtl";
  tip.style.setProperty("--tip-x", `${rtl ? parent.clientWidth - left - tip.offsetWidth : left}px`);
  tip.style.setProperty("--tip-y", `${p.y + c.top - o.top - parent.clientTop}px`);
}

// Visual options: start
// The same code sits in the bar, column and line chart.

/** How the marks are filled: solid (the default, a colour ramp with bands of hue and grain), dither (2px squares, denser toward the value) or glow (4px cells, the asked-about mark lit). */
export type Visual = "solid" | "dither" | "glow";
/**
 * One cell of a dither or glow fill: `a` px along the mark from its base, `c` px across it,
 * `k` how near the value it is (the floor at the base, 1 at the value), `g` where it sits on
 * the colour ramp (0 at the base, 1 at the value), `lv` the step of the dithered front it
 * arrives on (0 to 3), `edge` px to the mark's nearest edge and `end` px to its value end.
 * In glow, `lit` cells take the colour ramp, with `n` (0 to 1) for their brightness and
 * `spark` 0, 1 (pink), 2 (hot) or 3 (violet); the rest of a lit mark is a dim track. A gray glow mark has no lit cells.
 * In dither, `lit` is false for a cell the pattern leaves off, kept faint on a bar or a column.
 */
export type Cell = { a: number; c: number; k: number; n: number; spark: number; lit: boolean; g: number; lv: number; edge: number; end: number };

/** The grids (dither with its own floor, higher, so a mark on a light page is not mostly page), the density curve, its floor at the base, the most cells one mark draws before its grid spreads out, and how faint dither's unlit cells stay on a bar or a column. */
const LOOK = { dither: { size: 2, step: 3, floor: 0.65 }, glow: { size: 4, step: 5 }, curve: 1.6, floor: 0.3, budget: 24000, under: 0.14 };
/** A 4x4 ordered (Bayer) threshold pattern, read row by row. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A number from 0 to 1 that depends only on its inputs, so a cell looks the same on every render, server and client alike. */
function noise(i: number, j: number, s: number): number {
  let h = Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(j + 1, 0x165667b1) ^ Math.imul(s + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The cells for one mark. The mark is `across` px wide and reaches `reach` px from its base
 * toward its value: one length for a bar, or a length at each point across it for the fill
 * under a line. Pure and seeded by each cell's place, so the same input always gives the same cells.
 * - dither: 2px squares on a 3px grid, kept where the density beats the Bayer threshold.
 * - glow: 4px cells on a 5px grid, every place filled. A gray mark is an even grid. In the lit
 *   mark more cells are lit toward the value (all of them when it is under three cells wide);
 *   the others stay as a dim track. Past a limit every cell is lit.
 * Density runs from `floor` at the base to 1 at the value; past a limit (`over`) it is 1 throughout.
 * The colour ramp runs from 0 at the base to `span` at the value. `dense` scales dither's
 * density for the hovered mark and the band of light (Infinity keeps every cell). With `under`
 * dither keeps the cells its pattern leaves off too, as unlit cells drawn faint, so the thin
 * end of a bar or a column keeps its shape.
 */
export function visualCells(o: {
  look: "dither" | "glow";
  role: "lit" | "rest" | "over";
  across: number;
  reach: number | ((c: number) => number);
  floor?: number;
  seed?: number;
  budget?: number;
  span?: number;
  dense?: number;
  under?: boolean;
}): { size: number; step: number; cells: Cell[] } {
  const { look, role, across, seed = 0, floor = look === "dither" ? LOOK.dither.floor : LOOK.floor, budget = LOOK.budget, span = 1, dense = 1, under = false } = o;
  const reach = o.reach;
  const lenAt = typeof reach === "number" ? () => reach : (c: number, s: number) => Math.min(reach(c), reach(c + s));
  let { size, step } = LOOK[look];
  const plan = () => {
    const lanes = across >= size ? Math.floor((across - size) / step) + 1 : 0;
    const off = Math.floor((across - (lanes - 1) * step - size) / 2);
    const lens = Array.from({ length: lanes }, (_, l) => lenAt(off + l * step, size));
    const count = lens.reduce((n, len) => n + (len >= size ? Math.floor((len - size) / step) + 1 : 0), 0);
    return { off, lens, count };
  };
  let p = plan();
  // a huge mark spaces its cells out instead of drawing more of them
  for (let f = 2; p.count > budget; f++) {
    size = LOOK[look].size * f;
    step = LOOK[look].step * f;
    p = plan();
  }
  const cells: Cell[] = [];
  p.lens.forEach((len, l) => {
    const c = p.off + l * step;
    for (let n = 0; n * step + size <= len; n++) {
      const a = n * step;
      const k = role === "over" ? 1 : Math.min(1, floor + (1 - floor) * Math.pow((a + size / 2) / len, LOOK.curve));
      const at = { g: Math.min(1, (span * (a + size / 2)) / len), edge: Math.min(a, len - a - size, c, across - c - size), end: len - a - size };
      if (look === "dither") {
        // the front condenses in four steps of a second ordered pattern, so the pixels it scatters are not the fill's own
        const lit = k * dense > (BAYER[(l % 4) * 4 + (n % 4)] + 0.5) / 16;
        if (lit || under) cells.push({ a, c, k, n: 0, spark: 0, lit, lv: BAYER[((l + 1) % 4) * 4 + ((n + 2) % 4)] >> 2, ...at });
        continue;
      }
      // under a line the fill fades to nothing at the bottom: the last sliver is left out
      if (k <= 0.04) continue;
      if (role === "rest") {
        cells.push({ a, c, k, n: 0, spark: 0, lit: false, lv: 0, ...at });
        continue;
      }
      const lit = p.lens.length < 3 || noise(l, n, seed + 9) <= 0.42 + 0.6 * k;
      const s = noise(n, l, seed);
      // a lit cell is hot (2), pink (1) or violet (3) now and then; pink and violet stay out of the brightest part, violet keeps low
      const spark = !lit ? 0 : role === "over" ? (s > 0.9 ? 1 : 0) : s > 0.975 ? 2 : k >= 0.8 ? 0 : s > 0.9 && k < 0.65 ? 1 : s > 0.9 - 0.5 * Math.min(1, Math.max(0, (0.8 - k) / 0.45)) ? 3 : 0;
      cells.push({ a, c, k, n: lit ? noise(n + 3, l + 7, seed) : 0, spark, lit, lv: 0, ...at });
    }
  });
  return { size, step, cells };
}

/** Chart variables the cells are painted with, so dark mode and a theme class reach them. */
export type CellPaint = {
  lit: string; rest: string; over: string; low: string; mid: string; high: string; spark: string; hot: string; violet: string; flare: string;
  /** A lit glow cell's opacity: at least `base` + 0.8 x nearness, scaled from `floor` to 1 by its brightness; a violet cell at least `violetFloor`. */
  base: string; floor: string; violetFloor: string;
  /** Opacity of the dim track in a lit glow mark, and of the bloom behind its lit cells. */
  track: string; bloom: string;
  /** Dither's ramps: `rampDeep`, `rampLow`, the accent (`lit`), `rampHigh` and `rampTip` at 0, 35, 65, 85 and 100%, and past a limit `over` to `warm` to `overHigh`. Glow's red runs `overDeep` to `over` to `overHigh`. */
  rampDeep: string; rampLow: string; rampHigh: string; rampTip: string; warm: string; overDeep: string; overHigh: string;
  /** The entrance's run in dither and in glow, its bright head, and both past a limit. */
  run: string; runHot: string; glowRun: string; glowHot: string; overRun: string; overHot: string;
};

const mix = (a: string, b: string, t: number) => (t <= 0 ? a : t >= 1 ? b : `color-mix(in oklab, ${a}, ${b} ${+(t * 100).toFixed(1)}%)`);

/** Cells as one SVG path: rounded in glow, crisp squares in dither. */
function cellPath(cells: readonly Cell[], size: number, at: (cell: Cell) => readonly [number, number], glow: boolean): string {
  const r = glow ? size / 5 : 0;
  const e = size - 2 * r;
  let d = "";
  for (const cell of cells) {
    const [x, y] = at(cell);
    d += r ? `M${x + r} ${y}h${e}q${r} 0 ${r} ${r}v${e}q0 ${r}-${r} ${r}h${-e}q${-r} 0-${r}-${r}v${-e}q0-${r} ${r}-${r}z` : `M${x} ${y}h${size}v${size}h${-size}z`;
  }
  return d;
}

/**
 * Cells as SVG paths, one path per paint: dither one per step of its colour ramp, glow one
 * per colour step, brightness step and spark. `at` places a cell's top-left corner in the SVG.
 * In glow the lit cells bloom: `id` names their group, `blur` the chart's blur filter.
 */
export function Cells({ look, role, cells, size, at, paint, id, blur }: {
  look: "dither" | "glow";
  role: "lit" | "rest" | "over";
  cells: readonly Cell[];
  size: number;
  at: (cell: Cell) => readonly [number, number];
  paint: CellPaint;
  id?: string;
  blur?: string;
}) {
  const glow = look === "glow";
  type G = { k: number; n: number; g: number; spark: number; lit: boolean; cells: Cell[] };
  const groups = new Map<string, G>();
  for (const cell of cells) {
    // gray steps its opacity finely; a lit cell's colour moves in tenths along the ramp; dither's blue moves in sixteenths, red in eighths
    const k = !glow ? 1 : cell.lit ? Math.round(cell.k * 10) / 10 : Math.round(cell.k * 20) / 20;
    const n = Math.round(cell.n * 10) / 10;
    const q = !glow && role === "lit" ? 16 : 8;
    const g = role !== "rest" && (!glow || role === "over") ? Math.round(cell.g * q) / q : 0;
    const key = `${k} ${n} ${g} ${cell.spark} ${cell.lit}`;
    const group = groups.get(key) ?? { k, n, g, spark: cell.spark, lit: cell.lit, cells: [] };
    group.cells.push(cell);
    groups.set(key, group);
  }
  const fill = (g: G) => {
    if (!glow && role === "rest") return paint.rest;
    if (!glow && role === "over") return g.g < 0.5 ? mix(paint.over, paint.warm, g.g * 2) : mix(paint.warm, paint.overHigh, g.g * 2 - 1);
    if (!glow) {
      // solid's five steps, with the cyan pulled in to 85% so the pale tip gets room
      const at = [0, 0.35, 0.65, 0.85, 1], cs = [paint.rampDeep, paint.rampLow, paint.lit, paint.rampHigh, paint.rampTip];
      let i = 0;
      while (i < 3 && g.g > at[i + 1]) i++;
      return mix(cs[i], cs[i + 1], (g.g - at[i]) / (at[i + 1] - at[i]));
    }
    if (role === "rest") return paint.rest;
    if (!g.lit) return paint.low;
    if (role === "over" && g.spark) return paint.flare;
    if (g.spark) return g.spark === 2 ? paint.hot : g.spark === 3 ? paint.violet : paint.spark;
    // deep to the mark's colour by the middle, then most of the way to its light end only near the value; red runs by its place past the limit
    const [lo, md, hi, t] = role === "over" ? [paint.overDeep, paint.over, paint.overHigh, g.g] : [paint.low, paint.mid, paint.high, g.k];
    return t < 0.55 ? mix(lo, md, t / 0.55) : mix(md, hi, t < 0.8 ? ((t - 0.55) / 0.25) * 0.4 : 0.4 + ((t - 0.8) / 0.2) * 0.6);
  };
  const opacity = (g: G) => {
    if (!glow) return g.lit ? undefined : LOOK.under;
    if (role === "rest") return `${+(0.38 + 0.62 * g.k).toFixed(3)}`;
    if (!g.lit) return paint.track;
    const o = `calc(min(1, ${paint.base} + ${+(0.8 * g.k).toFixed(2)}) * (${paint.floor} + (1 - ${paint.floor}) * ${g.n}))`;
    return g.spark === 3 ? `max(${paint.violetFloor}, ${o})` : o;
  };
  const draw = (gs: G[]) => gs.map((g) => (
    <path key={`${g.k} ${g.n} ${g.g} ${g.spark} ${g.lit}`} d={cellPath(g.cells, size, at, glow)} shapeRendering={glow ? undefined : "crispEdges"} style={{ fill: fill(g), fillOpacity: opacity(g) }} />
  ));
  const all = [...groups.values()];
  if (!glow || role === "rest" || !id) return <>{draw(all)}</>;
  return (
    <>
      {draw(all.filter((g) => !g.lit))}
      {blur && <use href={`#${id}`} filter={`url(#${blur})`} style={{ opacity: paint.bloom }} />}
      <g id={id}>{draw(all.filter((g) => g.lit))}</g>
    </>
  );
}

/**
 * The entrance (D7d): how far behind the run the fill's front sits as it condenses (dither)
 * or fades in (glow), the length of the run's tail and of its bright head, all in px, and how
 * strong the faint outline of a mark not reached yet is.
 */
export const FRONT = { band: 18, tail: 48, head: 9, outline: 0.3, far: 4096 };

/**
 * The masks that bring a mark in, in px along the way it grows: `front` is the SVG transform
 * from those coordinates to the chart's. Each holds a rect the chart's CSS moves from 0 to
 * `--to` (its `<pre>-mv` class) and, for the run, fades out once it stops (`<pre>-tail`):
 * - `<id>f0` to `<id>f3`: the fill, one per step of the front (glow has one, with a soft edge);
 * - `<id>x`: what the run has not reached yet, for the faint outline;
 * - `<id>t` and `<id>h`: the run's tail and its bright head.
 */
export function FrontMasks({ id, pre, look, len, front, delay }: { id: string; pre: string; look: "dither" | "glow"; len: number; front: string; delay?: string }) {
  const { band, tail, head, far } = FRONT;
  const box = { maskUnits: "userSpaceOnUse", x: -far, y: -far, width: 2 * far, height: 2 * far } as const;
  const mv = (to: number) => ({ "--to": `${to}px`, ...(delay ? { "--d": delay } : {}) }) as CSSProperties;
  const rect = (key: string, x: number, width: number, to: number, fill = "#fff", cls = "") => (
    <mask id={`${id}${key}`} {...box}>
      <g transform={front}><rect className={`${pre}-mv${cls}`} x={x} y={-far} width={width} height={2 * far} fill={fill} style={mv(to)} /></g>
    </mask>
  );
  return (
    <defs>
      <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1={-band} x2={0} y1={0} y2={0}><stop offset={0} stopColor="#fff" /><stop offset={1} stopColor="#fff" stopOpacity={0} /></linearGradient>
      <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" x1={-tail} x2={0} y1={0} y2={0}><stop offset={0} stopColor="#fff" stopOpacity={0} /><stop offset={1} stopColor="#fff" /></linearGradient>
      {look === "glow"
        ? rect("f0", -far, far, len + band, `url(#${id}s)`)
        : [0, 1, 2, 3].map((lv) => {
            const o = Math.round(band * ((lv + 0.5) / 4));
            return <g key={lv}>{rect(`f${lv}`, -far, far - o, len + o)}</g>;
          })}
      {rect("x", 0, far, len)}
      {rect("t", -tail, tail, len, `url(#${id}c)`, ` ${pre}-tail`)}
      {rect("h", -head, head, len, "#fff", ` ${pre}-tail`)}
      <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={3} /></filter>
    </defs>
  );
}

/** One part of a mark brought in by `FxMark`: its cells and where they sit. */
export type FxPart = { role: "lit" | "rest" | "over"; cells: readonly Cell[]; size: number; step: number; at: (cell: Cell) => readonly [number, number] };

/**
 * A dither or glow mark with its entrance: a faint outline at its value size, the fill
 * following a straight front, and on the asked-about mark (`lit`) a bright run tracing its
 * edges from zero, which stops on the value. `cap` sits in the fill; `hot` flashes once
 * with the run's head as it stops; `flash` lights up as the run passes it (a limit).
 */
export function FxMark({ id, pre, look, lit, len, front, delay, parts, paint, cap, hot, flash }: {
  id: string; pre: string; look: "dither" | "glow"; lit: boolean; len: number; front: string; delay?: string;
  parts: readonly FxPart[]; paint: CellPaint; cap?: ReactNode; hot?: ReactNode; flash?: ReactNode;
}) {
  const glow = look === "glow";
  const levels = glow ? [0] : [0, 1, 2, 3];
  const ring = (p: FxPart) => p.cells.filter((c) => c.edge < (glow ? p.step : 2 * p.step));
  const outline = (p: FxPart) => cellPath(p.cells.filter((c) => c.edge < p.step), p.size, p.at, glow);
  const base = lit ? (glow ? paint.low : paint.lit) : paint.rest;
  const [runColour, hotColour] = glow ? [paint.glowRun, paint.glowHot] : [paint.run, paint.runHot];
  const runs = lit ? parts.map((p) => ({ d: cellPath(ring(p), p.size, p.at, glow), colour: p.role === "over" ? paint.overRun : runColour, hotColour: p.role === "over" ? paint.overHot : hotColour })) : [];
  return (
    <>
      <FrontMasks id={id} pre={pre} look={look} len={len} front={front} delay={delay} />
      <g mask={`url(#${id}x)`} opacity={FRONT.outline} style={{ fill: base }}>
        {parts.map((p, i) => <path key={i} d={outline(p)} shapeRendering={glow ? undefined : "crispEdges"} />)}
      </g>
      {levels.map((lv) => (
        <g key={lv} mask={`url(#${id}f${lv})`}>
          {parts.map((p, i) => (
            <Cells key={i} look={look} role={p.role} cells={glow ? p.cells : p.cells.filter((c) => c.lv === lv)} size={p.size} at={p.at} paint={paint}
              id={`${id}p${i}`} blur={glow && p.role !== "rest" ? `${id}b` : undefined} />
          ))}
        </g>
      ))}
      {cap && <g mask={`url(#${id}f0)`}>{cap}</g>}
      {lit && (
        <>
          <g mask={`url(#${id}t)`}>
            <g filter={`url(#${id}b)`} style={{ opacity: paint.bloom }}>{runs.map((r, i) => <path key={i} d={r.d} style={{ fill: r.colour }} />)}</g>
            {runs.map((r, i) => <path key={i} d={r.d} style={{ fill: r.colour }} shapeRendering={glow ? undefined : "crispEdges"} />)}
            {flash}
          </g>
          <g mask={`url(#${id}h)`}>
            {runs.map((r, i) => <path key={i} d={r.d} style={{ fill: r.hotColour }} shapeRendering={glow ? undefined : "crispEdges"} />)}
            {hot}
          </g>
        </>
      )}
    </>
  );
}

/**
 * What the band of light is made of in dither and glow: every cell of the mark in one pale colour
 * (`over` past a limit), one path per step of opacity. Under a line (`fade`) the cells fade toward
 * the base as the fill does. In glow they bloom, at `bloom`.
 */
export function LitCells({ look, parts, colour, over, id, bloom, fade }: {
  look: "dither" | "glow"; parts: readonly FxPart[]; colour: string; over: string; id: string; bloom: string; fade?: boolean;
}) {
  const glow = look === "glow";
  const paths = parts.flatMap((p, i) => {
    const by = new Map<number, Cell[]>();
    for (const c of p.cells) {
      const o = !fade ? 1 : glow ? Math.min(1, Math.round((0.12 + 1.05 * c.k) * 10) / 10) : 0.85;
      const list = by.get(o);
      if (list) list.push(c);
      else by.set(o, [c]);
    }
    return [...by].map(([o, cs]) => (
      <path key={`${i} ${o}`} d={cellPath(cs, p.size, p.at, glow)} shapeRendering={glow ? undefined : "crispEdges"} style={{ fill: p.role === "over" ? over : colour, fillOpacity: o }} />
    ));
  });
  if (!glow) return <>{paths}</>;
  return (
    <>
      <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={3} /></filter>
      <g filter={`url(#${id}b)`} style={{ opacity: bloom }}>{paths}</g>
      <g>{paths}</g>
    </>
  );
}

/**
 * The band of light for a chart with prefix `p`: an element with the class `<p>-band` holds a lit
 * copy of the mark, and a slanted band (a wide soft edge round a bright core, 96px across the way
 * the mark grows) shows it. The band leans `lean` degrees, more on a thin mark so the slant reads
 * the same everywhere. It starts just outside the base, travels at an even pace (ease-draw) over
 * `takes`, stops with its core on the value end, then fades out over duration-fade.
 * `--<p>-band-thick` is the mark's thickness across, so the band ends exactly on the value.
 * The band is a CSS mask moved by a registered property, so it repaints in every browser. A chart
 * hides `<p>-band` with reduced motion and in forced colours.
 */
export const bandCss = (p: string, axis: "x" | "y", lean: number, takes: "long" | "grow") => {
  const v = (name: string) => `var(--${p}-${name})`;
  const [b, cos, sin] = [v("b"), v("band-cos"), v("band-sin")];
  const time = `var(--garage-duration-${takes},${takes === "long" ? ".9s" : ".7s"})`;
  return `@property --${p}-b{syntax:"<length-percentage>";inherits:false;initial-value:0px}
.${p}-band{--${p}-band-lean:${lean}deg;--${p}-band-angle:${axis === "x" ? `calc(90deg + ${v("band-lean")})` : `calc(360deg - ${v("band-lean")})`};
  --${p}-band-cos:cos(${v("band-lean")});--${p}-band-sin:sin(${v("band-lean")});
  --${p}-band-from:calc(${v("band-thick")} / 2 * ${sin} - 50px * ${cos});--${p}-band-to:calc(100% - ${v("band-thick")} / 2 * ${sin});
  --${p}-band-mask:linear-gradient(${v("band-angle")},transparent calc(${b} - 48px * ${cos}),rgb(0 0 0/30%) calc(${b} - 19.2px * ${cos}),#000 ${b},rgb(0 0 0/30%) calc(${b} + 19.2px * ${cos}),transparent calc(${b} + 48px * ${cos}));
  --${p}-band-delays:0s,${time};
  mask-image:${v("band-mask")};pointer-events:none;
  animation:${p}-band ${time} var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both,${p}-band-out var(--garage-duration-fade,.35s) ease both;animation-delay:${v("band-delays")}}
@keyframes ${p}-band{from{--${p}-b:${v("band-from")}}to{--${p}-b:${v("band-to")}}}
@keyframes ${p}-band-out{from{opacity:1}to{opacity:0}}`;
};

/**
 * Loading: each mark's empty track, edged at the pulse's strength, and what crosses it there
 * and back, one pass a pulse beat on ease-in-out. solid: a soft band of light in the gray
 * (half of it at most 46px, or 30% of the track); dither and glow: a run of `run` cells pacing
 * the track's two long edges, thinning out toward its ends, at `ink`. Each track runs `lag` ms
 * behind the one before, so they do not move as one block.
 */
export const LOAD = { run: 14, thin: 0.35, lag: 130, ink: 0.7 };
export function LoadTrack({ pre, look, axis, i, thick, style }: { pre: string; look: Visual; axis: "x" | "y"; i: number; thick: number; style?: CSSProperties }) {
  const lag = { [`--${pre}-load-lag`]: `${-i * LOAD.lag}ms`, ...style } as CSSProperties;
  if (look === "solid") return <i className={`${pre}-load ${pre}-load-band`} style={lag} />;
  const glow = look === "glow";
  const step = glow ? 5 : 3;
  const size = step - 1;
  const run = LOAD.run * step;
  const cells: Cell[] = [];
  for (let n = 0; n < LOAD.run; n++) for (const row of [0, 1]) for (const side of [0, 1]) {
    if (1 - Math.abs(n - (LOAD.run - 1) / 2) / (LOAD.run / 2) - row * LOAD.thin <= (BAYER[row * 4 + (n % 4)] + 0.5) / 16) continue;
    cells.push({ a: n * step, c: side ? thick - size - row * step : row * step } as Cell);
  }
  const at = (c: Cell): readonly [number, number] => (axis === "x" ? [c.a, c.c] : [c.c, run - c.a - size]);
  return (
    <i className={`${pre}-load`} style={{ ...lag, [`--${pre}-load-run`]: `${run}px` } as CSSProperties}>
      <svg className={`${pre}-load-run`} width={axis === "x" ? run : thick} height={axis === "x" ? thick : run}>
        <path d={cellPath(cells, size, at, glow)} shapeRendering={glow ? undefined : "crispEdges"} fillOpacity={LOAD.ink} />
      </svg>
    </i>
  );
}
/** The loading track's CSS: `gray` is the chart's own name for its gray. The chart hides the moving part with reduced motion. */
export const loadCss = (p: string, axis: "x" | "y", gray: string) => {
  const v = (name: string) => `var(--${p}-${name})`;
  const beat = `var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate`;
  const along = axis === "x" ? "inset-inline-start" : "bottom";
  return `@property --${p}-load-p{syntax:"<length-percentage>";inherits:false;initial-value:0px}
.${p}-load{position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:var(--garage-radius-mark,4px)}
.${p}-load::before{content:"";position:absolute;inset:0;border:var(--garage-stroke-hair,1px) solid ${v(gray)};border-radius:inherit;opacity:var(--garage-pulse,.35)}
.${p}-load-band::after{content:"";position:absolute;inset:0;--${p}-load-half:min(46px,30%);
  background:linear-gradient(${axis === "x" ? "to right" : "to top"},transparent calc(${v("load-p")} - ${v("load-half")}),color-mix(in srgb,${v(gray)} 50%,transparent) ${v("load-p")},transparent calc(${v("load-p")} + ${v("load-half")}));
  animation:${p}-load ${beat};animation-delay:${v("load-lag")}}
.${p}-load-run{position:absolute;${axis === "x" ? "top" : "inset-inline-start"}:0;${along}:0;fill:${v(gray)};animation:${p}-pace ${beat};animation-delay:${v("load-lag")}}
@keyframes ${p}-load{to{--${p}-load-p:100%}}
@keyframes ${p}-pace{to{${along}:calc(100% - ${v("load-run")})}}`;
};

/** Solid's grain: film grain as one tile of SVG noise, shared by every mark instead of a filter on each. `mid` over the asked-about mark, `quiet` over gray. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
export const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

/** [where along the mark, half-width as a share of its length, half-width cap in px, colour, opacity, tilt] */
export type Band = readonly [number, number, number, "deep" | "high" | "tip", number, number];
/** Solid's slanted bands: deep near the base, cyan (orange past a limit) past the middle, pale at the value. A deep band is `--<p>-deep-bands` times stronger in dark. */
export const BANDS: { lit: readonly Band[]; over: readonly Band[] } = {
  lit: [[0.14, 0.22, 70, "deep", 0.2, 0.06], [0.62, 0.2, 60, "high", 0.36, -0.06], [0.9, 0.12, 38, "tip", 0.5, 0.04]],
  over: [[0.15, 0.24, 44, "deep", 0.2, 0.06], [0.6, 0.2, 30, "high", 0.38, -0.06], [0.92, 0.12, 22, "tip", 0.5, 0.04]],
};

/** The colour of each band in BANDS, for the chart with prefix `p`. */
export const bandColour = (p: string): Record<string, Record<string, string>> => {
  const v = (name: string) => `var(--${p}-${name})`;
  return { lit: { deep: v("sheen-deep"), high: v("sheen-high"), tip: v("sheen-tip") }, over: { deep: v("over-sheen-deep"), high: v("over-sheen-high"), tip: v("over-sheen-tip") } };
};

/**
 * Solid as CSS custom properties for a chart with prefix `p`, whose marks grow along
 * x (a bar) or up (a column) and size themselves as a container (cqw, cqh). `accent` and
 * `over` name the chart's own variables. A band is a slanted gradient about 32 degrees off
 * the way the mark grows; a deep band is `--<p>-deep-bands` times stronger in dark.
 */

export function solidCss(p: string, axis: "x" | "y", accent: string, over: string): string {
  const [long, thick, dir] = axis === "x" ? ["100cqw", "100cqh", "to right"] : ["100cqh", "100cqw", "to top"];
  const v = (name: string) => `var(--${p}-${name})`;
  const colour = bandColour(p);
  const bands = (role: "lit" | "over") => BANDS[role].map(([u, share, cap, name, alpha, tilt]) => {
    const t = 0.55 + tilt;
    const deg = +((axis === "x" ? 90 : 0) + (t * 180) / Math.PI).toFixed(2);
    const s = `${thick} * ${+(Math.sin(t) / 2).toFixed(4)} + ${long} * ${+(u * Math.cos(t)).toFixed(4)}`;
    const h = `min(${cap}px, ${long} * ${share})`;
    const strength = name === "deep" ? `calc(${alpha * 100}% * ${v("deep-bands")})` : `${alpha * 100}%`;
    return `linear-gradient(${deg}deg,transparent calc(${s} - ${h}),color-mix(in srgb,${colour[role][name]} ${strength},transparent) calc(${s}),transparent calc(${s} + ${h}))`;
  }).join(",");
  const ramp = (stops: string) => `linear-gradient(${dir},${stops})`;
  return [
    `--${p}-solid-lit:${bands("lit")},${ramp(`${v("ramp-deep")},${v("ramp-low")} 40%,${v(accent)} 75%,${v("ramp-high")} 95%,${v("ramp-tip")}`)}`,
    // a part that ends at a limit, not at its value: no pale tip, which would bury the limit
    `--${p}-solid-cut:${bands("lit")},${ramp(`${v("ramp-deep")},${v("ramp-low")} 45%,${v(accent)} 80%,${v("ramp-high")}`)}`,
    `--${p}-solid-over:${bands("over")},${ramp(`${v("over-deep")},${v(over)} 40%,${v("over-warm")} 75%,${v("over-high")} 95%,${v("over-tip")}`)}`,
    `--${p}-grain:url("${GRAIN.mid}")`,
    `--${p}-grain-quiet:url("${GRAIN.quiet}")`,
  ].join(";");
}
// Visual options: end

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

/** The value axis: from `from` (zero by default, lower when a value or the limit is lower) to a round number past every value and the limit.
 *  One tick per 40px of plot height, five at most. */
export function valueAxis(values: readonly number[], limit: number | undefined, plotH: number, from = 0) {
  const all = limit != null ? [...values, limit] : values;
  const lo0 = Math.min(from, ...all);
  let hi0 = Math.max(from, ...all);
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

/**
 * Monotone slopes through each run of values (Steffen's method, as in d3's curveMonotoneX). The curve between two points
 * stays within the range they span, so it never shows a high, a low or a crossing of the limit that no point has.
 */
export function slopes(xs: readonly number[], ys: readonly (number | null)[]): number[] {
  const m = xs.map(() => 0);
  const run: number[] = [];
  const close = () => {
    const n = run.length;
    if (n > 1) {
      const s = run.slice(1).map((j, k) => (ys[j]! - ys[run[k]]!) / (xs[j] - xs[run[k]] || 1));
      for (let k = 1; k < n - 1; k++) {
        const [h0, h1] = [xs[run[k]] - xs[run[k - 1]], xs[run[k + 1]] - xs[run[k]]];
        const p = (s[k - 1] * h1 + s[k] * h0) / (h0 + h1 || 1);
        m[run[k]] = (Math.sign(s[k - 1]) + Math.sign(s[k])) * Math.min(Math.abs(s[k - 1]), Math.abs(s[k]), Math.abs(p) / 2);
      }
      m[run[0]] = n > 2 ? (3 * s[0] - m[run[1]]) / 2 : s[0];
      m[run[n - 1]] = n > 2 ? (3 * s[n - 2] - m[run[n - 2]]) / 2 : s[0];
    }
    run.length = 0;
  };
  ys.forEach((y, i) => (y == null ? close() : run.push(i)));
  close();
  return m;
}

/** The curve from point i to point j, a cubic with its handles a third of the way along, leaving at slope a and arriving at slope b. */
const curveTo = (xs: readonly number[], ys: readonly (number | null)[], i: number, j: number, a: number, b: number) => {
  const h = (xs[j] - xs[i]) / 3;
  return `C${+(xs[i] + h).toFixed(1)},${+(ys[i]! + a * h).toFixed(1)} ${+(xs[j] - h).toFixed(1)},${+(ys[j]! - b * h).toFixed(1)} ${xs[j]},${ys[j]}`;
};

/** Each run of values as one curve; a gap starts a new one. */
function curvePath(xs: readonly number[], ys: readonly (number | null)[]): string {
  const m = slopes(xs, ys);
  return ys.map((y, i) => (y == null ? "" : i > 0 && ys[i - 1] != null ? curveTo(xs, ys, i - 1, i, m[i - 1], m[i]) : `M${xs[i]},${y}`)).join("");
}

/** Where the curve is at x, or null outside the line or over a gap. */
export function curveAt(xs: readonly number[], ys: readonly (number | null)[], m: readonly number[], x: number): number | null {
  let i = 0;
  while (i < xs.length - 2 && xs[i + 1] < x) i++;
  const [a, b] = [ys[i], ys[i + 1]];
  if (a == null || b == null || x < xs[i] || x > xs[i + 1]) return null;
  const h = xs[i + 1] - xs[i] || 1;
  const t = (x - xs[i]) / h;
  return (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * h * m[i] + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * h * m[i + 1];
}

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
  axisMin?: number;
}) {
  const { x, series, limit, width: W, height: H, measure, format, limitWord, partialLast = false, axisMin = 0 } = opts;
  const n = x.length;
  const marks = eventsAt(x, opts.events);
  // events get a band of their own above the plot, for their names
  const T = marks.length ? 28 : 10;
  const B = Math.max(T + 1, H - 30);
  const values = series.flatMap((s) => s.values.filter(isNum));
  const axis = valueAxis(values, limit?.value, B - T, axisMin);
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
  const xs = x.map((_, i) => xAt(i));
  const counted = series.map((s) => s.values.map((v, i) => (isNum(v) && i < cut ? yAt(v) : null)));
  const paths = counted.map((ys) => curvePath(xs, ys));
  // the segment into a point still being counted: it leaves at the line's own slope, unless that would bend it back
  const tails = series.map((s, k) => {
    const [a, b] = [s.values[n - 2], s.values[n - 1]];
    if (cut === n || !isNum(a) || !isNum(b)) return "";
    const ys = [yAt(a), yAt(b)];
    const sl = (ys[1] - ys[0]) / (xs[n - 1] - xs[n - 2] || 1);
    const m = slopes(xs, counted[k])[n - 2];
    const t0 = m * sl > 0 ? Math.sign(sl) * Math.min(Math.abs(m), 3 * Math.abs(sl)) : 0;
    return `M${xs[n - 2]},${ys[0]}${curveTo([xs[n - 2], xs[n - 1]], ys, 0, 1, t0, (3 * sl - t0) / 2)}`;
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
  /** What screen readers hear while status is "loading". */
  loading: string;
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
  loading: "Line chart. Values are loading.",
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
  /** Where the value axis starts. 0 by default; it still goes lower when a value or the limit does. */
  axisMin?: number;
  /** Number format; place is "axis" or "label". Defaults to the decimals your data has. */
  format?: (v: number, place: "axis" | "label") => string;
  /** Your own words for the chart: limit name, tooltip note, screen-reader sentence. */
  labels?: Partial<LineChartLabels>;
  /** Total height in px, axis included. */
  height?: number;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** "dither" or "glow" fills the area under the focus line, full at the line and gone at the lowest gridline. "solid" (the default) draws lines only. */
  visual?: Visual;
  /** "loading" while the values are on their way: a thin empty track along the lowest gridline with light crossing it, then the lines come in. */
  status?: "ready" | "loading";
};

const PAINT: CellPaint = {
  lit: "var(--lnc-focus)", rest: "var(--lnc-line)", over: "var(--lnc-focus)", low: "var(--lnc-glow-low)", mid: "var(--lnc-glow-mid)",
  high: "var(--lnc-glow-high)", spark: "var(--lnc-glow-spark)", hot: "var(--lnc-glow-hot)", violet: "var(--lnc-glow-violet)", flare: "var(--lnc-glow-flare)",
  base: "var(--lnc-glow-base)", floor: "var(--lnc-glow-floor)", violetFloor: "var(--lnc-glow-violet-floor)", track: "var(--lnc-glow-track)", bloom: "var(--lnc-bloom)",
  // a line has no part past a limit, so the over colours are never drawn
  rampDeep: "var(--lnc-ramp-deep)", rampLow: "var(--lnc-ramp-low)", rampHigh: "var(--lnc-ramp-high)", rampTip: "var(--lnc-ramp-tip)", warm: "var(--lnc-ramp-high)", overDeep: "var(--lnc-ramp-high)", overHigh: "var(--lnc-ramp-high)",
  run: "var(--lnc-run)", runHot: "var(--lnc-run-hot)", glowRun: "var(--lnc-glow-run)", glowHot: "var(--lnc-glow-run-hot)", overRun: "var(--lnc-run)", overHot: "var(--lnc-run-hot)",
};

/**
 * The dither or glow fill under the focus line, between its first and last value, never past a gap and never below `base`.
 * It comes in behind the pen: `id`'s masks, from x0, move with the line.
 */
function lineCells(look: "dither" | "glow", xs: readonly number[], ys: readonly (number | null)[], base: number, dense?: number) {
    const at = ys.flatMap((y, i) => (y == null ? [] : [i]));
    if (at.length < 2) return null;
    const x0 = Math.ceil(xs[at[0]]);
    const m = slopes(xs, ys);
    // 1px under the line, so a cell never shows above its stroke
    const reach = (c: number) => {
      const y = curveAt(xs, ys, m, x0 + c);
      return y == null ? -1 : base - y - 1;
    };
    const across = Math.floor(xs[at[at.length - 1]]) - x0;
    const { cells, size, step } = visualCells({ look, role: "lit", across, reach, floor: 0, dense });
    const part: FxPart = { role: "lit", cells, size, step, at: (c) => [x0 + c.c, base - c.a - size] };
    return { part, x0, across };
}

function LineCells({ look, xs, ys, base, id, delay }: { look: "dither" | "glow"; xs: readonly number[]; ys: readonly (number | null)[]; base: number; id: string; delay: string }) {
  const key = JSON.stringify([xs, ys, base]);
  return useMemo(() => {
    const f = lineCells(look, xs, ys, base);
    if (!f) return null;
    return <FxMark id={id} pre="lnc" look={look} lit={false} len={f.across} front={`translate(${f.x0} 0)`} delay={delay} paint={PAINT} parts={[f.part]} />;
  // key stands for xs, ys and base
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, key, id, delay]);
}

/** In glow, the share of the asked-about line's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };

/**
 * The cells that twinkle, picked by noise: a pale copy with its bloom over each, as strong at its brightest as its place
 * in the fill, so the fill still fades toward the base. Each group is an SVG of its own, which the browser fades as one
 * finished picture instead of drawing the chart again every frame. They twinkle for a few beats and rest: anything
 * that moves without end keeps the browser drawing frames for as long as the chart is in view.
 */
function LineTwinkles({ xs, ys, base, w, height, id }: { xs: readonly number[]; ys: readonly (number | null)[]; base: number; w: number; height: number; id: string }) {
  const key = JSON.stringify([xs, ys, base]);
  return useMemo(() => {
    const f = lineCells("glow", xs, ys, base);
    if (!f) return null;
    const { cells, size, step, at } = f.part;
    const lane = (c: Cell) => Math.floor(c.c / step);
    const picked = cells.filter((c) => c.lit && noise(lane(c) + 41, c.a / step + 53, 0) < TWINKLE.share);
    return Array.from({ length: TWINKLE.phases }, (_, i) => {
      const steps = new Map<number, Cell[]>();
      for (const c of picked) {
        if (Math.floor(noise(lane(c) + 5, c.a / step + 11, 0) * TWINKLE.phases) !== i) continue;
        const k = Math.round(c.k * 10) / 10;
        steps.set(k, [...(steps.get(k) ?? []), c]);
      }
      const paths = [...steps].map(([k, cs]) => <path key={k} d={cellPath(cs, size, at, true)} style={{ fillOpacity: `calc(${PAINT.base} + ${+(0.8 * k).toFixed(2)})` }} />);
      return (
        <svg key={i} className="lnc-twinkle" width={w} height={height} viewBox={`0 0 ${w} ${height}`} style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
          <g filter={`url(#${id}b)`} style={{ opacity: PAINT.bloom }}>{paths}</g>
          {paths}
        </svg>
      );
    });
  // key stands for xs, ys and base
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, w, height, id]);
}

/** The area under a line down to `base`, one shape per run of values, so a gap stays empty. */
function areaPath(xs: readonly number[], ys: readonly (number | null)[], base: number) {
  const m = slopes(xs, ys);
  let d = "";
  let runAt: number[] = [];
  const close = () => {
    if (runAt.length > 1) d += `M${xs[runAt[0]]},${base}L${xs[runAt[0]]},${ys[runAt[0]]}${runAt.slice(1).map((i) => curveTo(xs, ys, i - 1, i, m[i - 1], m[i])).join("")}L${xs[runAt[runAt.length - 1]]},${base}Z`;
    runAt = [];
  };
  ys.forEach((y, i) => (y == null ? close() : runAt.push(i)));
  close();
  return d;
}

/**
 * The band of light along the focus line, once each time the chart is pointed at: light on the line, and over its
 * area in the look's own material (pale light, dense pale pixels or lit cells), fading toward `base` as the fill does.
 */
function LineBand({ look, xs, ys, base, line, x0, w, height, id }: {
  look: Visual; xs: readonly number[]; ys: readonly (number | null)[]; base: number; line: string; x0: number; w: number; height: number; id: string;
}) {
  const key = JSON.stringify([xs, ys, base]);
  // key stands for xs, ys and base
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const f = useMemo(() => (look === "solid" ? null : lineCells(look, xs, ys, base, look === "dither" ? 2.4 : 1)), [look, key]);
  const top = Math.min(...ys.filter((y): y is number => y != null));
  return (
    <svg className="lnc-band" width={w} height={height} viewBox={`${x0} 0 ${w} ${height}`} style={{ left: x0, "--lnc-band-thick": `${height}px` } as CSSProperties} aria-hidden="true">
      {look === "solid" ? (
        <>
          <defs>
            <clipPath id={`${id}ba`}><path d={areaPath(xs, ys, base)} /></clipPath>
            <linearGradient id={`${id}bg`} gradientUnits="userSpaceOnUse" x1={0} y1={top} x2={0} y2={base}>
              <stop offset={0} style={{ stopColor: "var(--lnc-band-lit)", stopOpacity: 0.55 }} />
              <stop offset={0.6} style={{ stopColor: "var(--lnc-band-lit)", stopOpacity: 0.22 }} />
              <stop offset={1} style={{ stopColor: "var(--lnc-band-lit)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <rect x={x0} y={top} width={w} height={base - top} fill={`url(#${id}bg)`} clipPath={`url(#${id}ba)`} />
        </>
      ) : f && (
        <LitCells look={look} parts={[f.part]} colour={look === "glow" ? "var(--lnc-band-glow)" : "var(--lnc-band-dither)"} over="var(--lnc-band-glow)" id={`${id}k`} bloom="var(--lnc-bloom)" fade />
      )}
      <path d={line} fill="none" stroke="var(--lnc-band-line)" style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Solid's fill under the focus line: the colour ramp fading out toward `base` (the lowest gridline), the bands of hue
 * across it fading with it, and the grain over both. Each run of values gets its own area, so a gap stays empty.
 */
function LineSolid({ xs, ys, base, id }: { xs: readonly number[]; ys: readonly (number | null)[]; base: number; id: string }) {
  const at = ys.flatMap((y, i) => (y == null ? [] : [i]));
  if (at.length < 2) return null;
  const [x0, x1] = [xs[at[0]], xs[at[at.length - 1]]];
  const pw = x1 - x0;
  const top = Math.min(...at.map((i) => ys[i]!));
  const d = areaPath(xs, ys, base);
  const m = slopes(xs, ys);
  const colour = bandColour("lnc").lit;
  const box = { x: x0, y: top, width: pw, height: base - top };
  return (
    <g className="lnc-fx" clipPath={`url(#${id}a)`}>
      <defs>
        <clipPath id={`${id}a`}><path d={d} /></clipPath>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1={0} y1={top} x2={0} y2={base}>
          <stop offset={0} style={{ stopColor: "var(--lnc-ramp-high)", stopOpacity: 0.62 }} />
          <stop offset={0.5} style={{ stopColor: "var(--lnc-focus)", stopOpacity: 0.32 }} />
          <stop offset={1} style={{ stopColor: "var(--lnc-ramp-deep)", stopOpacity: 0 }} />
        </linearGradient>
        <linearGradient id={`${id}v`} gradientUnits="userSpaceOnUse" x1={0} y1={top} x2={0} y2={base}>
          <stop offset={0} stopColor="#fff" /><stop offset={0.6} stopColor="#fff" stopOpacity={0.45} /><stop offset={1} stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" {...box}><rect {...box} fill={`url(#${id}v)`} /></mask>
        {/* the grain fades with the ramp, or over the thin base of the area it would show on its own */}
        <linearGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1={0} y1={top} x2={0} y2={base}>
          <stop offset={0} stopColor="#fff" stopOpacity={0.62} /><stop offset={0.5} stopColor="#fff" stopOpacity={0.32} /><stop offset={1} stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id={`${id}q`} maskUnits="userSpaceOnUse" {...box}><rect {...box} fill={`url(#${id}w)`} /></mask>
        {BANDS.lit.map(([u, share, cap, name, alpha, tilt], k) => {
          const [cx, ang, half] = [x0 + u * pw, -0.95 + tilt * 2, Math.min(cap * 1.2, pw * share)];
          const [cy, dx, dy] = [curveAt(xs, ys, m, cx) ?? top, Math.cos(ang), Math.sin(ang)];
          const a = name === "deep" ? `calc(${alpha * 0.8} * var(--lnc-deep-bands))` : alpha * 0.8;
          return (
            <linearGradient key={k} id={`${id}k${k}`} gradientUnits="userSpaceOnUse" x1={cx - dy * half} y1={cy + dx * half} x2={cx + dy * half} y2={cy - dx * half}>
              <stop offset={0} style={{ stopColor: colour[name], stopOpacity: 0 }} />
              <stop offset={0.5} style={{ stopColor: colour[name], stopOpacity: a }} />
              <stop offset={1} style={{ stopColor: colour[name], stopOpacity: 0 }} />
            </linearGradient>
          );
        })}
        <pattern id={`${id}n`} patternUnits="userSpaceOnUse" width={128} height={128}><image href={GRAIN.mid} width={128} height={128} /></pattern>
      </defs>
      <g style={{ isolation: "isolate" }}>
        <rect {...box} fill={`url(#${id}r)`} />
        <g mask={`url(#${id}m)`}>{BANDS.lit.map((_, k) => <rect key={k} {...box} fill={`url(#${id}k${k})`} />)}</g>
        <rect {...box} fill={`url(#${id}n)`} mask={`url(#${id}q)`} style={{ mixBlendMode: "overlay" }} />
      </g>
    </g>
  );
}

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

/** New data glides from what is on screen. Its first frame is already the glide's start, so the limit and the x labels change together. */
function useGlide(target: Model, still: boolean, el: { current: Element | null }): Model {
  const [shown, setShown] = useState(target);
  const [shownFor, setShownFor] = useState(target);
  if (shownFor !== target) {
    setShownFor(target);
    if (!still) setShown(mixModel(shown, target, 0));
  }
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

export function LineChart({ x, series, focus, limit, partialLast = false, events, axisMin, format, labels, height = 240, className, replayKey = 0, visual = "solid", status = "ready" }: LineChartProps) {
  const t = labels ? { ...LINE_CHART_LABELS, ...labels } : LINE_CHART_LABELS;
  const wrap = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const fx = visual === "solid" ? null : visual;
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

  // the twinkle plays again each time the chart comes back into view
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!wrap.current || fx !== "glow") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(wrap.current);
    return () => io.disconnect();
  }, [fx]);

  // while loading the chart waits; once seen, the entrance plays when the values arrive
  const loading = status === "loading";
  const ph = loading ? "wait" : phase;
  const [wasLoading, setWasLoading] = useState(loading);
  if (loading !== wasLoading) {
    setWasLoading(loading);
    if (loading && phase === "done") setPhase("play");
  }

  // Once the entrance has played, later lines and dots appear without its delay.
  useEffect(() => {
    if (ph !== "play") return;
    // the comparison lines, then the focus line from delay-late, then its end point
    const id = setTimeout(() => setPhase("done"), 2000);
    return () => clearTimeout(id);
  }, [ph, run]);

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
  const lay = w > 0 ? layout({ x, series: m.series, limit: m.limit, width: w, height, measure, format: fmt, limitWord: t.limit, partialLast, events, axisMin: isNum(axisMin) ? axisMin : undefined }) : null;
  const read = lay && active != null && active < n ? { x: lay.xAt(active), ys: m.series.flatMap((s) => (isNum(s.values[active]) ? [lay.yAt(s.values[active])] : [])) } : undefined;
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipBox.current, mouse.current, lay?.B, read);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipBox.current, mouse.current, lay?.B, read));
  const label = loading ? t.loading : t.summary(x, series, target.limit, f, partialLast, { events, limitWord: t.limit });
  const eventAt = new Map(eventsAt(x, events).map((e) => [e.i, e.label]));

  const focusIdx = Math.max(0, m.series.findIndex((s) => s.name === focus));
  const order = m.series.map((_, k) => k).filter((k) => k !== focusIdx).concat(m.series.length ? [focusIdx] : []);
  // in glow the focus line takes the glow's colour at the value, like a bar's cap
  const colour = (k: number) => (k !== focusIdx ? "var(--lnc-line)" : fx === "glow" ? "var(--lnc-glow-high)" : fx ? "var(--lnc-focus)" : "var(--lnc-ramp-high)");
  const cutAt = partialLast && n > 1 ? n - 1 : n;
  // the focus line, in px: it draws after the others, from delay-late, and its fill and run follow the pen
  const xsPx = lay ? x.map((_, i) => lay.xAt(i)) : [];
  const ysFocus = lay && m.series[focusIdx] ? m.series[focusIdx].values.map((v, i) => (isNum(v) && i < cutAt ? lay.yAt(v) : null)) : [];
  const drawn = ysFocus.flatMap((y, i) => (y == null ? [] : [xsPx[i]]));
  const [px0, pw] = drawn.length ? [drawn[0], drawn[drawn.length - 1] - drawn[0]] : [0, 0];
  const late = "var(--garage-delay-late,.6s)";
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
    if (loading || !n) return;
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

  const cur = !loading && active != null && active < n ? active : null;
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
  const cls = ["lnc", fx === "glow" ? "lnc-glow" : "", ph === "wait" && !still ? "lnc-wait" : "", ph === "play" && !still ? "lnc-play" : "", loading ? "lnc-loading" : "", fx === "glow" && away ? "lnc-away" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div ref={wrap} className={cls} style={{ height }} role="group" aria-label={label} aria-busy={loading || undefined} tabIndex={0} onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow} onBlur={() => setActive(null)}>
      <style href="lnc-line-chart" precedence="default">{LINE_CHART_CSS}</style>
      {/* in glow a named line twinkles once it is drawn; ahead of the chart's SVG, so each copy lands exactly on it */}
      {lay && fx === "glow" && !still && ph === "done" && m.series[focusIdx]?.name === focus && (
        <div className="lnc-fx" aria-hidden="true"><LineTwinkles xs={xsPx} ys={ysFocus} base={lay.B} w={w} height={height} id={uid} /></div>
      )}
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
            {m.series[focusIdx] && (fx ? (
              <g className="lnc-fx"><LineCells look={fx} xs={xsPx} ys={ysFocus} base={lay.B} id={uid} delay={late} /></g>
            ) : (
              <>
                <FrontMasks id={uid} pre="lnc" look="glow" len={pw} front={`translate(${px0} 0)`} delay={late} />
                <g mask={`url(#${uid}f0)`}><LineSolid xs={xsPx} ys={ysFocus} base={lay.B} id={uid} /></g>
              </>
            ))}
            {order.filter((k) => k !== focusIdx).map((k) => (
              <path key={k} className="lnc-line" d={lay.paths[k]} pathLength={1} fill="none" stroke={colour(k)} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {m.series[focusIdx] && (
              <>
                <defs>
                  <mask id={`${uid}pen`} maskUnits="userSpaceOnUse" x={-FRONT.far} y={-FRONT.far} width={2 * FRONT.far} height={2 * FRONT.far}>
                    <rect className="lnc-mv" x={px0 - FRONT.far} y={-FRONT.far} width={FRONT.far} height={2 * FRONT.far} fill="#fff" style={{ "--to": `${pw + 2}px`, "--d": late } as CSSProperties} />
                  </mask>
                  <linearGradient id={`${uid}l`} gradientUnits="userSpaceOnUse" x1={px0} x2={px0 + pw} y1={0} y2={0}>
                    <stop offset={0} style={{ stopColor: "var(--lnc-ramp-deep)" }} /><stop offset={0.5} style={{ stopColor: "var(--lnc-focus)" }} /><stop offset={1} style={{ stopColor: "var(--lnc-ramp-high)" }} />
                  </linearGradient>
                </defs>
                <g mask={`url(#${uid}pen)`}>
                  {fx === "glow" && (
                    <path className="lnc-fx" d={lay.paths[focusIdx]} fill="none" stroke="var(--lnc-glow-high)" filter={`url(#${uid}b)`} strokeLinejoin="round" style={{ strokeWidth: "var(--garage-halo,4px)", opacity: "var(--lnc-bloom)" }} />
                  )}
                  <path d={lay.paths[focusIdx]} fill="none" stroke={fx ? colour(focusIdx) : `url(#${uid}l)`} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeLinejoin="round" strokeLinecap="round" />
                </g>
                {fx && (
                  <g className="lnc-fx" fill="none" strokeLinejoin="round" strokeLinecap="round">
                    <g mask={`url(#${uid}t)`} style={{ stroke: fx === "glow" ? PAINT.glowRun : PAINT.run }}>
                      <path d={lay.paths[focusIdx]} filter={`url(#${uid}b)`} style={{ strokeWidth: "var(--garage-halo,4px)", opacity: "var(--lnc-bloom)" }} />
                      <path d={lay.paths[focusIdx]} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} />
                    </g>
                    <g mask={`url(#${uid}h)`} style={{ stroke: fx === "glow" ? PAINT.glowHot : PAINT.runHot }}>
                      <path d={lay.paths[focusIdx]} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} />
                    </g>
                  </g>
                )}
              </>
            )}
            {order.map((k) =>
              lay.tails[k] ? (
                <path key={`t${k}`} className={k === focusIdx ? "lnc-later" : "lnc-late"} d={lay.tails[k]} fill="none" stroke={colour(k)} style={{ strokeWidth: "var(--garage-stroke-strong,2px)" }} strokeDasharray="3 4" strokeLinecap="round" />
              ) : null,
            )}
            {order.flatMap((k) =>
              m.series[k].values.map((v, i) =>
                isNum(v) && lay.ends.some((e) => e.series === k && lay.xAt(i) === e.px) ? dot(k, i, v, 4, k === focusIdx ? "lnc-later" : "lnc-late") : null,
              ),
            )}
            {cur != null &&
              order.map((k) => {
                const v = m.series[k].values[cur];
                return isNum(v) ? dot(k, cur, v, 5) : null;
              })}
            {lay.ends.map((e) => (
              <g key={e.key} className={e.series === focusIdx ? "lnc-later" : "lnc-late"}>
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
      {/* the band of light runs once along the asked-about line each time the chart is pointed at */}
      {lay && cur != null && m.series[focusIdx] && pw > 0 && (
        <LineBand look={visual} xs={xsPx} ys={ysFocus} base={lay.B} line={lay.paths[focusIdx]} x0={px0} w={pw} height={height} id={uid} />
      )}
      {/* loading: a thin track two cells high on the lowest gridline */}
      {lay && loading && (() => {
        const thick = visual === "glow" ? 10 : 6;
        return <LoadTrack pre="lnc" look={visual} axis="x" i={0} thick={thick} style={{ left: lay.L, right: "auto", width: lay.R - lay.L, top: lay.B - thick, bottom: "auto", height: thick }} />;
      })()}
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
          <span className="lnc-tip-title">{title}</span>
          {rows.map((r) => (
            <span key={r.k} className="lnc-tip-row">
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
  --lnc-tip-bg:var(--garage-tip-bg,#ffffff);--lnc-tip-text:var(--garage-tip-text,#111827);--lnc-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
  --lnc-glow-low:var(--garage-glow-low,#4a45d8);--lnc-glow-mid:var(--garage-glow-mid,#5b5ef0);--lnc-glow-high:var(--garage-glow-high,#0e9fbf);--lnc-glow-spark:var(--garage-glow-spark,#e11d74);--lnc-glow-violet:var(--garage-glow-violet,#7c3aed);--lnc-glow-hot:var(--garage-glow-hot,#1e1b4b);--lnc-glow-flare:var(--garage-glow-flare,#7f1d1d);--lnc-twinkle:var(--lnc-glow-high);--lnc-glow-base:.5;--lnc-glow-floor:.7;--lnc-glow-violet-floor:.7;--lnc-glow-track:.2;--lnc-bloom:.5;
  --lnc-ramp-deep:var(--garage-ramp-deep,#4347c9);--lnc-ramp-low:var(--garage-ramp-low,#3f52e0);--lnc-ramp-high:var(--garage-ramp-high,#0369a1);--lnc-ramp-tip:var(--garage-ramp-tip,#67e8f9);--lnc-deep-bands:1;--lnc-band-lit:#ffffff;--lnc-band-dither:#172554;--lnc-band-glow:#0e9fbf;--lnc-band-line:#172554;--lnc-sheen-deep:#3730a3;--lnc-sheen-high:#22d3ee;--lnc-sheen-tip:#cffafe;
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
.lnc-loading>svg :is(path,circle,.lnc-late,.lnc-later){visibility:hidden}
${loadCss("lnc", "x", "line")}
.lnc-play .lnc-line{stroke-dasharray:1 1;animation:lnc-draw var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both}
.lnc-play .lnc-late{animation:lnc-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
.lnc{--lnc-run:color-mix(in oklab,var(--lnc-focus),var(--lnc-text-strong) 40%);--lnc-run-hot:var(--lnc-text-strong);--lnc-glow-run:var(--lnc-glow-high);--lnc-glow-run-hot:color-mix(in oklab,var(--lnc-glow-high),var(--lnc-text-strong) 60%)}
.lnc-mv{transform:translateX(var(--to))}
.lnc-tail{opacity:0}
.lnc-wait .lnc-mv{transform:none}
.lnc-wait .lnc-tail{opacity:1}
.lnc-wait .lnc-later{opacity:0}
.lnc-play .lnc-mv{animation:lnc-mv var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both;animation-delay:var(--d)}
.lnc-play .lnc-tail{animation:lnc-mv var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both,lnc-tail var(--garage-duration-fade,.35s) ease both;animation-delay:var(--d),calc(var(--d) + var(--garage-duration-long,.9s))}
.lnc-play .lnc-later{animation:lnc-fade var(--garage-duration-fade,.35s) ease calc(var(--garage-delay-late,.6s) + var(--garage-duration-long,.9s)) both}
@keyframes lnc-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes lnc-fade{from{opacity:0}}
${bandCss("lnc", "x", 24, "long")}
svg.lnc-band{position:absolute;top:0;overflow:visible}
@keyframes lnc-mv{from{transform:none}}
@keyframes lnc-tail{from{opacity:1}to{opacity:0}}
.lnc .lnc-twinkle{position:absolute;pointer-events:none;opacity:0;fill:var(--lnc-twinkle);animation:lnc-twinkle var(--garage-duration-pulse,1.1s) ease}
.lnc-away .lnc-twinkle{animation:none}
@keyframes lnc-twinkle{50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.lnc .lnc-twinkle,.lnc-band,.lnc-load-band::after,.lnc-load-run{display:none}.lnc-play .lnc-line,.lnc-play .lnc-late,.lnc-play .lnc-later,.lnc-play .lnc-mv,.lnc-play .lnc-tail{animation:none}}
.lnc-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--lnc-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--lnc-tip-bg);color:var(--lnc-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.lnc-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.lnc-tip-title{opacity:var(--garage-tip-note,.6)}
.lnc-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.lnc-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.lnc-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.lnc-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.lnc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.lnc .lnc-pill rect{fill:var(--lnc-text-strong)}
.lnc .lnc-pill text{fill:var(--lnc-surface);font-weight:var(--garage-weight-strong,600)}
:where(.lnc-dark .lnc,.lnc.lnc-dark,.lnc-dark .lnc-theme,.lnc-theme.lnc-dark,.dark .lnc,.dark .lnc-theme,.lnc.lnc-glow){
  --lnc-grid:var(--garage-grid-dark,#26282c);--lnc-axis:var(--garage-axis-dark,#4b5058);--lnc-line:var(--garage-gray-dark,#6b7280);--lnc-focus:var(--garage-accent-dark,#4f8ff7);
  --lnc-limit:var(--garage-text-dark,#d1d5db);--lnc-crosshair:#6b7280;--lnc-leader:#4b5058;--lnc-event:#4b5058;--lnc-surface:var(--garage-surface-dark,#1a1b1e);
  --lnc-text:var(--garage-text-dark,#d1d5db);--lnc-text-muted:var(--garage-text-muted-dark,#9ca3af);--lnc-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --lnc-tip-bg:var(--garage-tip-bg-dark,#232428);--lnc-tip-text:var(--garage-tip-text-dark,#f3f4f6);--lnc-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
  --lnc-glow-low:var(--garage-glow-low-dark,#3536a8);--lnc-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--lnc-glow-high:var(--garage-glow-high-dark,#67d4f0);--lnc-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--lnc-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--lnc-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--lnc-glow-flare:var(--garage-glow-flare-dark,#ffd0d0);--lnc-twinkle:color-mix(in oklab,var(--lnc-glow-high),#fff 85%);--lnc-glow-base:.28;--lnc-glow-floor:.5;--lnc-glow-violet-floor:.62;--lnc-glow-track:.26;--lnc-bloom:.85;
  --lnc-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--lnc-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--lnc-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--lnc-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--lnc-deep-bands:1.3;--lnc-band-lit:#e6fbff;--lnc-band-dither:#e6fbff;--lnc-band-glow:#d6f7ff;--lnc-band-line:#ffffff;--lnc-sheen-deep:#2b318f;--lnc-sheen-high:#7fe0fa;--lnc-sheen-tip:#e6fbff;
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.lnc.lnc-glow:not(.dark *,.lnc-dark *,.lnc-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--lnc-surface)}
@media (forced-colors:active){
.lnc{--garage-tip-note:1!important}
.lnc,.lnc-theme{--lnc-grid:GrayText!important;--lnc-axis:CanvasText!important;--lnc-line:CanvasText!important;--lnc-focus:Highlight!important;--lnc-limit:CanvasText!important;--lnc-crosshair:CanvasText!important;--lnc-leader:CanvasText!important;--lnc-event:CanvasText!important;--lnc-surface:Canvas!important;--lnc-text:CanvasText!important;--lnc-text-muted:CanvasText!important;--lnc-text-strong:CanvasText!important;--lnc-tip-bg:Canvas!important;--lnc-tip-text:CanvasText!important;--lnc-tip-border:CanvasText!important;--lnc-glow-low:Highlight!important;--lnc-glow-mid:Highlight!important;--lnc-glow-high:Highlight!important;--lnc-glow-spark:Highlight!important;--lnc-glow-violet:Highlight!important;--lnc-glow-hot:Highlight!important;--lnc-glow-flare:LinkText!important;--lnc-twinkle:Highlight!important;--lnc-ramp-deep:Highlight!important;--lnc-ramp-low:Highlight!important;--lnc-ramp-high:Highlight!important;--lnc-ramp-tip:Highlight!important;--lnc-band-lit:Highlight!important;--lnc-band-dither:Highlight!important;--lnc-band-glow:Highlight!important;--lnc-band-line:CanvasText!important;--lnc-sheen-deep:Highlight!important;--lnc-sheen-high:Highlight!important;--lnc-sheen-tip:Highlight!important}
.lnc{forced-color-adjust:none}
.lnc .lnc-fx,.lnc .lnc-band{display:none}
.lnc .lnc-pill rect{stroke:CanvasText}
}
`;
