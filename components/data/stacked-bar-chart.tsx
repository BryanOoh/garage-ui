"use client";
// Stacked bar chart · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/stacked-bar-chart

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

// Visual options: the cell generator is the same code as in the bar, column and line chart.

/** How the parts are filled, each in its own colour: solid (the default, smooth with film grain), dither (2px squares, denser toward the total) or glow (4px cells, brighter toward the total, the coloured parts blooming). */
export type Visual = "solid" | "dither" | "glow";
/**
 * One cell of a dither or glow fill: `a` px along the mark from its base, `c` px across it,
 * `k` how near the value it is (the floor at the base, 1 at the value), `g` where it sits on
 * the colour ramp (0 at the base, 1 at the value), `lv` the step of the dithered front it
 * arrives on (0 to 3), `edge` px to the mark's nearest edge and `end` px to its value end.
 * In glow, `lit` cells take the colour ramp, with `n` (0 to 1) for their brightness and
 * `spark` 0, 1 (pink), 2 (hot) or 3 (violet); the rest of a lit mark is a dim track. A gray glow mark has no lit cells.
 */
export type Cell = { a: number; c: number; k: number; n: number; spark: number; lit: boolean; g: number; lv: number; edge: number; end: number };

/** The grids (dither with its own floor, higher, so a mark on a light page is not mostly page), the density curve, its floor at the base, and the most cells one mark draws before its grid spreads out. */
const LOOK = { dither: { size: 2, step: 3, floor: 0.65 }, glow: { size: 4, step: 5 }, curve: 1.6, floor: 0.3, budget: 24000 };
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
    if (!glow) return undefined;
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

/** Solid's grain: film grain as one tile of SVG noise, shared by every mark instead of a filter on each. `mid` over the coloured parts, `quiet` over Other. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
export const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

/** px of background between two parts, as in the solid bar. */
const GAP = 2;
/** A seed from a bar's name, so a bar keeps its cells when it changes rank. */
const seedOf = (label: string) => [...label].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7) >>> 0;

/** The cells' colours, as the chart's variables. The first part is lit as the bar chart's asked-about bar, its sparks kept in blues so none reads as the plum part; the run and the past-a-limit colours are not used here. */
const PAINT: CellPaint = {
  lit: "var(--sbc-part-1)", rest: "var(--sbc-part-2)", over: "var(--sbc-part-1)", low: "var(--sbc-glow-low)", mid: "var(--sbc-glow-mid)",
  high: "var(--sbc-glow-high)", spark: "var(--sbc-glow-high)", hot: "var(--sbc-glow-hot)", violet: "var(--sbc-glow-mid)", flare: "var(--sbc-glow-high)",
  base: "var(--sbc-glow-base)", floor: "var(--sbc-glow-floor)", violetFloor: "var(--sbc-glow-violet-floor)", track: "var(--sbc-glow-track)", bloom: "var(--sbc-bloom)",
  rampDeep: "var(--sbc-ramp-deep)", rampLow: "var(--sbc-ramp-low)", rampHigh: "var(--sbc-ramp-high)", rampTip: "var(--sbc-ramp-tip)", warm: "var(--sbc-ramp-high)", overDeep: "var(--sbc-ramp-high)", overHigh: "var(--sbc-ramp-high)",
  run: "var(--sbc-part-1)", runHot: "var(--sbc-part-1)", glowRun: "var(--sbc-glow-high)", glowHot: "var(--sbc-glow-high)", overRun: "var(--sbc-part-1)", overHot: "var(--sbc-part-1)",
};
/** The second and third part run their own ramp the same way: deep, their colour, high; their sparks are their own high and low. */
const paintOf = (j: number): CellPaint => {
  if (j === 0) return PAINT;
  const v = (step: string) => `var(--sbc-part-${j + 1}${step})`;
  return {
    ...PAINT, lit: v(""), rest: v(""), over: v(""), low: v("-deep"), mid: v(""), high: v("-high"), spark: v("-high"), hot: v("-high"), violet: v("-low"), flare: v("-high"),
    rampDeep: v("-deep"), rampLow: v("-low"), rampHigh: v("-high"), rampTip: v("-tip"), warm: v("-high"), run: v(""), runHot: v(""), glowRun: v("-high"), glowHot: v("-high"), overRun: v(""), overHot: v(""),
  };
};
/** The colour a part's 2px cap takes when the part ends the bar. */
const capOf = (j: number, glow: boolean) => (!glow ? `var(--sbc-part-${j + 1})` : j === 0 ? "var(--sbc-glow-high)" : `var(--sbc-part-${j + 1}-high)`);

/** In glow, the share of the asked-about bar's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };

/**
 * One bar's dither or glow fill. Each named part is lit as the bar chart's asked-about bar,
 * in its own colour ramp, denser (dither) or brighter (glow, every cell lit) toward its end, blooming in glow.
 * Other is gray, denser (dither) or brighter (glow) by its place along the whole bar. Every
 * part gets its own grid from its own edge, so the 2px gap between parts stays even. A part
 * too thin for a cell is drawn whole, and a solid 2px cap marks the total. In px along the track.
 */
