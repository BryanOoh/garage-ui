"use client";
// Funnel · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/funnel

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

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

/** One step of the funnel: its name, how many reached it, and, if you know it, a few words on why people left before it. */
export type Step = { label: string; value: number; why?: string };
type Format = (v: number) => string;

const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Drops steps with no number or a negative one. Keeps your order. */
export function clean(steps: readonly Step[]): Step[] {
  return steps.filter((s) => Number.isFinite(s.value) && s.value >= 0);
}

/** The share each step kept from the one before, 0 to 1 (the first is 1). After a step of 0 every share is 0. */
export function rates(steps: readonly Step[]): number[] {
  return steps.map((s, i) => (i === 0 ? 1 : steps[i - 1].value > 0 ? s.value / steps[i - 1].value : 0));
}

/** The step that kept the least of the one before: the biggest drop. Undefined under two steps. */
export function biggestDrop(steps: readonly Step[]): string | undefined {
  const r = rates(steps);
  let at = -1;
  for (let i = 1; i < steps.length; i++) if (at < 0 || r[i] < r[at]) at = i;
  return at < 0 ? undefined : steps[at].label;
}

/** Every step's value if step `at` kept `rate` of the one before, and every later step kept what it keeps now. */
export function whatIf(steps: readonly Step[], at: number, rate: number): number[] {
  const r = rates(steps);
  const out = steps.map((s) => s.value);
  for (let i = at; i < steps.length; i++) out[i] = out[i - 1] * (i === at ? rate : r[i]);
  return out;
}

/** A share as a whole percent, and "<1%" for a share above 0 that rounds to 0. */
export const percent = (r: number) => {
  const p = Math.round(r * 100);
  return p === 0 && r > 0 ? "<1%" : `${p}%`;
};

/** A number rounded to two figures, for "about 160": 158 is 160, 1,234 is 1,200, under 100 it stays whole. */
export const about = (n: number) => {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, Math.abs(n)))) - 1);
  return Math.round(n / p) * p;
};

