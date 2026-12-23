"use client";
// Context · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/context

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

// Visual options: the cell generator is the same code as in the bar, column and line chart.

/** How the marks are filled: solid (the default, smooth with film grain), dither (2px squares, denser toward the value) or glow (4px cells, brighter toward the value, the lit mark blooming). */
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

/** Solid's grain: film grain as one tile of SVG noise, shared by every mark instead of a filter on each. `mid` over the lit and red marks, `quiet` over the gray ones. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

/** [where along the mark, half-width as a share of its length, half-width cap in px, colour, opacity, tilt] */
type Band = readonly [number, number, number, "deep" | "high" | "tip", number, number];
/** Solid's slanted bands: deep near the base, cyan past the middle, pale at the value. A deep band is `--ctx-deep-bands` times stronger in dark. */
const BANDS: readonly Band[] = [[0.14, 0.22, 70, "deep", 0.2, 0.06], [0.62, 0.2, 60, "high", 0.36, -0.06], [0.9, 0.12, 38, "tip", 0.5, 0.04]];

/** Solid for the lit mark along `axis`: the bar chart's five-step ramp with its three slanted bands. The mark sizes itself as a container (cqw, cqh). */
function solidOf(axis: "x" | "y"): string {
  const [long, thick, dir, turn] = axis === "x" ? ["100cqw", "100cqh", "to right", 90] : ["100cqh", "100cqw", "to top", 0];
  const bands = BANDS.map(([u, share, cap, name, alpha, tilt]) => {
    const t = 0.55 + tilt;
    const deg = +(turn + (t * 180) / Math.PI).toFixed(2);
    const s = `${thick} * ${+(Math.sin(t) / 2).toFixed(4)} + ${long} * ${+(u * Math.cos(t)).toFixed(4)}`;
    const h = `min(${cap}px, ${long} * ${share})`;
    const strength = name === "deep" ? `calc(${alpha * 100}% * var(--ctx-deep-bands))` : `${alpha * 100}%`;
    return `linear-gradient(${deg}deg,transparent calc(${s} - ${h}),color-mix(in srgb,var(--ctx-sheen-${name}) ${strength},transparent) calc(${s}),transparent calc(${s} + ${h}))`;
  }).join(",");
  return `${bands},linear-gradient(${dir},var(--ctx-ramp-deep),var(--ctx-ramp-low) 40%,var(--ctx-highlight) 75%,var(--ctx-ramp-high) 95%,var(--ctx-ramp-tip))`;
}
// Visual options: end

/** What a mark is: in use (gray), picked to go or growing fastest (the accent), past the point (red), or a turn that still fits (faint). */
type Role = "rest" | "lit" | "over" | "ghost";
const v = (name: string) => `var(--ctx-${name})`;
/** Opacity of the cells dither leaves out, and of a turn that still fits. */
const UNDER = 0.14;
/** In glow, the share of the lit mark's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };

/** A dither or glow fill for one mark, `w` by `h` px. Bars grow along x; columns grow up. */
function CellsSvg({ look, role, w, h, seed, axis, cap, id }: { look: "dither" | "glow"; role: Role; w: number; h: number; seed: number; axis: "x" | "y"; cap: boolean; id: string }) {
  const glow = look === "glow";
  const ghost = role === "ghost";
  const r = ghost ? "rest" : role;
  const [across, reach] = axis === "x" ? [h, w] : [w, h];
  const { size, step, cells } = visualCells({ look, role: r, across, reach, seed, dense: ghost ? 0 : 1, under: !glow });
  const at = axis === "x" ? (c: Cell) => [c.a, c.c] as const : (c: Cell) => [c.c, h - c.a - size] as const;
  type G = { k: number; n: number; g: number; spark: number; lit: boolean; cells: Cell[] };
  const groups = new Map<string, G>();
  for (const cell of cells) {
    const k = !glow ? 1 : cell.lit ? Math.round(cell.k * 10) / 10 : Math.round(cell.k * 20) / 20;
    const n = Math.round(cell.n * 10) / 10;
    const g = r === "lit" && !glow ? Math.round(cell.g * 16) / 16 : r === "over" ? Math.round(cell.g * 8) / 8 : 0;
    const key = `${k} ${n} ${g} ${cell.spark} ${cell.lit}`;
    const group = groups.get(key) ?? { k, n, g, spark: cell.spark, lit: cell.lit, cells: [] };
    group.cells.push(cell);
    groups.set(key, group);
  }
  const fill = (G: G) => {
    if (ghost || r === "rest") return v("bar");
    if (!glow && r === "over") return G.g < 0.5 ? mix(v("over"), v("over-warm"), G.g * 2) : mix(v("over-warm"), v("over-high"), G.g * 2 - 1);
    if (glow && r === "over") return G.spark ? v("glow-flare") : G.g < 0.55 ? mix(v("over-deep"), v("over"), G.g / 0.55) : mix(v("over"), v("over-high"), (G.g - 0.55) / 0.45);
    if (!glow) {
      // dither's blue runs the five steps at 0, 35, 65, 85 and 100%
      const stops = [0, 0.35, 0.65, 0.85, 1], cs = [v("ramp-deep"), v("ramp-low"), v("highlight"), v("ramp-high"), v("ramp-tip")];
      let i = 0;
      while (i < 3 && G.g > stops[i + 1]) i++;
      return mix(cs[i], cs[i + 1], (G.g - stops[i]) / (stops[i + 1] - stops[i]));
    }
    if (!G.lit) return v("glow-low");
    if (G.spark) return G.spark === 2 ? v("glow-hot") : G.spark === 3 ? v("glow-violet") : v("glow-spark");
    const t = G.k;
    return t < 0.55 ? mix(v("glow-low"), v("glow-mid"), t / 0.55) : mix(v("glow-mid"), v("glow-high"), t < 0.8 ? ((t - 0.55) / 0.25) * 0.4 : 0.4 + ((t - 0.8) / 0.2) * 0.6);
  };
  const opacity = (G: G) => {
    if (ghost) return `${UNDER}`;
    if (!glow) return G.lit ? undefined : `${UNDER}`;
    if (r === "rest") return `${+(0.38 + 0.62 * G.k).toFixed(3)}`;
    if (!G.lit) return v("glow-track");
    const o = `calc(min(1, ${v("glow-base")} + ${+(0.8 * G.k).toFixed(2)}) * (${v("glow-floor")} + (1 - ${v("glow-floor")}) * ${G.n}))`;
    return G.spark === 3 ? `max(${v("glow-violet-floor")}, ${o})` : o;
  };
  const draw = (gs: G[]) => gs.map((G) => (
    <path key={`${G.k} ${G.n} ${G.g} ${G.spark} ${G.lit}`} d={cellPath(G.cells, size, at, glow)} shapeRendering={glow ? undefined : "crispEdges"} style={{ fill: fill(G), fillOpacity: opacity(G) }} />
  ));
  const all = [...groups.values()];
  const bloom = glow && !ghost && r !== "rest";
  const capFill = r === "over" ? v("over-high") : r === "rest" ? v("bar") : glow ? v("glow-high") : v("ramp-tip");
  const place = (c: Cell) => [Math.floor(c.c / step), c.a / step] as const;
  const picked = glow && r === "lit" ? cells.filter((c) => c.lit && noise(place(c)[0] + 41, place(c)[1] + 53, 0) < TWINKLE.share) : [];
  const twinkles = picked.length === 0 ? [] : Array.from({ length: TWINKLE.phases }, (_, i) => {
    const steps = new Map<number, Cell[]>();
    for (const c of picked) {
      if (Math.floor(noise(place(c)[0] + 5, place(c)[1] + 11, 0) * TWINKLE.phases) !== i) continue;
      const k = Math.round(c.k * 10) / 10;
      steps.set(k, [...(steps.get(k) ?? []), c]);
    }
    if (steps.size === 0) return null;
    const paths = [...steps].map(([k, cs]) => <path key={k} d={cellPath(cs, size, at, true)} style={{ fillOpacity: `calc(${v("glow-base")} + ${+(0.8 * k).toFixed(2)})` }} />);
    return (
      <svg key={`${i} ${w} ${h}`} className="ctx-fx ctx-twinkle" width={w} height={h} aria-hidden="true" style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
        <g filter={`url(#${id}b)`} style={{ opacity: v("bloom") }}>{paths}</g>
        {paths}
      </svg>
    );
  });
  return (
    <>
    <svg className="ctx-fx" width={w} height={h} aria-hidden="true">
      {bloom && <filter id={`${id}b`} x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation={3} /></filter>}
      {bloom ? (
        <>
          {draw(all.filter((G) => !G.lit))}
          <use href={`#${id}`} filter={`url(#${id}b)`} style={{ opacity: v("bloom") }} />
          <g id={id}>{draw(all.filter((G) => G.lit))}</g>
        </>
      ) : draw(all)}
      {cap && (axis === "x" ? <rect x={w - GAP} y={0} width={GAP} height={h} style={{ fill: capFill }} /> : <rect x={0} y={0} width={w} height={GAP} style={{ fill: capFill }} />)}
    </svg>
    {twinkles}
    </>
  );
}