function StackCells({ look, segs, w, seed, id, colour, named, on, twinkle }: {
  look: "dither" | "glow";
  segs: readonly { j: number; x: number; len: number }[];
  w: number;
  seed: number;
  id: string;
  colour: (j: number) => string;
  /** A named part, not Other. */
  named: (j: number) => boolean;
  /** Pointed at: the band of light runs over every part once. */
  on: boolean;
  /**
   * The bar asked about, once drawn, in glow: a share of its parts' lit cells twinkle, picked by noise, each part in its
   * own high step most of the way to white. A pale copy with its bloom over each, as strong at its brightest as its place
   * in the part. Each group is an SVG of its own, which the browser fades as one finished picture. They twinkle for a
   * few beats and rest: anything that moves without end keeps the browser drawing frames while the chart is in view.
   */
  twinkle: boolean;
}) {
  const h = 16;
  const glow = look === "glow";
  const last = segs[segs.length - 1];
  const end = last ? last.x + last.len : 0;
  // nearness to the total, on the same curve and floor as every other mark
  const f = glow ? LOOK.floor : LOOK.dither.floor;
  const near = (at: number) => Math.min(1, f + (1 - f) * Math.pow(at / end, LOOK.curve));
  type G = { j: number; k: number; d: string };
  const groups: G[] = [];
  const whole: { j: number; x: number; len: number }[] = [];
  const lit: { j: number; x: number; cells: Cell[]; size: number; step: number; at: (a: number) => number }[] = [];
  // the columns spread to fill the part, so the first starts at its start, the last ends at its end and every gap stays GAP
  const fit = (cells: readonly Cell[], size: number, len: number) => {
    let lo = Infinity, hi = -Infinity;
    for (const c of cells) { lo = Math.min(lo, c.a); hi = Math.max(hi, c.a); }
    return hi > lo ? (a: number) => ((a - lo) * (len - size)) / (hi - lo) : () => Math.max(0, len - size) / 2;
  };
  // a part asks for half a step more than its length, so its columns round to the nearest count and
  // fit() only ever closes them up a little, never opens a wide gap
  // a part with room for one column of cells is drawn whole: one column centred would leave a gap on each side
  const cols = (cs: readonly Cell[]) => new Set(cs.map((c) => c.a)).size;
  for (const s of segs) {
    if (named(s.j)) {
      const v = visualCells({ look, role: "lit", across: h, reach: s.len + LOOK[look].step / 2, seed: seed + 31 * s.j });
      // in glow every cell of a part is lit: unlit cells at each part's start would blur where one part meets the next
      const cells = glow ? v.cells.map((c) => (c.lit ? c : { ...c, lit: true, n: noise(c.a, c.c, seed + s.j) })) : v.cells;
      if (cols(cells) > 1) lit.push({ j: s.j, x: s.x, cells, size: v.size, step: v.step, at: fit(cells, v.size, s.len) });
      else if (s.len > 0) whole.push(s);
      continue;
    }
    // every place of the part's own grid, then dither keeps where nearness beats the Bayer pattern
    const { size, step, cells } = visualCells({ look, role: "rest", across: h, reach: s.len + LOOK[look].step / 2, seed: seed + s.j, dense: Infinity });
    if (cols(cells) < 2) { if (s.len > 0) whole.push(s); continue; }
    const off = cells.length ? cells[0].c : 0;
    const at = fit(cells, size, s.len);
    const by = new Map<number, Cell[]>();
    for (const c of cells) {
      const k = near(s.x + at(c.a) + size / 2);
      if (!glow && k <= (BAYER[(((c.c - off) / step) % 4) * 4 + ((c.a / step) % 4)] + 0.5) / 16) continue;
      // glow steps its opacity toward the total in twentieths
      const q = glow ? Math.round(k * 20) / 20 : 1;
      by.set(q, [...(by.get(q) ?? []), c]);
    }
    if (!by.size && s.len > 0) whole.push(s);
    for (const [k, cs] of by) groups.push({ j: s.j, k, d: cellPath(cs, size, (c) => [s.x + at(c.a), c.c], glow) });
  }
  const cap = last && named(last.j) ? capOf(last.j, glow) : last ? colour(last.j) : "";
  // the band of light is made of every cell of every part, dither's pixels whole
  const band: FxPart[] = !on ? [] : segs.flatMap((s) => {
    const v = visualCells({ look, role: "lit", across: h, reach: s.len + LOOK[look].step / 2, seed: seed + 31 * s.j, dense: Infinity });
    const at = fit(v.cells, v.size, s.len);
    return v.cells.length ? [{ role: "lit" as const, cells: v.cells, size: v.size, step: v.step, at: (c: Cell) => [s.x + at(c.a), c.c] as const }] : [];
  });
  const twinkles = !(twinkle && glow) ? [] : Array.from({ length: TWINKLE.phases }, (_, i) => {
    const paths = lit.flatMap((p) => {
      const steps = new Map<number, Cell[]>();
      for (const c of p.cells) {
        const lane = Math.floor(c.c / p.step), col = c.a / p.step;
        if (noise(lane + 41, col + 53, seed + p.j) >= TWINKLE.share || Math.floor(noise(lane + 5, col + 11, seed + p.j) * TWINKLE.phases) !== i) continue;
        const k = Math.round(c.k * 10) / 10;
        steps.set(k, [...(steps.get(k) ?? []), c]);
      }
      const fill = p.j === 0 ? "var(--sbc-twinkle)" : `color-mix(in oklab,var(--sbc-part-${p.j + 1}-high),#fff 85%)`;
      return [...steps].map(([k, cs]) => <path key={`${p.j} ${k}`} d={cellPath(cs, p.size, (c) => [p.x + p.at(c.a), c.c], true)} style={{ fill, fillOpacity: `calc(${PAINT.base} + ${+(0.8 * k).toFixed(2)})` }} />);
    });
    return paths.length > 0 && (
      <svg key={i} className="sbc-fx sbc-twinkle" width={w} height={h} aria-hidden="true" style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
        <g filter={`url(#${id}b)`} style={{ opacity: PAINT.bloom }}>{paths}</g>
        {paths}
      </svg>
    );
  });
  return (
    <>
    <svg className={`sbc-fx sbc-fx-${look}`} width={w} height={h} aria-hidden="true">
      {glow && lit.length > 0 && (
        <filter id={`${id}b`} x="-20%" y="-60%" width="140%" height="220%">
          <feGaussianBlur stdDeviation="1.5" />
        </filter>
      )}
      {lit.map((p) => <Cells key={p.j} look={look} role="lit" cells={p.cells} size={p.size} at={(c) => [p.x + p.at(c.a), c.c]} paint={paintOf(p.j)} id={`${id}-${p.j}`} blur={`${id}b`} />)}
      {groups.map((g) => (
        <path key={`${g.j} ${g.k}`} d={g.d} shapeRendering={glow ? undefined : "crispEdges"} style={{ fill: colour(g.j), fillOpacity: glow ? +(0.38 + 0.62 * g.k).toFixed(3) : undefined }} />
      ))}
      {whole.map((s) => <rect key={s.j} x={s.x} y={0} width={s.len} height={h} style={{ fill: colour(s.j) }} />)}
      {last && end >= GAP && <rect x={end - GAP} y={0} width={GAP} height={h} style={{ fill: cap }} />}
    </svg>
    {twinkles}
    {band.length > 0 && (
      <svg className="sbc-fx sbc-band" width={end} height={h} aria-hidden="true">
        <LitCells look={look} parts={band} colour={glow ? "var(--sbc-band-glow)" : "var(--sbc-band-dither)"} over="var(--sbc-band-glow)" id={`${id}k`} bloom="var(--sbc-bloom)" />
      </svg>
    )}
    </>
  );
}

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
 * Solid for each named part, as CSS custom properties `--<p>-solid-1` to `-3` for a chart with
 * prefix `p`: a colour ramp along the part, the bar chart's for the first and one of its own
 * for the second and third, each with three slanted bands in its own colours. The part sizes
 * itself as a container (cqw, cqh).
 */