/** The chart in one sentence, for screen readers. Lists twelve steps at most. */
export function describe(steps: readonly Step[], opts: { highlight?: string; format?: Format } = {}): string {
  const fmt = opts.format ?? plain;
  const s = clean(steps);
  if (!s.length) return "Funnel. No steps yet.";
  const r = rates(s);
  const said = s.slice(0, 12).map((st, i) => `${st.label} ${fmt(st.value)}${i ? `, ${percent(r[i])} kept` : ""}${st.why ? ` (${st.why})` : ""}`);
  let out = `Funnel, ${s.length} ${s.length === 1 ? "step" : "steps"}: ${said.join("; ")}${s.length > 12 ? `; and ${s.length - 12} more` : ""}.`;
  const drop = biggestDrop(s);
  if (drop) out += ` The biggest drop is into ${drop}: ${percent(r[s.findIndex((st) => st.label === drop)])} kept.`;
  const marked = opts.highlight ?? drop;
  if (marked && marked !== drop && s.some((st) => st.label === marked)) out += ` Marked: ${marked}.`;
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type FunnelLabels = {
  /** Under each step after the first: the share it kept from the one before, already written as a percent. */
  kept: (share: string) => string;
  /** Under the first step, where the others have their share. */
  start: string;
  /** The tooltip's note: the share kept, of the step before, and how many left. Amounts are already formatted. */
  note: (share: string, from: string, left: string) => string;
  /** The tooltip's second note: a step's share of the first step. */
  ofFirst: (share: string, first: string) => string;
  /** The name screen readers give a step's share when it can be moved. */
  moveShare: (step: string) => string;
  /** Under the chart before a share is moved. */
  hint: (last: string) => string;
  /** Under the chart once a share is moved: what it is worth at the last step. Amounts are already formatted. */
  whatIf: (o: { step: string; from: string; to: string; last: string; diff: string; more: boolean; now: string; was: string }) => string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
  /** What screen readers hear while status is "loading". */
  loading: string;
};

export const FUNNEL_LABELS: FunnelLabels = {
  kept: (s) => `${s} kept`,
  start: "Start",
  note: (s, from, left) => `${s} of ${from}, ${left} left`,
  ofFirst: (s, first) => `${s} of ${first}`,
  moveShare: (step) => `${step}, share kept`,
  hint: (last) => `Drag a share up or down to see what it is worth at ${last}.`,
  whatIf: (o) => `If ${o.step} kept ${o.to} instead of ${o.from}, about ${o.diff} ${o.more ? "more" : "fewer"} would reach ${o.last}: ${o.now} instead of ${o.was}.`,
  summary: describe,
  loading: "Funnel. Values are loading.",
};

/** How the shape is filled, all of it in the accent's ramp: solid (the default, with grain), dither (2px squares) or glow (4px cells, lit more toward the end). */
export type Visual = "solid" | "dither" | "glow";

export type FunnelProps = {
  /** One step each, first to last. The shape's thickness is each step's value. */
  data: readonly Step[];
  /** The step the question was about: drawn in the accent. By default the biggest drop. */
  highlight?: string;
  /** Lets the reader drag a step's share up or down, or move it with the arrow keys, and says what that is worth at the last step. On by default. */
  whatIf?: boolean;
  /** Number format for values. */
  format?: Format;
  /** Your own words: the share line, the tooltip, the what-if sentence, the screen-reader sentence. */
  labels?: Partial<FunnelLabels>;
  /** The height of the shape at its widest, in px. */
  height?: number;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
  /** How the shape is filled: "solid" (the default), "dither" or "glow". Words, the tooltip and the keys stay the same. */
  visual?: Visual;
  /** "horizontal" runs the steps left to right with their words under them; "vertical" runs them top to bottom with their words beside them. "auto" (the default) turns vertical where a step's column would be under 112px. */
  orientation?: "auto" | "horizontal" | "vertical";
  /** "loading" while the values are on their way: a stand-in shape with light crossing it, then the real one comes in. With no data yet, four blank steps. */
  status?: "ready" | "loading";
};

/** How much of each step's column the shape spends turning down from the step before; the rest is flat. */
const TURN = 0.58;
/** The thinnest a step with anything in it is drawn, in px. */
const MIN_BAND = 2;
/** How far a drag moves a share: one point for every DRAG px. */
const DRAG = 2;
const TIP_GAP = 12;
/** Under this many px a step, "auto" turns the funnel vertical: its words no longer fit a column. */
export const NARROW = 112;

/**
 * Dither's numbers: its grid, and the density along the shape, `from` plus `rise` times how far
 * along it is, to the power `curve`. The same numbers as the Sankey's.
 */
const LOOK = { size: 2, step: 3, from: 0.5, rise: 0.6, curve: 1.3 };
/**
 * Glow's numbers, as on the Sankey: 4px cells on a 5px grid with a rounded corner. A cell is lit
 * when its noise is under `lit` plus `rise` times how far along the shape it is (every cell of a
 * step under `thin` cells thick); lit cells bloom by `blur` px, and in dark a hot cell blooms
 * `hotBlur` px of its own. The step pointed at brightens by `liftLit` and saturates by `liftSat`.
 */
const GLOW = { size: 4, step: 5, corner: 0.8, lit: 0.45, rise: 0.5, thin: 3, blur: 3, hotBlur: 2, liftLit: 1.12, liftSat: 1.1 };
/** In glow, the share of the named step's lit cells that twinkle, how many groups they start in, one after another across a beat, and how many beats each twinkles for: the line chart's numbers. */
const TWINKLE = { share: 1 / 10, phases: 8, beats: 3 };
/** The band of light's angle (it leans 24 degrees, as on the Sankey) and its half width along its travel. */
const LIGHT = { angle: 114, half: 48 };

/** [where along the shape, half-width as a share of its length, half-width cap in px, colour, opacity, tilt]: the bar chart's solid bands, deep, cyan and pale. */
const BANDS = [[0.14, 0.22, 70, "deep", 0.2, 0.06], [0.62, 0.2, 60, "high", 0.36, -0.06], [0.9, 0.12, 38, "tip", 0.5, 0.04]] as const;
/** Solid's ramp, the bar chart's: where each step of it sits along the shape. */
const RAMP = [[0, "ramp-deep"], [0.4, "ramp-low"], [0.75, "highlight"], [0.95, "ramp-high"], [1, "ramp-tip"]] as const;
const mix = (a: string, b: string, t: number) => (t <= 0 ? a : t >= 1 ? b : `color-mix(in oklab, ${a}, ${b} ${+(t * 100).toFixed(1)}%)`);
/** Where dither takes each step of the same ramp: the cyan pulled in to 85%, so the pale tip gets room, as on a bar. */
const DITHER = [[0, "ramp-deep"], [0.35, "ramp-low"], [0.65, "highlight"], [0.85, "ramp-high"], [1, "ramp-tip"]] as const;
/** Dither's ramp, the bar chart's: all five steps, in sixteenths, as hard stops along the shape. */
export function ditherStops(): [number, string][] {
  const v = (n: string) => `var(--fnl-${n})`;
  const out: [number, string][] = [];
  for (let k = 0; k <= 16; k++) {
    const g = k / 16;
    let i = 0;
    while (i < DITHER.length - 2 && g > DITHER[i + 1][0]) i++;
    const [a, ca] = DITHER[i], [b, cb] = DITHER[i + 1];
    const c = mix(v(ca), v(cb), (g - a) / (b - a));
    out.push([Math.max(0, (k - 0.5) / 16), c], [Math.min(1, (k + 0.5) / 16), c]);
  }
  return out;
}
/** A 4x4 ordered (Bayer) threshold pattern, read row by row. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A cell's noise, from its place on the grid only, so the same chart draws the same cells. */
const noise = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** How many of the 16 cells in a Bayer block a density keeps. */
export const kept = (dense: number) => Math.max(0, Math.min(16, Math.ceil(16 * dense - 0.5)));
/** The squares of one 4x4 Bayer block that `n` keeps. */
const blockCells = (n: number) => {
  let d = "";
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (BAYER[j * 4 + i] < n) d += `M${i * LOOK.step} ${j * LOOK.step}h${LOOK.size}v${LOOK.size}h-${LOOK.size}z`;
  return d;
};
/** Dither across x from `x0` to `x1`, as strips each the width of the columns that keep the same number of squares, denser toward the end. */
export function askedStrips(x0: number, x1: number): { x: number; w: number; n: number }[] {
  const out: { x: number; w: number; n: number }[] = [];
  for (let i = Math.floor(x0 / LOOK.step); i * LOOK.step < x1; i++) {
    const k = Math.max(0, Math.min(1, (i * LOOK.step + LOOK.size / 2 - x0) / Math.max(1, x1 - x0)));
    const n = kept(LOOK.from + LOOK.rise * Math.pow(k, LOOK.curve));
    const last = out[out.length - 1];
    if (last && last.n === n) last.w += LOOK.step;
    else out.push({ x: i * LOOK.step, w: LOOK.step, n });
  }
  return out;
}
/**
 * Glow's lit cells across x from `x0` to `x1` and y from `y0` to `y1`, how far along each is read
 * over `span` (the whole shape; by default x0 to x1), split by colour: now and then a lit cell is
 * hot (1 in 300 at the start, rising to 1 in 20 at the end), pink (about 1 in 40 in the first two
 * thirds) or violet (about 1 in 16 near the start, thinning out by four fifths of the way). The rest
 * take the glow ramp. Sparks are rarer than on the Sankey: here they cover the whole wide start,
 * not one flow. `all` lights every cell. `twinkle` holds one lit cell in ten, whatever its colour,
 * picked by its place and split into the groups that start one after another.
 */
export function glowCells(x0: number, x1: number, y0: number, y1: number, all = false, span: readonly [number, number] = [x0, x1]): { lit: string; spark: string; violet: string; hot: string; twinkle: string[] } {
  const { size, step, corner, lit, rise } = GLOW;
  const out = { lit: "", spark: "", violet: "", hot: "", twinkle: Array.from({ length: TWINKLE.phases }, () => "") };
  const e = size - 2 * corner;
  for (let i = Math.floor(x0 / step); i * step < x1; i++) {
    const k = Math.max(0, Math.min(1, (i * step + size / 2 - span[0]) / Math.max(1, span[1] - span[0])));
    for (let j = Math.floor(y0 / step); j * step < y1; j++) {
      if (!all && noise(i, j) >= lit + rise * k) continue;
      const s = noise(i + 17, j + 29);
      const kind = s > 0.997 - 0.05 * k * k * k ? "hot" : k >= 0.8 ? "lit" : s > 0.975 && k < 0.65 ? "spark" : s > 0.975 - 0.06 * Math.min(1, Math.max(0, (0.8 - k) / 0.45)) ? "violet" : "lit";
      const d = `M${i * step + corner} ${j * step}h${e}a${corner} ${corner} 0 0 1 ${corner} ${corner}v${e}a${corner} ${corner} 0 0 1 -${corner} ${corner}h-${e}a${corner} ${corner} 0 0 1 -${corner} -${corner}v-${e}a${corner} ${corner} 0 0 1 ${corner} -${corner}z`;
      out[kind] += d;
      if (noise(i + 41, j + 53) < TWINKLE.share) out.twinkle[Math.floor(noise(i + 5, j + 11) * TWINKLE.phases)] += d;
    }
  }
  return out;
}

/** Solid's grain: film grain as one tile of SVG noise, laid over each step. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
const GRAIN = grainTile(1.55, 1.9);

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * One step's piece of the shape: its column, from `x0` to `x1`, turning smoothly from the
 * step before's thickness `a` to its own `b` over the first part of the column, then flat.
 * Centred on `mid`, so the shape narrows round one middle line.
 */
export function segment(x0: number, x1: number, a: number, b: number, mid: number): string {
  const xt = x0 + (x1 - x0) * TURN;
  const xm = (x0 + xt) / 2;
  const [p, q, r, s, t, u, m, n] = [x0, x1, xt, xm, mid - a / 2, mid - b / 2, mid + b / 2, mid + a / 2].map(r2);
  return `M${p},${t}C${s},${t} ${s},${u} ${r},${u}L${q},${u}L${q},${m}L${r},${m}C${s},${m} ${s},${n} ${p},${n}Z`;
}

/** The outline of a run of segments, top and bottom edges only, with no line where one step meets the next. */
export function outline(segs: readonly { x0: number; x1: number; a: number; b: number }[], mid: number): string {
  if (!segs.length) return "";
  const edge = (side: 1 | -1) =>
    segs
      .map((g, i) => {
        const xt = g.x0 + (g.x1 - g.x0) * TURN;
        const xm = (g.x0 + xt) / 2;
        const [ya, yb] = [mid + (side * g.a) / 2, mid + (side * g.b) / 2].map(r2);
        return `${i ? "L" : "M"}${r2(g.x0)},${ya}C${r2(xm)},${ya} ${r2(xm)},${yb} ${r2(xt)},${yb}L${r2(g.x1)},${yb}`;
      })
      .join("");
  return edge(-1) + edge(1);
}

/**
 * Where everything goes at this length: each step's column and its thickness, every one of `values`
 * on one scale, `max` the widest. Columns are even, or run between `edges` (one more than the steps)
 * where they are rows of their own heights.
 */
export function layout(values: readonly number[], opts: { width: number; height: number; max: number; edges?: readonly number[] }) {
  const { width: w, height: H, max, edges } = opts;
  const cw = values.length ? w / values.length : 0;
  const th = values.map((v) => (v > 0 ? Math.min(H, Math.max(MIN_BAND, (v / max) * H)) : 0));
  return th.map((b, i) => {
    const [x0, x1] = edges ? [edges[i], edges[i + 1]] : [i * cw, (i + 1) * cw];
    const a = i ? th[i - 1] : th[0];
    return { x0, x1, a, b, d: segment(x0, x1, a, b, H / 2) };
  });
}

/**
 * Where a tooltip raised by a tap or a key goes, in chart pixels: above its step's shape first,
 * then below it, inside the shape's height; if neither fits, beside the column, on the side with more room.
 */
export function placeTip(col: { x0: number; x1: number; thick: number }, size: { w: number; h: number }, area: { w: number; h: number }, gap = TIP_GAP): { x: number; y: number } {
  const mid = area.h / 2;
  const cx = Math.max(0, Math.min(area.w - size.w, (col.x0 + col.x1) / 2 - size.w / 2));
  const above = mid - col.thick / 2 - gap - size.h;
  if (above >= 0) return { x: cx, y: above };
  const below = mid + col.thick / 2 + gap;
  if (below + size.h <= area.h) return { x: cx, y: below };
  const right = area.w - col.x1, left = col.x0;
  const x = right >= left ? Math.min(area.w - size.w, col.x1 + gap) : Math.max(0, col.x0 - gap - size.w);
  return { x, y: Math.max(0, Math.min(area.h - size.h, mid - size.h / 2)) };
}

const NONE: Step[] = [];

/**
 * Loading: a stand-in shape, each step keeping `taper` of the one before, edged at the pulse's
 * strength and filled with its look's dim track (dither and glow: every cell of their grid), and
 * what crosses it inside its outline the way the steps run, there and back, one pass a pulse beat
 * on ease-in-out. solid: a soft band of light (half of it at most `half` px, or 30% of the shape);
 * dither and glow: a run of cells as long as that band and as thick as the shape, thinning out on
 * the grid's Bayer order toward both ends, at `ink`, moving from cell to cell on the track's grid;
 * glow's run blooms as its shape does.
 */
const LOAD = { taper: 0.78, half: 46, ink: 0.7 };
function LoadShape({ look, down, F, T, id, segs }: { look: Visual; down: boolean; F: number; T: number; id: string; segs: readonly { d: string }[] }) {
  const glow = look === "glow";
  const half = Math.min(LOAD.half, F * 0.3);
  const { step, size } = glow ? GLOW : LOOK;
  const r = glow ? size / 5 : 0;
  let mark;
  if (look === "solid") {
    mark = <rect x={-half} width={2 * half} height={T} fill={`url(#${id}lg)`} />;
  } else {
    const e = size - 2 * r;
    const run = Math.max(4, Math.round((2 * half) / step));
    let d = "";
    for (let n = 0; n < run; n++) for (let row = 0; row * step < T; row++) {
      if (1 - Math.abs(n - (run - 1) / 2) / (run / 2) <= (BAYER[(row % 4) * 4 + (n % 4)] + 0.5) / 16) continue;
      const [x, y] = [(n - Math.floor(run / 2)) * step, row * step];
      d += r ? `M${x + r} ${y}h${e}q${r} 0 ${r} ${r}v${e}q0 ${r}-${r} ${r}h${-e}q${-r} 0-${r}-${r}v${-e}q0-${r} ${r}-${r}z` : `M${x} ${y}h${size}v${size}h${-size}z`;
    }
    const cells = <path d={d} shapeRendering={glow ? undefined : "crispEdges"} fillOpacity={LOAD.ink} />;
    mark = glow ? <><g filter={`url(#${id}lb)`} className="fnl-bloom" style={{ opacity: "var(--fnl-bloom)" }}>{cells}</g>{cells}</> : cells;
  }
  return (
    <svg className="fnl-load" viewBox={down ? `0 0 ${T} ${F}` : `0 0 ${F} ${T}`} width={down ? T : F} height={down ? F : T}>
      <g transform={down ? "matrix(0 1 1 0 0 0)" : undefined}>
        <defs>
          <clipPath id={`${id}lc`}>{segs.map((g, i) => <path key={i} d={g.d} />)}</clipPath>
          {glow && <filter id={`${id}lb`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={GLOW.blur} /></filter>}
          {look !== "solid" && <pattern id={`${id}lp`} patternUnits="userSpaceOnUse" width={step} height={step}><rect width={size} height={size} rx={r} /></pattern>}
          <linearGradient id={`${id}lg`}>
            {[0, 0.5, 1].map((o) => <stop key={o} offset={o} style={{ stopColor: "var(--fnl-text-muted)", stopOpacity: o === 0.5 ? 0.5 : 0 }} />)}
          </linearGradient>
        </defs>
        <g clipPath={`url(#${id}lc)`}>
          <rect width={F} height={T} fill={look === "solid" ? undefined : `url(#${id}lp)`} style={{ opacity: look === "solid" ? "calc(var(--fnl-track) / 2)" : "var(--fnl-track)" }} />
          <g className={`fnl-load-run${look === "solid" ? "" : " fnl-load-snap"}`} style={{ "--fnl-load-f": `${F}px`, "--fnl-load-step": `${step}px` } as CSSProperties}>{mark}</g>
        </g>
        {segs.map((g, i) => <path key={i} className="fnl-load-step" d={g.d} />)}
      </g>
    </svg>
  );
}
const BLANK: Step[] = Array.from({ length: 4 }, () => ({ label: "", value: 0 }));

export function Funnel({ data = NONE, highlight, whatIf: canMove = true, format, labels, height = 120, className, replayKey = 0, visual = "solid", orientation = "auto", status = "ready" }: FunnelProps) {
  const dither = visual === "dither";
  const glow = visual === "glow";
  const t = labels ? { ...FUNNEL_LABELS, ...labels } : FUNNEL_LABELS;
  const fmt = format ?? plain;
  const wrap = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [w, setW] = useState(0);
  const [fw, setFw] = useState(0);
  // vertical: where each step's row starts, and where the last ends, from the words beside it
  const [edges, setEdges] = useState<number[]>([]);
  const [rtl, setRtl] = useState(false);
  const [phase, setPhase] = useState<"wait" | "play">("wait");
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);
  // the what-if: one step's share, moved; null is the data as it is
  const [moved, setMoved] = useState<{ at: number; rate: number } | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");

  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    setRtl(getComputedStyle(el).direction === "rtl");
    const ro = new ResizeObserver(() => {
      setW(el.clientWidth);
      setFw(wrap.current?.clientWidth ?? 0);
    });
    ro.observe(el);
    if (wrap.current) ro.observe(wrap.current);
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

  // glow's twinkle plays again each time the chart comes back into view
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el || visual !== "glow") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [visual]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  // while loading the chart waits: names stay, the shape's place is a track, and the entrance plays when the values arrive
  const loading = status === "loading";
  const given = clean(data);
  const steps = loading && !given.length ? BLANK : given;
  const n = steps.length;
  const vertical = orientation === "vertical" || (orientation === "auto" && fw > 0 && fw / Math.max(1, n) < NARROW);
  // the shape is laid out along F, the way the steps run, and T across it; vertical draws it turned
  const F = vertical ? (edges[n] ?? 0) : w;
  const T = vertical ? w : height;
  const along = vertical ? { edges } : {};
  const r = rates(steps);
  const what = moved && moved.at < n && Math.round(moved.rate * 100) !== Math.round(r[moved.at] * 100) ? moved : null;
  // a what-if is an estimate: counts of whole things stay whole
  const whole = steps.every((s) => Number.isInteger(s.value));
  const values = what ? whatIf(steps, what.at, what.rate).map((v) => (whole ? Math.round(v) : v)) : steps.map((s) => s.value);
  const shown = what ? values.map((v, i) => (i === 0 ? 1 : values[i - 1] > 0 ? v / values[i - 1] : 0)) : r;
  // ponytail: rows are read when the width or the words change; a late web font that rewraps a reason waits for the next change
  const words = values.join() + steps.map((st) => st.label + st.why).join();
  useLayoutEffect(() => {
    const lis = vertical && list.current ? ([...list.current.children] as HTMLElement[]) : [];
    const top = lis[0]?.offsetTop ?? 0;
    const end = lis.length ? lis[lis.length - 1].offsetTop - top + lis[lis.length - 1].offsetHeight : 0;
    const e = lis.length ? [...lis.map((li) => li.offsetTop - top), end] : [];
    if (e.join() !== edges.join()) setEdges(e);
  }, [vertical, fw, words, edges]);
  const max = Math.max(0, ...steps.map((s) => s.value)) || 1;
  const ready = w > 0 && F > 0 && (!vertical || edges.length === n + 1);
  const segs = ready ? layout(values, { width: F, height: T, max, ...along }) : [];
  const ghost = what && ready ? layout(steps.map((s) => s.value), { width: F, height: T, max, ...along }) : null;
  const asked = steps.findIndex((s) => s.label === (highlight ?? biggestDrop(steps)));
  const cur = !loading && active != null && active < n ? active : null;
  const last = steps[n - 1];

  // the tooltip follows a mouse pointer; a tap or a key puts it on its step
  const tipRef = useRef<HTMLDivElement>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipRef.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipRef.current, mouse.current));
  const [tipSize, setTipSize] = useState({ w: 160, h: 56, gap: TIP_GAP });
  useLayoutEffect(() => {
    const el = tipRef.current;
    const gap = el ? pxOf(el, "--garage-tip-offset", 12) : tipSize.gap;
    if (el && (el.offsetWidth !== tipSize.w || el.offsetHeight !== tipSize.h || gap !== tipSize.gap)) setTipSize({ w: el.offsetWidth, h: el.offsetHeight, gap });
  }, [cur, tipSize.w, tipSize.h, tipSize.gap]);
  // a column in what is drawn: on a right-to-left page the shape is mirrored
  const seen = (s: { x0: number; x1: number }) => (rtl ? { x0: w - s.x1, x1: w - s.x0 } : s);
  // vertical places the tip as if the funnel were turned back on its side, then turns the answer
  const turned = (p: { x: number; y: number }) => ({ x: p.y, y: p.x });
  const tip = cur == null || !segs[cur]
    ? null
    : vertical
      ? turned(placeTip({ ...segs[cur], thick: segs[cur].b }, { w: tipSize.h, h: tipSize.w }, { w: F, h: T }, tipSize.gap))
      : placeTip({ ...seen(segs[cur]), thick: segs[cur].b }, tipSize, { w, h: height }, tipSize.gap);
  // the handle's row sits above the shape, so a tip placed on the shape moves down with it
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    const y = plot.current?.offsetTop ?? 0;
    if (y !== lift) setLift(y);
  }, [vertical, lift, canMove, n, ready]);
  const curNote = cur ? t.note(percent(shown[cur]), steps[cur - 1].label, fmt(Math.max(0, values[cur - 1] - values[cur]))) : "";
  const curFirst = cur && values[0] > 0 ? t.ofFirst(percent(values[cur] / values[0]), steps[0].label) : "";

  const moveTo = (at: number, rate: number) => setMoved({ at, rate: Math.max(0, Math.min(Math.max(1, r[at]), Math.round(rate * 100) / 100)) });
  const shareKey = (at: number) => (e: KeyboardEvent<HTMLSpanElement>) => {
    const ltr = getComputedStyle(e.currentTarget).direction !== "rtl";
    const by = { ArrowUp: 1, ArrowDown: -1, ArrowRight: ltr ? 1 : -1, ArrowLeft: ltr ? -1 : 1, PageUp: 10, PageDown: -10 }[e.key];
    const now = what?.at === at ? what.rate : r[at];
    if (by != null) moveTo(at, now + by / 100);
    else if (e.key === "Home") moveTo(at, 0);
    else if (e.key === "End") moveTo(at, Math.max(1, r[at]));
    else if (e.key === "Escape") setMoved(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // a share is dragged up or down from where it was grabbed: one point for every DRAG px
  const grab = useRef<{ y: number; rate: number } | null>(null);
  const drag = (at: number) => ({
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      grab.current = { y: e.clientY, rate: what?.at === at ? what.rate : r[at] };
      setHeld(at);
      setActive(null);
    },
    onPointerMove: (e: PointerEvent<HTMLSpanElement>) => grab.current && held === at && moveTo(at, grab.current.rate + (grab.current.y - e.clientY) / DRAG / 100),
    onPointerUp: (e: PointerEvent<HTMLSpanElement>) => {
      e.stopPropagation();
      grab.current = null;
      setHeld(null);
    },
    onPointerCancel: () => {
      grab.current = null;
      setHeld(null);
    },
  });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!n || loading) return;
    // ← and → follow the reading direction: on a right-to-left page ← is the next step
    const ltr = getComputedStyle(e.currentTarget).direction !== "rtl";
    const fwd = e.key === "ArrowDown" || e.key === (ltr ? "ArrowRight" : "ArrowLeft");
    const back = e.key === "ArrowUp" || e.key === (ltr ? "ArrowLeft" : "ArrowRight");
    const first = Math.max(0, asked);
    let next: number | null | undefined;
    if (fwd) next = cur == null ? first : Math.min(n - 1, cur + 1);
    else if (back) next = cur == null ? first : Math.max(0, cur - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Escape") {
      next = null;
      setMoved(null);
    }
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };
  // a mouse reads a step by hovering its column; a finger has no hover, so a tap opens it and a second tap closes it
  const colAt = (e: PointerEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    // read the direction now: a page can turn right-to-left after the chart mounts
    const flip = getComputedStyle(e.currentTarget).direction === "rtl";
    if (flip !== rtl) setRtl(flip);
    const at = vertical ? e.clientY - b.top : flip ? b.right - e.clientX : e.clientX - b.left;
    const i = segs.findIndex((s) => at < s.x1);
    return i < 0 ? n - 1 : i;
  };

  // a handle on every step after the first, as the bar chart's limit: above the shape at the start of
  // its step (vertical: in a column before the shape, on its step's line). One dashed tick runs across the shape,
  // from the handle held, else the share last moved, else the step asked about
  const tickAt = canMove ? (held ?? what?.at ?? asked) : -1;
  const hs = tickAt > 0 ? segs[tickAt] : undefined;
  const handle = (i: number, style?: CSSProperties) => (
    <span
      key={i}
      className={`fnl-share fnl-move${held === i ? " fnl-pill" : ""}`}
      style={style}
      role="slider"
      tabIndex={0}
      aria-label={t.moveShare(steps[i].label)}
      aria-valuemin={0}
      aria-valuemax={Math.max(100, Math.round(r[i] * 100))}
      aria-valuenow={Math.round(shown[i] * 100)}
      aria-valuetext={t.kept(percent(shown[i]))}
      onKeyDown={shareKey(i)}
      onFocus={() => setActive(null)}
      {...drag(i)}
    >
      {/* a two-way arrow says the share can be dragged */}
      <svg className="fnl-grip" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 1v10M3.5 3.5 6 1l2.5 2.5M3.5 8.5 6 11l2.5-2.5" />
      </svg>
      {t.kept(percent(shown[i]))}
    </span>
  );

  const said = what
    ? t.whatIf({
        step: steps[what.at].label,
        from: percent(r[what.at]),
        to: percent(what.rate),
        last: last.label,
        diff: fmt(about(Math.abs(values[n - 1] - last.value))),
        more: values[n - 1] >= last.value,
        now: fmt(about(values[n - 1])),
        was: fmt(last.value),
      })
    : canMove && n > 1 ? t.hint(last.label) : "";

  // the whole shape runs one ramp, from its start to its end; glow lights each step's own cells along it
  const span = [segs[0]?.x0 ?? 0, segs[n - 1]?.x1 ?? 0] as const;
  const stepCells = (g: (typeof segs)[number]) => glowCells(g.x0, g.x1, T / 2 - Math.max(g.a, g.b) / 2, T / 2 + Math.max(g.a, g.b) / 2, g.b < GLOW.thin * GLOW.step, span);
  const cells = glow
    ? segs.reduce(
        (o, g) => {
          const c = stepCells(g);
          return { lit: o.lit + c.lit, spark: o.spark + c.spark, violet: o.violet + c.violet, hot: o.hot + c.hot };
        },
        { lit: "", spark: "", violet: "", hot: "" },
      )
    : null;
  // glow's twinkle is for a step the question names: not the biggest drop the chart picks itself, nor a step only pointed at
  const named = glow && !loading && highlight != null ? segs[asked] : undefined;
  // the shared ramp (the Ramp Rule): solid all five steps, dither all five in sixteenths; glow its own blues
  const stops: (readonly [number, string])[] = glow
    ? ([[0, "glow-low"], [0.55, "glow-mid"], [1, "glow-high"]] as const).map(([at, c]) => [at, `var(--fnl-${c})`])
    : dither
      ? ditherStops()
      : RAMP.map(([at, c]) => [at, `var(--fnl-${c})`]);
  // the band of light runs along the step pointed at
  const lit = cur != null ? segs[cur] : undefined;
  const cls = ["fnl", `fnl-${visual}`, vertical ? "fnl-v" : "", phase === "wait" || loading ? "fnl-wait" : "fnl-play", loading ? "fnl-loading" : "", glow && away ? "fnl-away" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={loading ? t.loading : t.summary(data, { highlight: asked >= 0 ? steps[asked].label : undefined, format: fmt })}
      aria-busy={loading || undefined}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setActive(null)}
    >
      <style href="fnl-funnel" precedence="default">{FUNNEL_CSS}</style>
      {/* horizontal steps are equal columns, so the handle sits at its step's start before the shape is measured */}
      {/* vertical: the handles stand in a column before the shape, each on the line where its step starts */}
      {canMove && n > 1 && vertical && (
        <div className="fnl-side">{steps.slice(1).map((_, k) => handle(k + 1, { marginTop: Math.max(0, (edges[k + 1] ?? 0) - 8) }))}</div>
      )}
      {canMove && n > 1 && !vertical && <div className="fnl-handle">{steps.slice(1).map((_, k) => handle(k + 1, { insetInlineStart: `${((k + 1) / n) * 100}%` }))}</div>}
      <div
        ref={plot}
        className="fnl-plot"
        style={{ height: vertical ? F : height }}
        aria-hidden="true"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || !n || loading) return;
          setByKey(false);
          setActive(colAt(e));
        }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        onPointerUp={(e) => {
          if (e.pointerType === "mouse" || !n || loading) return;
          const i = colAt(e);
          setByKey(false);
          setActive(i === cur ? null : i);
        }}
      >
        {loading && ready && <LoadShape look={visual} down={vertical} F={F} T={T} id={gid} segs={layout(steps.map((_, i) => LOAD.taper ** i), { width: F, height: T, max: 1, ...along })} />}
        {!loading && ready && n > 0 && (
          <svg key={run} viewBox={vertical ? `0 0 ${T} ${F}` : `0 0 ${F} ${T}`} width={vertical ? T : F} height={vertical ? F : T} className={cur != null ? "fnl-some" : undefined}>
           {/* drawn with the steps along x; vertical turns it so they run down */}
           <g transform={vertical ? "matrix(0 1 1 0 0 0)" : undefined}>
            <defs>
              <linearGradient id={`${gid}h`} gradientUnits="userSpaceOnUse" x1={span[0]} x2={span[1]} y1={0} y2={0}>
                {stops.map(([at, c], k) => <stop key={k} offset={at} style={{ stopColor: c }} />)}
              </linearGradient>
              {/* solid's three slanted bands of light, as on a bar: each a gradient across a line through its place on the shape */}
              {!glow && !dither && BANDS.map(([u, share, cap, name, alpha, tilt], k) => {
                const t = 0.55 + tilt;
                const h = Math.min(cap, (span[1] - span[0]) * share);
                const [px, py] = [span[0] + u * (span[1] - span[0]), T / 2];
                const [dx, dy] = [Math.cos(t) * h, Math.sin(t) * h];
                const c = `var(--fnl-sheen-${name})`;
                const o = name === "deep" ? `calc(${alpha} * var(--fnl-deep-bands))` : `${alpha}`;
                return (
                  <linearGradient key={k} id={`${gid}b${k}`} gradientUnits="userSpaceOnUse" x1={px - dx} y1={py - dy} x2={px + dx} y2={py + dy}>
                    <stop offset={0} style={{ stopColor: c, stopOpacity: 0 }} />
                    <stop offset={0.5} style={{ stopColor: c, stopOpacity: o }} />
                    <stop offset={1} style={{ stopColor: c, stopOpacity: 0 }} />
                  </linearGradient>
                );
              })}
              {glow ? (
                <>
                  <pattern id={`${gid}e`} patternUnits="userSpaceOnUse" width={GLOW.step} height={GLOW.step}><rect width={GLOW.size} height={GLOW.size} rx={GLOW.corner} fill="#fff" /></pattern>
                  <mask id={`${gid}em`} maskUnits="userSpaceOnUse" x={0} y={0} width={F} height={T}><rect width={F} height={T} fill={`url(#${gid}e)`} /></mask>
                  {cells && ([["", cells.lit], ["s", cells.spark], ["v", cells.violet], ["x", cells.hot]] as const).map(([c, d]) => (
                    <mask key={c} id={`${gid}l${c}`} maskUnits="userSpaceOnUse" x={0} y={0} width={F} height={T}><path d={d} fill="#fff" /></mask>
                  ))}
                  <filter id={`${gid}bl`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={GLOW.blur} /></filter>
                  <filter id={`${gid}hb`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={GLOW.hotBlur} /></filter>
                  {named && <clipPath id={`${gid}tw`}><path d={named.d} /></clipPath>}
                  <filter id={`${gid}lift`} colorInterpolationFilters="sRGB">
                    <feComponentTransfer><feFuncR type="linear" slope={GLOW.liftLit} /><feFuncG type="linear" slope={GLOW.liftLit} /><feFuncB type="linear" slope={GLOW.liftLit} /></feComponentTransfer>
                    <feColorMatrix type="saturate" values={`${GLOW.liftSat}`} />
                  </filter>
                </>
              ) : dither ? (
                <>
                  {Array.from({ length: 17 }, (_, k) => (
                    <pattern key={k} id={`${gid}t${k}`} patternUnits="userSpaceOnUse" width={4 * LOOK.step} height={4 * LOOK.step}><path d={blockCells(k)} fill="#fff" /></pattern>
                  ))}
                  <mask id={`${gid}p`} maskUnits="userSpaceOnUse" x={0} y={0} width={F} height={T}>
                    {askedStrips(span[0], span[1]).map((s) => <rect key={s.x} x={s.x} width={s.w} height={T} fill={`url(#${gid}t${s.n})`} />)}
                  </mask>
                  <mask id={`${gid}w`} maskUnits="userSpaceOnUse" x={0} y={0} width={F} height={T}><rect width={F} height={T} fill={`url(#${gid}t16)`} /></mask>
                </>
              ) : (
                <pattern id={`${gid}g`} patternUnits="userSpaceOnUse" width={128} height={128}><image href={GRAIN} width={128} height={128} /></pattern>
              )}
            </defs>
            {segs.map((s, i) => {
              const fill = { fill: `url(#${gid}h)` };
              return (
                <g key={i} className={`fnl-seg${i === asked ? " fnl-hl" : ""}${i === cur ? " fnl-on" : ""}`} filter={glow && i === cur ? `url(#${gid}lift)` : undefined}>
                  {glow ? (
                    // glow: every cell stays as a dim track, and the lit cells bloom over it;
                    // the odd lit cell sparks pink, violet or hot, a hot cell tinted toward the band's cyan
                    (() => {
                      const tint = { s: "var(--fnl-glow-spark)", v: "var(--fnl-glow-violet)", x: "color-mix(in oklab,var(--fnl-glow-hot) 80%,var(--fnl-band-glow))" };
                      const sparks = (["s", "v", "x"] as const).map((c) => <path key={c} className="fnl-fill fnl-spark" d={s.d} style={{ fill: tint[c] }} mask={`url(#${gid}l${c})`} />);
                      return (
                        <>
                          <path className="fnl-fill" d={s.d} style={{ ...fill, opacity: "var(--fnl-track)" }} mask={`url(#${gid}em)`} />
                          <g filter={`url(#${gid}bl)`} className="fnl-bloom" style={{ opacity: "var(--fnl-bloom)" }}><path className="fnl-fill" d={s.d} style={fill} mask={`url(#${gid}l)`} />{sparks.slice(0, 2)}</g>
                          <path className="fnl-fill" d={s.d} style={fill} mask={`url(#${gid}l)`} />
                          <g filter={`url(#${gid}hb)`} className="fnl-bloom fnl-spark" style={{ opacity: "var(--fnl-hot-bloom)" }}>{sparks[2]}</g>
                          {sparks}
                        </>
                      );
                    })()
                  ) : (
                    <path className="fnl-fill" d={s.d} style={fill} mask={dither ? `url(#${gid}${i === cur ? "w" : "p"})` : undefined} />
                  )}
                  {/* solid's grain, laid over the step in its own shape */}
                  {!dither && !glow && BANDS.map((_, k) => <path key={k} className="fnl-sheen" d={s.d} fill={`url(#${gid}b${k})`} />)}
                  {!dither && !glow && <path className="fnl-grain" d={s.d} fill={`url(#${gid}g)`} />}
                </g>
              );
            })}
            {/* what the shape was before a share was moved, from the moved step on */}
            {ghost && what && <path className="fnl-ghost" d={outline(ghost.slice(what.at), T / 2)} />}
            {/* the handle's tick: from the handle's side (the top, or beside the shape when vertical) across the shape */}
            {hs && <path className="fnl-tick" d={`M${hs.x0} 0V${T / 2 + hs.a / 2 + 3}`} />}
           </g>
          </svg>
        )}
        {/* glow's twinkle: a pale copy with its bloom over one lit cell in ten of the named step, each group an SVG of its own that fades as one picture */}
        {named && (
          <div key={`tw${run}`} className="fnl-twinkles" style={{ width: F, height: T, transform: vertical ? "matrix(0,1,1,0,0,0)" : undefined }}>
            {stepCells(named).twinkle.map((d, i) => d && (
              <svg key={i} className="fnl-twinkle" width={F} height={T} viewBox={`0 0 ${F} ${T}`} style={{ animationDelay: `calc(var(--garage-duration-long,.9s) + var(--garage-duration-pulse,1.1s) * ${i / TWINKLE.phases})`, animationIterationCount: TWINKLE.beats }}>
                <g filter={`url(#${gid}bl)`} style={{ opacity: "var(--fnl-bloom)" }}><path d={d} clipPath={`url(#${gid}tw)`} /></g>
                <path d={d} clipPath={`url(#${gid}tw)`} />
              </svg>
            ))}
          </div>
        )}
        {/* the band of light: once each time a step is pointed at, in the look's own material */}
        {lit && (() => {
          const rad = (LIGHT.angle * Math.PI) / 180;
          const [sin, cos] = [Math.sin(rad), Math.cos(rad)];
          const travel = F * Math.abs(sin) + T * Math.abs(cos);
          const at = (x: number) => (x - F / 2) * sin + travel / 2;
          return (
            <i
              key={`light${cur}`}
              className="fnl-light"
              style={{
                width: F,
                height: T,
                transform: vertical ? "matrix(0,1,1,0,0,0)" : undefined,
                clipPath: `path("${lit.d}")`,
                ["--fnl-from" as string]: `${at(lit.x0) - LIGHT.half}px`,
                ["--fnl-to" as string]: `${at(lit.x1)}px`,
                ["--fnl-half" as string]: `${LIGHT.half}px`,
                ["--fnl-angle" as string]: `${LIGHT.angle}deg`,
              }}
            />
          );
        })()}
      </div>
      <ol key={run} ref={list} className="fnl-list" style={vertical ? undefined : { gridTemplateColumns: `repeat(${Math.max(1, n)}, minmax(0, 1fr))` }} onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}>
        {steps.map((s, i) => (
          <li
            key={i}
            className={`${i === asked ? "fnl-hl" : ""}${i === cur ? " fnl-on" : ""}` || undefined}
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse" || loading) return;
              setByKey(false);
              setActive(i);
            }}
          >
            <span className="fnl-name">{s.label}</span>
            <span className="fnl-val">{fmt(values[i])}</span>
            {/* the handles carry the shares, so the list leaves them out */}
            {canMove && n > 1 ? null : <span className="fnl-share">{i === 0 ? t.start : t.kept(percent(shown[i]))}</span>}
            {s.why && <span className="fnl-why">{s.why}</span>}
          </li>
        ))}
      </ol>
      {said && <p className="fnl-say" aria-live="polite">{said}</p>}
      {cur != null && (
        <div ref={tipRef} className="fnl-tip" style={tip ? { insetInlineStart: rtl && !vertical ? w - tip.x - tipSize.w : tip.x, top: tip.y + lift } : undefined} aria-hidden="true">
          <span className="fnl-tip-row">
            <i style={{ background: "var(--fnl-highlight)" }} />
            {steps[cur].label}
            <em>{fmt(values[cur])}</em>
          </span>
          {curNote && <small>{curNote}</small>}
          {curFirst && <small>{curFirst}</small>}
        </div>
      )}
      <span className="fnl-sr" aria-live="polite">
        {byKey && cur != null ? [`${steps[cur].label}, ${fmt(values[cur])}`, curNote, curFirst, steps[cur].why].filter(Boolean).join(". ") + "." : ""}
      </span>
    </div>
  );
}

