"use client";
// Column chart · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/column-chart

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

/** One column per period, oldest first. A value that isn't a number keeps its slot and draws no column. */
export type Period = { label: string; value: number; /** One more line for the tooltip, like "3 days off". */ note?: string };
export type Measure = (text: string, bold?: boolean) => number;
type Format = (v: number) => string;

const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const asList = (h?: string | readonly string[]) => (h == null ? [] : Array.isArray(h) ? h : [h]);
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** A round step for about `count` ticks: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/** The value axis: from zero to a round number past every column and the limit. One step per 36px of plot height, five at most. */
export function valueAxis(values: readonly number[], limit: number | undefined, plotH: number) {
  const hi0 = Math.max(0, ...values, limit ?? 0) || 1;
  const step = niceStep(hi0, Math.max(1, Math.min(5, Math.floor(plotH / 36))));
  const hi = Math.ceil(hi0 / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { hi, step, ticks };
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

/** Decimal places a number is written with: 4.2 has 1, 1.5e-7 has 8. */
const places = (n: number) => {
  const [m, e = "0"] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e));
};

/** The distance to the limit, rounded to the most decimals in either, so 5 - 4.2 is 0.8, not 0.7999999999999998. */
const gapOf = (v: number, limit: number) => +Math.abs(v - limit).toFixed(Math.min(20, Math.max(places(v), places(limit))));

/** Where a value sits against the limit, in words. */
export function limitNote(v: number, limit: number | undefined, fmt: Format, t: ColumnChartLabels): string {
  if (limit == null) return "";
  if (v === limit) return t.atLimit;
  const gap = fmt(gapOf(v, limit));
  return v > limit ? t.over(gap) : t.under(gap);
}