export function litCss(p: string): string {
  const v = (name: string) => `var(--${p}-${name})`;
  const own = (n: number) => ({ deep: `part-${n}-deep`, low: `part-${n}-low`, mid: `part-${n}`, high: `part-${n}-high`, tip: `part-${n}-tip`, band: { deep: v(`part-${n}-deep`), high: v(`part-${n}-high`), tip: v(`part-${n}-tip`) } });
  const ramps = [{ deep: "ramp-deep", low: "ramp-low", mid: "part-1", high: "ramp-high", tip: "ramp-tip", band: bandColour(p).lit }, own(2), own(3)];
  return ramps.map((r, i) => `--${p}-solid-${i + 1}:${bandsOf(v, r.band)},linear-gradient(to right,${v(r.deep)},${v(r.low)} 40%,${v(r.mid)} 75%,${v(r.high)} 95%,${v(r.tip)})`).join(";");
}
function bandsOf(v: (name: string) => string, colour: Record<string, string>): string {
  return BANDS.lit.map(([u, share, cap, name, alpha, tilt]) => {
    const t = 0.55 + tilt;
    const deg = +(90 + (t * 180) / Math.PI).toFixed(2);
    const s = `100cqh * ${+(Math.sin(t) / 2).toFixed(4)} + 100cqw * ${+(u * Math.cos(t)).toFixed(4)}`;
    const h = `min(${cap}px, 100cqw * ${share})`;
    const strength = name === "deep" ? `calc(${alpha * 100}% * ${v("deep-bands")})` : `${alpha * 100}%`;
    return `linear-gradient(${deg}deg,transparent calc(${s} - ${h}),color-mix(in srgb,${colour[name]} ${strength},transparent) calc(${s}),transparent calc(${s} + ${h}))`;
  }).join(",");
}
export type FxPart = { role: "lit" | "rest" | "over"; cells: readonly Cell[]; size: number; step: number; at: (cell: Cell) => readonly [number, number] };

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
// Visual options: end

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

