"use client";
// Bar chart · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/bar-chart

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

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

/** How far into its duration the default settle curve, cubic-bezier(.22,1,.36,1), reaches `p` of the way. */
const settleAt = (p: number) => {
  const s = 1 - Math.cbrt(1 - p);
  return +(3 * (1 - s) ** 2 * s * 0.22 + 3 * (1 - s) * s * s * 0.36 + s ** 3).toFixed(3);
};

export type Bar = { label: string; value: number; /** One more line for the tooltip, like "250 of 2,000 units". */ note?: string };
export type Sort = "desc" | "asc" | false;
type Format = (v: number) => string;

const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Drops bars with no number, then sorts (stable, so ties keep your order). */
export function order(bars: readonly Bar[], sort: Sort = "desc"): Bar[] {
  const ok = bars.filter((b) => Number.isFinite(b.value));
  if (!sort) return ok;
  return [...ok].sort((a, b) => (sort === "desc" ? b.value - a.value : a.value - b.value));
}

/** The value at the right edge: the longest bar or the limit, whichever is further. Never 0. */
export function scaleMax(bars: readonly Bar[], limit?: number): number {
  const m = Math.max(0, limit ?? 0, ...bars.map((b) => b.value));
  return m > 0 ? m : 1;
}

/** A value as a share of the width, 0 to 100, for CSS. Bars start at zero. */
export const pct = (v: number, max: number) => +((Math.max(0, v) / max) * 100).toFixed(3);

/** Decimal places a number is written with: 4.2 has 1, 1.5e-7 has 8. */
const places = (n: number) => {
  const [m, e = "0"] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e));
};

/** The distance to the limit, rounded to the most decimals in either, so 5 - 4.2 is 0.8, not 0.7999999999999998. */
export function gapOf(v: number, limit: number): number {
  return +Math.abs(v - limit).toFixed(Math.min(20, Math.max(places(v), places(limit))));
}

/** A round step for moving the limit: 1, 2 or 5 times a power of ten, about a hundredth of the scale. */
export function limitStep(max: number): number {
  const raw = max / 100;
  const p = 10 ** Math.floor(Math.log10(raw));
  return raw / p >= 5 ? 5 * p : raw / p >= 2 ? 2 * p : p;
}

/** `v` on the step's grid, between 0 and `max`, without float dust (0.30000000000000004). */
export function snapLimit(v: number, step: number, max: number): number {
  const places = Math.max(0, -Math.floor(Math.log10(step)));
  return +Math.min(max, Math.max(0, Math.round(v / step) * step)).toFixed(places);
}

/** Where a value sits against the limit, in words. */
export function limitNote(v: number, limit: number | undefined, fmt: Format, t: BarChartLabels): string {
  if (limit == null) return "";
  if (v === limit) return t.atLimit;
  const gap = fmt(gapOf(v, limit));
  return v > limit ? t.over(gap) : t.under(gap);
}