// The one exception to one gray and one accent: the whole shape is the accent,
// one ramp from its start to its end in every look. The step the question was
// about (by default the biggest drop) is named in bold under it, not coloured
// apart. No red: a funnel has no limit. Steps are parted by a 1px gap of the
// surface. Defaults sit in :where() so any class on the chart
// (className) can set the variables; fnl-dark, or a shadcn-style .dark
// ancestor, switches the preset. --fnl-surface is the gap between steps: set it
// to your background.
export const FUNNEL_CSS = `
:where(.fnl,.fnl-theme){
  --fnl-highlight:var(--garage-accent,#2563eb);--fnl-surface:var(--garage-surface,#ffffff);
  --fnl-ramp-deep:var(--garage-ramp-deep,#4347c9);--fnl-ramp-low:var(--garage-ramp-low,#3f52e0);--fnl-ramp-high:var(--garage-ramp-high,#0369a1);--fnl-ramp-tip:var(--garage-ramp-tip,#67e8f9);
  --fnl-sheen-deep:#3730a3;--fnl-sheen-high:#22d3ee;--fnl-sheen-tip:#cffafe;--fnl-deep-bands:1;
  --fnl-glow-low:var(--garage-glow-low,#4a45d8);--fnl-glow-mid:var(--garage-glow-mid,#5b5ef0);--fnl-glow-high:var(--garage-glow-high,#0e9fbf);--fnl-glow-spark:var(--garage-glow-spark,#e11d74);--fnl-glow-violet:var(--garage-glow-violet,#7c3aed);--fnl-glow-hot:var(--garage-glow-hot,#1e1b4b);--fnl-twinkle:var(--fnl-glow-high);
  --fnl-band-lit:#ffffff;--fnl-band-dither:#172554;--fnl-band-glow:#0e9fbf;--fnl-track:.2;--fnl-bloom:.5;--fnl-hot-bloom:0;
  --fnl-text:var(--garage-text,#374151);--fnl-text-muted:var(--garage-text-muted,#6b7280);--fnl-text-strong:var(--garage-text-strong,#111827);--fnl-tip-bg:var(--garage-tip-bg,#ffffff);--fnl-tip-text:var(--garage-tip-text,#111827);--fnl-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.fnl{--fnl-pill-pad:8px;--fnl-pill-block:4px;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--fnl-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.fnl:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--fnl-highlight);border-radius:var(--garage-radius,8px)}
.fnl-plot{position:relative}
.fnl:dir(rtl) .fnl-plot{transform:scaleX(-1)}
.fnl svg{display:block;touch-action:pan-y}
.fnl-fill{fill:var(--fnl-highlight);stroke:var(--fnl-surface);stroke-width:var(--garage-stroke-hair,1px);transition:opacity var(--garage-duration-state,.15s) ease}
.fnl-grain{mix-blend-mode:overlay;pointer-events:none}
.fnl-sheen{pointer-events:none}
.fnl-bloom{pointer-events:none}
/* room above the handles for the pill, which grows 4px upward */
.fnl:has(.fnl-handle){padding-top:var(--fnl-pill-block)}
.fnl-handle{position:relative;height:16px;margin-bottom:var(--garage-label-gap,4px);white-space:nowrap}
.fnl-handle .fnl-move{position:absolute;top:0}
.fnl-tick{fill:none;stroke:var(--fnl-text);stroke-width:var(--garage-stroke-hair,1px);stroke-dasharray:3 2;pointer-events:none}
.fnl-ghost{fill:none;stroke:var(--fnl-text-muted);stroke-width:var(--garage-stroke-hair,1px);stroke-dasharray:3 3;pointer-events:none}
.fnl-seg{transition:opacity var(--garage-duration-state,.15s) ease}
.fnl-some .fnl-seg:not(.fnl-on){opacity:var(--garage-dim,.35)}
.fnl-glow .fnl-on{--fnl-bloom:1}
.fnl-twinkles{position:absolute;top:0;left:0;transform-origin:0 0;pointer-events:none}
.fnl:has(.fnl-some) .fnl-twinkles{visibility:hidden}
.fnl-twinkle{position:absolute;top:0;left:0;opacity:0;fill:var(--fnl-twinkle)}
.fnl-play:not(.fnl-away) .fnl-twinkle{animation:fnl-twinkle var(--garage-duration-pulse,1.1s) ease}
@keyframes fnl-twinkle{50%{opacity:1}}
@property --fnl-b{syntax:"<length>";inherits:false;initial-value:0px}
.fnl-light{transform-origin:0 0;--fnl-light-fill:color-mix(in srgb,var(--fnl-band-lit) 62%,transparent);
  --fnl-light-mask:linear-gradient(var(--fnl-angle),transparent calc(var(--fnl-b) - var(--fnl-half)),rgb(0 0 0/30%) calc(var(--fnl-b) - var(--fnl-half) * .4),black var(--fnl-b),rgb(0 0 0/30%) calc(var(--fnl-b) + var(--fnl-half) * .4),transparent calc(var(--fnl-b) + var(--fnl-half)));
  --fnl-light-cols:linear-gradient(black,black);--fnl-light-rows:linear-gradient(black,black);--fnl-light-cell:100% 100%;
  position:absolute;top:0;left:0;pointer-events:none;background:var(--fnl-light-fill);
  mask-image:var(--fnl-light-mask),var(--fnl-light-cols),var(--fnl-light-rows);mask-size:100% 100%,var(--fnl-light-cell),var(--fnl-light-cell);mask-composite:intersect;
  animation:fnl-light var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both,fnl-light-out var(--garage-duration-fade,.35s) ease var(--garage-duration-long,.9s) both}
.fnl-dither .fnl-light{--fnl-light-fill:var(--fnl-band-dither);--fnl-light-cols:linear-gradient(90deg,black 2px,transparent 2px);--fnl-light-rows:linear-gradient(black 2px,transparent 2px);--fnl-light-cell:3px 3px}
.fnl-glow .fnl-light{--fnl-light-fill:var(--fnl-band-glow);--fnl-light-cols:linear-gradient(90deg,black 4px,transparent 4px);--fnl-light-rows:linear-gradient(black 4px,transparent 4px);--fnl-light-cell:5px 5px}
@keyframes fnl-light{from{--fnl-b:var(--fnl-from)}to{--fnl-b:var(--fnl-to)}}
@keyframes fnl-light-out{from{opacity:1}to{opacity:0}}
.fnl-list{display:grid;margin:var(--garage-legend-space,16px) 0 0;padding:0;list-style:none}
.fnl-list li{display:flex;flex-direction:column;align-items:flex-start;min-width:0;padding-inline-end:var(--garage-list-gap,8px);overflow-wrap:anywhere}
.fnl-share,.fnl-why{color:var(--fnl-text-muted)}
.fnl-hl .fnl-name,.fnl-hl .fnl-val,.fnl-on .fnl-name{font-weight:var(--garage-weight-strong,600);color:var(--fnl-text-strong)}
.fnl-move{display:inline-flex;align-items:center;gap:var(--garage-tip-gap,4px);cursor:ns-resize;touch-action:none;user-select:none;color:var(--fnl-text);border-radius:var(--garage-radius,8px);outline:none;transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.fnl-grip{--fnl-grip:12px;width:var(--fnl-grip);height:var(--fnl-grip);flex:none;fill:none;stroke:currentColor;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.fnl-move:not(.fnl-pill,:focus-visible):hover{color:var(--fnl-text-strong)}
/* the pill grows outward, so the words under it keep their place and wrap the same */
.fnl-pill,.fnl-move:focus-visible{padding:var(--fnl-pill-block) var(--fnl-pill-pad);margin:calc(0px - var(--fnl-pill-block)) calc(0px - var(--fnl-pill-pad));border-radius:12px;background:var(--fnl-text-strong);color:var(--fnl-surface)}
.fnl-move:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--fnl-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--fnl-highlight)}
.fnl-say{margin:var(--garage-legend-space,16px) 0 0}
/* vertical: the shape in two fifths, each step's words beside its row */
.fnl-v{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);column-gap:var(--garage-legend-space,16px);align-items:start}
.fnl-v .fnl-list{margin:0}
.fnl-v .fnl-list li{padding-block:var(--garage-list-gap,8px)}
/* the handle column: every handle in one cell, pushed down to its step, against the shape; room at the start for the pill */
.fnl-v:has(.fnl-side){grid-template-columns:max-content minmax(0,2fr) minmax(0,3fr)}
.fnl-side{display:grid;justify-items:end;padding-inline-start:var(--fnl-pill-pad);white-space:nowrap}
.fnl-side .fnl-move{grid-area:1/1;align-self:start}
.fnl-v .fnl-say{grid-column:1/-1}
.fnl-v.fnl-wait .fnl-plot>svg:not(.fnl-load){clip-path:inset(0 0 100% 0)}
.fnl-v.fnl-play .fnl-plot>svg:not(.fnl-load){animation-name:fnl-grow-v}
@keyframes fnl-grow-v{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
.fnl-wait .fnl-plot>svg:not(.fnl-load){clip-path:inset(0 100% 0 0)}
.fnl-play .fnl-plot>svg:not(.fnl-load){animation:fnl-grow var(--garage-duration-long,.9s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
@keyframes fnl-grow{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.fnl-wait :is(.fnl-val,.fnl-share,.fnl-why,.fnl-handle,.fnl-side,.fnl-say){opacity:0}
.fnl-play :is(.fnl-val,.fnl-share,.fnl-why,.fnl-handle,.fnl-side,.fnl-say){animation:fnl-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
.fnl-loading :is(.fnl-val,.fnl-share,.fnl-why,.fnl-handle,.fnl-side,.fnl-say){visibility:hidden}
.fnl-load{position:absolute;top:0;left:0;pointer-events:none;fill:var(--fnl-text-muted)}
.fnl-load-step{fill:none;stroke:var(--fnl-text-muted);stroke-width:var(--garage-stroke-hair,1px);opacity:var(--garage-pulse,.35)}
@property --fnl-load-x{syntax:"<length>";inherits:false;initial-value:0px}
.fnl-load-run{transform:translateX(var(--fnl-load-x));animation:fnl-pace var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
.fnl-load-snap{transform:translateX(round(var(--fnl-load-x),var(--fnl-load-step)))}
@keyframes fnl-pace{to{--fnl-load-x:var(--fnl-load-f)}}
@keyframes fnl-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){
  .fnl-wait .fnl-plot>svg:not(.fnl-load),.fnl-v.fnl-wait .fnl-plot>svg:not(.fnl-load){clip-path:none}
  .fnl-play .fnl-plot>svg:not(.fnl-load),.fnl-v.fnl-play .fnl-plot>svg:not(.fnl-load),.fnl-play :is(.fnl-val,.fnl-share,.fnl-why,.fnl-handle,.fnl-side,.fnl-say){animation:none}
  .fnl-wait :is(.fnl-val,.fnl-share,.fnl-why,.fnl-handle,.fnl-side,.fnl-say){opacity:1}
  .fnl-load-run{display:none}
  .fnl-light,.fnl-twinkles{display:none}
  .fnl-fill,.fnl-seg,.fnl-move{transition:none}
}
.fnl-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--fnl-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--fnl-tip-bg);color:var(--fnl-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.fnl-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.fnl-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.fnl-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.fnl-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.fnl-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.fnl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.fnl-dark .fnl,.fnl.fnl-dark,.fnl-dark .fnl-theme,.fnl-theme.fnl-dark,.dark .fnl,.dark .fnl-theme,.fnl.fnl-glow){
  --fnl-highlight:var(--garage-accent-dark,#4f8ff7);--fnl-surface:var(--garage-surface-dark,#1a1b1e);
  --fnl-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--fnl-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--fnl-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--fnl-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);
  --fnl-sheen-deep:#2b318f;--fnl-sheen-high:#7fe0fa;--fnl-sheen-tip:#e6fbff;--fnl-deep-bands:1.3;
  --fnl-glow-low:var(--garage-glow-low-dark,#3536a8);--fnl-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--fnl-glow-high:var(--garage-glow-high-dark,#67d4f0);--fnl-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--fnl-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--fnl-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--fnl-twinkle:color-mix(in oklab,var(--fnl-glow-high),#fff 85%);
  --fnl-band-lit:#e6fbff;--fnl-band-dither:#e6fbff;--fnl-band-glow:#d6f7ff;--fnl-track:.26;--fnl-bloom:.85;--fnl-hot-bloom:1;
  --fnl-text:var(--garage-text-dark,#d1d5db);--fnl-text-muted:var(--garage-text-muted-dark,#9ca3af);--fnl-text-strong:var(--garage-text-strong-dark,#f9fafb);--fnl-tip-bg:var(--garage-tip-bg-dark,#232428);--fnl-tip-text:var(--garage-tip-text-dark,#f3f4f6);--fnl-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.fnl.fnl-glow:not(.dark *,.fnl-dark *,.fnl-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--fnl-surface)}
@media (forced-colors:active){
.fnl{--garage-dim:1!important;--garage-tip-note:1!important}
.fnl,.fnl-theme{--fnl-highlight:Highlight!important;--fnl-surface:Canvas!important;--fnl-ramp-deep:Highlight!important;--fnl-ramp-low:Highlight!important;--fnl-ramp-high:Highlight!important;--fnl-ramp-tip:Highlight!important;--fnl-sheen-deep:Highlight!important;--fnl-sheen-high:Highlight!important;--fnl-sheen-tip:Highlight!important;--fnl-glow-low:Highlight!important;--fnl-glow-mid:Highlight!important;--fnl-glow-high:Highlight!important;--fnl-glow-spark:Highlight!important;--fnl-glow-violet:Highlight!important;--fnl-glow-hot:Highlight!important;--fnl-twinkle:Highlight!important;--fnl-band-lit:Highlight!important;--fnl-band-dither:Highlight!important;--fnl-band-glow:Highlight!important;--fnl-text:CanvasText!important;--fnl-text-muted:CanvasText!important;--fnl-text-strong:CanvasText!important;--fnl-tip-bg:Canvas!important;--fnl-tip-text:CanvasText!important;--fnl-tip-border:CanvasText!important}
.fnl{forced-color-adjust:none}
.fnl .fnl-fill{mask:none!important}
.fnl-pill,.fnl-move:focus-visible{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.fnl-grain,.fnl-sheen,.fnl-light,.fnl-bloom,.fnl-spark,.fnl-twinkles{display:none}
}
`;