export type StackedBar = {
  label: string;
  /** The parts that add up to this bar, by name: { "Cracked glass": 7.5, "Dead pixels": 2.6 }. */
  parts: Record<string, number>;
  /** One more line for the tooltip, like "250 of 2,000 units". */
  note?: string;
};
export type Sort = "desc" | "asc" | false;
type Format = (v: number) => string;
/** One bar, ready to draw: a value per drawn part (missing and negative parts are 0), and their total. */
export type StackRow = { label: string; note?: string; values: number[]; total: number };

const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Parts that get a colour of their own; the rest fold into Other. */
const HUES = 3;

/** Decimal places a number is written with: 4.2 has 1, 1.5e-7 has 8. */
const places = (n: number) => {
  const [m, e = "0"] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e));
};

/** Adds without float noise: 1.2 + 2 + 0.6 + 0.4 is 4.2, not 4.199999999999999. */
export function sum(vs: readonly number[]): number {
  return +vs.reduce((a, b) => a + b, 0).toFixed(Math.min(20, Math.max(0, ...vs.map(places))));
}

const part = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * The parts in drawing order and every bar's values for them. Your `parts`
 * order comes first, then parts as first seen in the data. The first three get
 * a colour; any more, and a part called Other, fold into one Other at the end.
 * Bars with no number in any part are dropped; the sort is stable.
 */
export function stack(bars: readonly StackedBar[], opts: { parts?: readonly string[]; sort?: Sort; other?: string } = {}): { names: string[]; rows: StackRow[] } {
  const other = opts.other ?? "Other";
  const ok = bars.filter((b) => b && Object.values(b.parts ?? {}).some((v) => Number.isFinite(v)));
  const seen = new Set<string>();
  for (const b of ok) for (const k of Object.keys(b.parts)) seen.add(k);
  const all = [...(opts.parts ?? []).filter((k) => seen.has(k)), ...seen].filter((k, i, a) => a.indexOf(k) === i);
  const named = all.filter((k) => k !== other).slice(0, HUES);
  const folded = all.filter((k) => !named.includes(k));
  const names = folded.length ? [...named, other] : named;
  let rows = ok.map((b) => {
    const values = named.map((k) => part(b.parts[k]));
    if (folded.length) values.push(sum(folded.map((k) => part(b.parts[k]))));
    return { label: b.label, note: b.note, values, total: sum(values) };
  });
  if (opts.sort !== false) rows = [...rows].sort((a, b) => (opts.sort === "asc" ? a.total - b.total : b.total - a.total));
  return { names, rows };
}

/** The total at the end edge: the longest bar. Never 0. */
export function scaleMax(rows: readonly StackRow[]): number {
  const m = Math.max(0, ...rows.map((r) => r.total));
  return m > 0 ? m : 1;
}

/** A value as a share of the width, 0 to 100, for CSS. */
export const pct = (v: number, max: number) => +((Math.max(0, v) / max) * 100).toFixed(3);

const asList = (h?: string | readonly string[]) => (h == null ? [] : Array.isArray(h) ? h : [h]);
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const split = (r: StackRow, names: readonly string[], fmt: Format) => names.map((n, j) => `${n} ${fmt(r.values[j])}`).join(", ");

type DescribeOpts = { highlight?: string | readonly string[]; sort?: Sort; format?: Format; parts?: readonly string[]; other?: string };