const asList = (h?: string | readonly string[]) => (h == null ? [] : Array.isArray(h) ? h : [h]);
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The chart in one sentence, for screen readers. Lists twelve bars at most. */
export function describe(bars: readonly Bar[], opts: { limit?: number; highlight?: string | readonly string[]; sort?: Sort; format?: Format } = {}): string {
  const fmt = opts.format ?? plain;
  const rows = order(bars, opts.sort ?? "desc");
  if (!rows.length) return "Bar chart. No bars yet.";
  const by = opts.sort === "asc" ? ", lowest first" : opts.sort === false ? "" : ", highest first";
  const shown = rows.slice(0, 12).map((b) => `${b.label} ${fmt(b.value)}`);
  let out = `Bar chart, ${rows.length} ${rows.length === 1 ? "bar" : "bars"}${by}: ${shown.join(", ")}${rows.length > 12 ? `, and ${rows.length - 12} more` : ""}.`;
  if (opts.limit != null) {
    const over = rows.filter((b) => b.value > opts.limit!).map((b) => b.label);
    out += ` Limit ${fmt(opts.limit)}: ${over.length ? `${and(over)} ${over.length === 1 ? "is" : "are"} over.` : "none over."}`;
  }
  const marked = rows.filter((b) => asList(opts.highlight).includes(b.label));
  for (const b of marked) {
    const note = limitNote(b.value, opts.limit, fmt, BAR_CHART_LABELS);
    out += ` Marked: ${b.label}, ${fmt(b.value)}${note ? `, ${note.toLowerCase()}` : ""}.`;
  }
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type BarChartLabels = {
  /** Over the limit tick; amount is already formatted. */
  limit: (amount: string) => string;
  /** The name screen readers give the limit when it can be moved. */
  moveLimit: string;
  over: (amount: string) => string;
  under: (amount: string) => string;
  atLimit: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
  /** What screen readers hear while status is "loading". */
  loading: string;
};

export const BAR_CHART_LABELS: BarChartLabels = {
  limit: (a) => `Limit ${a}`,
  moveLimit: "Limit",
  over: (a) => `${a} over the limit`,
  under: (a) => `${a} under the limit`,
  atLimit: "At the limit",
  summary: describe,
  loading: "Bar chart. Values are loading.",
};

export type BarChartProps = {
  /** One bar each. Bars start at zero; a negative value draws no bar. */
  data: readonly Bar[];
  /** The label, or labels, the question was about: drawn in the accent. */
  highlight?: string | readonly string[];
  /** Draws a tick on every row; the part of a bar past it turns red. */
  limit?: number;
  /** Lets the reader move the limit, by dragging its label or a tick, or with the arrow keys on the label. Called with the new limit; pass it back as `limit`. */
  onLimitChange?: (limit: number) => void;
  /** Lets the reader pick the bar the question is about, by clicking or tapping it, or with Enter on the bar the arrow keys are on. Called with its label; pass it back as `highlight`. */
  onHighlightChange?: (label: string) => void;
  /** Highest first by default. false keeps your order. */
  sort?: Sort;
  /** Number format for values, the limit and gaps. */
  format?: Format;
  /** Your own words: limit label, tooltip lines, screen-reader sentence. */
  labels?: Partial<BarChartLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** How the bars are filled: "solid" (the default), "dither" or "glow". Words, ticks, the tooltip and the keys stay the same. */
  visual?: Visual;
  /** "loading" while the values are on their way: each bar is an empty track with light crossing it, then the bars come in. With no data yet, three blank rows. */
  status?: "ready" | "loading";
};

const NONE: Bar[] = [];
const BLANK: Bar[] = [{ label: "\u00a0", value: 0 }, { label: "\u00a0", value: 0 }, { label: "\u00a0", value: 0 }];
const PAINT: CellPaint = {
  lit: "var(--bch-highlight)", rest: "var(--bch-bar)", over: "var(--bch-over)", low: "var(--bch-glow-low)", mid: "var(--bch-glow-mid)",
  high: "var(--bch-glow-high)", spark: "var(--bch-glow-spark)", hot: "var(--bch-glow-hot)", violet: "var(--bch-glow-violet)", flare: "var(--bch-glow-flare)",
  base: "var(--bch-glow-base)", floor: "var(--bch-glow-floor)", violetFloor: "var(--bch-glow-violet-floor)", track: "var(--bch-glow-track)", bloom: "var(--bch-bloom)",
  rampDeep: "var(--bch-ramp-deep)", rampLow: "var(--bch-ramp-low)", rampHigh: "var(--bch-ramp-high)", rampTip: "var(--bch-ramp-tip)", warm: "var(--bch-over-warm)", overDeep: "var(--bch-over-deep)", overHigh: "var(--bch-over-high)",
  run: "var(--bch-run)", runHot: "var(--bch-run-hot)", glowRun: "var(--bch-glow-run)", glowHot: "var(--bch-glow-run-hot)", overRun: "var(--bch-over-run)", overHot: "var(--bch-over-run-hot)",
};

/** Dither in the bar chart: every dot is drawn, a step larger toward the value (`base` to `base + rise` along the curve, past a limit from `over`): 1px, 2px, then 3px wide and 2px tall, so a row of dots closes into a line and the 1px rows between them stay open. The step is picked by a 2x2 ordered pattern. */
const DOTS = { base: 1.7, rise: 1.3, over: 2.2, overRise: 0.8, max: 3 };
/** The wave on a change of state in dither: a round front from the press, scattered by `jitter` px on the Bayer threshold, lightening a `crest` px band behind it, to the chart's corner farthest from where it starts. */
const WAVE = { jitter: 28, crest: 120, lit: 1, rest: 0.9 };

const thresholdOf = (c: Cell) => (BAYER[(Math.floor(c.c / 3) % 4) * 4 + ((c.a / 3) % 4)] + 0.5) / 16;

/** A dot's step, 1 to 3, never past the bar's end; `grow` steps it up (pointed at, the dots close up). */
function dotSize(c: Cell, over: boolean, grow = 0): number {
  const p = Math.pow(c.g, 1.6);
  const z = over ? DOTS.over + DOTS.overRise * p : DOTS.base + DOTS.rise * p;
  return Math.min(DOTS.max, Math.floor(z) + (z % 1 > ([0, 2, 3, 1][(Math.floor(c.c / 3) % 2) * 2 + ((c.a / 3) % 2)] + 0.5) / 4 ? 1 : 0) + grow, c.end + 2);
}

type Raw = { role: "lit" | "rest" | "over"; cells: Cell[]; dx: number };

/** Cells grouped by their dot size, so each size draws as its own paths. `size` picks a cell's size, 0 leaves it out. */
function dotParts(raw: readonly Raw[], size: (c: Cell, r: Raw, i: number, j: number) => number): FxPart[] {
  return raw.flatMap((r, j) => {
    const by: Cell[][] = [[], [], []];
    r.cells.forEach((c, i) => {
      const s = size(c, r, i, j);
      if (s) by[s - 1].push(c);
    });
    // the widest step is two 2px squares a pixel apart, drawn as one path
    by[2] = by[2].flatMap((c) => [c, { ...c, a: c.a + 1 }]);
    return by.map((cells, i) => ({ role: r.role, cells, size: Math.min(2, i + 1), step: 3, at: (c: Cell) => [r.dx + c.a, c.c] as const }));
  });
}

const ditherRaw = (lit: boolean, end: number, lim: number | undefined, h: number, seed: number): Raw[] => [
  { role: lit ? "lit" : "rest", cells: visualCells({ look: "dither", role: lit ? "lit" : "rest", across: h, reach: lim == null ? end : lim - 1, seed, dense: Infinity }).cells, dx: 0 },
  ...(lim == null ? [] : [{ role: "over" as const, cells: visualCells({ look: "dither", role: "over", across: h, reach: end - lim - 1, seed, dense: Infinity }).cells, dx: lim + 1 }]),
];

/** One bar's dots in dither, as paths by size: `lit` if asked about, `end` and `lim` in px along the track, `grow` steps every dot up. */
export function barDots(lit: boolean, end: number, lim?: number, grow = 0): FxPart[] {
  return dotParts(ditherRaw(lit, end, lim, 16, 0), (c, r) => dotSize(c, r.role === "over", grow));
}

/** A duration token read from the chart ("0.5s" or "500ms"), else the default. */
function msOf(el: Element | null, name: string, fallback: number): number {
  const v = el ? getComputedStyle(el).getPropertyValue(name).trim() : "";
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : n * 1000) : fallback;
}

/** How far a wave has spread at time `x` (0 to 1): cubic-bezier(.61,1,.88,1), off at once and easing out as it reaches the far side. */
function spread(x: number): number {
  const at = (a: number, b: number, t: number) => 3 * a * (1 - t) * (1 - t) * t + 3 * b * (1 - t) * t * t + t * t * t;
  if (x >= 1) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2;
    if (at(0.61, 0.88, t) < x) lo = t;
    else hi = t;
  }
  return at(1, 1, (lo + hi) / 2);
}

/** Where the last press on the page landed, and where a wave with no press starts. Shared by the bars. */
type Press = { x: number; y: number; t: number };
type WaveHub = { press: Press | null; from: Press | null };
type Look = { lit: boolean; end: number; lim?: number; ask: string };
/** One wave: the state it brings, its dots, where it starts in this bar's px and when, how far it travels, and how far it has to go to pass this bar. */
type Ring = { to: Look; raw: Raw[]; o: readonly [number, number]; t0: number; ms: number; reach: number; far: number };
/** The waves on one bar: the state under them, then each wave on top of the one before; `pending` are changes not placed yet. */
type Waves = { base: Look; baseRaw: Raw[]; rings: Ring[]; pending: Look[]; now: number };

