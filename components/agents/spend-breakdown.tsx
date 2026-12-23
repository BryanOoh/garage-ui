"use client";
// Spend breakdown · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/spend-breakdown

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
  lit: "var(--spd-part-1)", rest: "var(--spd-part-2)", over: "var(--spd-part-1)", low: "var(--spd-glow-low)", mid: "var(--spd-glow-mid)",
  high: "var(--spd-glow-high)", spark: "var(--spd-glow-high)", hot: "var(--spd-glow-hot)", violet: "var(--spd-glow-mid)", flare: "var(--spd-glow-high)",
  base: "var(--spd-glow-base)", floor: "var(--spd-glow-floor)", violetFloor: "var(--spd-glow-violet-floor)", track: "var(--spd-glow-track)", bloom: "var(--spd-bloom)",
  rampDeep: "var(--spd-ramp-deep)", rampLow: "var(--spd-ramp-low)", rampHigh: "var(--spd-ramp-high)", rampTip: "var(--spd-ramp-tip)", warm: "var(--spd-ramp-high)", overDeep: "var(--spd-over-deep)", overHigh: "var(--spd-over-high)",
  run: "var(--spd-part-1)", runHot: "var(--spd-part-1)", glowRun: "var(--spd-glow-high)", glowHot: "var(--spd-glow-high)", overRun: "var(--spd-part-1)", overHot: "var(--spd-part-1)",
};
/** Parts that get a colour of their own; any more fold into Other. */
const HUES = 3;
/** Room past the budget, as a share of the larger of the total and the budget, so the hatching past it shows. */
const HEADROOM = 1.1;
/** Other's place among the parts, and the place of what lies past the budget, painted in the over ramp. */
const OTHER = HUES;
const OVER = HUES + 1;
/** The five steps of a part's ramp, base to end, as variable names: the first part's is the bar chart's, the second and third their own, and past the budget the over ramp. */
const rampOf = (j: number) =>
  j === 0 ? { deep: "ramp-deep", low: "ramp-low", mid: "part-1", high: "ramp-high", tip: "ramp-tip" }
  : j === OVER ? { deep: "over-deep", low: "over", mid: "over-warm", high: "over-high", tip: "over-tip" }
  : { deep: `part-${j + 1}-deep`, low: `part-${j + 1}-low`, mid: `part-${j + 1}`, high: `part-${j + 1}-high`, tip: `part-${j + 1}-tip` };
/** The second and third part, and past the budget, run their own ramp the same way: deep, their colour, high; their sparks are their own high and low. */
const paintOf = (j: number): CellPaint => {
  if (j === 0) return PAINT;
  const r = rampOf(j);
  const v = (step: keyof typeof r) => `var(--spd-${r[step]})`;
  return {
    ...PAINT, lit: v("mid"), rest: v("mid"), over: v("mid"), low: v("deep"), mid: v("mid"), high: v("high"), spark: v("high"), hot: v("high"), violet: v("low"), flare: v("high"),
    rampDeep: v("deep"), rampLow: v("low"), rampHigh: v("high"), rampTip: v("tip"), warm: v("high"), run: v("mid"), runHot: v("mid"), glowRun: v("high"), glowHot: v("high"), overRun: v("mid"), overHot: v("mid"),
  };
};
/** In glow, the share of the answer row's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };
/** The colour a part's 2px cap takes when the part ends the bar. */
const capOf = (j: number, glow: boolean) => (!glow ? `var(--spd-${rampOf(j).mid})` : j === 0 ? "var(--spd-glow-high)" : `var(--spd-${rampOf(j).high})`);

/**
 * One bar's dither or glow fill. Each named part is lit as the bar chart's asked-about bar,
 * in its own colour ramp, denser (dither) or brighter (glow, every cell lit) toward its end, blooming in glow.
 * Other is gray, denser (dither) or brighter (glow) by its place along the whole bar. Every
 * part gets its own grid from its own edge, so the 2px gap between parts stays even. A part
 * too thin for a cell is drawn whole, and a solid 2px cap marks the total. In px along the track.
 * Pointed at, dither draws every cell of every part and the cap goes bright.
 * In glow a few of the answer row's cells twinkle, picked by noise: a pale copy with its bloom over each, in groups
 * that are each an SVG of their own, which the browser fades as one finished picture. They twinkle for a few beats
 * and rest: anything that moves without end keeps the browser drawing frames for as long as the chart is in view.
 */