/** The chart in one sentence, for screen readers. Lists twelve bars at most; the marked ones with their parts. */
export function describe(bars: readonly StackedBar[], opts: DescribeOpts = {}): string {
  const fmt = opts.format ?? plain;
  const { names, rows } = stack(bars, opts);
  if (!rows.length) return "Stacked bar chart. No bars yet.";
  const by = opts.sort === "asc" ? ", lowest total first" : opts.sort === false ? "" : ", highest total first";
  const shown = rows.slice(0, 12).map((r) => `${r.label} ${fmt(r.total)}`);
  let out = `Stacked bar chart, ${rows.length} ${rows.length === 1 ? "bar" : "bars"}${by}, each split into ${and(names)}: ${shown.join(", ")}${rows.length > 12 ? `, and ${rows.length - 12} more` : ""}.`;
  for (const r of rows.filter((r) => asList(opts.highlight).includes(r.label))) out += ` Marked: ${r.label}, ${fmt(r.total)}: ${split(r, names, fmt)}.`;
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type StackedBarChartLabels = {
  /** The part the fourth and later parts fold into. A part already called this joins it. */
  other: string;
  /** Column headers of the table screen readers can browse. */
  name: string;
  total: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
};

export const STACKED_BAR_CHART_LABELS: StackedBarChartLabels = {
  other: "Other",
  name: "Name",
  total: "Total",
  summary: describe,
};

export type StackedBarChartProps = {
  /** One bar each, split into named parts that add up to it. */
  data: readonly StackedBar[];
  /** Part order, first at the baseline. Parts you leave out follow in the order first seen. */
  parts?: readonly string[];
  /** The label, or labels, the question was about: name and total in bold. */
  highlight?: string | readonly string[];
  /** Highest total first by default. false keeps your order. */
  sort?: Sort;
  /** Number format for parts and totals. */
  format?: Format;
  /** Your own words: Other, the table headers, the screen-reader sentence. */
  labels?: Partial<StackedBarChartLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** How the parts are filled: solid (the default), dither or glow. Each part keeps its colour. */
  visual?: Visual;
};

const NONE: StackedBar[] = [];

export function StackedBarChart({ data = NONE, parts, highlight, sort = "desc", format, labels, className, replayKey = 0, visual = "solid" }: StackedBarChartProps) {
  const t = labels ? { ...STACKED_BAR_CHART_LABELS, ...labels } : STACKED_BAR_CHART_LABELS;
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
  const [phase, setPhase] = useState<"wait" | "play" | "done">("wait");
  const [run, setRun] = useState(0);
  // a dither or glow fill is drawn in px, so it redraws for the track's width
  const list = useRef<HTMLOListElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [tw, setTw] = useState(0);
  const fx = visual === "solid" ? null : visual;
  // the list is drawn again on a replay, so it is watched again
  useEffect(() => {
    const el = list.current;
    if (!fx || !el) return;
    const ro = new ResizeObserver(([e]) => setTw(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fx, run]);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);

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
    if (!wrap.current || visual !== "glow") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(wrap.current);
    return () => io.disconnect();
  }, [visual]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const { names, rows } = stack(data, { parts, sort, other: t.other });
  const max = scaleMax(rows);
  const marked = asList(highlight);
  const cur = active != null && active < rows.length ? rows[active] : null;
  // stack() puts Other last and never names more than three parts before it
  const colour = (j: number) => (names[j] === t.other ? "var(--sbc-other)" : `var(--sbc-part-${j + 1})`);
  const named = (j: number) => names[j] !== t.other;
  // a named part runs a colour ramp, so its swatch does too
  const swatch = (j: number) => (named(j) ? `var(--sbc-swatch-${j + 1})` : colour(j));

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!rows.length) return;
    const first = Math.max(0, rows.findIndex((r) => marked.includes(r.label)));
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
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  // rows are keyed by name, so a re-ranked bar keeps its row; a repeated name gets #2, #3
  const seen = new Map<string, number>();
  const keys = rows.map((r) => {
    const n = (seen.get(r.label) ?? 0) + 1;
    seen.set(r.label, n);
    return n > 1 ? `${r.label}#${n}` : r.label;
  });

  const cls = ["sbc", `sbc-${visual}`, phase === "wait" ? "sbc-wait" : phase === "play" ? "sbc-play" : "", visual === "glow" && away ? "sbc-away" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={t.summary(data, { highlight, sort, format: fmt, parts, other: t.other })}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="sbc-stacked-bar-chart" precedence="default">{STACKED_BAR_CHART_CSS}</style>
      {names.length > 0 && (
        <ul className="sbc-legend" aria-hidden="true">
          {names.map((n, j) => (
            <li key={n}>
              <i style={{ background: swatch(j) }} />
              {n}
            </li>
          ))}
        </ul>
      )}
      <ol
        ref={list}
        className={`sbc-rows${cur ? " sbc-some" : ""}`}
        key={run}
        aria-hidden="true"
        // once the last bar has grown, drop the entrance: a row React moves would otherwise play it again
        onAnimationEnd={(e) => {
          if (e.animationName.startsWith("sbc-grow") && (e.target as Element).closest("li") === e.currentTarget.lastElementChild) setPhase("done");
        }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      >
        {rows.map((r, i) => {
          const v = pct(r.total, max);
          let at = 0;
          const segs = r.values
            .map((x, j) => {
              const w = pct(x, max);
              at += w;
              return { j, start: at - w, w };
            })
            .filter((s) => s.w > 0);
          return (
            <li
              key={keys[i]}
              className={`sbc-row${marked.includes(r.label) ? " sbc-hl" : ""}${i === active ? " sbc-on" : ""}`}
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
            >
              <div className="sbc-head">
                <span className="sbc-name">{r.label}</span>
                <span className="sbc-val">{fmt(r.total)}</span>
              </div>
              <div className="sbc-bar" style={{ animationDelay: `${i * 45}ms` }}>
                {segs.map((s, k) => {
                  const last = k === segs.length - 1;
                  return (
                    <i
                      key={s.j}
                      className={`sbc-seg${last ? " sbc-end" : ""}${named(s.j) ? " sbc-seg-lit" : " sbc-seg-other"}`}
                      // a 2px gap of background between parts, not an outline
                      style={{ insetInlineStart: `${+s.start.toFixed(3)}%`, width: last ? `${s.w}%` : `max(0px, calc(${s.w}% - 2px))`, background: colour(s.j), "--sbc-fill": named(s.j) ? `var(--sbc-solid-${s.j + 1})` : undefined } as CSSProperties}
                    />
                  );
                })}
                {/* the band of light: once over the whole bar each time it is pointed at, skipping the gaps between parts */}
                {!fx && i === active && (
                  <i className="sbc-band" style={{ width: `${v}%`, maskImage: `var(--sbc-band-mask),linear-gradient(var(--sbc-dir),${segs.slice(0, -1).map((s) => { const e = +(((s.start + s.w) / v) * 100).toFixed(3); return `#000 0 calc(${e}% - ${GAP}px),transparent 0 ${e}%,`; }).join("")}#000 0)`, maskComposite: "intersect" }} />
                )}
                {fx && tw > 0 && (
                  <StackCells look={fx} w={tw} seed={seedOf(keys[i])} id={`${uid}-${i}`} colour={colour} named={named} on={i === active} twinkle={phase === "done" && marked.includes(r.label)}
                    segs={segs.map((s, k) => ({ j: s.j, x: (s.start / 100) * tw, len: (s.w / 100) * tw - (k === segs.length - 1 ? 0 : GAP) }))} />
                )}
              </div>
              {i === active && (
                // the top half opens it below, the bottom half above, so it stays inside the chart
                <div ref={tipBox} className={`sbc-tip${i < rows.length / 2 ? " sbc-tip-below" : ""}`} style={{ insetInlineStart: `clamp(90px, ${v}%, calc(100% - 90px))` }}>
                  <span className="sbc-tip-title">{r.label}</span>
                  {names.map((n, j) => (
                    <span key={n} className="sbc-tip-row">
                      <i style={{ background: swatch(j) }} />
                      {n}
                      <em>{fmt(r.values[j])}</em>
                    </span>
                  ))}
                  <span className="sbc-tip-row">
                    <i />
                    {t.total}
                    <em>{fmt(r.total)}</em>
                  </span>
                  {r.note && <small>{r.note}</small>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <span className="sbc-sr" aria-live="polite">
        {byKey && cur ? [`${cur.label}, ${fmt(cur.total)}: ${split(cur, names, fmt)}`, cur.note].filter(Boolean).join(". ") + "." : ""}
      </span>
      {rows.length > 0 && (
        <table className="sbc-sr">
          <thead>
            <tr>
              <th scope="col">{t.name}</th>
              {names.map((n) => (
                <th key={n} scope="col">{n}</th>
              ))}
              <th scope="col">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${i}-${r.label}`}>
                <th scope="row">{r.label}</th>
                {r.values.map((x, j) => (
                  <td key={j}>{fmt(x)}</td>
                ))}
                <td>{fmt(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// A colour per part: the first part, on the baseline, takes the accent and its
// colour ramp; the second runs teal to green and the third plum to pink, each a
// ramp of its own; Other is gray. Checked for colour-blind separation, every
// part against every other, in both modes.
// The bar asked about is marked by its bold name and total.
// Defaults sit in :where() so any class on the chart (className) can set the
// variables; sbc-dark, or a shadcn-style .dark ancestor, switches the preset.
/** Each named part's swatch, a short run of its ramp in the look's colours. */
function swatchCss(look: Visual): string {
  const steps = (n: number) => n === 1
    ? (look !== "glow" ? ["ramp-deep", "part-1", "ramp-tip"] : ["glow-low", "glow-mid", "glow-high"])
    : (look !== "glow" ? [`part-${n}-deep`, `part-${n}`, `part-${n}-tip`] : [`part-${n}-deep`, `part-${n}`, `part-${n}-high`]);
  return [1, 2, 3].map((n) => `--sbc-swatch-${n}:linear-gradient(90deg,${steps(n).map((x) => `var(--sbc-${x})`).join(",")})`).join(";");
}

export const STACKED_BAR_CHART_CSS = `
:where(.sbc,.sbc-theme){
  --sbc-bloom:.5;
  --sbc-part-1:var(--garage-accent,#2563eb);--sbc-part-2:#00a383;--sbc-part-3:#8a428e;--sbc-other:#aeb3ba;
  --sbc-part-2-deep:#065f52;--sbc-part-2-low:#03806b;--sbc-part-2-high:#2fb67a;--sbc-part-2-tip:#d9f99d;--sbc-part-3-deep:#4a1d55;--sbc-part-3-low:#6d2f75;--sbc-part-3-high:#c56cc0;--sbc-part-3-tip:#f5c6ef;
  --sbc-ramp-deep:var(--garage-ramp-deep,#4347c9);--sbc-ramp-low:var(--garage-ramp-low,#3f52e0);--sbc-ramp-high:var(--garage-ramp-high,#0369a1);--sbc-ramp-tip:var(--garage-ramp-tip,#67e8f9);--sbc-deep-bands:1;--sbc-band-lit:#ffffff;--sbc-band-dither:#172554;--sbc-band-glow:#0e9fbf;--sbc-sheen-deep:#3730a3;--sbc-sheen-high:#22d3ee;--sbc-sheen-tip:#cffafe;
  --sbc-glow-low:var(--garage-glow-low,#4a45d8);--sbc-glow-mid:var(--garage-glow-mid,#5b5ef0);--sbc-glow-high:var(--garage-glow-high,#0e9fbf);--sbc-glow-hot:var(--garage-glow-hot,#1e1b4b);--sbc-twinkle:var(--sbc-glow-high);--sbc-glow-base:.5;--sbc-glow-floor:.7;--sbc-glow-violet-floor:.7;--sbc-glow-track:.2;
  --sbc-text:var(--garage-text,#374151);--sbc-text-muted:var(--garage-text-muted,#6b7280);--sbc-text-strong:var(--garage-text-strong,#111827);--sbc-tip-bg:var(--garage-tip-bg,#ffffff);--sbc-tip-text:var(--garage-tip-text,#111827);--sbc-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.sbc{${litCss("sbc")};--sbc-grain:url("${GRAIN.mid}");--sbc-grain-quiet:url("${GRAIN.quiet}");${swatchCss("solid")};--sbc-x:1;--sbc-dir:to right;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--sbc-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.sbc:dir(rtl){--sbc-x:-1;--sbc-dir:to left}
.sbc:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--sbc-part-1);border-radius:var(--garage-radius,8px)}
.sbc-legend{display:flex;flex-wrap:wrap;gap:var(--garage-list-gap,8px) var(--garage-legend-gap,16px);margin:0 0 var(--garage-legend-space,16px);padding:0;list-style:none;color:var(--sbc-text-muted)}
.sbc-legend li{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.sbc-legend i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.sbc-rows{display:grid;gap:var(--garage-row-gap,12px);margin:0;padding:0;list-style:none}
.sbc-row{position:relative}
.sbc-head{display:flex;justify-content:space-between;align-items:baseline;gap:var(--garage-value-gap,12px);margin-bottom:var(--garage-label-gap,4px)}
.sbc-name{min-width:0;overflow-wrap:anywhere}
.sbc-val{flex:none}
.sbc-hl .sbc-name,.sbc-hl .sbc-val,.sbc-on .sbc-name{font-weight:var(--garage-weight-strong,600);color:var(--sbc-text-strong)}
.sbc-bar{position:relative;height:var(--garage-bar,16px);transition:opacity var(--garage-duration-state,.15s) ease}
.sbc-some .sbc-row:not(.sbc-on) .sbc-bar{opacity:var(--garage-dim,.35)}
.sbc-seg{position:absolute;top:0;bottom:0;inset-inline-start:0;transition:width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),left var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),right var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.sbc-dither{${swatchCss("dither")}}
.sbc-glow{${swatchCss("glow")}}
.sbc-solid .sbc-seg-lit{container-type:size}
.sbc-solid .sbc-seg-lit::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--sbc-fill)}
.sbc-solid .sbc-seg::after{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--sbc-grain-quiet);mix-blend-mode:overlay}
.sbc-solid .sbc-seg-lit::after{background:var(--sbc-grain)}
.sbc-bar:has(.sbc-fx) .sbc-seg{opacity:0}
.sbc-fx{position:absolute;top:0;inset-inline-start:0;overflow:visible}
.sbc:dir(rtl) .sbc-fx{transform:scaleX(-1)}
.sbc .sbc-twinkle{pointer-events:none;opacity:0;animation:sbc-twinkle var(--garage-duration-pulse,1.1s) ease}
.sbc-away .sbc-twinkle{animation:none}
@keyframes sbc-twinkle{50%{opacity:1}}
${bandCss("sbc", "x", 48, "long")}
.sbc-band{--sbc-band-thick:var(--garage-bar,16px)}
i.sbc-band{position:absolute;top:0;bottom:0;inset-inline-start:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--sbc-band-lit) 62%,transparent)}
.sbc:dir(rtl) i.sbc-band{--sbc-band-angle:calc(270deg - var(--sbc-band-lean))}
.sbc-end{border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.sbc-wait .sbc-bar{clip-path:inset(0 100% 0 0)}
.sbc-play .sbc-bar{animation:sbc-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
@keyframes sbc-grow{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.sbc-wait:dir(rtl) .sbc-bar{clip-path:inset(0 0 0 100%)}
.sbc-play:dir(rtl) .sbc-bar{animation-name:sbc-grow-rtl}
@keyframes sbc-grow-rtl{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){
  .sbc-wait .sbc-bar,.sbc-wait:dir(rtl) .sbc-bar{clip-path:none}
  .sbc-play .sbc-bar,.sbc-play:dir(rtl) .sbc-bar{animation:none}
  .sbc-bar,.sbc-seg{transition:none}
  .sbc-band,.sbc .sbc-twinkle{display:none}
}
.sbc-tip{position:absolute;z-index:2;bottom:calc(100% + var(--garage-tip-offset,12px));pointer-events:none;transform:translateX(calc(var(--sbc-x) * -50%));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--sbc-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--sbc-tip-bg);color:var(--sbc-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.sbc-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.sbc-tip-title{opacity:var(--garage-tip-note,.6)}
.sbc-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.sbc-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.sbc-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.sbc-tip.sbc-tip-below{bottom:auto;top:calc(100% + var(--garage-tip-offset,12px))}
.sbc-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.sbc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.sbc-dark .sbc,.sbc.sbc-dark,.sbc-dark .sbc-theme,.sbc-theme.sbc-dark,.dark .sbc,.dark .sbc-theme,.sbc.sbc-glow){
  --sbc-bloom:.85;
  --sbc-part-1:var(--garage-accent-dark,#4f8ff7);--sbc-part-2:#14ab8d;--sbc-part-3:#9e4f98;--sbc-other:#4e535c;
  --sbc-part-2-deep:#0d5a4f;--sbc-part-2-low:#10826f;--sbc-part-2-high:#9be07a;--sbc-part-2-tip:#e6fbb5;--sbc-part-3-deep:#4a1f55;--sbc-part-3-low:#743a77;--sbc-part-3-high:#e08ad0;--sbc-part-3-tip:#ffd6f3;
  --sbc-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--sbc-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--sbc-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--sbc-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--sbc-deep-bands:1.3;--sbc-band-lit:#e6fbff;--sbc-band-dither:#e6fbff;--sbc-band-glow:#d6f7ff;--sbc-sheen-deep:#2b318f;--sbc-sheen-high:#7fe0fa;--sbc-sheen-tip:#e6fbff;
  --sbc-glow-low:var(--garage-glow-low-dark,#3536a8);--sbc-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--sbc-glow-high:var(--garage-glow-high-dark,#67d4f0);--sbc-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--sbc-twinkle:color-mix(in oklab,var(--sbc-glow-high),#fff 85%);--sbc-glow-base:.28;--sbc-glow-floor:.5;--sbc-glow-violet-floor:.62;--sbc-glow-track:.26;
  --sbc-text:var(--garage-text-dark,#d1d5db);--sbc-text-muted:var(--garage-text-muted-dark,#9ca3af);--sbc-text-strong:var(--garage-text-strong-dark,#f9fafb);--sbc-tip-bg:var(--garage-tip-bg-dark,#232428);--sbc-tip-text:var(--garage-tip-text-dark,#f3f4f6);--sbc-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.sbc.sbc-glow:not(.dark *,.sbc-dark *,.sbc-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--sbc-surface)}
@media (forced-colors:active){
.sbc{--garage-dim:1!important;--garage-tip-note:1!important}
.sbc,.sbc-theme{--sbc-part-1:Highlight!important;--sbc-part-2:CanvasText!important;--sbc-part-3:LinkText!important;--sbc-other:GrayText!important;--sbc-part-2-deep:CanvasText!important;--sbc-part-2-low:CanvasText!important;--sbc-part-2-high:CanvasText!important;--sbc-part-2-tip:CanvasText!important;--sbc-part-3-deep:LinkText!important;--sbc-part-3-low:LinkText!important;--sbc-part-3-high:LinkText!important;--sbc-part-3-tip:LinkText!important;--sbc-ramp-deep:Highlight!important;--sbc-ramp-low:Highlight!important;--sbc-ramp-high:Highlight!important;--sbc-ramp-tip:Highlight!important;--sbc-sheen-deep:Highlight!important;--sbc-band-lit:Highlight!important;--sbc-band-dither:Highlight!important;--sbc-band-glow:Highlight!important;--sbc-sheen-high:Highlight!important;--sbc-sheen-tip:Highlight!important;--sbc-glow-low:Highlight!important;--sbc-glow-mid:Highlight!important;--sbc-glow-high:Highlight!important;--sbc-glow-hot:Highlight!important;--sbc-twinkle:Highlight!important;--sbc-text:CanvasText!important;--sbc-text-muted:CanvasText!important;--sbc-text-strong:CanvasText!important;--sbc-tip-bg:Canvas!important;--sbc-tip-text:CanvasText!important;--sbc-tip-border:CanvasText!important}
.sbc{forced-color-adjust:none}
.sbc-fx,.sbc-band,.sbc-seg::before,.sbc-seg::after{display:none}
.sbc-bar:has(.sbc-fx) .sbc-seg{opacity:1}
}
`;