/** In glow, the share of the asked-about bar's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };

/** One bar's dither or glow fill, start to value, with the solid cap that shows where the value is, and its entrance. In px along the track. */
function BarCells({ look, lit, end, lim, w, seed, id, delay, on, hub, calm, ask, twinkle }: { look: "dither" | "glow"; lit: boolean; twinkle: boolean; end: number; lim?: number; w: number; seed: number; id: string; delay: string; on: boolean; hub: { current: WaveHub }; calm: boolean; ask: string }) {
  const h = 16;
  const svg = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState<Look>({ lit, end, lim, ask });
  const [waves, setWaves] = useState<Waves | null>(null);
  const [point, setPoint] = useState({ on, lit, quiet: false });
  if (point.on !== on) setPoint({ on, lit, quiet: false });
  if (seen.lit !== lit || seen.end !== end || seen.lim !== lim || seen.ask !== ask) {
    const next = { lit, end, lim, ask };
    setSeen(next);
    // a change of question or a limit coming or going crosses every bar, the unchanged ones too; a moved limit does not
    if (look === "dither" && calm && seen.ask !== ask && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (on) setPoint((v) => ({ ...v, quiet: true }));
      setWaves((v) => (v ? { ...v, pending: [...v.pending, next] } : { base: seen, baseRaw: ditherRaw(seen.lit, seen.end, seen.lim, h, seed), rings: [], pending: [next], now: 0 }));
    } else if (waves) setWaves(null);
  }
  const waving = waves != null;
  useEffect(() => {
    if (!waving) return;
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const el = svg.current;
      const chart = el?.closest(".bch");
      if (!el || !chart) return setWaves(null);
      const place = (to: Look): Ring => {
        const r = el.getBoundingClientRect();
        const c = chart.getBoundingClientRect();
        const rtl = el.matches(":dir(rtl)");
        const at0 = hub.current;
        let at = at0.press && now - at0.press.t < 1000 ? at0.press : at0.from && now - at0.from.t < 100 ? at0.from : null;
        if (!at) at = at0.from = { x: rtl ? r.right - to.end : r.left + to.end, y: r.top + h / 2, t: now };
        const o = [rtl ? r.right - at.x : at.x - r.left, at.y - r.top] as const;
        const corner = (xs: number[], ys: number[], x: number, y: number) => Math.max(...xs.flatMap((cx) => ys.map((cy) => Math.hypot(cx - x, cy - y))));
        const pad = WAVE.jitter + WAVE.crest;
        return { to, raw: ditherRaw(to.lit, to.end, to.lim, h, seed), o, t0: now, ms: msOf(el, "--garage-duration-long", 900), reach: corner([c.left, c.right], [c.top, c.bottom], at.x, at.y) + pad, far: corner([0, to.end], [0, h], o[0], o[1]) + pad };
      };
      setWaves((v) => {
        if (!v) return v;
        const rings = [...v.rings, ...v.pending.map(place)];
        let k = rings.length - 1;
        while (k >= 0 && spread((now - rings[k].t0) / rings[k].ms) * rings[k].reach <= rings[k].far) k--;
        if (k === rings.length - 1) return null;
        return k < 0 ? { ...v, rings, pending: [], now } : { base: rings[k].to, baseRaw: rings[k].raw, rings: rings.slice(k + 1), pending: [], now };
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the waves run from their own state until the last has passed
  }, [waving]);
  const glow = look === "glow";
  const capOf = (l: Look) => (l.lim != null ? "var(--bch-over)" : l.lit ? "var(--bch-highlight)" : "var(--bch-bar)");
  if (!glow && waves) {
    const { baseRaw, rings, now } = waves;
    const fronts = rings.map((g) => spread((now - g.t0) / g.ms) * g.reach);
    const crest = (v: number) => Math.max(0, 1 - v / WAVE.crest);
    const raws = [baseRaw, ...rings.map((g) => g.raw)];
    const own = raws.map((rw) => rw.map((r) => {
      const ks = new Int8Array(r.cells.length).fill(-1);
      const qs = new Float32Array(r.cells.length);
      r.cells.forEach((c, ci) => {
        const x = r.dx + c.a + 1.5, y = c.c + 1.5, th = thresholdOf(c) * WAVE.jitter;
        for (let k = rings.length - 1; k >= 0; k--) {
          const v = fronts[k] - Math.hypot(x - rings[k].o[0], y - rings[k].o[1]) - th;
          if (v > 0) {
            ks[ci] = k;
            qs[ci] = v;
            break;
          }
        }
      });
      return { ks, qs };
    }));
    const dots = raws.flatMap((rw, i) =>
      dotParts(rw, (c, r, ci, j) => {
        const k = own[i][j].ks[ci];
        if (k !== i - 1) return 0;
        return k >= 0 && crest(own[i][j].qs[ci]) > thresholdOf(c) * 0.9 ? Math.min(3, c.end + 2) : dotSize(c, r.role === "over", on ? 1 : 0);
      }),
    );
    const lights = rings.flatMap((g, i) =>
      [1, 2, 3, 4].flatMap((n) =>
        dotParts(g.raw, (c, _, ci, j) => (own[i + 1][j].ks[ci] === i && Math.ceil(crest(own[i + 1][j].qs[ci]) * 4) === n ? Math.min(3, c.end + 2) : 0)).map((p) => ({ ...p, n })),
      ),
    );
    const lightOf = (role: Raw["role"]) => (role === "lit" ? "var(--bch-ramp-tip)" : role === "over" ? "var(--bch-over-tip)" : "var(--bch-band-lit)");
    let capAt = rings.length - 1;
    while (capAt >= 0 && fronts[capAt] <= Math.hypot(end - 1 - rings[capAt].o[0], h / 2 - rings[capAt].o[1])) capAt--;
    return (
      <svg ref={svg} className={`bch-fx bch-fx-${look} bch-wave`} width={w} height={h} aria-hidden="true">
        {dots.map((p, i) => <Cells key={i} look={look} role={p.role} cells={p.cells} size={p.size} at={p.at} paint={PAINT} />)}
        {lights.map((p, i) => (
          <Cells key={i} look={look} role="rest" cells={p.cells} size={p.size} at={p.at}
            paint={{ ...PAINT, rest: `color-mix(in srgb,${lightOf(p.role)} ${Math.round((p.n / 4) * (p.role === "rest" ? WAVE.rest : WAVE.lit) * 100)}%,transparent)` }} />
        ))}
        {end >= 2 && <rect x={end - 2} y={0} width={2} height={h} style={{ fill: on ? "var(--bch-cap-hot)" : capOf(capAt < 0 ? waves.base : rings[capAt].to) }} />}
      </svg>
    );
  }
  const role = lit ? "lit" : "rest";
  const cells = (dense?: number) => [
    visualCells({ look, role, across: h, reach: lim == null ? end : lim - 1, seed, dense, under: dense == null }),
    lim == null ? null : visualCells({ look, role: "over", across: h, reach: end - lim - 1, seed, dense, under: dense == null }),
  ] as const;
  const raw = glow ? null : ditherRaw(lit, end, lim, h, seed);

  const cap = lim != null ? "var(--bch-over)" : glow && lit ? "var(--bch-glow-high)" : lit ? "var(--bch-highlight)" : "var(--bch-bar)";
  const hot = lim != null ? "var(--bch-over-run-hot)" : glow ? "var(--bch-glow-run-hot)" : "var(--bch-run-hot)";
  const partsOf = ([m, o]: ReturnType<typeof cells>) => {
    const ps: FxPart[] = [{ role, ...m, at: (c) => [c.a, c.c] }];
    if (o) ps.push({ role: "over", ...o, at: (c) => [lim! + 1 + c.a, c.c] });
    return ps;
  };
  const all = raw ? null : cells();
  const parts = raw ? barDots(lit, end, lim) : partsOf(all!);
  // the cells that twinkle, picked by noise: a pale copy with its bloom over each, as strong at its brightest as the cell under it
  const { step } = LOOK.glow;
  const picked = glow && twinkle && all ? all[0].cells.filter((c) => c.lit && noise(c.c / step + 41, c.a / step + 53, seed) < TWINKLE.share) : [];
  const twinkles = picked.length > 0 && Array.from({ length: TWINKLE.phases }, (_, i) => {
    const steps = new Map<string, Cell[]>();
    for (const c of picked) {
      if (Math.floor(noise(c.c / step + 5, c.a / step + 11, seed) * TWINKLE.phases) !== i) continue;
      const kn = `${Math.round(c.k * 10) / 10} ${Math.round(c.n * 10) / 10}`;
      steps.set(kn, [...(steps.get(kn) ?? []), c]);
    }
    const paths = [...steps].map(([kn, cs]) => {
      const [k, n] = kn.split(" ").map(Number);
      return <path key={kn} d={cellPath(cs, parts[0].size, parts[0].at, true)} style={{ fillOpacity: `calc(min(1, ${PAINT.base} + ${+(0.8 * k).toFixed(2)}) * (${PAINT.floor} + (1 - ${PAINT.floor}) * ${n}))` }} />;
    });
    return (
      <svg key={i} className="bch-twinkle" width={w} height={h} aria-hidden="true" style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
        <g filter={`url(#${id}b)`} style={{ opacity: PAINT.bloom }}>{paths}</g>
        {paths}
      </svg>
    );
  });
  // pointed at, dither's dots close up a step and its cap goes bright
  const whole = on && raw ? barDots(lit, end, lim, 1) : null;
  return (
    <>
    <svg ref={svg} className={`bch-fx bch-fx-${look}`} width={w} height={h} aria-hidden="true">
      <FxMark id={id} pre="bch" look={look} lit={lit} len={end} front="" delay={delay} parts={parts} paint={PAINT}
        cap={end >= 2 && (
          <>
            {whole?.map((p, i) => <Cells key={i} look={look} role={p.role} cells={p.cells} size={p.size} at={p.at} paint={PAINT} />)}
            <rect x={end - 2} y={0} width={2} height={h} style={{ fill: whole ? "var(--bch-cap-hot)" : cap }} />
          </>
        )}
        hot={end >= 2 && <rect x={end - 2} y={0} width={2} height={h} style={{ fill: hot }} />}
        flash={lim != null && <rect x={lim - 1} y={-6} width={2} height={h + 12} style={{ fill: "var(--bch-over)" }} />} />
    </svg>
    {twinkles}
    {on && lit && point.lit && !point.quiet && (
      <svg className="bch-fx bch-band" width={end} height={h} aria-hidden="true">
        <LitCells look={look} parts={whole ?? parts} colour={glow ? "var(--bch-band-glow)" : "var(--bch-band-dither)"} over="var(--bch-band-over)" id={`${id}k`} bloom="var(--bch-bloom)" />
      </svg>
    )}
    </>
  );
}

export function BarChart({ data = NONE, highlight, limit, onLimitChange, onHighlightChange, sort = "desc", format, labels, className, replayKey = 0, visual = "solid", status = "ready" }: BarChartProps) {
  const t = labels ? { ...BAR_CHART_LABELS, ...labels } : BAR_CHART_LABELS;
  const fmt = format ?? plain;
  const wrap = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipBox.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipBox.current, mouse.current));
  const list = useRef<HTMLOListElement>(null);
  const tops = useRef(new Map<string, number>());
  // a dither or glow fill is drawn in px, so it redraws for the track's width
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [tw, setTw] = useState(0);
  const fx = visual === "solid" ? null : visual;
  const hub = useRef<WaveHub>({ press: null, from: null });
  useEffect(() => {
    const at = (e: globalThis.PointerEvent) => { hub.current.press = { x: e.clientX, y: e.clientY, t: performance.now() }; };
    document.addEventListener("pointerdown", at, true);
    return () => document.removeEventListener("pointerdown", at, true);
  }, []);

  // A bar that changes rank keeps its row and slides to its new place, instead of the row being redrawn.
  useLayoutEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();
    for (const li of Array.from(list.current?.children ?? []) as HTMLElement[]) {
      const k = li.dataset.k!;
      const was = tops.current.get(k);
      next.set(k, li.offsetTop);
      if (still || was == null || was === li.offsetTop) continue;
      li.style.transition = "none";
      li.style.transform = `translateY(${was - li.offsetTop}px)`;
      void li.offsetHeight; // apply the offset before letting it go
      li.style.transition = li.style.transform = "";
    }
    tops.current = next;
  });
  const [phase, setPhase] = useState<"wait" | "play" | "done">("wait");
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);
  // the list is drawn again on a replay, so it is watched again
  useEffect(() => {
    const el = list.current;
    if (!fx || !el) return;
    const ro = new ResizeObserver(([e]) => setTw(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fx, run]);

  // the entrance plays once the chart is in view
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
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
    return () => io.disconnect();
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

  // the entrance ends with the flash on the last bar; then a row React moves does not play it again
  useEffect(() => {
    if (ph !== "play") return;
    const id = setTimeout(() => setPhase("done"), data.length * 45 + 1100);
    return () => clearTimeout(id);
  }, [ph, run, data.length]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const rows = loading && !data.length ? BLANK : order(data, sort);
  const lv = limit != null && Number.isFinite(limit) ? limit : undefined;
  const hasLimit = lv !== undefined;
  // while the limit is dragged the scale holds still, so the label stays under the pointer
  const [held, setHeld] = useState<number | null>(null);
  const max = held ?? scaleMax(rows, lv);
  const movable = hasLimit && !!onLimitChange && !loading;
  const step = limitStep(max);
  const moveTo = (v: number) => onLimitChange?.(snapLimit(v, step, max));
  // the label and every tick drag the limit; each sits in a box as wide as the bars
  const dragAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    moveTo((((rtl ? box.right - e.clientX : e.clientX - box.left) / box.width) * max));
  };
  const grab = movable
    ? {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(max);
          setActive(null);
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => held != null && dragAt(e),
        onPointerUp: (e: PointerEvent<HTMLElement>) => {
          e.stopPropagation();
          setHeld(null);
        },
        onPointerCancel: () => setHeld(null),
      }
    : {};
  const limitKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const by = { ArrowUp: 1, ArrowDown: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, PageUp: 10, PageDown: -10 }[e.key];
    if (by != null) moveTo(lv! + by * step);
    else if (e.key === "Home") moveTo(0);
    else if (e.key === "End") moveTo(max);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const marked = asList(highlight);
  // gray only means "not the one asked about": with none asked about, every bar takes the accent
  const none = !rows.some((b) => marked.includes(b.label));
  const ask = `${hasLimit} ${none ? "" : marked.join("\n")}`;
  const lim = hasLimit ? pct(lv, max) : 0;
  const cur = !loading && active != null && active < rows.length ? rows[active] : null;
  const curNote = cur ? limitNote(cur.value, lv, fmt, t) : "";
  const [pointAt, setPointAt] = useState<{ i: number | null; lit: boolean }>({ i: null, lit: false });
  if (pointAt.i !== active) setPointAt({ i: active, lit: !!cur && (none || marked.includes(cur.label)) });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (loading || !rows.length) return;
    const first = Math.max(0, rows.findIndex((b) => marked.includes(b.label)));
    // ← and → follow the reading direction: on a right-to-left page ← is the next bar
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const down = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const up = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    let next: number | null | undefined;
    if (down) next = active == null ? first : Math.min(rows.length - 1, active + 1);
    else if (up) next = active == null ? first : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = rows.length - 1;
    else if (e.key === "Escape") next = null;
    else if ((e.key === "Enter" || e.key === " ") && onHighlightChange && active != null && active < rows.length) {
      e.preventDefault();
      const track = list.current?.children[active]?.querySelector(".bch-track")?.getBoundingClientRect();
      if (track) {
        const x = (pct(rows[active].value, max) / 100) * track.width;
        hub.current.press = { x: rtl ? track.right - x : track.left + x, y: track.top + track.height / 2, t: e.timeStamp };
      }
      onHighlightChange(rows[active].label);
      return;
    }
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  // rows are keyed by name, so a re-ranked bar keeps its row; a repeated name gets #2, #3
  const seen = new Map<string, number>();
  const keys = rows.map((b) => {
    const n = (seen.get(b.label) ?? 0) + 1;
    seen.set(b.label, n);
    return n > 1 ? `${b.label}#${n}` : b.label;
  });

  const cls = ["bch", fx === "glow" ? "bch-glow" : "", fx ? "bch-fx-on" : "", ph === "wait" ? "bch-wait" : ph === "play" ? "bch-play" : "", loading ? "bch-loading" : "", fx === "glow" && away ? "bch-away" : "", className ?? ""].filter(Boolean).join(" ");
  // the limit word sits centred on its tick, or inside the chart near an edge
  const anchor = lim < 15 ? " bch-at-start" : lim > 85 ? " bch-at-end" : "";

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={loading ? t.loading : t.summary(data, { limit: lv, highlight, sort, format: fmt })}
      aria-busy={loading || undefined}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="bch-bar-chart" precedence="default">{BAR_CHART_CSS}</style>
      {hasLimit && (
        <div className="bch-limit" aria-hidden={movable ? undefined : true}>
          <span
            className={[anchor.trim(), movable ? "bch-move" : "", held != null ? "bch-pill" : ""].filter(Boolean).join(" ") || undefined}
            style={{ insetInlineStart: `${lim}%` }}
            {...(movable && {
              role: "slider",
              tabIndex: 0,
              "aria-label": t.moveLimit,
              "aria-valuemin": 0,
              "aria-valuemax": max,
              "aria-valuenow": lv,
              "aria-valuetext": fmt(lv),
              onKeyDown: limitKey,
              onFocus: () => setActive(null),
              ...grab,
            })}
          >
            {/* a two-way arrow says the limit can be dragged */}
            {movable && (
              <svg className="bch-grip" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M1 6h10M3.5 3.5 1 6l2.5 2.5M8.5 3.5 11 6l-2.5 2.5" />
              </svg>
            )}
            {t.limit(fmt(lv))}
          </span>
        </div>
      )}
      <ol ref={list} className={`bch-rows${none ? " bch-all" : ""}${cur ? " bch-some" : ""}${onHighlightChange ? " bch-pick" : ""}`} key={run} aria-hidden="true"
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}>
        {rows.map((b, i) => {
          const v = pct(b.value, max);
          const over = hasLimit && b.value > lv;
          const end = over ? lim : v;
          const on = !loading && i === active;
          return (
            <li
              key={keys[i]}
              className={`bch-row${marked.includes(b.label) ? " bch-hl" : ""}${on ? " bch-on" : ""}`}
              data-k={keys[i]}
              // a mouse reads a bar by hovering; a finger has no hover, so a tap opens it and a second tap closes it
              onPointerEnter={(e) => {
                if (e.pointerType !== "mouse") return;
                setByKey(false);
                setActive(i);
              }}
              onPointerUp={(e) => {
                if (e.pointerType === "mouse") return;
                setByKey(false);
                setActive(i === active ? null : i);
              }}
              onClick={onHighlightChange && ((e) => !(e.target as Element).closest(".bch-tick") && onHighlightChange(b.label))}
            >
              <div className="bch-head">
                <span className="bch-name">{b.label}</span>
                <span className="bch-val">{fmt(b.value)}</span>
              </div>
              <div className="bch-track" style={{ "--d": `${i * 45}ms` } as CSSProperties}>
                {loading && <LoadTrack pre="bch" look={visual} axis="x" i={i} thick={16} />}
                {!fx && <i className="bch-ghost" style={{ width: `${v}%` }} />}
                {/* solid grows by --bch-grow, so its ramp lies over the length so far and the pale tip leads */}
                <div className="bch-bar" style={over ? ({ "--bch-cross": lim / v } as CSSProperties) : undefined}>
                  <i className={`bch-in${over ? " bch-cut" : ""}`} style={{ width: `min(${over ? `max(0px, calc(${end}% - 1px))` : `${end}%`}, ${v}% * var(--bch-grow))` }}>
                    {!fx && <b className="bch-solid" />}{!fx && over && <b className="bch-solid bch-lead" />}
                  </i>
                  {over && <i className="bch-over" style={{ insetInlineStart: `calc(${lim}% + 1px)`, width: `max(0px, calc(${v}% * var(--bch-grow) - ${lim}% - 1px))` }}>{!fx && <b className="bch-solid" />}</i>}
                  {/* the band of light: once on the asked-about bar each time it is pointed at */}
                  {!fx && on && pointAt.lit && (none || marked.includes(b.label)) && <i className="bch-band" style={{ width: `${v}%` }} />}
                  {fx && tw > 0 && (
                    <BarCells look={fx} lit={none || marked.includes(b.label)} end={Math.round((v / 100) * tw)} lim={over ? Math.round((lim / 100) * tw) : undefined}
                      w={tw} seed={data.indexOf(b)} id={`${uid}r${i}`} delay={`${i * 45}ms`} on={on} hub={hub} calm={ph === "done" && held == null} ask={ask}
                      twinkle={!none && marked.includes(b.label) && ph === "done"} />
                  )}
                </div>
                {hasLimit && <i {...grab} className={`bch-tick${over ? " bch-cross" : ""}${movable ? " bch-grab" : ""}`} style={{ insetInlineStart: `${lim}%`, ...(over ? { "--x": settleAt(lim / v) } : {}) } as CSSProperties} />}
              </div>
              {on && (
                <div ref={tipBox} className="bch-tip" style={{ insetInlineStart: `clamp(80px, ${v}%, calc(100% - 80px))` }}>
                  <span className="bch-tip-row">
                    <i style={{ background: none || marked.includes(b.label) ? "var(--bch-highlight)" : "var(--bch-bar)" }} />
                    {b.label}
                    <em>{fmt(b.value)}</em>
                  </span>
                  {curNote && <small className={over ? "bch-tip-over" : undefined}>{curNote}</small>}
                  {b.note && <small>{b.note}</small>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <span className="bch-sr" aria-live="polite">
        {byKey && cur ? [`${cur.label}, ${fmt(cur.value)}`, curNote, cur.note].filter(Boolean).join(". ") + "." : ""}
      </span>
    </div>
  );
}

// One gray for every bar, one accent for the bars the question was about (or for
// every bar when none is asked about), red
// only for the part past the limit (checked for colour-blind separation in both
// modes). Defaults sit in :where() so any class on the chart (className) can set
// the variables; bch-dark, or a shadcn-style .dark ancestor, switches the preset.
export const BAR_CHART_CSS = `
:where(.bch,.bch-theme){
  --bch-bar:var(--garage-gray,#8b929c);--bch-highlight:var(--garage-accent,#2563eb);--bch-over:var(--garage-over,#dc2626);--bch-limit:var(--garage-text,#374151);
  --bch-text:var(--garage-text,#374151);--bch-text-muted:var(--garage-text-muted,#6b7280);--bch-text-strong:var(--garage-text-strong,#111827);--bch-surface:var(--garage-surface,#ffffff);--bch-tip-bg:var(--garage-tip-bg,#ffffff);--bch-tip-text:var(--garage-tip-text,#111827);--bch-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
  --bch-glow-low:var(--garage-glow-low,#4a45d8);--bch-glow-mid:var(--garage-glow-mid,#5b5ef0);--bch-glow-high:var(--garage-glow-high,#0e9fbf);--bch-twinkle:var(--bch-glow-high);--bch-glow-spark:var(--garage-glow-spark,#e11d74);--bch-glow-violet:var(--garage-glow-violet,#7c3aed);--bch-glow-hot:var(--garage-glow-hot,#1e1b4b);--bch-glow-flare:var(--garage-glow-flare,#7f1d1d);--bch-glow-base:.5;--bch-glow-floor:.7;--bch-glow-violet-floor:.7;--bch-glow-track:.2;--bch-bloom:.5;
  --bch-ramp-deep:var(--garage-ramp-deep,#4347c9);--bch-ramp-low:var(--garage-ramp-low,#3f52e0);--bch-ramp-high:var(--garage-ramp-high,#0369a1);--bch-ramp-tip:var(--garage-ramp-tip,#67e8f9);
  --bch-over-deep:var(--garage-over-deep,#b32020);--bch-over-warm:var(--garage-over-warm,#f05a28);--bch-over-high:var(--garage-over-high,#fb923c);--bch-over-tip:var(--garage-over-tip,#fdba74);--bch-deep-bands:1;--bch-band-lit:#ffffff;--bch-band-dither:#172554;--bch-band-glow:#0e9fbf;--bch-band-over:#7f1d1d;--bch-cap-hot:#172554;--bch-lift:.84;--bch-lift-glow:.74;--bch-lift-lit:1.12;--bch-lift-sat:1.1;--bch-sheen-deep:#3730a3;--bch-sheen-high:#22d3ee;--bch-sheen-tip:#cffafe;--bch-over-sheen-deep:#991b1b;--bch-over-sheen-high:#fb923c;--bch-over-sheen-tip:#fde3b0;
}
.bch{--bch-x:1;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--bch-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.bch:dir(rtl){--bch-x:-1}
.bch{${solidCss("bch", "x", "highlight", "over")};--bch-run:color-mix(in oklab,var(--bch-highlight),var(--bch-text-strong) 40%);--bch-run-hot:var(--bch-text-strong);--bch-glow-run:var(--bch-glow-high);--bch-glow-run-hot:color-mix(in oklab,var(--bch-glow-high),var(--bch-text-strong) 60%);--bch-over-run:color-mix(in oklab,var(--bch-over),var(--bch-text-strong) 40%);--bch-over-run-hot:color-mix(in oklab,var(--bch-over),var(--bch-text-strong) 75%)}
.bch:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--bch-highlight);border-radius:var(--garage-radius,8px)}
.bch-limit{position:relative;height:16px;margin-bottom:var(--garage-label-gap,4px);color:var(--bch-text-muted);white-space:nowrap}
.bch-limit span{position:absolute;top:0;transform:translateX(calc(var(--bch-x) * -50%))}
.bch-limit .bch-at-start{transform:translateX(calc(var(--bch-x) * -1px))}
.bch-limit .bch-at-end{transform:translateX(calc(var(--bch-x) * (1px - 100%)))}
.bch-limit .bch-move{display:inline-flex;align-items:center;gap:var(--garage-tip-gap,4px);cursor:ew-resize;touch-action:none;user-select:none;color:var(--bch-text);border-radius:var(--garage-radius,8px);outline:none;transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.bch-grip{width:12px;height:12px;flex:none;fill:none;stroke:currentColor;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.bch-limit .bch-move:not(.bch-pill,:focus-visible):hover,.bch:has(.bch-grab:hover) .bch-move:not(.bch-pill,:focus-visible){color:var(--bch-text-strong)}
.bch{--bch-pill-pad:8px;--bch-pill-block:4px}
.bch:has(.bch-move){padding-top:var(--bch-pill-block)}
.bch-limit .bch-pill,.bch-limit .bch-move:focus-visible{padding:var(--bch-pill-block) var(--bch-pill-pad);margin:calc(0px - var(--bch-pill-block)) calc(0px - var(--bch-pill-pad));border-radius:12px;background:var(--bch-text-strong);color:var(--bch-surface)}
.bch-limit .bch-at-start.bch-pill,.bch-limit .bch-at-start:focus-visible{margin-inline-start:0}
.bch-limit .bch-at-end.bch-pill,.bch-limit .bch-at-end:focus-visible{margin-inline-end:0}
.bch-limit .bch-move:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--bch-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--bch-highlight)}
.bch-grab{--bch-grab:12px;--bch-grab-back:-6px;cursor:ew-resize;touch-action:none}
.bch-grab::before{content:"";position:absolute;top:0;bottom:0;width:var(--bch-grab);margin-inline-start:var(--bch-grab-back)}
.bch-rows{display:grid;gap:var(--garage-row-gap,12px);margin:0;padding:0;list-style:none}
.bch-row{position:relative;transition:transform var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.bch-pick .bch-row{cursor:pointer}
.bch-head{display:flex;justify-content:space-between;align-items:baseline;gap:var(--garage-value-gap,12px);margin-bottom:var(--garage-label-gap,4px)}
.bch-name{min-width:0;overflow-wrap:anywhere}
.bch-val{flex:none}
.bch-hl .bch-name,.bch-hl .bch-val,.bch-on .bch-name{font-weight:var(--garage-weight-strong,600);color:var(--bch-text-strong)}
.bch-track{position:relative;height:var(--garage-bar,16px)}
.bch-bar{position:absolute;inset:0;transition:opacity var(--garage-duration-state,.15s) ease}
.bch-some:not(:has(.bch-wave)) .bch-row:not(.bch-on) .bch-bar{opacity:var(--garage-dim,.35)}
.bch-bar i{position:absolute;top:0;bottom:0;inset-inline-start:0;transition:width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),left var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),right var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.bch-in{background:var(--bch-bar);border-radius:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.bch-hl .bch-in,.bch-all .bch-in{background:var(--bch-highlight)}
.bch-in.bch-cut{border-radius:0}
.bch-in,.bch-over{overflow:hidden;container-type:size}
.bch-solid{position:absolute;inset:0;isolation:isolate;background:var(--bch-bar)}
.bch-solid::after{content:"";position:absolute;inset:0;background:var(--bch-grain-quiet);mix-blend-mode:overlay}
.bch-hl .bch-solid,.bch-all .bch-solid{background:var(--bch-solid-lit)}
.bch-hl .bch-cut .bch-solid,.bch-all .bch-cut .bch-solid{background:var(--bch-solid-cut)}
.bch-over .bch-solid{background:var(--bch-solid-over)}
.bch-hl .bch-solid::after,.bch-all .bch-solid::after,.bch-over .bch-solid::after{background:var(--bch-grain)}
.bch:dir(rtl) .bch-solid{transform:scaleX(-1)}
.bch-over{background:var(--bch-over);border-radius:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.bch-fx{position:absolute;top:0;inset-inline-start:0;overflow:visible;pointer-events:none}
.bch:dir(rtl) .bch-fx{transform:scaleX(-1)}
.bch .bch-twinkle{position:absolute;top:0;inset-inline-start:0;overflow:visible;pointer-events:none;opacity:0;fill:var(--bch-twinkle);animation:bch-twinkle var(--garage-duration-pulse,1.1s) ease}
.bch:dir(rtl) .bch-twinkle{transform:scaleX(-1)}
.bch-away .bch-twinkle{animation:none}
@keyframes bch-twinkle{50%{opacity:1}}
@media (forced-colors:none){.bch-fx-on .bch-in,.bch-fx-on .bch-over{background:none}}
.bch-tick{position:absolute;top:-3px;bottom:-3px;width:0;margin-inline-start:calc(var(--garage-stroke-hair,1px) / -2);border-inline-start:var(--garage-stroke-hair,1px) dashed var(--bch-limit)}
@property --bch-grow{syntax:"<number>";inherits:true;initial-value:1}
.bch-lead{inset-inline-end:auto;width:calc(100% * max(0, sign(var(--bch-cross) - var(--bch-grow))))}
.bch-hl .bch-cut .bch-lead,.bch-all .bch-cut .bch-lead{background:var(--bch-solid-lit)}
.bch-ghost{position:absolute;top:0;bottom:0;inset-inline-start:0;display:none;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--bch-bar) 14%,transparent)}
.bch-hl .bch-ghost,.bch-all .bch-ghost{background:color-mix(in srgb,var(--bch-highlight) 14%,transparent)}
.bch-wait:not(.bch-fx-on) .bch-bar{--bch-grow:0}
.bch-play:not(.bch-fx-on) .bch-ghost{display:block}
.bch-play:not(.bch-fx-on) .bch-bar{animation:bch-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--d)}
.bch-play:not(.bch-fx-on) .bch-bar i{transition:none}
@keyframes bch-grow{from{--bch-grow:0}to{--bch-grow:1}}
.bch-in:not(.bch-cut)::after,.bch-over::after{content:"";position:absolute;top:0;bottom:0;inset-inline-end:0;width:10px}
.bch-play:not(.bch-fx-on) :is(.bch-hl,.bch-all) .bch-in:not(.bch-cut)::after,.bch-play:not(.bch-fx-on) .bch-over::after{--f:var(--bch-ramp-tip);animation:bch-flash var(--garage-duration-fade,.35s) ease;animation-delay:calc(var(--d) + var(--garage-duration-grow,.7s))}
.bch-play:not(.bch-fx-on) .bch-over::after{--f:var(--bch-over-tip)}
@keyframes bch-flash{from{background-color:color-mix(in srgb,var(--f) 85%,transparent)}}
.bch-play:not(.bch-fx-on) .bch-cross{animation:bch-cross var(--garage-duration-move,.5s) ease;animation-delay:calc(var(--d) + var(--garage-duration-grow,.7s) * var(--x))}
${bandCss("bch", "x", 48, "long")}
.bch-band{--bch-band-thick:var(--garage-bar,16px)}
i.bch-band{border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--bch-band-lit) 62%,transparent)}
.bch:dir(rtl) i.bch-band{--bch-band-angle:calc(270deg - var(--bch-band-lean))}
.bch-solid,.bch-fx{transition:filter var(--garage-duration-state,.15s) ease}
.bch-rows:not(.bch-all) .bch-on:not(.bch-hl) .bch-solid{filter:brightness(var(--bch-lift))}
.bch-rows:not(.bch-all) .bch-on:not(.bch-hl) .bch-fx-glow{filter:brightness(var(--bch-lift-glow))}
.bch-all .bch-on .bch-fx-glow,.bch-on.bch-hl .bch-fx-glow{--bch-bloom:1;filter:brightness(var(--bch-lift-lit)) saturate(var(--bch-lift-sat))}
@keyframes bch-cross{from{top:-6px;bottom:-6px;border-inline-start-color:var(--bch-over)}}
.bch-mv{transform:translateX(var(--to))}
.bch-tail{opacity:0}
.bch-wait .bch-mv{transform:none}
.bch-wait .bch-val{opacity:0}
.bch-loading .bch-bar,.bch-loading .bch-val{visibility:hidden}
${loadCss("bch", "x", "bar")}
.bch-wait .bch-tail{opacity:1}
.bch-play .bch-mv{animation:bch-mv var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--d)}
.bch-play .bch-tail{animation:bch-mv var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both,bch-tail var(--garage-duration-fade,.35s) ease both;animation-delay:var(--d),calc(var(--d) + var(--garage-duration-grow,.7s))}
.bch-play .bch-val{animation:bch-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes bch-mv{from{transform:none}}
@keyframes bch-tail{from{opacity:1}to{opacity:0}}
@keyframes bch-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){
  .bch .bch-twinkle,.bch-band,.bch-load-band::after,.bch-load-run{display:none}
  .bch-wait:not(.bch-fx-on) .bch-bar{--bch-grow:1}
  .bch-play .bch-bar,.bch-play .bch-in::after,.bch-play .bch-over::after,.bch-play .bch-cross{animation:none}
  .bch-play:not(.bch-fx-on) .bch-ghost{display:none}
  .bch-bar,.bch-bar i,.bch-row{transition:none}
  .bch-wait .bch-mv,.bch-play .bch-mv{transform:translateX(var(--to));animation:none}
  .bch-wait .bch-tail,.bch-play .bch-tail{opacity:0;animation:none}
  .bch-wait .bch-val{opacity:1}
  .bch-play .bch-val{animation:none}
}
.bch-tip{position:absolute;z-index:2;bottom:calc(100% + var(--garage-tip-offset,12px));pointer-events:none;transform:translateX(calc(var(--bch-x) * -50%));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--bch-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--bch-tip-bg);color:var(--bch-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.bch-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.bch-tip-title{opacity:var(--garage-tip-note,.6)}
.bch-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.bch-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.bch-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.bch-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.bch-tip small.bch-tip-over{opacity:1}
.bch-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.bch-dark .bch,.bch.bch-dark,.bch-dark .bch-theme,.bch-theme.bch-dark,.dark .bch,.dark .bch-theme,.bch.bch-glow){
  --bch-bar:var(--garage-gray-dark,#6b7280);--bch-highlight:var(--garage-accent-dark,#4f8ff7);--bch-over:var(--garage-over-dark,#ef4444);--bch-limit:var(--garage-text-dark,#d1d5db);
  --bch-text:var(--garage-text-dark,#d1d5db);--bch-text-muted:var(--garage-text-muted-dark,#9ca3af);--bch-text-strong:var(--garage-text-strong-dark,#f9fafb);--bch-surface:var(--garage-surface-dark,#1a1b1e);--bch-tip-bg:var(--garage-tip-bg-dark,#232428);--bch-tip-text:var(--garage-tip-text-dark,#f3f4f6);--bch-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
  --bch-glow-low:var(--garage-glow-low-dark,#3536a8);--bch-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--bch-glow-high:var(--garage-glow-high-dark,#67d4f0);--bch-twinkle:color-mix(in oklab,var(--bch-glow-high),#fff 85%);--bch-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--bch-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--bch-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--bch-glow-flare:var(--garage-glow-flare-dark,#ffd0d0);--bch-glow-base:.28;--bch-glow-floor:.5;--bch-glow-violet-floor:.62;--bch-glow-track:.26;--bch-bloom:.85;
  --bch-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--bch-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--bch-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--bch-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);
  --bch-over-deep:var(--garage-over-deep-dark,#a31919);--bch-over-warm:var(--garage-over-warm-dark,#f8572f);--bch-over-high:var(--garage-over-high-dark,#ffab5c);--bch-over-tip:var(--garage-over-tip-dark,#ffcf8a);--bch-deep-bands:1.3;--bch-band-lit:#e6fbff;--bch-band-dither:#e6fbff;--bch-band-glow:#d6f7ff;--bch-band-over:#ffe3b0;--bch-cap-hot:#ffffff;--bch-lift:1.28;--bch-lift-glow:1.5;--bch-lift-lit:1.12;--bch-lift-sat:1.1;--bch-sheen-deep:#2b318f;--bch-sheen-high:#7fe0fa;--bch-sheen-tip:#e6fbff;--bch-over-sheen-deep:#7a1414;--bch-over-sheen-high:#ff9a3c;--bch-over-sheen-tip:#ffe3b0;
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.bch.bch-glow:not(.dark *,.bch-dark *,.bch-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--bch-surface)}
@media (forced-colors:active){
.bch{--garage-dim:1!important;--garage-tip-note:1!important}
.bch,.bch-theme{--bch-bar:CanvasText!important;--bch-highlight:Highlight!important;--bch-over:LinkText!important;--bch-limit:CanvasText!important;--bch-text:CanvasText!important;--bch-text-muted:CanvasText!important;--bch-text-strong:CanvasText!important;--bch-surface:Canvas!important;--bch-tip-bg:Canvas!important;--bch-tip-text:CanvasText!important;--bch-tip-border:CanvasText!important;--bch-glow-low:Highlight!important;--bch-glow-mid:Highlight!important;--bch-glow-high:Highlight!important;--bch-twinkle:Highlight!important;--bch-glow-spark:Highlight!important;--bch-glow-violet:Highlight!important;--bch-glow-hot:Highlight!important;--bch-glow-flare:LinkText!important;--bch-ramp-deep:Highlight!important;--bch-ramp-low:Highlight!important;--bch-ramp-high:Highlight!important;--bch-ramp-tip:Highlight!important;--bch-sheen-deep:Highlight!important;--bch-sheen-high:Highlight!important;--bch-sheen-tip:Highlight!important;--bch-over-sheen-deep:LinkText!important;--bch-over-sheen-high:LinkText!important;--bch-over-sheen-tip:LinkText!important;--bch-over-deep:LinkText!important;--bch-over-warm:LinkText!important;--bch-over-high:LinkText!important;--bch-over-tip:LinkText!important;--bch-band-lit:Highlight!important;--bch-band-dither:Highlight!important;--bch-band-glow:Highlight!important;--bch-band-over:LinkText!important;--bch-cap-hot:CanvasText!important}
.bch{forced-color-adjust:none}
.bch-limit .bch-pill,.bch-limit .bch-move:focus-visible{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.bch-fx,.bch-solid,.bch-band,.bch .bch-twinkle{display:none}
}
`;