function StackCells({ look, segs, w, seed, id, colour, named, on, twinkle }: {
  look: "dither" | "glow";
  segs: readonly { j: number; k: number; x: number; len: number }[];
  w: number;
  seed: number;
  id: string;
  colour: (j: number) => string;
  /** A named part, not Other. */
  named: (j: number) => boolean;
  /** Pointed at: the band of light runs over every part once. */
  on: boolean;
  /** The answer's row, once it is drawn: a few of its cells twinkle in glow. What lies past the budget holds still. */
  twinkle: boolean;
}) {
  const h = 16;
  const glow = look === "glow";
  const last = segs[segs.length - 1];
  const end = last ? last.x + last.len : 0;
  // nearness to the total, on the same curve and floor as every other mark
  const f = glow ? LOOK.floor : LOOK.dither.floor;
  const near = (at: number) => Math.min(1, f + (1 - f) * Math.pow(at / end, LOOK.curve));
  type G = { j: number; i: number; k: number; d: string };
  const groups: G[] = [];
  const whole: { j: number; k: number; x: number; len: number }[] = [];
  const lit: { j: number; k: number; x: number; cells: Cell[]; size: number; step: number; at: (a: number) => number }[] = [];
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
      const v = visualCells({ look, role: "lit", across: h, reach: s.len + LOOK[look].step / 2, seed: seed + 31 * s.j, dense: on && !glow ? Infinity : 1 });
      // in glow every cell of a part is lit: unlit cells at each part's start would blur where one part meets the next
      const cells = glow ? v.cells.map((c) => (c.lit ? c : { ...c, lit: true, n: noise(c.a, c.c, seed + s.j) })) : v.cells;
      if (cols(cells) > 1) lit.push({ j: s.j, k: s.k, x: s.x, cells, size: v.size, step: v.step, at: fit(cells, v.size, s.len) });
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
      if (!glow && !on && k <= (BAYER[(((c.c - off) / step) % 4) * 4 + ((c.a / step) % 4)] + 0.5) / 16) continue;
      // glow steps its opacity toward the total in twentieths
      const q = glow ? Math.round(k * 20) / 20 : 1;
      by.set(q, [...(by.get(q) ?? []), c]);
    }
    if (!by.size && s.len > 0) whole.push(s);
    for (const [k, cs] of by) groups.push({ j: s.j, i: s.k, k, d: cellPath(cs, size, (c) => [s.x + at(c.a), c.c], glow) });
  }
  const cap = on && !glow ? "var(--spd-cap-hot)" : last && named(last.j) ? capOf(last.j, glow) : last ? colour(last.j) : "";
  // the band of light is made of every cell of every part, dither's pixels whole
  const band: FxPart[] = !on ? [] : segs.flatMap((s) => {
    const v = visualCells({ look, role: "lit", across: h, reach: s.len + LOOK[look].step / 2, seed: seed + 31 * s.j, dense: Infinity });
    const at = fit(v.cells, v.size, s.len);
    return v.cells.length ? [{ role: "lit" as const, cells: v.cells, size: v.size, step: v.step, at: (c: Cell) => [s.x + at(c.a), c.c] as const }] : [];
  });
  const twinkles = !glow || !twinkle ? [] : Array.from({ length: TWINKLE.phases }, (_, i) => lit.filter((p) => p.j !== OVER).flatMap((p) => {
    const steps = new Map<number, Cell[]>();
    for (const c of p.cells) {
      const lane = Math.floor(c.c / p.step), col = c.a / p.step;
      if (noise(lane + 41, col + 53, p.j) >= TWINKLE.share || Math.floor(noise(lane + 5, col + 11, p.j) * TWINKLE.phases) !== i) continue;
      const k = Math.round(c.k * 10) / 10;
      steps.set(k, [...(steps.get(k) ?? []), c]);
    }
    return [...steps].map(([k, cs]) => <path key={`${p.k} ${k}`} d={cellPath(cs, p.size, (c) => [p.x + p.at(c.a), c.c], true)} style={{ fillOpacity: `calc(${PAINT.base} + ${+(0.8 * k).toFixed(2)})` }} />);
  }));
  return (
    <>
    <svg className={`spd-fx spd-fx-${look}`} width={w} height={h} aria-hidden="true">
      {glow && lit.length > 0 && (
        <filter id={`${id}b`} x="-20%" y="-60%" width="140%" height="220%">
          <feGaussianBlur stdDeviation="1.5" />
        </filter>
      )}
      {lit.map((p) => <Cells key={p.k} look={look} role="lit" cells={p.cells} size={p.size} at={(c) => [p.x + p.at(c.a), c.c]} paint={paintOf(p.j)} id={`${id}-${p.k}`} blur={`${id}b`} />)}
      {groups.map((g) => (
        <path key={`${g.i} ${g.k}`} d={g.d} shapeRendering={glow ? undefined : "crispEdges"} style={{ fill: colour(g.j), fillOpacity: glow ? +(0.38 + 0.62 * g.k).toFixed(3) : undefined }} />
      ))}
      {whole.map((s) => <rect key={s.k} x={s.x} y={0} width={s.len} height={h} style={{ fill: colour(s.j) }} />)}
      {last && end >= GAP && <rect x={end - GAP} y={0} width={GAP} height={h} style={{ fill: cap }} />}
    </svg>
    {twinkles.map((paths, i) => paths.length > 0 && (
      <svg key={i} className="spd-fx spd-twinkle" width={w} height={h} aria-hidden="true" style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
        <g filter={`url(#${id}b)`} style={{ opacity: PAINT.bloom }}>{paths}</g>
        {paths}
      </svg>
    ))}
    {band.length > 0 && (
      <svg className="spd-fx spd-band" width={end} height={h} aria-hidden="true">
        <LitCells look={look} parts={band} colour={glow ? "var(--spd-band-glow)" : "var(--spd-band-dither)"} over="var(--spd-band-glow)" id={`${id}k`} bloom="var(--spd-bloom)" />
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
 * prefix `p`, and `--<p>-solid-over` past the budget: a colour ramp along the part, the bar
 * chart's for the first and one of its own for the others, each with three slanted bands in its
 * own colours. The part sizes itself as a container (cqw, cqh).
 */
export function litCss(p: string): string {
  const v = (name: string) => `var(--${p}-${name})`;
  return [0, 1, 2, OVER].map((j) => {
    const r = rampOf(j);
    const band = j === 0 ? bandColour(p).lit : { deep: v(r.deep), high: v(r.high), tip: v(r.tip) };
    return `--${p}-solid-${j === OVER ? "over" : j + 1}:${bandsOf(v, band)},linear-gradient(to right,${v(r.deep)},${v(r.low)} 40%,${v(r.mid)} 75%,${v(r.high)} 95%,${v(r.tip)})`;
  }).join(";");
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

/** One step of an agent run: what it cost per model, and the tokens each model used. */
export type SpendStep = {
  label: string;
  /** Cost per model, in your currency: { "Reasoning model": 0.072, "Fast model": 0.009 }. */
  cost: Record<string, number>;
  /** Tokens per model, for the tooltip: { "Reasoning model": 15900, "Fast model": 5800 }. */
  tokens?: Record<string, number>;
};
/** What a row is: a step split by model, or a model split by step. */
export type View = "step" | "model";
type Format = (v: number) => string;
/** One row, ready to draw: its pieces in colour order (j: 0 to 2 a named model, 3 Other), what its tooltip reads, and its total. */
export type SpendRow = {
  label: string;
  pieces: { j: number; v: number }[];
  reads: { name: string; v: number; j: number }[];
  tokens: { name: string; n: number }[];
  total: number;
};

/** Dollars, every amount in one run to the same place, so the total reads as the sum of the steps: the tenth of a cent once any cost or the budget is under ten cents. */
function dollars(steps: readonly SpendStep[], budget?: number): Format {
  const small = [budget, ...steps.flatMap((s) => Object.values(s?.cost ?? {}))].some((v) => part(v) > 0 && part(v) < 0.1);
  return (v) => `$${v.toFixed(small ? 3 : 2)}`;
}
const count = (n: number) => n.toLocaleString("en-US");

/** Decimal places a number is written with: 4.2 has 1, 1.5e-7 has 8. */
const places = (n: number) => {
  const [m, e = "0"] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e));
};
/** Adds without float noise: 0.004 + 0.024 + 0.055 is 0.083, not 0.08299999999999999. */
export function sum(vs: readonly number[]): number {
  return +vs.reduce((a, b) => a + b, 0).toFixed(Math.min(20, Math.max(0, ...vs.map(places))));
}
const part = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * The run, ready to draw. Your `models` order comes first, then models as first
 * seen. The first three get a colour, and keep it before they spend anything;
 * any more, and a model called Other, fold into one Other. Steps keep the order they ran in; a step with no number in
 * any model is left out.
 */
export function spend(steps: readonly SpendStep[], opts: { models?: readonly string[]; other?: string } = {}): {
  /** Each model drawn, with its colour place. */
  legend: { name: string; j: number }[];
  byStep: SpendRow[];
  byModel: SpendRow[];
  total: SpendRow;
} {
  const other = opts.other ?? "Other";
  const ok = steps.filter((s) => s && Object.values(s.cost ?? {}).some((v) => Number.isFinite(v)));
  const seen = new Set<string>();
  for (const s of ok) for (const k of Object.keys(s.cost)) seen.add(k);
  // your models hold their colour before they have spent anything, so a colour never moves while steps land
  const all = [...(opts.models ?? []), ...seen].filter((k, i, a) => a.indexOf(k) === i);
  const named = all.filter((k) => k !== other).slice(0, HUES);
  const folded = all.filter((k) => !named.includes(k) && seen.has(k));
  const legend = [...named.map((name, j) => ({ name, j })).filter((e) => seen.has(e.name)), ...(folded.length ? [{ name: other, j: OTHER }] : [])];
  const of = (s: SpendStep, e: { name: string; j: number }, key: "cost" | "tokens") =>
    e.j === OTHER ? sum(folded.map((k) => part(s[key]?.[k]))) : part(s[key]?.[e.name]);
  const byStep = ok.map((s): SpendRow => {
    const vs = legend.map((e) => ({ e, v: of(s, e, "cost"), n: of(s, e, "tokens") }));
    const has = vs.filter((x) => x.v > 0);
    return {
      label: s.label,
      pieces: has.map((x) => ({ j: x.e.j, v: x.v })),
      reads: has.map((x) => ({ name: x.e.name, v: x.v, j: x.e.j })),
      tokens: vs.filter((x) => x.n > 0).map((x) => ({ name: x.e.name, n: x.n })),
      total: sum(has.map((x) => x.v)),
    };
  });
  const byModel = legend.map((e): SpendRow => {
    const vs = ok.map((s) => ({ s, v: of(s, e, "cost"), n: of(s, e, "tokens") }));
    const has = vs.filter((x) => x.v > 0);
    const total = sum(has.map((x) => x.v));
    return { label: e.name, pieces: [{ j: e.j, v: total }], reads: has.map((x) => ({ name: x.s.label, v: x.v, j: e.j })), tokens: vs.filter((x) => x.n > 0).map((x) => ({ name: x.s.label, n: x.n })), total };
  }).filter((r) => r.total > 0);
  const total: SpendRow = {
    label: "",
    pieces: byModel.map((r) => ({ j: r.pieces[0].j, v: r.total })),
    reads: byModel.map((r) => ({ name: r.label, v: r.total, j: r.pieces[0].j })),
    tokens: byModel.map((r) => ({ name: r.label, n: r.tokens.reduce((a, t) => a + t.n, 0) })).filter((t) => t.n > 0),
    total: sum(byModel.map((r) => r.total)),
  };
  return { legend, byStep, byModel, total };
}

/** The value at the end edge: the total or the budget, whichever is further, with room past the budget for its hatching. Never 0. */
export function scaleMax(total: number, budget?: number): number {
  const m = budget != null && budget > 0 ? Math.max(total, budget) * HEADROOM : total;
  return m > 0 ? m : 1;
}

/** The step during which the run passed the budget, or none. */
export function passedAt(rows: readonly SpendRow[], budget?: number): string | undefined {
  if (budget == null) return undefined;
  let at = 0;
  for (const r of rows) {
    at = sum([at, r.total]);
    if (at > budget) return r.label;
  }
  return undefined;
}

/** A value as a share of the width, 0 to 100, for CSS. */
export const pct = (v: number, max: number) => +((Math.max(0, v) / max) * 100).toFixed(3);
/** An amount in equal-width digits whose period and comma keep their own width: some fonts make them as wide as a digit, and "$0.004" reads "$0 . 004". */
const digits = (s: string) => s.split(/([.,])/).map((x, i) => (i % 2 ? <span key={i} className="spd-p">{x}</span> : x));
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

type DescribeOpts = { budget?: number; format?: Format; models?: readonly string[]; other?: string };

/** The run in one sentence, for screen readers: every step in order, the total against the budget, and where it passed it. */
export function describe(steps: readonly SpendStep[], opts: DescribeOpts = {}): string {
  const fmt = opts.format ?? dollars(steps, opts.budget);
  const { legend, byStep, total } = spend(steps, opts);
  if (!byStep.length) return "Spend breakdown. No steps yet.";
  let out = `Spend breakdown, ${byStep.length} ${byStep.length === 1 ? "step" : "steps"} in the order they ran, split by ${and(legend.map((e) => e.name))}: ${byStep.map((r) => `${r.label} ${fmt(r.total)}`).join(", ")}.`;
  const b = opts.budget;
  if (b == null) return `${out} Total ${fmt(total.total)}.`;
  out += ` Total ${fmt(total.total)} of a ${fmt(b)} budget`;
  if (total.total <= b) return `${out}, ${fmt(sum([b, -total.total]))} left.`;
  return `${out}, ${fmt(sum([total.total, -b]))} over. It passed the budget during ${passedAt(byStep, b)}.`;
}

/** Every word the component draws or says. Pass any of them as labels to rename or translate. */
export type SpendBreakdownLabels = {
  /** The switch: its name, and its two choices. */
  view: string;
  byStep: string;
  byModel: string;
  /** The model the fourth and later models fold into. A model already called this joins it. */
  other: string;
  /** The last row's name, and the table's last column. Shown once there are two rows to add. */
  total: string;
  /** Where the rows go before the first step lands. */
  empty: string;
  /** The table's first column, by step and by model. */
  step: string;
  model: string;
  /** Over the budget's ticks; amount is already formatted. */
  budget: (amount: string) => string;
  /** The total row's value: "$0.233 of $0.300". */
  of: (spent: string, budget: string) => string;
  /** The total's tooltip note, past or under the budget. */
  over: (amount: string, budget: string) => string;
  left: (amount: string, budget: string) => string;
  /** A tooltip's note: the tokens, and how they split. */
  tokens: (total: string, split: string) => string;
  /** What screen readers hear when the total changes: "Spent $0.233 of a $0.300 budget." */
  spent: (spent: string, budget?: string) => string;
  /** The sentence screen readers hear for the whole component. */
  summary: typeof describe;
};

export const SPEND_BREAKDOWN_LABELS: SpendBreakdownLabels = {
  view: "Group by",
  byStep: "By step",
  byModel: "By model",
  other: "Other",
  total: "Total",
  empty: "No steps yet.",
  step: "Step",
  model: "Model",
  budget: (a) => `Budget ${a}`,
  of: (s, b) => `${s} of ${b}`,
  over: (a, b) => `${a} over the ${b} budget`,
  left: (a, b) => `${a} left of the ${b} budget`,
  tokens: (n, split) => (split ? `${n} tokens: ${split}` : `${n} tokens`),
  spent: (s, b) => (b ? `Spent ${s} of a ${b} budget.` : `Spent ${s}.`),
  summary: describe,
};

export type SpendBreakdownProps = {
  /** The run's steps in the order they ran, each with its cost per model. Add steps as they finish; the ones there keep their place. */
  steps: readonly SpendStep[];
  /** The most the run should cost. Draws a tick on every row; what is spent past it turns red. */
  budget?: number;
  /** Model order, first in the accent. Models you leave out follow in the order first seen. */
  models?: readonly string[];
  /** Rows by step (the default) or by model. The reader can switch. */
  defaultView?: View;
  /** The run is still going: the last step's bar pulses. */
  running?: boolean;
  /** Number format for costs and the budget. Dollars by default. */
  format?: Format;
  /** Your own words: the switch, Total, the budget, the tooltip notes and the screen-reader lines. */
  labels?: Partial<SpendBreakdownLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** How the parts are filled: solid (the default), dither or glow. Each model keeps its colour. */
  visual?: Visual;
};

const NONE: SpendStep[] = [];
const VIEWS: readonly View[] = ["step", "model"];

/** A piece of a row from `a` to `b` along the scale, in its model's colour or past the budget, with the px it gives up at each end for the gaps. */
type Seg = { j: number; a: number; b: number; lead: number; trail: number };

/** A row's pieces laid end to end from `start`: 2px of surface between two pieces, and one piece split where it passes the budget, 1px either side of the tick. */
function segsOf(row: SpendRow, start: number, budget?: number): Seg[] {
  const out: Seg[] = [];
  let at = start;
  row.pieces.forEach((p) => {
    const a = at;
    const b = sum([at, p.v]);
    at = b;
    if (budget != null && a < budget && b > budget) {
      out.push({ j: p.j, a, b: budget, lead: 0, trail: 1 });
      out.push({ j: OVER, a: budget, b, lead: 1, trail: 0 });
    } else out.push({ j: budget != null && a >= budget ? OVER : p.j, a, b, lead: 0, trail: 0 });
  });
  // the gap between two of a row's own pieces
  for (let k = 0; k < out.length - 1; k++) if (out[k].b !== budget) out[k].trail = GAP;
  return out;
}

export function SpendBreakdown({ steps = NONE, budget, models, defaultView = "step", running = false, format, labels, className, replayKey = 0, visual = "solid" }: SpendBreakdownProps) {
  const t = labels ? { ...SPEND_BREAKDOWN_LABELS, ...labels } : SPEND_BREAKDOWN_LABELS;
  const fmt = format ?? dollars(steps, budget);
  const wrap = useRef<HTMLDivElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipBox.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipBox.current, mouse.current));
  const [phase, setPhase] = useState<"wait" | "play">("wait");
  // once the entrance is over, a step that arrives grows in at once, without the stagger
  const [entered, setEntered] = useState(false);
  const [run, setRun] = useState(0);
  const [view, setView] = useState<View>(defaultView);
  // a dither or glow fill is drawn in px, so it redraws for the track's width
  const list = useRef<HTMLOListElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [tw, setTw] = useState(0);
  const fx = visual === "solid" ? null : visual;
  useEffect(() => {
    const el = list.current;
    if (!fx || !el) return;
    const ro = new ResizeObserver(([e]) => setTw(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fx, run]);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);

  // the entrance plays once the component is in view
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

  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el || fx !== "glow") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [fx]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setEntered(false);
    setPhase("play");
  }, [replayKey]);

  const { legend, byStep, byModel, total } = spend(steps, { models, other: t.other });
  const rows = view === "step" ? byStep : byModel;
  const b = budget != null && Number.isFinite(budget) && budget > 0 ? budget : undefined;
  const max = scaleMax(total.total, b);
  // Total sums two rows or more: under a single row it would only say the same thing again
  const all: SpendRow[] = rows.length > 1 ? [...rows, { ...total, label: t.total }] : rows;
  const cur = active != null && active < all.length ? all[active] : null;
  const colour = (j: number) => (j === OTHER ? "var(--spd-other)" : `var(--spd-${rampOf(j).mid})`);
  const named = (j: number) => j !== OTHER;
  // a named model runs a colour ramp, so its swatch does too
  const swatch = (j: number) => (j === OTHER ? colour(j) : `var(--spd-swatch-${j + 1})`);
  // each row starts where the one before it ended; the total starts at zero
  const starts = rows.map((_, i) => sum(rows.slice(0, i).map((r) => r.total)));
  const bx = b != null ? pct(b, max) : 0;

  // the total said once it changes: an answer that loads finished says nothing
  const spentLine = t.spent(fmt(total.total), b != null ? fmt(b) : undefined);
  const [mountLine] = useState(spentLine);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!all.length) return;
    // ← and → follow the reading direction: on a right-to-left page ← is the next row
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const down = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const up = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    let next: number | null | undefined;
    if (down) next = active == null ? 0 : Math.min(all.length - 1, active + 1);
    else if (up) next = active == null ? 0 : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = all.length - 1;
    else if (e.key === "Escape") next = null;
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };
  // the switch is a radio group: its arrow keys pick a view and do not step the rows
  const viewKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length];
    setView(next);
    setActive(null);
    (e.currentTarget.querySelector(`[data-view="${next}"]`) as HTMLElement | null)?.focus();
  };

  const isTotal = (i: number) => rows.length > 1 && i === all.length - 1;
  // the last row reads against the budget: Total, or the only row there is
  const isLast = (i: number) => i === all.length - 1;
  const noteOf = (r: SpendRow, i: number) => {
    if (isTotal(i) && b != null) return r.total > b ? t.over(fmt(sum([r.total, -b])), fmt(b)) : t.left(fmt(sum([b, -r.total])), fmt(b));
    const n = r.tokens.reduce((a, x) => a + x.n, 0);
    return n > 0 ? t.tokens(count(n), r.tokens.length > 1 ? r.tokens.map((x) => `${x.name} ${count(x.n)}`).join(", ") : "") : "";
  };
  const valueOf = (r: SpendRow, i: number) => (isLast(i) && b != null ? t.of(fmt(r.total), fmt(b)) : fmt(r.total));
  const cls = ["spd", `spd-${visual}`, phase === "wait" ? "spd-wait" : "spd-play", running ? "spd-running" : "", fx === "glow" && away ? "spd-away" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={t.summary(steps, { budget: b, format: fmt, models, other: t.other })}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setActive(null); }}
    >
      <style href="spd-spend-breakdown" precedence="default">{SPEND_BREAKDOWN_CSS}</style>
      <div className="spd-top">
        <ul className="spd-legend" aria-hidden="true">
          {legend.map((e) => (
            <li key={e.name}>
              <i style={{ background: swatch(e.j) }} />
              {e.name}
            </li>
          ))}
        </ul>
        <div className="spd-switch" role="radiogroup" aria-label={t.view} onKeyDown={viewKey}>
          {VIEWS.map((v) => (
            <button key={v} type="button" role="radio" data-view={v} aria-checked={view === v} tabIndex={view === v ? 0 : -1} onClick={() => { setView(v); setActive(null); }}>
              {v === "step" ? t.byStep : t.byModel}
            </button>
          ))}
        </div>
      </div>
      {b != null && all.length > 0 && (
        // the budget word sits centred on its tick, or inside the component near an edge
        <div className="spd-limit" aria-hidden="true">
          <span className={bx < 12 ? "spd-at-start" : bx > 88 ? "spd-at-end" : undefined} style={{ insetInlineStart: `${bx}%` }}>{t.budget(fmt(b))}</span>
        </div>
      )}
      {!all.length && <p className="spd-empty" aria-hidden="true">{t.empty}</p>}
      <ol
        ref={list}
        className={`spd-rows spd-rows-${view}${cur ? " spd-some" : ""}`}
        key={run}
        aria-hidden="true"
        onAnimationEnd={(e) => {
          if (e.animationName.startsWith("spd-grow") && (e.target as Element).closest("li") === e.currentTarget.lastElementChild) setEntered(true);
        }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      >
        {all.map((r, i) => {
          const start = isTotal(i) ? 0 : starts[i];
          const segs = segsOf(r, start, b);
          const rw = pct(r.total, max);
          // px along the run, for the dither and glow cells
          const runPx = (rw / 100) * tw;
          const at = (v: number) => (r.total > 0 ? ((v - start) / r.total) * 100 : 0);
          return (
            <li
              key={isTotal(i) ? "total" : `${view}-${i}`}
              className={`spd-row${isTotal(i) ? " spd-total" : ""}${i === active ? " spd-on" : ""}`}
              // a mouse reads a row by hovering; a finger has no hover, so a tap opens it and a second tap closes it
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
              <div className="spd-head">
                <span className="spd-name">{r.label}</span>
                <span className="spd-val spd-num">{digits(valueOf(r, i))}</span>
              </div>
              <div className="spd-bar">
                {b != null && <i className="spd-hatch" style={{ insetInlineStart: `${bx}%` }} />}
                <span className="spd-run" style={{ insetInlineStart: `${pct(start, max)}%`, width: `${rw}%`, animationDelay: entered ? undefined : `${i * 45}ms` }}>
                  {segs.map((s, k) => (
                    <i
                      key={k}
                      className={`spd-seg${k === segs.length - 1 ? " spd-end" : ""}${named(s.j) ? " spd-seg-lit" : " spd-seg-other"}`}
                      style={{
                        insetInlineStart: s.lead ? `calc(${+at(s.a).toFixed(3)}% + ${s.lead}px)` : `${+at(s.a).toFixed(3)}%`,
                        width: s.lead + s.trail ? `max(0px, calc(${+(at(s.b) - at(s.a)).toFixed(3)}% - ${s.lead + s.trail}px))` : `${+(at(s.b) - at(s.a)).toFixed(3)}%`,
                        background: colour(s.j),
                        "--spd-fill": named(s.j) ? `var(--spd-solid-${s.j === OVER ? "over" : s.j + 1})` : undefined,
                      } as CSSProperties}
                    />
                  ))}
                  {/* the band of light: once over the whole run each time it is pointed at, skipping the gaps between pieces */}
                  {!fx && i === active && (
                    <i className="spd-band" style={{ maskImage: `var(--spd-band-mask),linear-gradient(var(--spd-dir),${segs.slice(0, -1).map((s) => { const e = +at(s.b).toFixed(3); return `#000 0 calc(${e}% - ${s.trail}px),transparent 0 calc(${e}% + ${segs[segs.indexOf(s) + 1].lead}px),`; }).join("")}#000 0)`, maskComposite: "intersect" }} />
                  )}
                  {fx && runPx > 0 && (
                    <StackCells look={fx} w={Math.round(runPx)} seed={seedOf(r.label)} id={`${uid}-${i}`} colour={colour} named={named} on={i === active} twinkle={isLast(i) && entered && !running}
                      segs={segs.map((s, k) => ({ j: s.j, k, x: (at(s.a) / 100) * runPx + s.lead, len: ((at(s.b) - at(s.a)) / 100) * runPx - s.lead - s.trail }))} />
                  )}
                </span>
                {b != null && <i className="spd-tick" style={{ insetInlineStart: `${bx}%` }} />}
              </div>
              {i === active && (
                // the top half opens it below, the bottom half above, so it stays inside the component
                <div ref={tipBox} className={`spd-tip${i < all.length / 2 ? " spd-tip-below" : ""}`} style={{ insetInlineStart: `clamp(90px, ${pct(start + r.total, max)}%, calc(100% - 90px))` }}>
                  <span className="spd-tip-title">{r.label}</span>
                  {r.reads.map((x) => (
                    <span key={x.name} className="spd-tip-row">
                      <i style={{ background: swatch(x.j) }} />
                      {x.name}
                      <em>{digits(fmt(x.v))}</em>
                    </span>
                  ))}
                  {r.reads.length > 1 && (
                    <span className="spd-tip-row">
                      <i />
                      {t.total}
                      <em>{digits(fmt(r.total))}</em>
                    </span>
                  )}
                  {noteOf(r, i) && <small className={isTotal(i) && b != null && r.total > b ? "spd-ink" : undefined}>{noteOf(r, i)}</small>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <span className="spd-sr" aria-live="polite">
        {byKey && cur ? [`${cur.label}, ${valueOf(cur, active!)}: ${cur.reads.map((x) => `${x.name} ${fmt(x.v)}`).join(", ")}`, noteOf(cur, active!)].filter(Boolean).join(". ") + "." : spentLine !== mountLine ? spentLine : ""}
      </span>
      {all.length > 0 && (
        <table className="spd-sr">
          <thead>
            <tr>
              <th scope="col">{view === "step" ? t.step : t.model}</th>
              {(view === "step" ? legend.map((e) => e.name) : byStep.map((r) => r.label)).map((n) => (
                <th key={n} scope="col">{n}</th>
              ))}
              <th scope="col">{t.total}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${i}-${r.label}`}>
                <th scope="row">{r.label}</th>
                {(view === "step" ? legend.map((e) => e.name) : byStep.map((s) => s.label)).map((n) => (
                  <td key={n}>{fmt(r.reads.find((x) => x.name === n)?.v ?? 0)}</td>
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

// A colour per model, as in the stacked bar: the first takes the accent and its
// colour ramp, the second teal to green, the third plum to pink, Other gray.
// What is spent past the budget takes the bar chart's over ramp, red to orange.
// The budget is the bar chart's limit: a dashed tick on every row, the word
// above, and the room past it hatched in the axis colour.
// Defaults sit in :where() so any class on the component (className) can set
// the variables; spd-dark, or a shadcn-style .dark ancestor, switches the preset.
/** Each named model's swatch, a short run of its ramp in the look's colours. */
function swatchCss(look: Visual): string {
  const steps = (n: number) => n === 1
    ? (look !== "glow" ? ["ramp-deep", "part-1", "ramp-tip"] : ["glow-low", "glow-mid", "glow-high"])
    : (look !== "glow" ? [`part-${n}-deep`, `part-${n}`, `part-${n}-tip`] : [`part-${n}-deep`, `part-${n}`, `part-${n}-high`]);
  return [1, 2, 3].map((n) => `--spd-swatch-${n}:linear-gradient(90deg,${steps(n).map((x) => `var(--spd-${x})`).join(",")})`).join(";");
}

export const SPEND_BREAKDOWN_CSS = `
:where(.spd,.spd-theme){
  --spd-bloom:.5;--spd-lift-lit:1.12;--spd-lift-sat:1.1;
  --spd-part-1:var(--garage-accent,#2563eb);--spd-part-2:#00a383;--spd-part-3:#8a428e;--spd-other:#aeb3ba;
  --spd-over:var(--garage-over,#dc2626);--spd-over-deep:var(--garage-over-deep,#b32020);--spd-over-warm:var(--garage-over-warm,#f05a28);--spd-over-high:var(--garage-over-high,#fb923c);--spd-over-tip:var(--garage-over-tip,#fdba74);
  --spd-limit:var(--garage-text,#374151);--spd-hatch:var(--garage-axis,#c4c8cf);--spd-grid:var(--garage-grid,#eceef1);--spd-surface:var(--garage-surface,#ffffff);
  --spd-part-2-deep:#065f52;--spd-part-2-low:#03806b;--spd-part-2-high:#2fb67a;--spd-part-2-tip:#d9f99d;--spd-part-3-deep:#4a1d55;--spd-part-3-low:#6d2f75;--spd-part-3-high:#c56cc0;--spd-part-3-tip:#f5c6ef;
  --spd-ramp-deep:var(--garage-ramp-deep,#4347c9);--spd-ramp-low:var(--garage-ramp-low,#3f52e0);--spd-ramp-high:var(--garage-ramp-high,#0369a1);--spd-ramp-tip:var(--garage-ramp-tip,#67e8f9);--spd-deep-bands:1;--spd-band-lit:#ffffff;--spd-band-dither:#172554;--spd-band-glow:#0e9fbf;--spd-cap-hot:#172554;--spd-sheen-deep:#3730a3;--spd-sheen-high:#22d3ee;--spd-sheen-tip:#cffafe;
  --spd-glow-low:var(--garage-glow-low,#4a45d8);--spd-glow-mid:var(--garage-glow-mid,#5b5ef0);--spd-glow-high:var(--garage-glow-high,#0e9fbf);--spd-glow-hot:var(--garage-glow-hot,#1e1b4b);--spd-twinkle:var(--spd-glow-high);--spd-glow-base:.5;--spd-glow-floor:.7;--spd-glow-violet-floor:.7;--spd-glow-track:.2;
  --spd-text:var(--garage-text,#374151);--spd-text-muted:var(--garage-text-muted,#6b7280);--spd-text-strong:var(--garage-text-strong,#111827);--spd-tip-bg:var(--garage-tip-bg,#ffffff);--spd-tip-text:var(--garage-tip-text,#111827);--spd-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.spd{${litCss("spd")};--spd-grain:url("${GRAIN.mid}");--spd-grain-quiet:url("${GRAIN.quiet}");${swatchCss("solid")};--spd-x:1;--spd-dir:to right;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--spd-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.spd:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--spd-part-1);border-radius:var(--garage-radius,8px)}
.spd:dir(rtl){--spd-x:-1;--spd-dir:to left}
.spd-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--garage-list-gap,8px) var(--garage-legend-gap,16px);margin:0 0 var(--garage-legend-space,16px)}
.spd-legend{display:flex;flex-wrap:wrap;gap:var(--garage-list-gap,8px) var(--garage-legend-gap,16px);margin:0;padding:0;list-style:none;color:var(--spd-text-muted)}
.spd-legend li{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.spd-legend i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.spd-switch{display:flex;flex:none;border:2px solid var(--spd-grid);border-radius:999px;background:var(--spd-grid)}
.spd-switch button{position:relative;height:20px;padding:0 var(--garage-control-gap,8px);border:0;border-radius:999px;background:transparent;color:var(--spd-text-muted);font:inherit;cursor:pointer;transition:color var(--garage-duration-state,.15s) ease,background-color var(--garage-duration-state,.15s) ease}
.spd-switch button::before{content:"";position:absolute;inset:-2px 0}
.spd-switch button:hover{color:var(--spd-text)}
.spd-switch button[aria-checked=true]{background:var(--spd-surface);color:var(--spd-text-strong)}
.spd-switch button:focus-visible{outline:none;box-shadow:0 0 0 var(--garage-ring,2px) var(--spd-part-1)}
.spd-limit{position:relative;height:16px;margin-bottom:var(--garage-label-gap,4px);color:var(--spd-text-muted);white-space:nowrap}
.spd-limit span{position:absolute;top:0;transform:translateX(calc(var(--spd-x) * -50%))}
.spd-limit .spd-at-start{transform:none}
.spd-limit .spd-at-end{transform:translateX(calc(var(--spd-x) * -100%))}
.spd-empty{margin:0;color:var(--spd-text-muted)}
.spd-rows{display:grid;gap:var(--garage-row-gap,12px);margin:0;padding:0;list-style:none}
.spd-row{position:relative}
.spd-head{display:flex;justify-content:space-between;align-items:baseline;gap:var(--garage-value-gap,12px);margin-bottom:var(--garage-label-gap,4px)}
.spd-name{min-width:0;overflow-wrap:anywhere}
.spd-val{flex:none}
.spd-num{font-variant-numeric:tabular-nums}
.spd-p{font-variant-numeric:normal}
.spd-total{padding-top:var(--garage-row-gap,12px);border-top:var(--garage-stroke-hair,1px) solid var(--spd-grid)}
.spd-total .spd-name,.spd-total .spd-val,.spd-on .spd-name{font-weight:var(--garage-weight-strong,600);color:var(--spd-text-strong)}
.spd-bar{position:relative;height:var(--garage-bar,16px);transition:opacity var(--garage-duration-state,.15s) ease}
.spd-some .spd-row:not(.spd-on) .spd-bar{opacity:var(--garage-dim,.35)}
.spd-run{position:absolute;top:0;bottom:0;transition:width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),left var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),right var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.spd-seg{position:absolute;top:0;bottom:0;inset-inline-start:0;transition:width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),left var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),right var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.spd-hatch{position:absolute;top:0;bottom:0;inset-inline-end:0;background:repeating-linear-gradient(135deg,var(--spd-hatch) 0 var(--garage-stroke-hair,1px),transparent 0 5px)}
.spd-tick{position:absolute;top:-3px;bottom:-3px;width:0;margin-inline-start:calc(var(--garage-stroke-hair,1px) / -2);border-inline-start:var(--garage-stroke-hair,1px) dashed var(--spd-limit)}
.spd-dither{${swatchCss("dither")}}
.spd-glow{${swatchCss("glow")}}
.spd-solid .spd-seg-lit{container-type:size}
.spd-solid .spd-seg-lit::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--spd-fill)}
.spd-solid .spd-seg::after{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--spd-grain-quiet);mix-blend-mode:overlay}
.spd-solid .spd-seg-lit::after{background:var(--spd-grain)}
.spd-bar:has(.spd-fx) .spd-seg{opacity:0}
.spd-fx{position:absolute;top:0;inset-inline-start:0;overflow:visible;transition:filter var(--garage-duration-state,.15s) ease}
.spd-on .spd-fx-glow{--spd-bloom:1;filter:brightness(var(--spd-lift-lit)) saturate(var(--spd-lift-sat))}
.spd:dir(rtl) .spd-fx{transform:scaleX(-1)}
${bandCss("spd", "x", 48, "long")}
.spd-band{--spd-band-thick:var(--garage-bar,16px)}
i.spd-band{position:absolute;inset:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--spd-band-lit) 62%,transparent)}
.spd:dir(rtl) i.spd-band{--spd-band-angle:calc(270deg - var(--spd-band-lean))}
.spd-end{border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.spd-wait .spd-run{clip-path:inset(0 100% 0 0)}
.spd-play .spd-run{animation:spd-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.spd-play.spd-running .spd-rows-step .spd-row:nth-last-child(2) .spd-run{animation:spd-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both,spd-pulse var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
@keyframes spd-pulse{from{opacity:var(--garage-pulse,.35)}to{opacity:1}}
.spd .spd-twinkle{pointer-events:none;opacity:0;fill:var(--spd-twinkle);animation:spd-twinkle var(--garage-duration-pulse,1.1s) ease}
.spd-away .spd-twinkle{animation:none}
@keyframes spd-twinkle{50%{opacity:1}}
@keyframes spd-grow{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.spd-wait:dir(rtl) .spd-run{clip-path:inset(0 0 0 100%)}
.spd-play:dir(rtl) .spd-run{animation-name:spd-grow-rtl}
@keyframes spd-grow-rtl{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){
  .spd-wait .spd-run,.spd-wait:dir(rtl) .spd-run{clip-path:none}
  .spd-play .spd-run,.spd-play:dir(rtl) .spd-run,.spd-play.spd-running .spd-rows-step .spd-row:nth-last-child(2) .spd-run{animation:none}
  .spd-bar,.spd-run,.spd-seg,.spd-fx,.spd-switch button{transition:none}
  .spd .spd-twinkle{display:none}
  .spd-band{display:none}
}
.spd-tip{position:absolute;z-index:2;bottom:calc(100% + var(--garage-tip-offset,12px));pointer-events:none;transform:translateX(calc(var(--spd-x) * -50%));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--spd-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--spd-tip-bg);color:var(--spd-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.spd-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.spd-tip-title{opacity:var(--garage-tip-note,.6)}
.spd-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.spd-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.spd-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal;font-variant-numeric:tabular-nums}
.spd-tip.spd-tip-below{bottom:auto;top:calc(100% + var(--garage-tip-offset,12px))}
.spd-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.spd-tip small.spd-ink{opacity:1}
.spd-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.spd-dark .spd,.spd.spd-dark,.spd-dark .spd-theme,.spd-theme.spd-dark,.dark .spd,.dark .spd-theme,.spd.spd-glow){
  --spd-bloom:.85;--spd-lift-lit:1.12;--spd-lift-sat:1.1;
  --spd-part-1:var(--garage-accent-dark,#4f8ff7);--spd-part-2:#14ab8d;--spd-part-3:#9e4f98;--spd-other:#4e535c;
  --spd-over:var(--garage-over-dark,#ef4444);--spd-over-deep:var(--garage-over-deep-dark,#a31919);--spd-over-warm:var(--garage-over-warm-dark,#f8572f);--spd-over-high:var(--garage-over-high-dark,#ffab5c);--spd-over-tip:var(--garage-over-tip-dark,#ffcf8a);
  --spd-limit:var(--garage-text-dark,#d1d5db);--spd-hatch:var(--garage-axis-dark,#4b5058);--spd-grid:var(--garage-grid-dark,#26282c);--spd-surface:var(--garage-surface-dark,#1a1b1e);
  --spd-part-2-deep:#0d5a4f;--spd-part-2-low:#10826f;--spd-part-2-high:#9be07a;--spd-part-2-tip:#e6fbb5;--spd-part-3-deep:#4a1f55;--spd-part-3-low:#743a77;--spd-part-3-high:#e08ad0;--spd-part-3-tip:#ffd6f3;
  --spd-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--spd-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--spd-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--spd-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--spd-deep-bands:1.3;--spd-band-lit:#e6fbff;--spd-band-dither:#e6fbff;--spd-band-glow:#d6f7ff;--spd-cap-hot:#ffffff;--spd-sheen-deep:#2b318f;--spd-sheen-high:#7fe0fa;--spd-sheen-tip:#e6fbff;
  --spd-glow-low:var(--garage-glow-low-dark,#3536a8);--spd-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--spd-glow-high:var(--garage-glow-high-dark,#67d4f0);--spd-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--spd-twinkle:color-mix(in oklab,var(--spd-glow-high),#fff 85%);--spd-glow-base:.28;--spd-glow-floor:.5;--spd-glow-violet-floor:.62;--spd-glow-track:.26;
  --spd-text:var(--garage-text-dark,#d1d5db);--spd-text-muted:var(--garage-text-muted-dark,#9ca3af);--spd-text-strong:var(--garage-text-strong-dark,#f9fafb);--spd-tip-bg:var(--garage-tip-bg-dark,#232428);--spd-tip-text:var(--garage-tip-text-dark,#f3f4f6);--spd-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.spd.spd-glow:not(.dark *,.spd-dark *,.spd-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--spd-surface)}
@media (forced-colors:active){
.spd{--garage-dim:1!important;--garage-tip-note:1!important}
.spd,.spd-theme{--spd-part-1:Highlight!important;--spd-part-2:CanvasText!important;--spd-part-3:LinkText!important;--spd-other:GrayText!important;--spd-over:LinkText!important;--spd-over-deep:LinkText!important;--spd-over-warm:LinkText!important;--spd-over-high:LinkText!important;--spd-over-tip:LinkText!important;--spd-limit:CanvasText!important;--spd-hatch:GrayText!important;--spd-grid:GrayText!important;--spd-surface:Canvas!important;--spd-part-2-deep:CanvasText!important;--spd-part-2-low:CanvasText!important;--spd-part-2-high:CanvasText!important;--spd-part-2-tip:CanvasText!important;--spd-part-3-deep:LinkText!important;--spd-part-3-low:LinkText!important;--spd-part-3-high:LinkText!important;--spd-part-3-tip:LinkText!important;--spd-ramp-deep:Highlight!important;--spd-ramp-low:Highlight!important;--spd-ramp-high:Highlight!important;--spd-ramp-tip:Highlight!important;--spd-sheen-deep:Highlight!important;--spd-band-lit:Highlight!important;--spd-band-dither:Highlight!important;--spd-band-glow:Highlight!important;--spd-cap-hot:CanvasText!important;--spd-sheen-high:Highlight!important;--spd-sheen-tip:Highlight!important;--spd-glow-low:Highlight!important;--spd-glow-mid:Highlight!important;--spd-glow-high:Highlight!important;--spd-glow-hot:Highlight!important;--spd-twinkle:Highlight!important;--spd-text:CanvasText!important;--spd-text-muted:CanvasText!important;--spd-text-strong:CanvasText!important;--spd-tip-bg:Canvas!important;--spd-tip-text:CanvasText!important;--spd-tip-border:CanvasText!important}
.spd{forced-color-adjust:none}
.spd-fx,.spd-band,.spd-seg::before,.spd-seg::after{display:none}
.spd-bar:has(.spd-fx) .spd-seg{opacity:1}
.spd-switch button[aria-checked=true]{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;