type Box = { x: number; w: number };
const touches = (a: Box, b: Box, gap: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Where everything goes for a given width, in px from the start edge. Pure, so it is tested without a browser. */
export function layout(opts: {
  data: readonly Period[];
  /** Labels asked about. */
  marked: readonly string[];
  limit?: number;
  width: number;
  height: number;
  measure: Measure;
  format: Format;
  limitWord: (amount: string) => string;
  /** The period being read: its name shows like an asked one. */
  active?: number | null;
  /** The axis to keep, while the limit is dragged. */
  hold?: ReturnType<typeof valueAxis>;
  /** Room the limit's name needs past its words: its arrow and its pill, when it can be moved. */
  grip?: number;
}) {
  const { data, marked, limit, width: W, height: H, measure, format, active, grip = 0 } = opts;
  const n = data.length;
  const T = 22; // room for a number above the tallest column
  const B = Math.max(T + 1, H - 24);
  const axis = opts.hold ?? valueAxis(data.map((d) => d.value).filter(isNum), limit, B - T);
  const yAt = (v: number) => +(B - (Math.max(0, v) / axis.hi) * (B - T)).toFixed(1);
  const limitY = limit != null ? yAt(limit) : null;
  const limitText = limit != null ? opts.limitWord(format(limit)) : "";
  // the limit is named in the axis column; ticks its name would touch give way, and its pill and ring when it can be moved
  const clear = grip ? 24 : 14;
  const yTicks = axis.ticks.map((v) => ({ v, y: yAt(v), text: format(v) })).filter((k) => limitY == null || Math.abs(k.y - limitY) >= clear);
  const L = Math.ceil(Math.max(0, ...yTicks.map((k) => measure(k.text)), limitY != null ? measure(limitText, true) + grip : 0)) + 8;

  const slot = n ? (W - L) / n : 0;
  const cw = +Math.max(2, Math.min(56, slot * 0.64)).toFixed(1);
  const xAt = (i: number) => +(L + slot * (i + 0.5)).toFixed(1);
  const cols = data.flatMap((d, i) =>
    isNum(d.value)
      ? [{ i, x: xAt(i), w: cw, top: yAt(d.value), cut: limit != null && d.value > limit ? limitY : null, hl: marked.includes(d.label) }]
      : [],
  );

  // Numbers on the chart: the asked periods first, then those past the limit, biggest first.
  // One that would touch a number already placed is left to the tooltip.
  const values: { i: number; text: string; x: number; y: number; w: number; strong: boolean }[] = [];
  const byValue = (a: (typeof cols)[number], b: (typeof cols)[number]) => data[b.i].value - data[a.i].value;
  for (const c of [...cols.filter((c) => c.hl), ...cols.filter((c) => !c.hl && c.cut != null).sort(byValue)]) {
    const text = format(data[c.i].value);
    const w = measure(text, c.hl);
    const v = { i: c.i, text, x: clamp(c.x, L + w / 2, W - w / 2), y: c.top - 4, w, strong: c.hl };
    if (!values.some((p) => touches(p, v, 4) && Math.abs(p.y - v.y) < 20)) values.push(v);
  }

  // Period names: every nth, counted back from the latest, n the fewest that fit.
  // The period asked about always keeps its name; the one being read gets its name in a pill, like the line chart's.
  // A thinned name that would touch either steps aside.
  const every = n ? Math.max(1, Math.ceil((Math.max(...data.map((d) => measure(d.label))) + 8) / slot)) : 1;
  const pinned = [...new Set([active ?? -1, ...data.flatMap((d, i) => (marked.includes(d.label) ? [i] : []))])].filter((i) => i >= 0 && i < n);
  const rest = data.map((_, i) => n - 1 - i).filter((i) => (n - 1 - i) % every === 0 && !pinned.includes(i));
  const xLabels: { i: number; text: string; x: number; w: number; strong: boolean; pill: boolean }[] = [];
  for (const i of [...pinned, ...rest]) {
    const strong = pinned.includes(i);
    const pill = i === active;
    const w = measure(data[i].label, strong) + (pill ? 14 : 0);
    const l = { i, text: data[i].label, x: clamp(xAt(i), w / 2, W - w / 2), w, strong, pill };
    if (!xLabels.some((p) => touches(p, l, 6))) xLabels.push(l);
  }

  return { L, T, B, slot, cw, every, axis, yTicks, cols, values, xLabels, limitY, limitText };
}

/** The chart in one sentence, for screen readers. Twelve periods or fewer are read in full; more, by their highest and lowest. */
export function describe(data: readonly Period[], opts: { limit?: number; highlight?: string | readonly string[]; format?: Format } = {}): string {
  const fmt = opts.format ?? plain;
  const n = data.length;
  if (!n) return "Column chart. No periods yet.";
  const rows = data.filter((d) => isNum(d.value));
  const span = n === 1 ? `1 period, ${data[0].label}` : `${n} periods, ${data[0].label} to ${data[n - 1].label}`;
  let out: string;
  if (n <= 12) {
    out = `Column chart, ${span}: ${data.map((d) => `${d.label} ${isNum(d.value) ? fmt(d.value) : COLUMN_CHART_LABELS.noValue.toLowerCase()}`).join(", ")}.`;
  } else {
    const hi = rows.reduce((a, b) => (b.value > a.value ? b : a), rows[0]);
    const lo = rows.reduce((a, b) => (b.value < a.value ? b : a), rows[0]);
    out = `Column chart, ${span}.${hi ? ` Highest ${hi.label}, ${fmt(hi.value)}. Lowest ${lo.label}, ${fmt(lo.value)}.` : ""}`;
  }
  if (opts.limit != null) {
    const over = rows.filter((d) => d.value > opts.limit!).map((d) => d.label);
    const who = over.length > 6 ? `${over.length} periods are over.` : over.length ? `${and(over)} ${over.length === 1 ? "is" : "are"} over.` : "none over.";
    out += ` Limit ${fmt(opts.limit)}: ${who}`;
  }
  for (const d of rows.filter((d) => asList(opts.highlight).includes(d.label))) {
    const note = limitNote(d.value, opts.limit, fmt, COLUMN_CHART_LABELS);
    out += ` Marked: ${d.label}, ${fmt(d.value)}${note ? `, ${note.toLowerCase()}` : ""}.`;
  }
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type ColumnChartLabels = {
  /** The limit's name in the axis column; amount is already formatted. */
  limit: (amount: string) => string;
  over: (amount: string) => string;
  under: (amount: string) => string;
  atLimit: string;
  /** What screen readers call the limit when it can be moved. */
  moveLimit: string;
  /** Tooltip value of a period with no number. */
  noValue: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
  /** What screen readers hear while status is "loading". */
  loading: string;
};

export const COLUMN_CHART_LABELS: ColumnChartLabels = {
  limit: (a) => `Limit ${a}`,
  over: (a) => `${a} over the limit`,
  under: (a) => `${a} under the limit`,
  atLimit: "At the limit",
  moveLimit: "Limit",
  noValue: "No value",
  summary: describe,
  loading: "Column chart. Values are loading.",
};

export type ColumnChartProps = {
  /** One column per period, oldest first. Columns start at zero; a negative value draws no column. */
  data: readonly Period[];
  /** The period, or periods, the question was about: drawn in the accent, with its number on top. */
  highlight?: string | readonly string[];
  /** Draws a line across the chart; the part of a column past it turns red and gets its number. */
  limit?: number;
  /** Lets the reader move the limit, by dragging its name or its line, or with the arrow keys on its name. Called with the new limit; pass it back as `limit`. */
  onLimitChange?: (limit: number) => void;
  /** Lets the reader pick the period the question is about, by clicking or tapping its column, or with Enter on the period the arrow keys are on. Called with its label; pass it back as `highlight`. */
  onHighlightChange?: (label: string) => void;
  /** Number format for values, the axis, the limit and gaps. */
  format?: Format;
  /** Your own words: limit name, tooltip lines, screen-reader sentence. */
  labels?: Partial<ColumnChartLabels>;
  /** Total height in px, names along the bottom included. */
  height?: number;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** How the columns are filled: "solid" (the default), "dither" or "glow". Words, lines, the tooltip and the keys stay the same. */
  visual?: Visual;
  /** "loading" while the values are on their way: each column is an empty track with light crossing it, then the columns come in. With no data yet, six blank periods. */
  status?: "ready" | "loading";
};

const PAINT: CellPaint = {
  lit: "var(--cch-highlight)", rest: "var(--cch-column)", over: "var(--cch-over)", low: "var(--cch-glow-low)", mid: "var(--cch-glow-mid)",
  high: "var(--cch-glow-high)", spark: "var(--cch-glow-spark)", hot: "var(--cch-glow-hot)", violet: "var(--cch-glow-violet)", flare: "var(--cch-glow-flare)",
  base: "var(--cch-glow-base)", floor: "var(--cch-glow-floor)", violetFloor: "var(--cch-glow-violet-floor)", track: "var(--cch-glow-track)", bloom: "var(--cch-bloom)",
  rampDeep: "var(--cch-ramp-deep)", rampLow: "var(--cch-ramp-low)", rampHigh: "var(--cch-ramp-high)", rampTip: "var(--cch-ramp-tip)", warm: "var(--cch-over-warm)", overDeep: "var(--cch-over-deep)", overHigh: "var(--cch-over-high)",
  run: "var(--cch-run)", runHot: "var(--cch-run-hot)", glowRun: "var(--cch-glow-run)", glowHot: "var(--cch-glow-run-hot)", overRun: "var(--cch-over-run)", overHot: "var(--cch-over-run-hot)",
};

/** In glow, the share of a named column's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };
/** Dither in the column chart: every dot is drawn, a step larger toward the value (`base` to `base + rise` along the curve, past a limit from `over`): 1px, 2px, then 2px wide and 3px tall, so a column of dots closes into a line and the 1px columns between them stay open. The step is picked by a 2x2 ordered pattern. */
const DOTS = { base: 1.7, rise: 1.3, over: 2.2, overRise: 0.8, max: 3 };
/** The wave on a change of state in dither: a round front from the press, scattered by `jitter` px on the Bayer threshold, lightening a `crest` px band behind it, to the chart's corner farthest from where it starts. */
const WAVE = { jitter: 28, crest: 120, lit: 1, rest: 0.9 };

const thresholdOf = (c: Cell) => (BAYER[(Math.floor(c.c / 3) % 4) * 4 + ((c.a / 3) % 4)] + 0.5) / 16;

/** A dot's step, 1 to 3, never past the column's top; `grow` steps it up (pointed at, the dots close up). */
function dotSize(c: Cell, over: boolean, grow = 0): number {
  const p = Math.pow(c.g, 1.6);
  const z = over ? DOTS.over + DOTS.overRise * p : DOTS.base + DOTS.rise * p;
  return Math.min(DOTS.max, Math.floor(z) + (z % 1 > ([0, 2, 3, 1][(Math.floor(c.c / 3) % 2) * 2 + ((c.a / 3) % 2)] + 0.5) / 4 ? 1 : 0) + grow, c.end + 2);
}

/** One part's cells, `d` px up from the column's base. */
type Raw = { role: "lit" | "rest" | "over"; cells: Cell[]; d: number };

/** Cells grouped by their dot size, so each size draws as its own paths, up from a base `h` px down the column. `size` picks a cell's size, 0 leaves it out. */
function dotParts(raw: readonly Raw[], h: number, size: (c: Cell, r: Raw, i: number, j: number) => number): FxPart[] {
  return raw.flatMap((r, j) => {
    const by: Cell[][] = [[], [], []];
    r.cells.forEach((c, i) => {
      const s = size(c, r, i, j);
      if (s) by[s - 1].push(c);
    });
    // the tallest step is two 2px squares a pixel apart, drawn as one path
    by[2] = by[2].flatMap((c) => [c, { ...c, a: c.a + 1 }]);
    return by.map((cells, i) => {
      const s = Math.min(2, i + 1);
      return { role: r.role, cells, size: s, step: 3, at: (c: Cell) => [c.c, h - r.d - c.a - s] as const };
    });
  });
}

/** A column's state: asked about or not, its height and where the limit crosses it, in px up from the base, and what the chart is asked (`ask`). */
type Look = { lit: boolean; len: number; lim?: number; ask?: string };

// the part past the limit starts 2px above the limit line, like the solid fill
const ditherRaw = ({ lit, len, lim }: Look, w: number, seed: number): Raw[] => [
  { role: lit ? "lit" : "rest", cells: visualCells({ look: "dither", role: lit ? "lit" : "rest", across: w, reach: lim ?? len, seed, dense: Infinity }).cells, d: 0 },
  ...(lim == null ? [] : [{ role: "over" as const, cells: visualCells({ look: "dither", role: "over", across: w, reach: len - lim - 2, seed, dense: Infinity }).cells, d: lim + 2 }]),
];

/** One column's dots in dither, as paths by size, in px from its top left: `lit` if asked about, `len` its height and `lim` the limit, up from the base, `grow` steps every dot up. */
export function columnDots(lit: boolean, len: number, lim: number | undefined, w: number, grow = 0): FxPart[] {
  return dotParts(ditherRaw({ lit, len, lim }, w, 0), len, (c, r) => dotSize(c, r.role === "over", grow));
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

/** Where the last press on the page landed, and where a wave with no press starts. Shared by the columns. */
type Press = { x: number; y: number; t: number };
type WaveHub = { press: Press | null; from: Press | null };
/** One wave: the state it brings, its dots, where it starts in this column's px and when, how far it travels, and how far it has to go to pass this column. */
type Ring = { to: Look; raw: Raw[]; o: readonly [number, number]; t0: number; ms: number; reach: number; far: number };
/** The waves on one column: the state under them, then each wave on top of the one before; `pending` are changes not placed yet. */
type Waves = { base: Look; baseRaw: Raw[]; rings: Ring[]; pending: Look[]; now: number };

/** One column's dither or glow fill, base to value, with the solid cap that shows where the value is, and its entrance. In px from the column's top left. */
function ColumnCells({ look, lit, w, h, cut, seed, id, delay, on, hub, calm, ask, twinkle }: { look: "dither" | "glow"; lit: boolean; w: number; h: number; cut: number | null; seed: number; id: string; delay: string; on: boolean; hub: { current: WaveHub }; calm: boolean; ask: string; twinkle: boolean }) {
  const lim = cut == null ? undefined : h - Math.max(0, cut);
  const svg = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState<Look>({ lit, len: h, lim, ask });
  const [waves, setWaves] = useState<Waves | null>(null);
  const [point, setPoint] = useState({ on, lit, quiet: false });
  if (point.on !== on) setPoint({ on, lit, quiet: false });
  if (seen.lit !== lit || seen.len !== h || seen.lim !== lim || seen.ask !== ask) {
    const next = { lit, len: h, lim, ask };
    setSeen(next);
    // a change of question or a limit coming or going crosses every column, the unchanged ones too; a moved limit does not
    if (look === "dither" && calm && seen.ask !== ask && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (on) setPoint((v) => ({ ...v, quiet: true }));
      setWaves((v) => (v ? { ...v, pending: [...v.pending, next] } : { base: seen, baseRaw: ditherRaw(seen, w, seed), rings: [], pending: [next], now: 0 }));
    } else if (waves) setWaves(null);
  }
  const waving = waves != null;
  useEffect(() => {
    if (!waving) return;
    let raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const el = svg.current;
      const chart = el?.closest(".cch");
      if (!el || !chart) return setWaves(null);
      const place = (to: Look): Ring => {
        const r = el.getBoundingClientRect();
        const c = chart.getBoundingClientRect();
        const at0 = hub.current;
        let at = at0.press && now - at0.press.t < 1000 ? at0.press : at0.from && now - at0.from.t < 100 ? at0.from : null;
        if (!at) at = at0.from = { x: r.left + w / 2, y: r.bottom - to.len, t: now };
        const o = [at.x - r.left, at.y - r.top] as const;
        const corner = (xs: number[], ys: number[], x: number, y: number) => Math.max(...xs.flatMap((cx) => ys.map((cy) => Math.hypot(cx - x, cy - y))));
        const pad = WAVE.jitter + WAVE.crest;
        return { to, raw: ditherRaw(to, w, seed), o, t0: now, ms: msOf(el, "--garage-duration-long", 900), reach: corner([c.left, c.right], [c.top, c.bottom], at.x, at.y) + pad, far: corner([0, w], [r.height - to.len, r.height], o[0], o[1]) + pad };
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
  const capOf = (l: Look) => (l.lim != null ? "var(--cch-over)" : l.lit ? "var(--cch-highlight)" : "var(--cch-column)");
  if (!glow && waves) {
    const { baseRaw, rings, now } = waves;
    const fronts = rings.map((g) => spread((now - g.t0) / g.ms) * g.reach);
    const crest = (v: number) => Math.max(0, 1 - v / WAVE.crest);
    const raws = [baseRaw, ...rings.map((g) => g.raw)];
    const own = raws.map((rw) => rw.map((r) => {
      const ks = new Int8Array(r.cells.length).fill(-1);
      const qs = new Float32Array(r.cells.length);
      r.cells.forEach((c, ci) => {
        const x = c.c + 1.5, y = h - r.d - c.a - 1.5, th = thresholdOf(c) * WAVE.jitter;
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
      dotParts(rw, h, (c, r, ci, j) => {
        const k = own[i][j].ks[ci];
        if (k !== i - 1) return 0;
        return k >= 0 && crest(own[i][j].qs[ci]) > thresholdOf(c) * 0.9 ? Math.min(3, c.end + 2) : dotSize(c, r.role === "over", on ? 1 : 0);
      }),
    );
    const lights = rings.flatMap((g, i) =>
      [1, 2, 3, 4].flatMap((n) =>
        dotParts(g.raw, h, (c, _, ci, j) => (own[i + 1][j].ks[ci] === i && Math.ceil(crest(own[i + 1][j].qs[ci]) * 4) === n ? Math.min(3, c.end + 2) : 0)).map((p) => ({ ...p, n })),
      ),
    );
    const lightOf = (role: Raw["role"]) => (role === "lit" ? "var(--cch-ramp-tip)" : role === "over" ? "var(--cch-over-tip)" : "var(--cch-band-lit)");
    let capAt = rings.length - 1;
    while (capAt >= 0 && fronts[capAt] <= Math.hypot(w / 2 - rings[capAt].o[0], 1 - rings[capAt].o[1])) capAt--;
    return (
      <svg ref={svg} className={`cch-fx cch-fx-${look} cch-wave`} width={w} height={h} aria-hidden="true">
        {dots.map((p, i) => <Cells key={i} look={look} role={p.role} cells={p.cells} size={p.size} at={p.at} paint={PAINT} />)}
        {lights.map((p, i) => (
          <Cells key={i} look={look} role="rest" cells={p.cells} size={p.size} at={p.at}
            paint={{ ...PAINT, rest: `color-mix(in srgb,${lightOf(p.role)} ${Math.round((p.n / 4) * (p.role === "rest" ? WAVE.rest : WAVE.lit) * 100)}%,transparent)` }} />
        ))}
        {h >= 2 && <rect x={0} y={0} width={w} height={2} style={{ fill: on ? "var(--cch-cap-hot)" : capOf(capAt < 0 ? waves.base : rings[capAt].to) }} />}
      </svg>
    );
  }
  const role = lit ? "lit" : "rest";
  // the part past the limit ends 2px above the limit line, like the solid fill
  const top = cut == null ? 0 : Math.max(0, cut);
  const cells = () => [
    visualCells({ look, role, across: w, reach: h - top, seed, under: true }),
    cut == null ? null : visualCells({ look, role: "over", across: w, reach: cut - 2, seed, under: true }),
  ] as const;
  const partsOf = ([m, o]: ReturnType<typeof cells>) => {
    const ps: FxPart[] = [{ role, ...m, at: (c) => [c.c, h - c.a - m.size] }];
    if (o) ps.push({ role: "over", ...o, at: (c) => [c.c, cut! - 2 - c.a - o.size] });
    return ps;
  };
  const dither = !glow;
  const cap = cut != null ? "var(--cch-over)" : glow && lit ? "var(--cch-glow-high)" : lit ? "var(--cch-highlight)" : "var(--cch-column)";
  const hot = cut != null ? "var(--cch-over-run-hot)" : glow ? "var(--cch-glow-run-hot)" : "var(--cch-run-hot)";
  const parts = dither ? columnDots(lit, h, lim, w) : partsOf(cells());
  // in glow a named column twinkles once it is drawn: a pale copy with its bloom over a share of its lit cells, picked by noise
  const main = parts[0];
  const lane = (c: Cell) => Math.floor(c.c / main.step);
  const picked = glow && twinkle ? main.cells.filter((c) => c.lit && noise(lane(c) + 41, c.a / main.step + 53, seed) < TWINKLE.share) : [];
  // pointed at, dither's dots close up a step and its cap goes bright
  const whole = on && dither ? columnDots(lit, h, lim, w, 1) : null;
  return (
    <>
    <svg ref={svg} className={`cch-fx cch-fx-${look}`} width={w} height={h} aria-hidden="true">
      <FxMark id={id} pre="cch" look={look} lit={lit} len={h} front={`translate(0 ${h}) rotate(-90)`} delay={delay} parts={parts} paint={PAINT}
        cap={h >= 2 && (
          <>
            {whole?.map((p, i) => <Cells key={i} look={look} role={p.role} cells={p.cells} size={p.size} at={p.at} paint={PAINT} />)}
            <rect x={0} y={0} width={w} height={2} style={{ fill: whole ? "var(--cch-cap-hot)" : cap }} />
          </>
        )}
        hot={h >= 2 && <rect x={0} y={0} width={w} height={2} style={{ fill: hot }} />}
        flash={cut != null && <rect x={-4} y={cut - 2} width={w + 8} height={2} style={{ fill: "var(--cch-over)" }} />} />
    </svg>
    {/* each group is an SVG of its own, which the browser fades as one finished picture; they twinkle for a few beats and rest */}
    {picked.length > 0 && Array.from({ length: TWINKLE.phases }, (_, i) => {
      const steps = new Map<number, Cell[]>();
      for (const c of picked) {
        if (Math.floor(noise(lane(c) + 5, c.a / main.step + 11, seed) * TWINKLE.phases) !== i) continue;
        const k = Math.round(c.k * 10) / 10;
        steps.set(k, [...(steps.get(k) ?? []), c]);
      }
      const paths = [...steps].map(([k, cs]) => <path key={k} d={cellPath(cs, main.size, main.at, true)} style={{ fillOpacity: `calc(${PAINT.base} + ${+(0.8 * k).toFixed(2)})` }} />);
      return (
        <svg key={i} className="cch-fx cch-twinkle" width={w} height={h} style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }} aria-hidden="true">
          <g filter={`url(#${id}b)`} style={{ opacity: PAINT.bloom }}>{paths}</g>
          {paths}
        </svg>
      );
    })}
    {on && lit && point.lit && !point.quiet && (
      <svg className="cch-fx cch-band" width={w} height={h} style={{ "--cch-band-thick": `${w}px` } as CSSProperties} aria-hidden="true">
        <LitCells look={look} parts={whole ?? parts} colour={glow ? "var(--cch-band-glow)" : "var(--cch-band-dither)"} over="var(--cch-band-over)" id={`${id}k`} bloom="var(--cch-bloom)" />
      </svg>
    )}
    </>
  );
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

const NONE: Period[] = [];
// the limit's arrow and the gap after it (12 + 4), and the pill's padding past its words (8)
const LIMIT_ROOM = 24;
const BLANK: Period[] = Array.from({ length: 6 }, () => ({ label: "", value: 0 }));

export function ColumnChart({ data = NONE, highlight, limit, onLimitChange, onHighlightChange, format, labels, height = 240, className, replayKey = 0, visual = "solid", status = "ready" }: ColumnChartProps) {
  const t = labels ? { ...COLUMN_CHART_LABELS, ...labels } : COLUMN_CHART_LABELS;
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
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const fx = visual === "solid" ? null : visual;
  const hub = useRef<WaveHub>({ press: null, from: null });
  useEffect(() => {
    const at = (e: globalThis.PointerEvent) => { hub.current.press = { x: e.clientX, y: e.clientY, t: performance.now() }; };
    document.addEventListener("pointerdown", at, true);
    return () => document.removeEventListener("pointerdown", at, true);
  }, []);
  const [font, setFont] = useState(FONT);
  const [w, setW] = useState(0);
  const [tipW, setTipW] = useState(160);
  const [offset, setOffset] = useState(12);
  const [phase, setPhase] = useState<"wait" | "play" | "done">("wait");
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setFont(fontOf(el));
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    // the entrance plays once the chart is in view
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

  // Once the entrance has played, new columns appear without it.
  useEffect(() => {
    if (ph !== "play") return;
    // every look ends on the flash at the last column's value
    const id = setTimeout(() => setPhase("done"), 1400);
    return () => clearTimeout(id);
  }, [ph, run, fx]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const shown = loading && !data.length ? BLANK : data;
  const n = shown.length;
  const lv = limit != null && Number.isFinite(limit) ? limit : undefined;
  const marked = asList(highlight);
  // gray only means "not the one asked about": with none asked about, every column takes the accent
  const none = !data.some((d) => marked.includes(d.label));
  const ask = `${lv !== undefined} ${none ? "" : marked.join("\n")}`;
  const cur = !loading && active != null && active < n ? active : null;
  const movable = lv !== undefined && !!onLimitChange && !loading;
  // while the limit is dragged the scale holds still, so its name stays under the pointer
  const [held, setHeld] = useState<ReturnType<typeof valueAxis> | null>(null);
  const lay = w > 0 ? layout({ data: shown, marked, limit: lv, width: w, height, measure: measureIn(font), format: fmt, limitWord: t.limit, active: cur, hold: held ?? undefined, grip: movable ? LIMIT_ROOM : 0 }) : null;
  const max = lay?.axis.hi ?? 1;
  const step = limitStep(max);
  const moveTo = (v: number) => onLimitChange?.(snapLimit(v, step, max));
  // the name and the line drag the limit, up and down the plot
  const grab = movable && lay
    ? {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setHeld(lay.axis);
          setActive(null);
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          if (held == null) return;
          e.stopPropagation();
          const top = wrap.current!.getBoundingClientRect().top;
          moveTo(((lay.B - (e.clientY - top)) / (lay.B - lay.T)) * max);
        },
        onPointerUp: (e: PointerEvent<HTMLElement>) => {
          e.stopPropagation();
          setHeld(null);
        },
        onPointerCancel: () => setHeld(null),
      }
    : {};
  const limitKey = (e: KeyboardEvent<HTMLSpanElement>) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (by != null) moveTo(lv! + by * step);
    else if (e.key === "Home") moveTo(0);
    else if (e.key === "End") moveTo(max);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const curP = cur != null ? data[cur] : null;
  const curNote = curP && isNum(curP.value) ? limitNote(curP.value, lv, fmt, t) : "";
  const curVal = curP ? (isNum(curP.value) ? fmt(curP.value) : t.noValue) : "";
  const [pointAt, setPointAt] = useState<{ i: number | null; lit: boolean }>({ i: null, lit: false });
  if (pointAt.i !== cur) setPointAt({ i: cur, lit: !!curP && (none || marked.includes(curP.label)) });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (loading || !n) return;
    const first = data.findIndex((d) => marked.includes(d.label));
    const start = first < 0 ? n - 1 : first;
    // ← and → follow the reading direction: on a right-to-left page ← is the next period
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const back = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    let next: number | null | undefined;
    if (fwd) next = cur == null ? start : Math.min(n - 1, cur + 1);
    else if (back) next = cur == null ? start : Math.max(0, cur - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") next = null;
    else if ((e.key === "Enter" || e.key === " ") && onHighlightChange && cur != null) {
      e.preventDefault();
      const col = wrap.current?.querySelector(`.cch-col[data-i="${cur}"]`)?.getBoundingClientRect();
      if (col) hub.current.press = { x: col.left + col.width / 2, y: col.top, t: e.timeStamp };
      onHighlightChange(data[cur].label);
      return;
    }
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  const onPoint = (e: PointerEvent<HTMLDivElement>) => {
    if (loading || !lay || !n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const x = rtl ? r.right - e.clientX : e.clientX - r.left;
    setByKey(false);
    setActive(clamp(Math.floor((x - lay.L) / lay.slot), 0, n - 1));
  };

  const cls = ["cch", fx === "glow" ? "cch-glow" : "", fx ? "cch-fx-on" : "", ph === "wait" ? "cch-wait" : ph === "play" ? "cch-play" : "", loading ? "cch-loading" : "", fx === "glow" && away ? "cch-away" : "", className ?? ""].filter(Boolean).join(" ");
  const tipX = lay && cur != null ? lay.L + lay.slot * (cur + 0.5) : 0;
  // beside the column, on the side with more room; where neither side has room it slides inward, never out of the chart
  const room = lay ? lay.slot / 2 + offset : 0;
  const flip = w - tipX - room < tipW && tipX - room > w - tipX - room;
  // the tooltip's real width and offset, so it flips before it would leave the chart
  useLayoutEffect(() => {
    const b = tipBox.current;
    if (!b) return;
    setTipW(b.offsetWidth);
    setOffset(pxOf(b, "--garage-tip-offset", 12));
  }, [cur, w]);

  return (
    <div
      ref={wrap}
      className={cls}
      style={{ height }}
      role="group"
      aria-label={loading ? t.loading : t.summary(data, { limit: lv, highlight, format: fmt })}
      aria-busy={loading || undefined}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="cch-column-chart" precedence="default">{COLUMN_CHART_CSS}</style>
      {lay && (
        <div
          key={run}
          className={`cch-plot${none ? " cch-all" : ""}${cur != null ? " cch-some" : ""}${onHighlightChange ? " cch-pick" : ""}`}
          aria-hidden="true"
          onPointerMove={onPoint}
          onPointerDown={onPoint}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
          onClick={onHighlightChange && ((e) => {
            if (loading || !lay || !n || (e.target as Element).closest(".cch-limit")) return;
            const r = e.currentTarget.getBoundingClientRect();
            const x = getComputedStyle(e.currentTarget).direction === "rtl" ? r.right - e.clientX : e.clientX - r.left;
            onHighlightChange(data[clamp(Math.floor((x - lay.L) / lay.slot), 0, n - 1)].label);
          })}
        >
          {lay.yTicks.map((k) => (
            <div key={k.v}>
              {k.v !== 0 && <i className="cch-grid" style={{ top: k.y, insetInlineStart: lay.L }} />}
              <span className="cch-y" style={{ top: k.y, width: lay.L - 8 }}>{k.text}</span>
            </div>
          ))}
          <i className="cch-base" style={{ top: lay.B, insetInlineStart: lay.L }} />
          {loading && shown.map((_, i) => (
            <LoadTrack key={i} pre="cch" look={visual} axis="y" i={i} thick={Math.round(lay.cw)}
              style={{ insetInlineStart: lay.L + lay.slot * (i + 0.5) - lay.cw / 2, width: lay.cw, top: lay.T, bottom: "auto", height: lay.B - lay.T }} />
          ))}
          {lay.cols.map((c) => (
            <div
              key={c.i}
              data-i={c.i}
              className={`cch-col${c.hl ? " cch-hl" : ""}${c.i === cur ? " cch-on" : ""}`}
              style={{ insetInlineStart: c.x - c.w / 2, width: c.w, top: c.top, height: lay.B - c.top, "--d": `${Math.round((c.i / Math.max(1, n)) * 300)}ms`,
                ...(c.cut != null ? { "--cch-cross": (lay.B - c.cut) / (lay.B - c.top) } : {}) } as CSSProperties}
            >
              {!fx && <i className="cch-ghost" />}
              {/* solid grows by --cch-grow, so its ramp lies over the height so far and the pale tip leads */}
              <i className={`cch-in${c.cut != null ? " cch-cut" : ""}`} style={{ height: `min(${lay.B - (c.cut ?? c.top)}px, ${lay.B - c.top}px * var(--cch-grow))` }}>
                {!fx && <b className="cch-solid" />}{!fx && c.cut != null && <b className="cch-solid cch-lead" />}
              </i>
              {c.cut != null && (
                <i className="cch-over" style={{ bottom: lay.B - c.cut + 2, height: `max(0px, ${lay.B - c.top}px * var(--cch-grow) - ${lay.B - c.cut + 2}px)` }}>{!fx && <b className="cch-solid" />}</i>
              )}
              {/* the band of light: once on the asked-about column each time it is pointed at */}
              {!fx && c.i === cur && pointAt.lit && (none || c.hl) && <i className="cch-band" style={{ "--cch-band-thick": `${c.w}px` } as CSSProperties} />}
              {fx && (
                <ColumnCells look={fx} lit={none || c.hl} w={Math.round(c.w)} h={Math.round(lay.B - c.top)} cut={c.cut == null ? null : Math.round(c.cut - c.top)} seed={c.i} id={`${uid}c${c.i}`}
                  delay={`${Math.round((c.i / Math.max(1, n)) * 300)}ms`} on={c.i === cur} hub={hub} calm={ph === "done" && held == null} ask={ask} twinkle={ph === "done" && c.hl} />
              )}
            </div>
          ))}
          {lay.limitY != null && (
            <>
              <i {...grab} className={`cch-limit cch-late${movable ? " cch-grab" : ""}`} style={{ top: lay.limitY, insetInlineStart: lay.L }} />
              {!movable && <span className="cch-y cch-limit-name cch-late" style={{ top: lay.limitY, width: lay.L - 8 }}>{lay.limitText}</span>}
            </>
          )}
          {lay.values.map((v) => (
            <span key={v.i} className={`cch-val cch-late${v.strong ? " cch-strong" : ""}`} style={{ top: v.y - 16, insetInlineStart: v.x - v.w / 2, width: v.w }}>
              {v.text}
            </span>
          ))}
          {lay.xLabels.map((l) => (
            <span key={l.i} className={`cch-x${l.strong ? " cch-strong" : ""}${l.pill ? " cch-pill" : ""}`} style={{ top: lay.B + (l.pill ? 4 : 6), insetInlineStart: l.x - l.w / 2, width: l.w }}>
              {l.text}
            </span>
          ))}
          {curP && (
            <div ref={tipBox} className={`cch-tip${flip ? " cch-flip" : ""}`} style={{ top: lay.T, insetInlineStart: flip ? Math.max(tipX - lay.slot / 2, tipW + offset) : Math.min(tipX + lay.slot / 2, w - tipW - offset) }}>
              <span className="cch-tip-row">
                <i style={{ background: none || marked.includes(curP.label) ? "var(--cch-highlight)" : "var(--cch-column)" }} />
                {curP.label}
                <em>{curVal}</em>
              </span>
              {curNote && <small className={lv != null && curP.value > lv ? "cch-tip-over" : undefined}>{curNote}</small>}
              {curP.note && <small>{curP.note}</small>}
            </div>
          )}
        </div>
      )}
      {lay && movable && lay.limitY != null && (
        // a slider of its own, outside the drawing screen readers skip
        <span
          key={`limit-${run}`}
          className={`cch-y cch-limit-name cch-move cch-late${held ? " cch-pill" : ""}`}
          style={{ top: lay.limitY, insetInlineEnd: w - (lay.L - 8) }}
          role="slider"
          tabIndex={0}
          aria-label={t.moveLimit}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={lv}
          aria-valuetext={fmt(lv!)}
          onKeyDown={limitKey}
          onFocus={() => setActive(null)}
          {...grab}
        >
          {/* a two-way arrow says the limit can be dragged */}
          <svg className="cch-grip" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M6 1v10M3.5 3.5 6 1l2.5 2.5M3.5 8.5 6 11l2.5-2.5" />
          </svg>
          {lay.limitText}
        </span>
      )}
      <span className="cch-sr" aria-live="polite">
        {byKey && curP ? [`${curP.label}, ${curVal}`, curNote, curP.note].filter(Boolean).join(". ") + "." : ""}
      </span>
    </div>
  );
}

// One gray for every column, one accent for the period the question was about
// (or for every column when none is asked about), red only for the part past
// the limit: the bar chart's palette, checked for colour-blind separation in
// both modes. Defaults sit in :where() so any class on the chart (className)
// can set the variables; cch-dark, or a shadcn-style .dark ancestor, switches
// the preset. --cch-surface is the backing of numbers on the chart: set it to your background.
export const COLUMN_CHART_CSS = `
:where(.cch,.cch-theme){
  --cch-column:var(--garage-gray,#8b929c);--cch-highlight:var(--garage-accent,#2563eb);--cch-over:var(--garage-over,#dc2626);--cch-limit:var(--garage-text,#374151);
  --cch-grid:var(--garage-grid,#eceef1);--cch-axis:var(--garage-axis,#c4c8cf);--cch-surface:var(--garage-surface,#ffffff);
  --cch-text:var(--garage-text,#374151);--cch-text-muted:var(--garage-text-muted,#6b7280);--cch-text-strong:var(--garage-text-strong,#111827);--cch-tip-bg:var(--garage-tip-bg,#ffffff);--cch-tip-text:var(--garage-tip-text,#111827);--cch-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
  --cch-glow-low:var(--garage-glow-low,#4a45d8);--cch-glow-mid:var(--garage-glow-mid,#5b5ef0);--cch-glow-high:var(--garage-glow-high,#0e9fbf);--cch-glow-spark:var(--garage-glow-spark,#e11d74);--cch-glow-violet:var(--garage-glow-violet,#7c3aed);--cch-glow-hot:var(--garage-glow-hot,#1e1b4b);--cch-glow-flare:var(--garage-glow-flare,#7f1d1d);--cch-glow-base:.5;--cch-glow-floor:.7;--cch-glow-violet-floor:.7;--cch-glow-track:.2;--cch-bloom:.5;--cch-twinkle:var(--cch-glow-high);
  --cch-ramp-deep:var(--garage-ramp-deep,#4347c9);--cch-ramp-low:var(--garage-ramp-low,#3f52e0);--cch-ramp-high:var(--garage-ramp-high,#0369a1);--cch-ramp-tip:var(--garage-ramp-tip,#67e8f9);
  --cch-over-deep:var(--garage-over-deep,#b32020);--cch-over-warm:var(--garage-over-warm,#f05a28);--cch-over-high:var(--garage-over-high,#fb923c);--cch-over-tip:var(--garage-over-tip,#fdba74);--cch-deep-bands:1;--cch-band-lit:#ffffff;--cch-band-dither:#172554;--cch-band-glow:#0e9fbf;--cch-band-over:#7f1d1d;--cch-cap-hot:#172554;--cch-lift:.84;--cch-lift-glow:.74;--cch-lift-lit:1.12;--cch-lift-sat:1.1;--cch-sheen-deep:#3730a3;--cch-sheen-high:#22d3ee;--cch-sheen-tip:#cffafe;--cch-over-sheen-deep:#991b1b;--cch-over-sheen-high:#fb923c;--cch-over-sheen-tip:#fde3b0;
}
.cch{--cch-x:1;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--cch-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.cch:dir(rtl){--cch-x:-1}
.cch{${solidCss("cch", "y", "highlight", "over")};--cch-run:color-mix(in oklab,var(--cch-highlight),var(--cch-text-strong) 40%);--cch-run-hot:var(--cch-text-strong);--cch-glow-run:var(--cch-glow-high);--cch-glow-run-hot:color-mix(in oklab,var(--cch-glow-high),var(--cch-text-strong) 60%);--cch-over-run:color-mix(in oklab,var(--cch-over),var(--cch-text-strong) 40%);--cch-over-run-hot:color-mix(in oklab,var(--cch-over),var(--cch-text-strong) 75%)}
.cch:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--cch-highlight);border-radius:var(--garage-radius,8px)}
.cch-plot{position:absolute;inset:0;touch-action:pan-y}
.cch-pick{cursor:pointer}
.cch-plot i:not(.cch-tip *),.cch-plot span:not(.cch-tip *){position:absolute;display:block}
.cch-grid,.cch-base,.cch-limit{inset-inline-end:0;height:0;border-top:var(--garage-stroke-hair,1px) solid var(--cch-grid)}
.cch-base{border-top-color:var(--cch-axis)}
.cch-limit{border-top:var(--garage-stroke-hair,1px) dashed var(--cch-limit)}
.cch-y{inset-inline-start:0;transform:translateY(-50%);text-align:end;white-space:nowrap;color:var(--cch-text-muted);font-variant-numeric:tabular-nums}
.cch .cch-limit-name{color:var(--cch-text-strong);font-weight:var(--garage-weight-strong,600);font-variant-numeric:normal}
.cch{--cch-grab:12px;--cch-grab-back:-6px;--cch-pill-pad:8px;--cch-pill-block:4px}
.cch-move{position:absolute;inset-inline-start:auto;display:inline-flex;align-items:center;gap:var(--garage-tip-gap,4px);cursor:ns-resize;touch-action:none;user-select:none;border-radius:12px;outline:none;transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.cch-limit-name.cch-pill,.cch-move:focus-visible{padding:var(--cch-pill-block) var(--cch-pill-pad);margin-inline-end:calc(0px - var(--cch-pill-pad));background:var(--cch-text-strong);color:var(--cch-surface)}
.cch-move:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--cch-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--cch-highlight)}
.cch-grip{width:12px;height:12px;flex:none;fill:none;stroke:currentColor;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.cch-grab{cursor:ns-resize;touch-action:none}
.cch-grab::before{content:"";position:absolute;inset-inline:0;height:var(--cch-grab);margin-top:var(--cch-grab-back)}
.cch-x,.cch-val{text-align:center;white-space:nowrap;color:var(--cch-text-muted)}
.cch-val{color:var(--cch-text);background:var(--cch-surface);border-radius:var(--garage-radius-mark,4px)}
.cch-plot .cch-strong{font-weight:var(--garage-weight-strong,600);color:var(--cch-text-strong)}
.cch-plot .cch-pill{line-height:20px;border-radius:10px;background:var(--cch-text-strong);color:var(--cch-surface)}
.cch-col{position:absolute;transform-origin:bottom;transition:opacity var(--garage-duration-state,.15s) ease,top var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),height var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),inset-inline-start var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.cch-some:not(:has(.cch-wave)) .cch-col:not(.cch-on){opacity:var(--garage-dim,.35)}
.cch-col i{inset-inline:0;transition:height var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.cch-in{bottom:0;background:var(--cch-column);border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0}
.cch-hl .cch-in,.cch-all .cch-in{background:var(--cch-highlight)}
.cch-in.cch-cut{border-radius:0}
.cch-over{background:var(--cch-over);border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0}
.cch-plot .cch-fx{position:absolute;top:0;inset-inline-start:0;overflow:visible;pointer-events:none}
.cch-plot .cch-fx-dither{will-change:transform}
.cch-in,.cch-over{overflow:hidden;container-type:size}
.cch-plot .cch-solid{position:absolute;inset:0;isolation:isolate;background:var(--cch-column)}
.cch-solid::after{content:"";position:absolute;inset:0;background:var(--cch-grain-quiet);mix-blend-mode:overlay}
.cch-hl .cch-solid,.cch-all .cch-solid{background:var(--cch-solid-lit)}
.cch-hl .cch-cut .cch-solid,.cch-all .cch-cut .cch-solid{background:var(--cch-solid-cut)}
.cch-over .cch-solid{background:var(--cch-solid-over)}
.cch-hl .cch-solid::after,.cch-all .cch-solid::after,.cch-over .cch-solid::after{background:var(--cch-grain)}
@media (forced-colors:none){.cch-fx-on .cch-in,.cch-fx-on .cch-over{background:none}}
@property --cch-grow{syntax:"<number>";inherits:true;initial-value:1}
.cch-lead{bottom:auto;height:calc(100% * max(0, sign(var(--cch-cross) - var(--cch-grow))))}
.cch-hl .cch-cut .cch-lead,.cch-all .cch-cut .cch-lead{background:var(--cch-solid-lit)}
.cch-plot i.cch-ghost{top:0;bottom:0;display:none;border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0;background:color-mix(in srgb,var(--cch-column) 14%,transparent)}
.cch-hl i.cch-ghost,.cch-all i.cch-ghost{background:color-mix(in srgb,var(--cch-highlight) 14%,transparent)}
.cch-wait:not(.cch-fx-on) .cch-col{--cch-grow:0}
.cch-loading .cch-col,.cch-loading .cch-val{visibility:hidden}
${loadCss("cch", "y", "column")}
.cch-wait .cch-late{opacity:0}
.cch-play:not(.cch-fx-on) i.cch-ghost{display:block}
.cch-play:not(.cch-fx-on) .cch-col{animation:cch-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--d)}
.cch-play:not(.cch-fx-on) .cch-col i{transition:none}
.cch-in:not(.cch-cut)::after,.cch-over::after{content:"";position:absolute;top:0;inset-inline:0;height:10px}
.cch-play:not(.cch-fx-on) :is(.cch-hl,.cch-all) .cch-in:not(.cch-cut)::after,.cch-play:not(.cch-fx-on) .cch-over::after{--f:var(--cch-ramp-tip);animation:cch-flash var(--garage-duration-fade,.35s) ease;animation-delay:calc(var(--d) + var(--garage-duration-grow,.7s))}
.cch-play:not(.cch-fx-on) .cch-over::after{--f:var(--cch-over-tip)}
${bandCss("cch", "y", 34, "grow")}
.cch-plot i.cch-band{top:0;bottom:0;border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0;background:color-mix(in srgb,var(--cch-band-lit) 62%,transparent)}
.cch-solid,.cch-fx{transition:filter var(--garage-duration-state,.15s) ease}
.cch-plot:not(.cch-all) .cch-on:not(.cch-hl) .cch-solid{filter:brightness(var(--cch-lift))}
.cch-plot:not(.cch-all) .cch-on:not(.cch-hl) .cch-fx-glow{filter:brightness(var(--cch-lift-glow))}
.cch-all .cch-on .cch-fx-glow,.cch-on.cch-hl .cch-fx-glow{--cch-bloom:1;filter:brightness(var(--cch-lift-lit)) saturate(var(--cch-lift-sat))}
@keyframes cch-flash{from{background-color:color-mix(in srgb,var(--f) 85%,transparent)}}
.cch-play .cch-late{animation:cch-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes cch-grow{from{--cch-grow:0}to{--cch-grow:1}}
@keyframes cch-fade{from{opacity:0}}
.cch-mv{transform:translateX(var(--to))}
.cch-tail{opacity:0}
.cch-wait .cch-mv{transform:none}
.cch-wait .cch-tail{opacity:1}
.cch-play .cch-mv{animation:cch-mv var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both;animation-delay:var(--d)}
.cch-play .cch-tail{animation:cch-mv var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both,cch-tail var(--garage-duration-fade,.35s) ease both;animation-delay:var(--d),calc(var(--d) + var(--garage-duration-grow,.7s))}
@keyframes cch-mv{from{transform:none}}
@keyframes cch-tail{from{opacity:1}to{opacity:0}}
.cch .cch-twinkle{opacity:0;fill:var(--cch-twinkle);animation:cch-twinkle var(--garage-duration-pulse,1.1s) ease}
.cch-away .cch-twinkle{animation:none}
@keyframes cch-twinkle{50%{opacity:1}}
@media (prefers-reduced-motion:reduce){
  .cch .cch-twinkle,.cch-band,.cch-load-band::after,.cch-load-run{display:none}
  .cch-wait:not(.cch-fx-on) .cch-col{--cch-grow:1}
  .cch-wait .cch-late{opacity:1}
  .cch-play .cch-col,.cch-play .cch-late,.cch-play .cch-in::after,.cch-play .cch-over::after{animation:none}
  .cch-play:not(.cch-fx-on) i.cch-ghost{display:none}
  .cch-col,.cch-col i{transition:none}
  .cch-wait .cch-mv,.cch-play .cch-mv{transform:translateX(var(--to));animation:none}
  .cch-wait .cch-tail,.cch-play .cch-tail{opacity:0;animation:none}
}
.cch-tip{position:absolute;z-index:2;pointer-events:none;transform:translateX(calc(var(--cch-x) * var(--garage-tip-offset,12px)));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--cch-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--cch-tip-bg);color:var(--cch-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.cch-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.cch-tip-title{opacity:var(--garage-tip-note,.6)}
.cch-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.cch-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.cch-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.cch-tip.cch-flip{transform:translateX(calc(var(--cch-x) * (-100% - var(--garage-tip-offset,12px))))}
.cch-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.cch-tip small.cch-tip-over{opacity:1}
.cch-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.cch-dark .cch,.cch.cch-dark,.cch-dark .cch-theme,.cch-theme.cch-dark,.dark .cch,.dark .cch-theme,.cch.cch-glow){
  --cch-column:var(--garage-gray-dark,#6b7280);--cch-highlight:var(--garage-accent-dark,#4f8ff7);--cch-over:var(--garage-over-dark,#ef4444);--cch-limit:var(--garage-text-dark,#d1d5db);
  --cch-grid:var(--garage-grid-dark,#26282c);--cch-axis:var(--garage-axis-dark,#4b5058);--cch-surface:var(--garage-surface-dark,#1a1b1e);
  --cch-text:var(--garage-text-dark,#d1d5db);--cch-text-muted:var(--garage-text-muted-dark,#9ca3af);--cch-text-strong:var(--garage-text-strong-dark,#f9fafb);--cch-tip-bg:var(--garage-tip-bg-dark,#232428);--cch-tip-text:var(--garage-tip-text-dark,#f3f4f6);--cch-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
  --cch-glow-low:var(--garage-glow-low-dark,#3536a8);--cch-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--cch-glow-high:var(--garage-glow-high-dark,#67d4f0);--cch-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--cch-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--cch-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--cch-glow-flare:var(--garage-glow-flare-dark,#ffd0d0);--cch-glow-base:.28;--cch-glow-floor:.5;--cch-glow-violet-floor:.62;--cch-glow-track:.26;--cch-bloom:.85;--cch-twinkle:color-mix(in oklab,var(--cch-glow-high),#fff 85%);
  --cch-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--cch-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--cch-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--cch-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);
  --cch-over-deep:var(--garage-over-deep-dark,#a31919);--cch-over-warm:var(--garage-over-warm-dark,#f8572f);--cch-over-high:var(--garage-over-high-dark,#ffab5c);--cch-over-tip:var(--garage-over-tip-dark,#ffcf8a);--cch-deep-bands:1.3;--cch-band-lit:#e6fbff;--cch-band-dither:#e6fbff;--cch-band-glow:#d6f7ff;--cch-band-over:#ffe3b0;--cch-cap-hot:#ffffff;--cch-lift:1.28;--cch-lift-glow:1.5;--cch-lift-lit:1.12;--cch-lift-sat:1.1;--cch-sheen-deep:#2b318f;--cch-sheen-high:#7fe0fa;--cch-sheen-tip:#e6fbff;--cch-over-sheen-deep:#7a1414;--cch-over-sheen-high:#ff9a3c;--cch-over-sheen-tip:#ffe3b0;
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.cch.cch-glow:not(.dark *,.cch-dark *,.cch-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--cch-surface)}
@media (forced-colors:active){
.cch{--garage-dim:1!important;--garage-tip-note:1!important}
.cch,.cch-theme{--cch-column:CanvasText!important;--cch-highlight:Highlight!important;--cch-over:LinkText!important;--cch-limit:CanvasText!important;--cch-grid:GrayText!important;--cch-axis:CanvasText!important;--cch-surface:Canvas!important;--cch-text:CanvasText!important;--cch-text-muted:CanvasText!important;--cch-text-strong:CanvasText!important;--cch-tip-bg:Canvas!important;--cch-tip-text:CanvasText!important;--cch-tip-border:CanvasText!important;--cch-glow-low:Highlight!important;--cch-glow-mid:Highlight!important;--cch-glow-high:Highlight!important;--cch-glow-spark:Highlight!important;--cch-glow-violet:Highlight!important;--cch-glow-hot:Highlight!important;--cch-twinkle:Highlight!important;--cch-glow-flare:LinkText!important;--cch-ramp-deep:Highlight!important;--cch-ramp-low:Highlight!important;--cch-ramp-high:Highlight!important;--cch-ramp-tip:Highlight!important;--cch-sheen-deep:Highlight!important;--cch-sheen-high:Highlight!important;--cch-sheen-tip:Highlight!important;--cch-over-sheen-deep:LinkText!important;--cch-over-sheen-high:LinkText!important;--cch-over-sheen-tip:LinkText!important;--cch-over-deep:LinkText!important;--cch-over-warm:LinkText!important;--cch-over-high:LinkText!important;--cch-over-tip:LinkText!important;--cch-band-lit:Highlight!important;--cch-band-dither:Highlight!important;--cch-band-glow:Highlight!important;--cch-band-over:LinkText!important;--cch-cap-hot:CanvasText!important}
.cch{forced-color-adjust:none}
.cch-plot .cch-fx,.cch-plot .cch-solid,.cch-band{display:none}
.cch-plot .cch-pill,.cch-limit-name.cch-pill,.cch-move:focus-visible{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