/** px of page between two parts of a bar, and the cap at its end. */
const GAP = 2;
/** px between two columns. */
const COL_GAP = 3;
/** The bar's thickness, as the bar token. */
const BAR_H = 16;
/** The plot's height for the whole window, and the row of turn numbers under it. */
const PLOT_H = 120;
const AXIS_H = 24;
/** The narrowest a turn that still fits is drawn, in px; any thinner and the turns are left out. */
const MIN_GHOST = 4;
/** The narrowest step a column takes before older turns drop off the start of the plot. */
const MIN_STEP = 6;
/** The turns the pace is read over, when you pass turns and no pace. */
const PACE_TURNS = 5;
/** At this many turns left or more it is plenty of room: Summarise now steps back to a secondary button. */
const PLENTY = 10;
/** The most turns still to come the plot draws. */
const AHEAD = 8;
/** The least room between two turn numbers under the plot, in px. */
const LABEL_ROOM = 56;

/** One kind of thing in the window: always there, the conversation, files, tool results. `perTurn` is how fast it grows. */
export type ContextKind = { name: string; tokens: number; note?: string; perTurn?: number };
/** One thing that can go: a tool result nobody reads, a file read twice, a connector not used. */
export type ContextItem = { id: string; name: string; tokens: number; note?: string; turn?: number };
/** The three views: what can go, by kind, by turn. */
export type ContextView = "items" | "kind" | "turn";

/** Where the window stands: in use, left before summarising (negative past it), the pace, and the turns that still fit. */
export function room(o: { kinds: readonly ContextKind[]; limit: number; turns?: readonly number[]; pace?: number; freed?: number }) {
  const used = o.kinds.reduce((n, k) => n + Math.max(0, k.tokens || 0), 0) - (o.freed ?? 0);
  const t = o.turns ?? [];
  const back = Math.min(PACE_TURNS, t.length - 1);
  const pace = o.pace ?? (back > 0 ? (t[t.length - 1] - t[t.length - 1 - back]) / back : undefined);
  const left = o.limit - used;
  const turnsLeft = pace && pace > 0 ? Math.max(0, Math.floor(left / pace)) : undefined;
  return { used, left, pace: pace && pace > 0 ? pace : undefined, turnsLeft, past: left < 0, plenty: turnsLeft != null && turnsLeft >= PLENTY };
}

/** The turn that added the most, and how much, from the window after each turn. */
export function peak(turns: readonly number[]): { turn: number; added: number } | undefined {
  let best: { turn: number; added: number } | undefined;
  for (let i = 1; i < turns.length; i++) if (!best || turns[i] - turns[i - 1] > best.added) best = { turn: i + 1, added: turns[i] - turns[i - 1] };
  return best;
}

/** A sentence as parts: the odd ones are bold. */
type Parts = readonly string[];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Every word the component draws or says. Pass any of them as labels to rename or translate. Sentences come as parts, the odd ones bold. */
export type ContextLabels = {
  /** The component's name for screen readers, and the switch with its three choices. */
  name: string;
  view: string;
  items: string;
  kind: string;
  turn: string;
  /** Tokens as written: 152000 is "152K". */
  tokens: (n: number) => string;
  /** The two bars in What can go. */
  now: string;
  after: string;
  /** The point where older messages are summarised, with what is left or past. */
  limit: (at: string, rest?: string) => string;
  toGo: (n: string) => string;
  pastBy: (n: string) => string;
  /** Room left: turns when there is a pace, else tokens. */
  room: (o: { turns?: number; left: string; plenty: boolean }) => Parts;
  /** Past the point: the next turn summarises first. */
  past: (o: { over: string; through?: number; fix: boolean }) => Parts;
  /** With some picked to go: the room after, then the room now. */
  picked: (o: { count: number; turns?: number; left: string; past?: string; now: string }) => Parts;
  /** By kind: the kind that grows fastest, and by how much a turn. */
  fastest: (name: string, perTurn: string) => string;
  growing: (perTurn: string) => string;
  /** By turn: the turn that added the most. */
  most: (turn: number, added: string) => string;
  /** Under the plot: turn numbers, and the turn now. */
  turnAxis: (n: number) => string;
  turnNow: (n: number) => string;
  inTurn: (n: number) => string;
  grew: (n: string) => string;
  /** What one item frees: turns when there is a pace, else tokens. */
  gain: (o: { turns?: number; tokens: string }) => string;
  /** Just summarised. */
  summarised: (o: { at: number; through: number; size: string; turns?: number; left: string }) => Parts;
  /** The footer's offer: what Summarise now frees. */
  offer: (o: { through: number; frees: string; turns?: number; keep?: number; instead: boolean }) => string;
  remove: (count: number) => string;
  summarise: string;
  viewSummary: string;
};

const fitWord = (turns?: number, left?: string) => (turns != null ? `about ${plural(turns, "more turn", "more turns")}` : `${left} to go`);

export const CONTEXT_LABELS: ContextLabels = {
  name: "Context",
  view: "Show",
  items: "What can go",
  kind: "By kind",
  turn: "By turn",
  tokens: (n) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}K` : `${Math.round(n)}`),
  now: "Now",
  after: "After",
  limit: (at, rest) => (rest ? `Summarised at ${at} · ${rest}` : `Summarised at ${at}`),
  toGo: (n) => `${n} to go`,
  pastBy: (n) => `${n} past`,
  room: ({ turns, left, plenty }) => {
    const tail = turns != null ? " fit before older messages are summarised." : " before older messages are summarised.";
    if (plenty) return ["", "Plenty of room.", ` About ${plural(turns!, "more turn", "more turns")}${tail}`];
    return ["", turns != null ? `About ${plural(turns, "more turn", "more turns")}` : `${left} to go`, tail];
  },
  past: ({ over, through, fix }) => ["", `${over} past the point.`, ` The next turn starts by summarising ${through ? `turns 1 to ${through}` : "older messages"}.${fix ? " Removing what can go brings it back under." : ""}`],
  picked: ({ count, turns, left, past, now }) => {
    const lead = `With ${count === 1 ? "this one" : `these ${count}`} gone, `;
    if (past) return [lead, `still ${past} past the point.`, ` Now it is ${now}.`];
    return [lead, fitWord(turns, left), `${turns != null ? " fit" : ""} before older messages are summarised. Now it is ${now}.`];
  },
  fastest: (name, perTurn) => ` ${name} grow fastest, about ${perTurn} a turn.`,
  growing: (perTurn) => `growing fastest, +${perTurn} a turn`,
  most: (turn, added) => ` Turn ${turn} added the most, ${added}.`,
  turnAxis: (n) => `Turn ${n}`,
  turnNow: (n) => `${n}, now`,
  inTurn: (n) => `turn ${n}`,
  grew: (n) => `+${n}`,
  gain: ({ turns, tokens }) => (turns != null && turns >= 1 ? `+${plural(turns, "turn", "turns")}` : `+${tokens}`),
  summarised: ({ at, through, size, turns, left }) => ["", `Summarised at turn ${at}.`, ` Turns 1 to ${through} are now a ${size} summary, and ${fitWord(turns, left)} ${turns != null ? "fit" : "are left"}.`],
  offer: ({ through, frees, turns, keep, instead }) =>
    `Summarising turns 1 to ${through}${instead ? " instead" : ""} frees about ${frees}${turns != null ? `, room for about ${plural(turns, "more turn", "more turns")}` : ""}.${keep ? ` The last ${plural(keep, "turn stays", "turns stay")} as ${keep === 1 ? "it is" : "they are"}.` : ""}`,
  remove: (count) => `Remove ${count} selected`,
  summarise: "Summarise now",
  viewSummary: "View summary",
};

export type ContextProps = {
  /** The model's context window, in tokens. */
  size: number;
  /** Where older messages are summarised, in tokens. The window's size by default. */
  limit?: number;
  /** What fills the window now, by kind. Their sum is what is in use. */
  kinds: readonly ContextKind[];
  /** Tokens in use after each turn, oldest first. Draws By turn, and gives the pace. */
  turns?: readonly number[];
  /** Tokens a turn adds. Read from the last five turns by default; with neither, the room is said in tokens. */
  pace?: number;
  /** What can go. Draws What can go, where the reader picks and removes. */
  items?: readonly ContextItem[];
  /** Ids picked to go at first. */
  defaultSelected?: readonly string[];
  /** What Summarise now does: summarise turns 1 to `through`, freeing `frees` tokens. */
  summarise?: { through: number; frees: number };
  /** It was just summarised: at turn `at`, turns 1 to `through` became a summary of `size` tokens. */
  summarised?: { at: number; through: number; size: number };
  /** The view shown first. What can go when there are items, else By kind. */
  defaultView?: ContextView;
  /** Remove the picked items. Draws the Remove button. */
  onRemove?: (ids: string[]) => void;
  /** Summarise now. Draws the button: the primary when the point is near. */
  onSummarise?: () => void;
  /** Open the summary that was just made. */
  onViewSummary?: () => void;
  /** Your own words: every label, sentence and button. */
  labels?: Partial<ContextLabels>;
  /** How the marks are filled: solid (the default), dither or glow. */
  visual?: Visual;
  className?: string;
};

const NONE: readonly ContextItem[] = [];
const pct = (n: number, max: number) => +((Math.max(0, n) / max) * 100).toFixed(3);
/** Bold parts: the odd ones. */
const say = (parts: Parts): ReactNode => parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p));

/** A part of a bar, from `a` to `b` tokens. */
type Piece = { a: number; b: number; role: Role };

/**
 * One bar on the window's scale: its pieces end to end with 2px between them, split where they
 * pass the point; then the turns that still fit at the pace, faint; the dashed tick at the point,
 * and the room past it hatched.
 */
function Bar({ pieces, size, limit, pace, look, w, id }: { pieces: readonly { tokens: number; role: Role }[]; size: number; limit: number; pace?: number; look: Visual; w: number; id: string }) {
  const out: Piece[] = [];
  let at = 0;
  for (const p of pieces) {
    if (p.tokens <= 0) continue;
    const a = at, b = at + p.tokens;
    at = b;
    if (a < limit && b > limit) out.push({ a, b: limit, role: p.role }, { a: limit, b, role: "over" });
    else out.push({ a, b, role: a >= limit ? "over" : p.role });
  }
  const end = at;
  const ghosts: Piece[] = [];
  if (pace && (!w || (pace / size) * w >= MIN_GHOST)) for (let t = 0; end + (t + 1) * pace <= limit; t++) ghosts.push({ a: end + t * pace, b: end + (t + 1) * pace, role: "ghost" });
  const fx = look === "solid" ? null : look;
  const px = (n: number) => (n / size) * w;
  const seg = (p: Piece, k: number, last: boolean) => {
    // a ghost gives up its gap at its start, a piece at its end; the piece at the tick gives none, so the tick sits on the join
    const lead = p.role === "ghost" ? GAP : 0;
    const trail = p.role !== "ghost" && !last && p.b !== limit ? GAP : 0;
    const wpx = Math.floor(px(p.b - p.a) - lead - trail);
    return (
      <span key={`${p.role}${k}`} className={`ctx-seg${last ? " ctx-end" : ""}${p.role === "ghost" ? " ctx-ghost" : ""}`} style={{ insetInlineStart: `calc(${pct(p.a, size)}% + ${lead}px)`, width: `max(0px, calc(${pct(p.b - p.a, size)}% - ${lead + trail}px))` }}>
        <i className={`ctx-mark ctx-${p.role}`} />
        {fx && wpx > 0 && <CellsSvg look={fx} role={p.role} w={wpx} h={BAR_H} seed={k + (p.role === "ghost" ? 40 : 0)} axis="x" cap={last} id={`${id}${p.role}${k}`} />}
      </span>
    );
  };
  return (
    <div className={`ctx-bar${fx ? " ctx-fxon" : ""}`} aria-hidden="true">
      <i className="ctx-hatch" style={{ insetInlineStart: `${pct(Math.max(limit, end), size)}%` }} />
      {out.map((p, k) => seg(p, k, k === out.length - 1))}
      {ghosts.map((p, k) => seg(p, k, false))}
      {limit < size && <i className="ctx-tick" style={{ insetInlineStart: `${pct(limit, size)}%` }} />}
    </div>
  );
}

/** The window after every turn: a column each, the one that added the most in the accent, the turns still to come faint, the point as a dashed line with the room above it hatched. */
function Plot({ turns, size, limit, pace, ahead, peakAt, look, w, id, t }: { turns: readonly number[]; size: number; limit: number; pace?: number; ahead: number; peakAt?: { turn: number; added: number }; look: Visual; w: number; id: string; t: ContextLabels }) {
  const fit = w ? Math.max(2, Math.floor(w / MIN_STEP) - ahead) : turns.length;
  const from = Math.max(0, turns.length - fit);
  const last = turns[turns.length - 1] ?? 0;
  const cols = [
    ...turns.slice(from).map((n, i) => ({ n, turn: from + i + 1, role: (from + i + 1 === peakAt?.turn ? "lit" : n > limit ? "over" : "rest") as Role })),
    ...Array.from({ length: ahead }, (_, i) => ({ n: last + (i + 1) * (pace ?? 0), turn: turns.length + i + 1, role: "ghost" as Role })),
  ];
  const step = 100 / cols.length;
  const cw = w ? Math.max(1, Math.floor(w / cols.length) - COL_GAP) : 0;
  const y = (n: number) => PLOT_H - (Math.min(n, size) / size) * PLOT_H;
  const fx = look === "solid" ? null : look;
  // turn numbers under the plot, the turn now first, each kept only with room beside the ones kept
  const marks: { i: number; text: string }[] = [];
  const now = turns.length - 1 - from;
  const want = [{ i: now, text: t.turnNow(turns.length) }, { i: 0, text: t.turnAxis(from + 1) }, ...(peakAt && peakAt.turn - 1 >= from ? [{ i: peakAt.turn - 1 - from, text: `${peakAt.turn}` }] : []), ...(ahead ? [{ i: cols.length - 1, text: `${cols[cols.length - 1].turn}` }] : [])];
  for (const m of want) if (!marks.some((k) => Math.abs(k.i - m.i) * (w / cols.length || MIN_STEP) < LABEL_ROOM)) marks.push(m);
  const centre = (i: number) => `calc(${+(step * i).toFixed(3)}% + ${(w ? cw : 0) / 2}px)`;
  const pk = peakAt ? peakAt.turn - 1 - from : -1;
  return (
    <div className={`ctx-plot${fx ? " ctx-fxon" : ""}`} style={{ height: PLOT_H + AXIS_H }} aria-hidden="true">
      {limit < size && <i className="ctx-phatch" style={{ height: y(limit) }} />}
      {cols.map((c, i) => (
        <span key={i} className={`ctx-col${c.role === "ghost" ? " ctx-ghost" : ""}`} style={{ insetInlineStart: `${+(step * i).toFixed(3)}%`, width: w ? cw : `calc(${+step.toFixed(3)}% - ${COL_GAP}px)`, bottom: AXIS_H, height: PLOT_H - y(c.n) }}>
          <i className={`ctx-mark ctx-${c.role}`} />
          {fx && cw > 0 && PLOT_H - y(c.n) >= 1 && <CellsSvg look={fx} role={c.role} w={cw} h={Math.round(PLOT_H - y(c.n))} seed={i} axis="y" cap={c.role !== "ghost"} id={`${id}c${i}`} />}
        </span>
      ))}
      {limit < size && <i className="ctx-line" style={{ top: y(limit) }} />}
      <i className="ctx-base" style={{ bottom: AXIS_H }} />
      {limit < size && <span className="ctx-t ctx-t-start" style={{ top: y(limit) }}>{t.limit(t.tokens(limit))}</span>}
      {pk >= 0 && peakAt && <span className="ctx-t ctx-peak" style={{ insetInlineStart: centre(pk), bottom: AXIS_H + PLOT_H - y(cols[pk].n) }}>{t.grew(t.tokens(peakAt.added))}</span>}
      {marks.map((m) => (
        <span key={m.i} className={`ctx-t ctx-x${m.i === 0 ? " ctx-t-start" : m.i === cols.length - 1 ? " ctx-t-end" : ""}`} style={m.i === 0 || m.i === cols.length - 1 ? undefined : { insetInlineStart: centre(m.i) }}>{m.text}</span>
      ))}
    </div>
  );
}

const CHECK = "M3.5 8.5l3 3 6-7";

export function Context({ size, limit: limitProp, kinds, turns, pace: paceProp, items = NONE, defaultSelected, summarise, summarised, defaultView, onRemove, onSummarise, onViewSummary, labels, visual = "solid", className }: ContextProps) {
  const t = labels ? { ...CONTEXT_LABELS, ...labels } : CONTEXT_LABELS;
  const limit = limitProp != null && limitProp > 0 && limitProp <= size ? limitProp : size;
  const views: ContextView[] = [...(items.length ? ["items" as const] : []), "kind", ...(turns && turns.length > 1 ? ["turn" as const] : [])];
  const [view, setView] = useState<ContextView>(defaultView && views.includes(defaultView) ? defaultView : views[0]);
  const shown = views.includes(view) ? view : views[0];
  const [picked, setPicked] = useState<readonly string[]>(defaultSelected ?? []);
  const wrap = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const now = room({ kinds, limit, turns, pace: paceProp });
  const pace = now.pace;
  const tk = t.tokens;
  const sel = items.filter((x) => picked.includes(x.id));
  const freed = sel.reduce((n, x) => n + x.tokens, 0);
  const after = room({ kinds, limit, turns, pace: paceProp, freed });
  const canFix = now.past && items.reduce((n, x) => n + x.tokens, 0) >= -now.left;

  // the sentence: just summarised, past the point, or the room left; then what this view adds
  const base: Parts = summarised
    ? t.summarised({ at: summarised.at, through: summarised.through, size: tk(summarised.size), turns: now.turnsLeft, left: tk(now.left) })
    : now.past
      ? t.past({ over: tk(-now.left), through: summarise?.through, fix: canFix })
      : t.room({ turns: now.turnsLeft, left: tk(now.left), plenty: now.plenty });
  const fast = kinds.reduce<ContextKind | undefined>((b, k) => (k.perTurn && k.perTurn > (b?.perTurn ?? 0) ? k : b), undefined);
  const top = turns ? peak(turns) : undefined;
  let sentence: Parts = base;
  if (shown === "items" && sel.length && !summarised) {
    const nowWord = now.past ? t.pastBy(tk(-now.left)) : now.turnsLeft != null ? `${now.turnsLeft}` : tk(now.left);
    sentence = t.picked({ count: sel.length, turns: after.past ? undefined : after.turnsLeft, left: tk(after.left), past: after.past ? tk(-after.left) : undefined, now: nowWord });
  } else if (shown === "kind" && fast && !summarised) sentence = [...base.slice(0, -1), base[base.length - 1] + t.fastest(fast.name, tk(fast.perTurn!))];
  else if (shown === "turn" && top && !summarised) sentence = [...base.slice(0, -1), base[base.length - 1] + t.most(top.turn, tk(top.added))];
  const text = sentence.join("");
  // said once it changes, as the reader picks: an answer that loads finished says nothing
  const [first] = useState(text);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el || visual !== "glow") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [visual]);

  const leftWord = (r: { left: number }) => (r.left < 0 ? t.pastBy(tk(-r.left)) : t.toGo(tk(r.left)));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const ahead = pace && !now.past ? Math.min(AHEAD, now.turnsLeft ?? 0) : 0;

  const viewKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // ← and → follow the reading direction: on a right-to-left page ← is the next view
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight") ? 1 : e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
    const go = e.key === "Home" ? views[0] : e.key === "End" ? views[views.length - 1] : step ? views[(views.indexOf(shown) + step + views.length) % views.length] : null;
    if (!go) return;
    e.preventDefault();
    setView(go);
    (e.currentTarget.querySelector(`[data-view="${go}"]`) as HTMLElement | null)?.focus();
  };

  const removing = shown === "items" && onRemove && sel.length > 0;
  const urgent = now.past || !now.plenty;
  const offer = summarise && !summarised ? t.offer({ through: summarise.through, frees: tk(summarise.frees), turns: pace ? Math.max(0, Math.floor((now.left + summarise.frees) / pace)) : undefined, keep: turns ? turns.length - summarise.through : undefined, instead: shown === "items" && sel.length > 0 }) : "";
  const hasFoot = offer || removing || (onSummarise && !summarised) || (summarised && onViewSummary);
  const cls = ["ctx", `ctx-${visual}`, visual === "glow" && away ? "ctx-away" : "", className ?? ""].filter(Boolean).join(" ");
  const sorted = [...kinds].filter((k) => k.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  const grew = items.filter((x) => x.turn != null).sort((a, b) => b.tokens - a.tokens).slice(0, 3);

  return (
    <div ref={wrap} className={cls} role="group" aria-label={t.name}>
      <style href="ctx-context" precedence="default">{CONTEXT_CSS}</style>
      <p className="ctx-say">{say(sentence)}</p>
      <span className="ctx-sr" aria-live="polite">{text !== first ? text : ""}</span>
      {views.length > 1 && (
        <div className="ctx-switch" role="radiogroup" aria-label={t.view} onKeyDown={viewKey}>
          {views.map((x) => (
            <button key={x} type="button" role="radio" data-view={x} aria-checked={shown === x} tabIndex={shown === x ? 0 : -1} onClick={() => setView(x)}>
              {t[x]}
            </button>
          ))}
        </div>
      )}

      {shown === "items" && (
        <div className="ctx-view">
          <div className="ctx-pair">
            <div>
              <div className="ctx-head"><span className="ctx-name">{t.now}</span><span className="ctx-note">{t.limit(tk(limit), leftWord(now))}</span></div>
              <Bar pieces={[{ tokens: now.used - freed, role: "rest" }, { tokens: freed, role: "lit" }]} size={size} limit={limit} pace={pace} look={visual} w={w} id={`${uid}n`} />
            </div>
            <div>
              <div className="ctx-head"><span className="ctx-name">{t.after}</span><span className="ctx-note">{leftWord(after)}</span></div>
              <Bar pieces={[{ tokens: after.used, role: "rest" }]} size={size} limit={limit} pace={pace} look={visual} w={w} id={`${uid}a`} />
            </div>
          </div>
          <ul className="ctx-list ctx-picks">
            {items.map((x) => {
              const on = picked.includes(x.id);
              return (
                <li key={x.id} className={on ? "ctx-on" : undefined}>
                  <button type="button" className="ctx-pick" aria-pressed={on} aria-label={x.name} aria-describedby={`${uid}-${x.id}`} onClick={() => toggle(x.id)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d={CHECK} /></svg>
                  </button>
                  <span className="ctx-name">
                    <span className="ctx-label">{x.name}</span>
                    <span className="ctx-note" id={`${uid}-${x.id}`}>{[tk(x.tokens), x.note].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="ctx-gain">{t.gain({ turns: pace ? Math.floor(x.tokens / pace) : undefined, tokens: tk(x.tokens) })}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {shown === "kind" && (
        <div className="ctx-view">
          <div className="ctx-limit" aria-hidden="true" style={{ paddingInlineEnd: `${+(100 - pct(limit, size)).toFixed(3)}%` }}>
            <span>{t.limit(tk(limit), leftWord(now))}</span>
          </div>
          <Bar pieces={kinds.map((k) => ({ tokens: k.tokens, role: k === fast ? "lit" : "rest" }))} size={size} limit={limit} pace={pace} look={visual} w={w} id={`${uid}k`} />
          <ul className="ctx-list">
            {sorted.map((k) => (
              <li key={k.name} className={k === fast ? "ctx-on" : undefined}>
                <i aria-hidden="true" />
                <span className="ctx-name"><span className="ctx-label">{k.name}</span>{(k === fast || k.note) && <span className="ctx-note"> · {k === fast ? t.growing(tk(k.perTurn!)) : k.note}</span>}</span>
                <em>{tk(k.tokens)}</em>
              </li>
            ))}
          </ul>
        </div>
      )}

      {shown === "turn" && turns && (
        <div className="ctx-view">
          <Plot turns={turns} size={size} limit={limit} pace={pace} ahead={ahead} peakAt={top} look={visual} w={w} id={`${uid}t`} t={t} />
          {grew.length > 0 && (
            <ul className="ctx-list">
              {grew.map((x) => (
                <li key={x.id} className={x.turn === top?.turn ? "ctx-on" : undefined}>
                  <i aria-hidden="true" />
                  <span className="ctx-name"><span className="ctx-label">{x.name}</span><span className="ctx-note"> · {t.inTurn(x.turn!)}</span></span>
                  <em>{t.grew(tk(x.tokens))}</em>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {hasFoot && (
        <div className="ctx-foot">
          {offer && <p>{offer}</p>}
          <div className="ctx-acts">
            {removing && <button type="button" className="ctx-btn ctx-primary" onClick={() => onRemove!(sel.map((x) => x.id))}>{t.remove(sel.length)}</button>}
            {onSummarise && !summarised && <button type="button" className={`ctx-btn${urgent && !removing ? " ctx-primary" : ""}`} onClick={onSummarise}>{t.summarise}</button>}
            {summarised && onViewSummary && <button type="button" className="ctx-btn ctx-link" onClick={onViewSummary}>{t.viewSummary}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// One gray for what is in use, the accent for what can go or grows fastest,
// red only past the point where older messages are summarised. The point is
// the bar chart's limit: a dashed tick, the room past it hatched. Turns that
// still fit are drawn faint, at the pace the window grows. The component takes
// the host's text size and sets its line at leading-host. Defaults sit in
// :where() so any class on the component (className) can set the variables;
// ctx-dark, or a shadcn-style .dark ancestor, switches the preset.
export const CONTEXT_CSS = `
:where(.ctx,.ctx-theme){
  --ctx-bloom:.5;
  --ctx-highlight:var(--garage-accent,#2563eb);--ctx-over:var(--garage-over,#dc2626);--ctx-bar:var(--garage-gray,#8b929c);
  --ctx-over-deep:var(--garage-over-deep,#b32020);--ctx-over-warm:var(--garage-over-warm,#f05a28);--ctx-over-high:var(--garage-over-high,#fb923c);--ctx-over-tip:var(--garage-over-tip,#fdba74);
  --ctx-limit:var(--garage-text,#374151);--ctx-hatch:var(--garage-axis,#c4c8cf);--ctx-border:var(--garage-axis,#c4c8cf);--ctx-grid:var(--garage-grid,#eceef1);--ctx-surface:var(--garage-surface,#ffffff);
  --ctx-ramp-deep:var(--garage-ramp-deep,#4347c9);--ctx-ramp-low:var(--garage-ramp-low,#3f52e0);--ctx-ramp-high:var(--garage-ramp-high,#0369a1);--ctx-ramp-tip:var(--garage-ramp-tip,#67e8f9);--ctx-deep-bands:1;--ctx-sheen-deep:#3730a3;--ctx-sheen-high:#22d3ee;--ctx-sheen-tip:#cffafe;
  --ctx-glow-low:var(--garage-glow-low,#4a45d8);--ctx-glow-mid:var(--garage-glow-mid,#5b5ef0);--ctx-glow-high:var(--garage-glow-high,#0e9fbf);--ctx-glow-spark:var(--garage-glow-spark,#e11d74);--ctx-glow-violet:var(--garage-glow-violet,#7c3aed);--ctx-glow-hot:var(--garage-glow-hot,#1e1b4b);--ctx-twinkle:var(--ctx-glow-high);--ctx-glow-flare:var(--garage-glow-flare,#7f1d1d);--ctx-glow-base:.5;--ctx-glow-floor:.7;--ctx-glow-violet-floor:.7;--ctx-glow-track:.2;
  --ctx-text:var(--garage-text,#374151);--ctx-text-muted:var(--garage-text-muted,#6b7280);--ctx-text-strong:var(--garage-text-strong,#111827);
}
.ctx{--ctx-solid-x:${solidOf("x")};--ctx-solid-y:${solidOf("y")};--ctx-solid-over:linear-gradient(to right,var(--ctx-over-deep),var(--ctx-over) 40%,var(--ctx-over-warm) 75%,var(--ctx-over-high) 95%,var(--ctx-over-tip));--ctx-grain:url("${GRAIN.mid}");--ctx-grain-quiet:url("${GRAIN.quiet}");
  --ctx-on:color-mix(in srgb,var(--ctx-highlight) 12%,var(--ctx-surface));--ctx-hover:color-mix(in srgb,var(--ctx-text) 8%,var(--ctx-grid));--ctx-x:1;
  position:relative;display:grid;gap:var(--garage-legend-space,16px);min-width:0;line-height:var(--garage-leading-host,1.5);font-weight:var(--garage-weight,400);color:var(--ctx-text);-webkit-tap-highlight-color:transparent}
.ctx:dir(rtl){--ctx-x:-1}
.ctx button{box-sizing:border-box;position:relative;margin:0;font:inherit;cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease,border-color var(--garage-duration-state,.15s) ease}
.ctx button:focus-visible{box-shadow:0 0 0 .125em var(--ctx-highlight)}
.ctx-say{margin:0}
.ctx-say b{font-weight:var(--garage-weight-strong,600);color:var(--ctx-text-strong)}
.ctx-switch{box-sizing:border-box;display:inline-flex;justify-self:start;max-width:100%;height:var(--garage-control,32px);padding:calc((var(--garage-control,32px) - var(--garage-control-sm,28px)) / 2);border-radius:var(--garage-radius-pill,999px);background:var(--ctx-grid)}
.ctx-switch button{flex:none;height:var(--garage-control-sm,28px);padding:0 var(--garage-box-padding,12px);border:0;border-radius:var(--garage-radius-pill,999px);background:transparent;color:var(--ctx-text);white-space:nowrap}
.ctx-switch button[aria-checked=true]{background:var(--ctx-surface);color:var(--ctx-text-strong)}
.ctx-pair{display:grid;gap:var(--garage-row-gap,12px)}
.ctx-head{display:flex;justify-content:space-between;align-items:baseline;gap:var(--garage-value-gap,12px);margin-bottom:var(--garage-label-gap,4px);white-space:nowrap}
.ctx-head .ctx-note{min-width:0;overflow:hidden;text-overflow:ellipsis}
.ctx-limit{display:flex;justify-content:flex-end;margin-bottom:var(--garage-label-gap,4px);color:var(--ctx-text-muted);white-space:nowrap}
.ctx-bar{position:relative;height:var(--garage-bar,16px)}
.ctx-seg{position:absolute;top:0;bottom:0;overflow:hidden}
.ctx-end{border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.ctx-seg.ctx-ghost{border-radius:var(--garage-radius-swatch,2px)}
.ctx-mark{position:absolute;inset:0;background:var(--ctx-bar)}
.ctx-mark.ctx-lit{background:var(--ctx-highlight)}
.ctx-mark.ctx-over{background:var(--ctx-over)}
.ctx-mark.ctx-ghost{background:color-mix(in srgb,var(--ctx-bar) 14%,transparent)}
.ctx-solid .ctx-mark{container-type:size;isolation:isolate}
.ctx-solid .ctx-mark::before,.ctx-solid .ctx-mark::after{content:"";position:absolute;inset:0}
.ctx-solid .ctx-bar .ctx-lit::before{background:var(--ctx-solid-x)}
.ctx-solid .ctx-col .ctx-lit::before{background:var(--ctx-solid-y)}
.ctx-solid .ctx-over::before{background:var(--ctx-solid-over)}
.ctx-solid .ctx-rest::after{background:var(--ctx-grain-quiet);mix-blend-mode:overlay}
.ctx-solid .ctx-lit::after,.ctx-solid .ctx-over::after{background:var(--ctx-grain);mix-blend-mode:overlay}
.ctx-fxon .ctx-mark{opacity:0}
.ctx-fxon .ctx-seg,.ctx-fxon .ctx-col{overflow:visible}
.ctx-fx{position:absolute;top:0;inset-inline-start:0;overflow:visible}
.ctx:dir(rtl) .ctx-bar .ctx-mark,.ctx:dir(rtl) .ctx-bar .ctx-fx{transform:scaleX(-1)}
.ctx-hatch{position:absolute;top:0;bottom:0;inset-inline-end:0;background:repeating-linear-gradient(135deg,var(--ctx-hatch) 0 var(--garage-stroke-hair,1px),transparent 0 5px)}
.ctx-tick{position:absolute;top:-3px;bottom:-3px;width:0;margin-inline-start:calc(var(--garage-stroke-hair,1px) / -2);border-inline-start:var(--garage-stroke-hair,1px) dashed var(--ctx-limit)}
.ctx-plot{position:relative}
.ctx-col{position:absolute;overflow:hidden;border-start-start-radius:var(--garage-radius-mark,4px);border-start-end-radius:var(--garage-radius-mark,4px)}
.ctx-phatch{position:absolute;top:0;inset-inline:0;background:repeating-linear-gradient(135deg,var(--ctx-hatch) 0 var(--garage-stroke-hair,1px),transparent 0 5px)}
.ctx-line{position:absolute;inset-inline:0;height:0;border-top:var(--garage-stroke-hair,1px) dashed var(--ctx-limit)}
.ctx-base{position:absolute;inset-inline:0;height:0;border-top:var(--garage-stroke-hair,1px) solid var(--ctx-border)}
.ctx-t{position:absolute;white-space:nowrap;color:var(--ctx-text-muted);transform:translateX(calc(var(--ctx-x) * -50%))}
.ctx-t-start{inset-inline-start:0;transform:none}
.ctx-t-end{inset-inline-end:0;transform:none}
.ctx-x{bottom:0}
.ctx-peak{font-weight:var(--garage-weight-strong,600);color:var(--ctx-text-strong)}
.ctx-list{display:grid;margin:var(--garage-list-gap,8px) 0 0;padding:0;list-style:none}
.ctx-list li{display:flex;align-items:baseline;gap:var(--garage-swatch-gap,8px);padding:var(--garage-list-gap,8px) 0;border-top:var(--garage-stroke-hair,1px) solid var(--ctx-grid)}
.ctx-list li:first-child{border-top:0}
.ctx-list i{flex:none;align-self:center;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px);background:var(--ctx-bar)}
.ctx-list .ctx-on i{background:var(--ctx-highlight)}
.ctx-name{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.ctx-note{color:var(--ctx-text-muted)}
.ctx-list .ctx-on .ctx-label,.ctx-list .ctx-on em{font-weight:var(--garage-weight-strong,600);color:var(--ctx-text-strong)}
.ctx-list em{flex:none;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.ctx-picks li{align-items:center;gap:var(--garage-value-gap,12px)}
.ctx-picks .ctx-note{display:block}
.ctx-picks .ctx-on .ctx-label{font-weight:var(--garage-weight,400)}
.ctx-gain{flex:none;white-space:nowrap}
.ctx-pick{flex:none;display:grid;place-items:center;width:var(--garage-control,32px);height:var(--garage-control,32px);padding:0;border:var(--garage-stroke-hair,1px) solid var(--ctx-border);border-radius:var(--garage-radius-pill,999px);background:var(--ctx-surface);color:var(--ctx-highlight)}
.ctx-pick svg{width:var(--garage-icon,16px);height:var(--garage-icon,16px);fill:none;stroke:currentColor;stroke-width:var(--garage-stroke-strong,2px);stroke-linecap:round;stroke-linejoin:round;opacity:0}
.ctx-pick[aria-pressed=true]{border-color:transparent;background:var(--ctx-on)}
.ctx-pick[aria-pressed=true] svg{opacity:1}
.ctx-foot{display:grid;gap:var(--garage-box-padding,12px);padding-top:var(--garage-legend-space,16px);border-top:var(--garage-stroke-hair,1px) solid var(--ctx-grid)}
.ctx-foot p{margin:0}
.ctx-acts{display:flex;flex-wrap:wrap;align-items:center;gap:var(--garage-control-gap,8px)}
.ctx-btn{height:var(--garage-control,32px);padding:0 var(--garage-box-padding,12px);border:0;border-radius:var(--garage-radius-pill,999px);background:var(--ctx-grid);color:var(--ctx-text);white-space:nowrap}
.ctx-btn:active{background:color-mix(in srgb,var(--ctx-text) 8%,var(--ctx-hover))}
.ctx-btn.ctx-primary{background:var(--ctx-highlight);color:var(--ctx-surface);font-weight:var(--garage-weight-strong,600)}
.ctx-btn.ctx-primary:active{background:color-mix(in srgb,var(--ctx-text) 8%,var(--ctx-highlight))}
.ctx-btn.ctx-primary:focus-visible{box-shadow:0 0 0 .125em var(--ctx-surface),0 0 0 .25em var(--ctx-highlight)}
.ctx-btn.ctx-link{height:auto;padding:0;background:none;color:var(--ctx-text-strong);font-weight:var(--garage-weight-strong,600);text-decoration:underline}
.ctx-link::before{content:"";position:absolute;inset-inline:0;top:50%;height:24px;transform:translateY(-50%)}
@media (hover:hover){
  .ctx-switch button:hover{color:var(--ctx-text-strong)}
  .ctx-pick:hover{border-color:var(--ctx-highlight)}
  .ctx-btn:hover{background:var(--ctx-hover)}
  .ctx-btn.ctx-primary:hover{background:var(--ctx-highlight)}
  .ctx-btn.ctx-link:hover{background:none}
}
.ctx-btn.ctx-link:active{background:none}
.ctx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ctx-twinkle{pointer-events:none;opacity:0;fill:var(--ctx-twinkle);animation:ctx-twinkle var(--garage-duration-pulse,1.1s) ease}
.ctx-away .ctx-twinkle{animation:none}
@keyframes ctx-twinkle{50%{opacity:1}}
@media (prefers-reduced-motion:reduce){
  .ctx button{transition:none}
  .ctx-twinkle{display:none}
}
:where(.ctx-dark .ctx,.ctx.ctx-dark,.ctx-dark .ctx-theme,.ctx-theme.ctx-dark,.dark .ctx,.dark .ctx-theme,.ctx.ctx-glow){
  --ctx-bloom:.85;
  --ctx-highlight:var(--garage-accent-dark,#4f8ff7);--ctx-over:var(--garage-over-dark,#ef4444);--ctx-bar:var(--garage-gray-dark,#6b7280);
  --ctx-over-deep:var(--garage-over-deep-dark,#a31919);--ctx-over-warm:var(--garage-over-warm-dark,#f8572f);--ctx-over-high:var(--garage-over-high-dark,#ffab5c);--ctx-over-tip:var(--garage-over-tip-dark,#ffcf8a);
  --ctx-limit:var(--garage-text-dark,#d1d5db);--ctx-hatch:var(--garage-axis-dark,#4b5058);--ctx-border:var(--garage-axis-dark,#4b5058);--ctx-grid:var(--garage-grid-dark,#26282c);--ctx-surface:var(--garage-surface-dark,#1a1b1e);
  --ctx-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--ctx-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--ctx-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--ctx-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--ctx-deep-bands:1.3;--ctx-sheen-deep:#2b318f;--ctx-sheen-high:#7fe0fa;--ctx-sheen-tip:#e6fbff;
  --ctx-glow-low:var(--garage-glow-low-dark,#3536a8);--ctx-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--ctx-glow-high:var(--garage-glow-high-dark,#67d4f0);--ctx-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--ctx-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--ctx-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--ctx-twinkle:color-mix(in oklab,var(--ctx-glow-high),#fff 85%);--ctx-glow-flare:var(--garage-glow-flare-dark,#ffd0d0);--ctx-glow-base:.28;--ctx-glow-floor:.5;--ctx-glow-violet-floor:.62;--ctx-glow-track:.26;
  --ctx-text:var(--garage-text-dark,#d1d5db);--ctx-text-muted:var(--garage-text-muted-dark,#9ca3af);--ctx-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.ctx.ctx-glow:not(.dark *,.ctx-dark *,.ctx-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--ctx-surface)}
@media (forced-colors:active){
.ctx,.ctx-theme{--ctx-highlight:Highlight!important;--ctx-over:LinkText!important;--ctx-bar:CanvasText!important;--ctx-over-deep:LinkText!important;--ctx-over-warm:LinkText!important;--ctx-over-high:LinkText!important;--ctx-over-tip:LinkText!important;--ctx-limit:CanvasText!important;--ctx-hatch:GrayText!important;--ctx-border:CanvasText!important;--ctx-grid:GrayText!important;--ctx-surface:Canvas!important;--ctx-ramp-deep:Highlight!important;--ctx-ramp-low:Highlight!important;--ctx-ramp-high:Highlight!important;--ctx-ramp-tip:Highlight!important;--ctx-sheen-deep:Highlight!important;--ctx-sheen-high:Highlight!important;--ctx-sheen-tip:Highlight!important;--ctx-glow-low:Highlight!important;--ctx-glow-mid:Highlight!important;--ctx-glow-high:Highlight!important;--ctx-glow-spark:Highlight!important;--ctx-glow-violet:Highlight!important;--ctx-glow-hot:Highlight!important;--ctx-twinkle:Highlight!important;--ctx-glow-flare:LinkText!important;--ctx-text:CanvasText!important;--ctx-text-muted:CanvasText!important;--ctx-text-strong:CanvasText!important}
.ctx{forced-color-adjust:none}
.ctx-fx,.ctx-mark::before,.ctx-mark::after{display:none}
.ctx-fxon .ctx-mark{opacity:1}
.ctx .ctx-switch,.ctx .ctx-btn,.ctx .ctx-btn:hover,.ctx .ctx-btn:active{background-color:Canvas!important;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.ctx .ctx-btn.ctx-link{outline:none}
.ctx-switch button[aria-checked=true],.ctx-pick[aria-pressed=true],.ctx-btn.ctx-primary{background-color:Highlight!important;color:Canvas!important}
}
`;
