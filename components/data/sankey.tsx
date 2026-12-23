"use client";
// Sankey · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/sankey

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

/** One flow: from a node, to a node, how much. With limit, its tooltip and the sentence say how far over or under it is. */
export type Flow = { from: string; to: string; value: number; limit?: number };
export type Measure = (text: string, bold?: boolean) => number;
type Format = (v: number) => string;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Drops flows with no number or nothing in them, a node flowing to itself, and any flow that would loop back. Keeps your order. */
export function clean(flows: readonly Flow[]): Flow[] {
  const next = new Map<string, string[]>();
  const reaches = (a: string, b: string) => {
    const seen = new Set<string>();
    const stack = [a];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === b) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(next.get(n) ?? []));
    }
    return false;
  };
  const out: Flow[] = [];
  for (const f of flows) {
    if (!isNum(f.value) || f.value <= 0 || f.from === f.to || reaches(f.to, f.from)) continue;
    next.set(f.from, [...(next.get(f.from) ?? []), f.to]);
    out.push(isNum(f.limit) ? { from: f.from, to: f.to, value: f.value, limit: f.limit } : { from: f.from, to: f.to, value: f.value });
  }
  return out;
}

type Node0 = { name: string; col: number; value: number; hasIn: boolean };

/** Nodes in the order they first appear, each in the column of its longest path from a source. Flows must be clean. */
function structure(flows: readonly Flow[]) {
  const by = new Map<string, Node0>();
  const add = (name: string) => by.get(name) ?? by.set(name, { name, col: 0, value: 0, hasIn: false }).get(name)!;
  const inV = new Map<string, number>();
  const outV = new Map<string, number>();
  for (const f of flows) {
    add(f.from);
    add(f.to).hasIn = true;
    outV.set(f.from, (outV.get(f.from) ?? 0) + f.value);
    inV.set(f.to, (inV.get(f.to) ?? 0) + f.value);
  }
  const nodes = [...by.values()];
  for (let pass = 0; pass < nodes.length; pass++) for (const f of flows) by.get(f.to)!.col = Math.max(by.get(f.to)!.col, by.get(f.from)!.col + 1);
  for (const n of nodes) n.value = Math.max(inV.get(n.name) ?? 0, outV.get(n.name) ?? 0);
  const cols = nodes.length ? Math.max(...nodes.map((n) => n.col)) + 1 : 0;
  // columns keep first-appearance order, so a list written top to bottom draws top to bottom
  const ordered = nodes.map((n, i) => ({ n, i })).sort((a, b) => a.n.col - b.n.col || a.i - b.i).map((o) => o.n);
  return { nodes: ordered, by, cols };
}

/** Decimal places a number is written with: 4.2 has 1, 1.5e-7 has 8. */
const places = (n: number) => {
  const [m, e = "0"] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e));
};
/** The distance to the limit, rounded to the most decimals in either, so no float noise. */
const gapOf = (v: number, limit: number) => +Math.abs(v - limit).toFixed(Math.min(20, Math.max(places(v), places(limit))));

/** Where a flow sits against its limit, in words. */
export function limitNote(v: number, limit: number | undefined, fmt: Format, t: SankeyLabels): string {
  if (limit == null) return "";
  if (v === limit) return t.atLimit;
  const gap = fmt(gapOf(v, limit));
  return v > limit ? t.over(gap, fmt(limit)) : t.under(gap, fmt(limit));
}

const asList = (h?: string | readonly string[]) => (h == null ? [] : Array.isArray(h) ? h : [h]);
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const MAX_SAID = 24;

/** The chart in one sentence, for screen readers: what came in, where each node's flows went, what is over. Lists 24 flows at most. */
export function describe(flows: readonly Flow[], opts: { highlight?: string | readonly string[]; format?: Format } = {}): string {
  const fmt = opts.format ?? plain;
  const c = clean(flows);
  if (!c.length) return "Sankey chart. No flows yet.";
  const s = structure(c);
  const total = s.nodes.filter((n) => !n.hasIn).reduce((a, n) => a + n.value, 0);
  let out = `Sankey chart, ${c.length} ${c.length === 1 ? "flow" : "flows"} in ${s.cols} columns, ${fmt(total)} in all.`;
  let said = 0;
  for (const n of s.nodes) {
    const kids = c.filter((f) => f.from === n.name);
    if (!kids.length || said >= MAX_SAID) continue;
    const shown = kids.slice(0, MAX_SAID - said).map((f) => `${f.to} ${fmt(f.value)}`);
    said += shown.length;
    const cut = said >= MAX_SAID && said < c.length;
    out += ` ${n.name} ${fmt(n.value)} to ${cut ? shown.join(", ") : and(shown)}${cut ? `, and ${c.length - said} more flows` : ""}.`;
  }
  const over = c.filter((f) => f.limit != null && f.value > f.limit);
  if (over.length) out += ` Over the limit: ${over.map((f) => `${f.from} to ${f.to}, ${fmt(f.value)}, ${limitNote(f.value, f.limit, fmt, SANKEY_LABELS)}`).join("; ")}.`;
  for (const name of asList(opts.highlight)) {
    const n = s.by.get(name);
    if (n) out += ` Marked: ${n.name}, ${fmt(n.value)}.`;
  }
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type SankeyLabels = {
  /** A flow's name in the tooltip and for screen readers. */
  flow: (from: string, to: string) => string;
  /** Its share of where it came from; share is already formatted, like "45%". */
  share: (share: string, from: string) => string;
  /** Amounts are already formatted. */
  over: (amount: string, limit: string) => string;
  under: (amount: string, limit: string) => string;
  atLimit: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
};

export const SANKEY_LABELS: SankeyLabels = {
  flow: (a, b) => `${a} to ${b}`,
  share: (s, from) => `${s} of ${from}`,
  over: (a, l) => `${a} over the ${l} limit`,
  under: (a, l) => `${a} under the ${l} limit`,
  atLimit: "At the limit",
  summary: describe,
};

export type LaidNode = {
  name: string;
  col: number;
  value: number;
  /** The value, formatted. */
  text: string;
  x: number;
  y: number;
  h: number;
  /** One line: [name], drawn with the value after it. Two: [name, value], each cut to fit. */
  lines: string[];
  lx: number;
  ly: number;
  /** Label width; a chip of background sits behind it, CHIP wider on each side. */
  lw: number;
};
export type LaidLink = Flow & {
  i: number;
  h: number;
  over: boolean;
  sy: number;
  ty: number;
  x0: number;
  x1: number;
  d: string;
};

const NODE_W = 8;
const PAD = 6;
const LINE = 16;
const GAP = 8;
// the 1px gap drawn around every band would swallow a thinner one, so no band draws under 2px
const MIN_BAND = 2;
const CHIP = 4;

/** Cuts text with an ellipsis until it fits maxW. */
function fit(s: string, maxW: number, measure: Measure, bold = false): string {
  if (measure(s, bold) <= maxW) return s;
  let n = s;
  while (n.length > 1 && measure(`${n}…`, bold) > maxW) n = n.slice(0, -1);
  return `${n}…`;
}

/** How the flows are filled: solid (the default: as drawn, with grain), dither (2px squares; gray flows an even checkerboard, a thin one whole, the flows asked about denser along their way, and a flow hover lights whole) or glow (4px cells; the flows asked about are lit and bloom, more of them toward their end, and now and then a cell sparks violet, pink or hot). */
export type Visual = "solid" | "dither" | "glow";

/**
 * Dither's numbers: its grid; a gray flow's density, `gray`, the same everywhere so the field of
 * flows is an even, quiet texture, and whole for a flow under `thin` px so it keeps its shape;
 * and the density of the flows asked about, `from` plus `rise` times how far along they are, to
 * the power `curve`.
 */
const LOOK = { size: 2, step: 3, gray: 0.5, thin: 9, from: 0.5, rise: 0.6, curve: 1.3 };
/**
 * Glow's numbers: 4px cells on a 5px grid with a rounded corner. A cell of a flow asked about
 * is lit when its noise is under `lit` plus `rise` times how far along the flows it is, so more
 * of them are lit toward the end; the lit cells bloom by `blur` px, and in dark a hot cell has a
 * small bloom of its own, `hotBlur` px (in light the hot cell is dark, and a dark bloom is a smudge).
 * About one lit cell in `twinkle` of the flows asked about twinkles, in `groups` that start one after another across a beat, for `beats` beats.
 */
const GLOW = { size: 4, step: 5, corner: 0.8, lit: 0.45, rise: 0.5, blur: 3, hotBlur: 2, twinkle: 10, groups: 8, beats: 3 };
/** A cell's noise, from its place on the grid only, so the same chart draws the same cells. */
const noise = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/**
 * Glow's lit cells for the flows asked about, across x from `x0` to `x1` and y from `y0` to `y1`,
 * split by colour: now and then a lit cell is hot (1 in 300 at the start, rising to 1 in 20 at
 * the end, so the eye goes to the end), pink (about 1 in 10 in the first two thirds, as on the
 * bar chart) or violet (about 1 in 5 near the start, fewer than the bar chart's, so a short path
 * stays blue; thinning out by four fifths of the way). The rest take the path's blues, and so
 * does every cell under or just round a box in `avoid` (the label chips), so no spark competes
 * with the words. With `every`, about one lit cell in `every`, of any colour and never by a chip,
 * also twinkles: `twinkle` holds those cells with each one's `phase` (0 to 1) of the beat.
 */
export function glowCells(x0: number, x1: number, y0: number, y1: number, avoid: Box[] = [], every = 0): { lit: string; spark: string; violet: string; hot: string; twinkle: { x: number; y: number; d: string; phase: number }[] } {
  const { size, step, corner, lit, rise } = GLOW;
  const out = { lit: "", spark: "", violet: "", hot: "", twinkle: [] as { x: number; y: number; d: string; phase: number }[] };
  for (let i = Math.floor(x0 / step); i * step < x1; i++) {
    const k = Math.max(0, Math.min(1, (i * step + size / 2 - x0) / Math.max(1, x1 - x0)));
    for (let j = Math.floor(y0 / step); j * step < y1; j++) {
      if (noise(i, j) >= lit + rise * k) continue;
      const s = noise(i + 17, j + 29);
      const x = i * step, y = j * step;
      const calm = avoid.some((b) => x + size > b.x - size && x < b.x + b.w + size && y + size > b.y - size && y < b.y + b.h + size);
      const kind = calm ? "lit" : s > 0.997 - 0.05 * k * k * k ? "hot" : k >= 0.8 ? "lit" : s > 0.9 && k < 0.65 ? "spark" : s > 0.9 - 0.2 * Math.min(1, Math.max(0, (0.8 - k) / 0.45)) ? "violet" : "lit";
      const d = `M${i * step + corner} ${j * step}h${size - 2 * corner}a${corner} ${corner} 0 0 1 ${corner} ${corner}v${size - 2 * corner}a${corner} ${corner} 0 0 1 -${corner} ${corner}h-${size - 2 * corner}a${corner} ${corner} 0 0 1 -${corner} -${corner}v-${size - 2 * corner}a${corner} ${corner} 0 0 1 ${corner} -${corner}z`;
      out[kind] += d;
      if (every && !calm && noise(i + 41, j + 53) < 1 / every) out.twinkle.push({ x: i * step, y: j * step, d, phase: noise(i + 5, j + 11) });
    }
  }
  return out;
}
/** The path's three blues, `t` of the way from where it starts to where it ends. */
const rampColor = (t: number) =>
  t <= 0.5
    ? `color-mix(in oklab, var(--snk-path-start), var(--snk-path) ${Math.round(t * 200)}%)`
    : `color-mix(in oklab, var(--snk-path), var(--snk-path-end) ${Math.round((t - 0.5) * 200)}%)`;
/** The band of light's angle (it leans 24 degrees, as on the line chart) and its half width along its travel. */
const LIGHT = { angle: 114, half: 48 };
/** A 4x4 ordered (Bayer) threshold pattern, read row by row. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** How many of the 16 cells in a Bayer block a density keeps. */
export const kept = (dense: number) => Math.max(0, Math.min(16, Math.ceil(16 * dense - 0.5)));
/** A gray flow's density: even, and whole for a thin flow, so it is a strip of squares. */
export const grayDense = (h: number) => (h < LOOK.thin ? 1 : LOOK.gray);
/** Which dither mask a flow takes: every square while hover lights it, the asked-about strips, or the gray pattern for its thickness. */
export const ditherMask = (lit: boolean, asked: boolean, h: number) => (lit ? "d16" : asked ? "p" : `d${kept(grayDense(h))}`);
/** The squares of one 4x4 Bayer block that `n` keeps. */
const blockCells = (n: number) => {
  let d = "";
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (BAYER[j * 4 + i] < n) d += `M${i * LOOK.step} ${j * LOOK.step}h${LOOK.size}v${LOOK.size}h-${LOOK.size}z`;
  return d;
};
/** The flows asked about, as strips across x from `x0` to `x1`, each the width of the columns that keep the same number of squares. */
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

/** Solid's grain: film grain as one tile of SVG noise, laid over each flow. `mid` over the flows asked about, `quiet` over gray. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Whether the middle of a glow cell at x, y lies inside a flow, read off the ribbon's curves. */
function inBand(l: LaidLink, x: number, y: number): boolean {
  const top = (at: number) => {
    let [lo, hi] = [0, 1];
    for (let k = 0; k < 16; k++) {
      const t = (lo + hi) / 2;
      if (l.x0 + (l.x1 - l.x0) * (1.5 * t * (1 - t) + t ** 3) < at) lo = t;
      else hi = t;
    }
    return l.sy + (l.ty - l.sy) * (3 * lo ** 2 - 2 * lo ** 3);
  };
  const [cx, cy] = [x + GLOW.size / 2, y + GLOW.size / 2];
  const t = top(cx);
  return cx >= l.x0 && cx <= l.x1 && cy >= t && cy <= t + l.h;
}

function ribbon(x0: number, x1: number, y0: number, y1: number, h: number): string {
  const xm = r2((x0 + x1) / 2);
  const [a, b, c, d, e, f] = [x0, x1, y0, y1, y0 + h, y1 + h].map(r2);
  return `M${a},${c}C${xm},${c} ${xm},${d} ${b},${d}L${b},${f}C${xm},${f} ${xm},${e} ${a},${e}Z`;
}

/**
 * Where everything goes at this width. Band thickness is one scale everywhere;
 * every node gets at least its label's height, so a column grows taller rather
 * than let two labels touch. A label that won't fit beside its value on one
 * line puts the value under the name. Flows must be clean.
 */
export function layout(opts: { flows: readonly Flow[]; width: number; height: number; gap?: number; measure: Measure; format: Format }) {
  const { flows, width: W, measure, format, gap = GAP } = opts;
  const s = structure(flows);
  if (!s.cols || W <= 0) return { nodes: [] as LaidNode[], links: [] as LaidLink[], cols: 0, height: 0 };
  const last = s.cols - 1;
  const one = (n: Node0) => measure(n.name, true) + measure(` ${format(n.value)}`);
  const two = (n: Node0) => Math.max(measure(n.name, true), measure(format(n.value)));
  const tail = s.nodes.filter((n) => n.col === last);
  const cap = W * 0.4;
  const wide = Math.max(...tail.map(one));
  // under 520px the last column stacks name over value, so the columns before it keep room for their names
  const lastW = Math.min(cap, wide <= cap && W >= 520 ? wide : Math.max(...tail.map(two)));
  const span = Math.max(0, W - NODE_W - PAD - lastW - CHIP);
  const colX = (c: number) => (last ? (c * span) / last : 0);

  const H = Math.max(40, opts.height);
  const k = Math.min(
    ...Array.from({ length: s.cols }, (_, c) => {
      const col = s.nodes.filter((n) => n.col === c);
      const sum = col.reduce((a, n) => a + n.value, 0);
      return Math.max(1, H - (col.length - 1) * gap) / sum;
    }),
  );

  const band = (v: number) => Math.max(MIN_BAND, v * k);
  const thick = (name: string) =>
    Math.max(...(["from", "to"] as const).map((e) => flows.filter((f) => f[e] === name).reduce((a, f) => a + band(f.value), 0)));
  const nodes: LaidNode[] = [];
  const placed = new Map<string, LaidNode>();
  let height = 0;
  for (let c = 0; c < s.cols; c++) {
    const x = colX(c);
    const lx = x + NODE_W + PAD;
    const room = (c === last ? W : colX(c + 1) - PAD) - CHIP - lx;
    const col = s.nodes.filter((m) => m.col === c).map((n) => {
      const text = format(n.value);
      const lines = one(n) <= room ? [n.name] : [fit(n.name, room, measure, true), fit(text, room, measure)];
      const lw = lines.length === 1 ? one(n) : Math.max(measure(lines[0], true), measure(lines[1]));
      const h = thick(n.name);
      return { n, text, lines, lw, h, slot: Math.max(h, lines.length * LINE) };
    });
    // Stacked from the top, then each node slides toward the middle of what flows into it,
    // keeping its order and its gap, so a band rarely has to climb across a column.
    const tops: number[] = [];
    col.forEach((_, i) => tops.push(i ? tops[i - 1] + col[i - 1].slot + gap : 0));
    const packed = col.length ? tops[col.length - 1] + col[col.length - 1].slot : 0;
    const bound = Math.max(height, packed);
    if (c > 0) {
      col.forEach((m, i) => {
        const ins = flows.filter((f) => f.to === m.n.name);
        const sum = ins.reduce((a, f) => a + f.value, 0);
        const mid = ins.reduce((a, f) => a + f.value * (placed.get(f.from)!.y + placed.get(f.from)!.h / 2), 0) / sum;
        tops[i] = Math.max(i ? tops[i - 1] + col[i - 1].slot + gap : 0, mid - m.slot / 2);
      });
      for (let i = col.length - 1; i >= 0; i--) tops[i] = Math.min(tops[i], i === col.length - 1 ? bound - col[i].slot : tops[i + 1] - gap - col[i].slot);
    }
    col.forEach((m, i) => {
      const lh = m.lines.length * LINE;
      const node = { name: m.n.name, col: c, value: m.n.value, text: m.text, x, y: tops[i] + (m.slot - m.h) / 2, h: m.h, lines: m.lines, lx, ly: tops[i] + (m.slot - lh) / 2, lw: m.lw };
      nodes.push(node);
      placed.set(node.name, node);
    });
    height = Math.max(height, packed);
  }

  const at = new Map(nodes.map((n) => [n.name, n]));
  const outAt = new Map<string, number>();
  const inAt = new Map<string, number>();
  const links: LaidLink[] = flows.map((f, i) => ({ ...f, i, h: band(f.value), over: f.limit != null && f.value > f.limit, sy: 0, ty: 0, x0: 0, x1: 0, d: "" }));
  // bands leave a node in the order of where they land, and land in the order of where they left
  const byTarget = [...links].sort((a, b) => at.get(a.to)!.y - at.get(b.to)!.y || a.i - b.i);
  for (const l of byTarget) {
    const src = at.get(l.from)!;
    l.sy = src.y + (outAt.get(l.from) ?? 0);
    outAt.set(l.from, (outAt.get(l.from) ?? 0) + l.h);
  }
  const bySource = [...links].sort((a, b) => at.get(a.from)!.col - at.get(b.from)!.col || at.get(a.from)!.y - at.get(b.from)!.y || a.sy - b.sy);
  for (const l of bySource) {
    const tgt = at.get(l.to)!;
    l.ty = tgt.y + (inAt.get(l.to) ?? 0);
    inAt.set(l.to, (inAt.get(l.to) ?? 0) + l.h);
    l.x0 = at.get(l.from)!.x + NODE_W;
    l.x1 = tgt.x;
    l.d = ribbon(l.x0, l.x1, l.sy, l.ty, l.h);
  }
  return { nodes, links, cols: s.cols, height };
}

type Box = { x: number; y: number; w: number; h: number };
/** The chip of surface behind a node's label. */
const chipBox = (n: LaidNode): Box => ({ x: n.lx - CHIP, y: n.ly, w: n.lw + 2 * CHIP, h: n.lines.length * LINE });
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cubic = (a: number, b: number, c: number, d: number, t: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
const TIP_GAP = 12;
/** A length token read from the chart, in px, else the default. */
function pxOf(el: Element | null, name: string, fallback: number): number {
  const n = el ? parseFloat(getComputedStyle(el).getPropertyValue(name)) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** A band as 24 boxes along its curve, for keeping the tooltip off it. */
export function bandBoxes(l: LaidLink): Box[] {
  const xm = (l.x0 + l.x1) / 2;
  const at = (t: number) => ({ x: cubic(l.x0, xm, xm, l.x1, t), y: cubic(l.sy, l.sy, l.ty, l.ty, t) });
  const out: Box[] = [];
  for (let k = 0; k < 24; k++) {
    const a = at(k / 24);
    const b = at((k + 1) / 24);
    const top = Math.min(a.y, b.y);
    out.push({ x: a.x, y: top, w: b.x - a.x, h: Math.max(a.y, b.y) + l.h - top });
  }
  return out;
}

/**
 * Where a flow's tooltip goes (its top left, in chart pixels). Above the band
 * first, then below it, then beside it, sliding along the band: the first spot
 * inside the chart that covers neither the band nor its two labels, and if it
 * can, no other label either. With no such spot, the one that covers least.
 */
export function placeTip(lay: { nodes: LaidNode[]; links: LaidLink[]; height: number }, i: number, size: { w: number; h: number }, width: number, gap = TIP_GAP): { x: number; y: number } {
  const l = lay.links[i];
  const band = bandBoxes(l);
  const own = lay.nodes.filter((n) => n.name === l.from || n.name === l.to);
  const hard = [...band, ...own.map(chipBox), ...own.map((n) => ({ x: n.x, y: n.y, w: NODE_W, h: n.h }))];
  const soft = lay.nodes.filter((n) => !own.includes(n)).map(chipBox);
  const clampX = (x: number) => Math.min(Math.max(x, 0), Math.max(0, width - size.w));
  const cover = (p: { x: number; y: number }, boxes: Box[]) => boxes.filter((b) => hits({ ...p, ...size }, b)).length;
  const inside = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x + size.w <= width + 0.5 && p.y + size.h <= lay.height + 0.5;
  // a spot that lands on its own label steps on past it, up or down
  const step = (p: { x: number; y: number }, dir: -1 | 1) => {
    for (let n = 0; n < 6; n++) {
      const hit = hard.find((b) => hits({ ...p, ...size }, b));
      if (!hit) break;
      p = { x: p.x, y: dir < 0 ? hit.y - gap - size.h : hit.y + hit.h + gap };
    }
    return p;
  };
  const xm = (l.x0 + l.x1) / 2;
  const sides = (["above", "below"] as const).map((side) =>
    [0.5, 0.25, 0.75, 0.1, 0.9].flatMap((t) => {
      const x = clampX(cubic(l.x0, xm, xm, l.x1, t) - size.w / 2);
      const under = band.filter((b) => b.x < x + size.w && x < b.x + b.w);
      if (!under.length) return [];
      const y = side === "above" ? Math.min(...under.map((b) => b.y)) - gap - size.h : Math.max(...under.map((b) => b.y + b.h)) + gap;
      return [step({ x, y }, side === "above" ? -1 : 1)];
    }),
  );
  // beside: left of where the band starts or right of where it ends, the side with more room first
  const midY = Math.min(Math.max((l.sy + l.ty) / 2 + l.h / 2 - size.h / 2, 0), Math.max(0, lay.height - size.h));
  const beside = [{ x: l.x0 - gap - size.w, y: midY }, { x: l.x1 + gap, y: midY }];
  if (l.x0 < width - l.x1) beside.reverse();
  for (const group of [...sides, beside]) {
    const ok = group.filter((p) => inside(p) && !cover(p, hard));
    const best = ok.find((p) => !cover(p, soft)) ?? ok[0];
    if (best) return best;
  }
  // nothing clear: stay inside, covering as little as can be
  const kept = [...sides.flat(), ...beside].map((p) => ({ x: clampX(p.x), y: Math.min(Math.max(p.y, 0), Math.max(0, lay.height - size.h)) }));
  return kept.reduce((a, p) => (cover(p, hard) < cover(a, hard) ? p : a));
}

/** The order the keys step through flows: by column, then top to bottom. Indexes into links. */
export function stepOrder(l: { links: readonly LaidLink[]; nodes: readonly LaidNode[] }): number[] {
  const col = new Map(l.nodes.map((n) => [n.name, n.col]));
  return [...l.links].sort((a, b) => col.get(a.from)! - col.get(b.from)! || a.sy - b.sy).map((x) => x.i);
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

/** Whether a flow runs between two neighbours of the chain, in its direction. */
/** The flows on every way through a node or a band: all that led into it and all that came out of it, followed to both edges. */
export function traced(flows: readonly Flow[], at: { node: string } | { from: string; to: string } | null): Set<Flow> {
  const out = new Set<Flow>();
  if (!at) return out;
  const walk = (name: string, back: boolean) => {
    for (const f of flows) {
      if ((back ? f.to : f.from) !== name || out.has(f)) continue;
      out.add(f);
      walk(back ? f.from : f.to, back);
    }
  };
  if ("node" in at) {
    walk(at.node, true);
    walk(at.node, false);
  } else {
    flows.filter((f) => f.from === at.from && f.to === at.to).forEach((f) => out.add(f));
    walk(at.from, true);
    walk(at.to, false);
  }
  return out;
}

export function onPath(path: readonly string[] | undefined) {
  const next = new Map((path ?? []).slice(0, -1).map((n, i) => [n, path![i + 1]]));
  return (f: Flow) => next.get(f.from) === f.to;
}

export type SankeyProps = {
  /** One flow each: from, to, value, and an optional limit. Columns come from the flows; nodes keep the order they first appear. */
  data: readonly Flow[];
  /** The node, or nodes, the question was about: every band into and out of it is drawn in the accent. */
  highlight?: string | readonly string[];
  /** A chain of nodes, first to last, to draw as one line in the accent: the bands between neighbours light up, and the nodes on it. Use it when the question follows people step by step. */
  path?: readonly string[];
  /** Number format for node values, flows and limits. */
  format?: Format;
  /** Your own words: tooltip lines and the screen-reader sentence. */
  labels?: Partial<SankeyLabels>;
  /** Height the bands are scaled to. Columns with many small nodes can grow past it, so labels never touch. */
  height?: number;
  /** Space between the nodes in a column, in px. Raise it with height to spread the chart out without thicker bands. */
  gap?: number;
  /** How the flows are filled: "solid" (the default), "dither" or "glow". */
  visual?: Visual;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

const NONE: Flow[] = [];

export function Sankey({ data = NONE, highlight, path, format, labels, height = 280, gap, visual = "solid", className, replayKey = 0 }: SankeyProps) {
  const dither = visual === "dither";
  const glow = visual === "glow";
  const t = labels ? { ...SANKEY_LABELS, ...labels } : SANKEY_LABELS;
  const fmt = format ?? plain;
  const wrap = useRef<HTMLDivElement>(null);
  const [font, setFont] = useState(FONT);
  const [w, setW] = useState(0);
  const [phase, setPhase] = useState<"wait" | "play">("wait");
  const [away, setAway] = useState(false);
  const [run, setRun] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);
  const [node, setNode] = useState<string | null>(null);
  const gid = useId().replace(/:/g, "");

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

  // glow's twinkle runs only while the chart is in view
  useEffect(() => {
    const el = wrap.current;
    if (!el || !glow) return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [glow]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const flows = clean(data);
  const lay = w > 0 ? layout({ flows, width: w, height, gap, measure: measureIn(font), format: fmt }) : null;
  const marked = asList(highlight);
  const along = onPath(path);
  const isHl = (l: Flow) => marked.includes(l.from) || marked.includes(l.to) || along(l);
  const onWay = (name: string) => marked.includes(name) || !!path?.includes(name);
  // the path fades along its length: dark blue where it starts, a middle blue halfway, light blue where it ends
  const shade = (name: string) => rampColor(path!.indexOf(name) / Math.max(1, path!.length - 1));
  // the blue at x, along a span of the ramp, so a node takes the colour its flows have where they meet it
  const blueAt = (x: number, span: readonly [number, number]) => rampColor(Math.max(0, Math.min(1, (x - span[0]) / Math.max(1, span[1] - span[0]))));
  // the flows asked about grow denser along their way in dither, from where the first starts to where the last ends
  const hl = lay ? lay.links.filter(isHl) : [];
  const hlSpan = hl.length ? ([Math.min(...hl.map((l) => l.x0)) - NODE_W, Math.max(...hl.map((l) => l.x1)) + NODE_W] as const) : null;
  const cur = lay && active != null ? lay.links[active] ?? null : null;
  // a read band or a hovered node lights every way through it, edge to edge, and the rest steps back
  const way = traced(lay?.links ?? NONE, cur ?? (node ? { node } : null));
  const lit = (l: Flow) => way.has(l);
  // what a read band or a hovered node lights runs the same three blues, from where the way starts to where it ends
  const onWayOut = lay ? lay.links.filter(lit) : [];
  const waySpan = onWayOut.length ? ([Math.min(...onWayOut.map((l) => l.x0)) - NODE_W, Math.max(...onWayOut.map((l) => l.x1)) + NODE_W] as const) : null;
  // glow's cells for the flows asked about (lm), the only ones that twinkle, and for what a pointed flow or node lights (wm)
  const cellsOf = (span: readonly [number, number] | null, ls: LaidLink[], every: number) =>
    glow && lay && span && ls.length ? glowCells(span[0], span[1], Math.min(...ls.map((l) => Math.min(l.sy, l.ty))), Math.max(...ls.map((l) => Math.max(l.sy, l.ty) + l.h)), lay.nodes.map(chipBox), every) : null;
  const cellSets = { lm: cellsOf(hlSpan, hl, GLOW.twinkle), wm: cellsOf(waySpan, onWayOut, 0) };
  // the flows asked about twinkle for a few beats once the entrance is over: a share of their lit cells in groups that start one after another, each group a small svg of its own over the chart, hidden while pointing lights one of them
  const fxBox = hl.length
    ? (() => {
        const pad = GLOW.blur * 3;
        const [x, y] = [Math.min(...hl.map((l) => l.x0)) - pad, Math.min(...hl.map((l) => Math.min(l.sy, l.ty))) - pad];
        return { x, y, w: Math.max(...hl.map((l) => l.x1)) + pad - x, h: Math.max(...hl.map((l) => Math.max(l.sy, l.ty) + l.h)) + pad - y };
      })()
    : null;
  const beats = Array.from({ length: GLOW.groups }, (_, k) =>
    (cellSets.lm?.twinkle ?? []).filter((c) => Math.floor(c.phase * GLOW.groups) === k && hl.some((l) => inBand(l, c.x, c.y))).map((c) => c.d).join(""),
  );
  const ends = new Set([...way].flatMap((l) => [l.from, l.to]));
  const end = (name: string) => (ends.has(name) ? " snk-end" : "");
  const hoverNode = (name: string | null) => (e: PointerEvent) => e.pointerType === "mouse" && setNode(name);
  // the tooltip is placed by its real size: measured after each render, before paint
  const tipRef = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipRef.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipRef.current, mouse.current));
  const [tipSize, setTipSize] = useState({ w: 160, h: 72, gap: TIP_GAP });
  useLayoutEffect(() => {
    const el = tipRef.current;
    const gap = el ? pxOf(el, "--garage-tip-offset", 12) : tipSize.gap;
    if (el && (el.offsetWidth !== tipSize.w || el.offsetHeight !== tipSize.h || gap !== tipSize.gap)) setTipSize({ w: el.offsetWidth, h: el.offsetHeight, gap });
  }, [cur, tipSize.w, tipSize.h, tipSize.gap]);
  const src = cur ? lay!.nodes.find((n) => n.name === cur.from)! : null;
  const share = cur && src ? (() => {
    const p = Math.round((cur.value / src.value) * 100);
    return t.share(p === 0 ? "<1%" : `${p}%`, cur.from);
  })() : "";
  const curNote = cur ? limitNote(cur.value, cur.limit, fmt, t) : "";

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!lay || !lay.links.length) return;
    const order = stepOrder(lay);
    const pos = active == null ? -1 : order.indexOf(active);
    const first = Math.max(0, order.findIndex((i) => isHl(lay.links[i])));
    let next: number | null | undefined;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = order[pos < 0 ? first : Math.min(order.length - 1, pos + 1)];
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = order[pos < 0 ? first : Math.max(0, pos - 1)];
    else if (e.key === "Home") next = order[0];
    else if (e.key === "End") next = order[order.length - 1];
    else if (e.key === "Escape") next = null;
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  const cls = ["snk", `snk-${visual}`, glow && away ? "snk-away" : "", phase === "wait" ? "snk-wait" : "snk-play", className ?? ""].filter(Boolean).join(" ");
  const tip = lay && cur ? placeTip(lay, cur.i, tipSize, w, tipSize.gap) : null;

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={t.summary(data, { highlight, format: fmt })}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="snk-sankey" precedence="default">{SANKEY_CSS}</style>
      {lay && fxBox && beats.some(Boolean) && (
        <div key={`fx${run}`} className={`snk-fx${cur || node ? " snk-some" : ""}${hl.some(lit) ? " snk-off" : ""}`} aria-hidden="true">
          {beats.map((d, k) => d ? (
            <svg key={k} className="snk-twinkle" viewBox={`${fxBox.x} ${fxBox.y} ${fxBox.w} ${fxBox.h}`} width={fxBox.w} height={fxBox.h} style={{ translate: `${fxBox.x}px ${fxBox.y}px`, animationDelay: `calc(var(--garage-duration-long, .9s) + var(--garage-duration-pulse, 1.1s) * ${k / GLOW.groups})`, animationIterationCount: GLOW.beats }}>
              <g clipPath={`url(#${gid}tc)`}>
                <path d={d} filter={`url(#${gid}bl)`} style={{ opacity: "var(--snk-bloom)" }} />
                <path d={d} />
              </g>
            </svg>
          ) : null)}
        </div>
      )}
      {lay && lay.nodes.length > 0 && (
        <svg
          key={run}
          viewBox={`0 0 ${w} ${lay.height}`}
          width={w}
          height={lay.height}
          aria-hidden="true"
          className={cur || node ? "snk-some" : undefined}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            setActive(null);
            setNode(null);
          }}
        >
          <defs>
            {hl.length > 0 && <clipPath id={`${gid}tc`}>{hl.map((l) => <path key={l.i} d={l.d} />)}</clipPath>}
            {path && path.length > 1 && lay.links.filter(along).map((l) => (
              <linearGradient key={l.i} id={`${gid}-${l.i}`} gradientUnits="userSpaceOnUse" x1={l.x0} x2={l.x1} y1={0} y2={0}>
                <stop offset="0" style={{ stopColor: shade(l.from) }} />
                <stop offset="1" style={{ stopColor: shade(l.to) }} />
              </linearGradient>
            ))}
            {/* the flows asked about run the path's three blues along their way, dark to light, in every look */}
            {([["h", hlSpan], ["w", waySpan]] as const).map(([k, span]) =>
              span ? (
                <linearGradient key={k} id={`${gid}${k}`} gradientUnits="userSpaceOnUse" x1={span[0]} x2={span[1]} y1={0} y2={0}>
                  <stop offset="0" style={{ stopColor: "var(--snk-path-start)" }} />
                  <stop offset=".5" style={{ stopColor: "var(--snk-path)" }} />
                  <stop offset="1" style={{ stopColor: "var(--snk-path-end)" }} />
                </linearGradient>
              ) : null,
            )}
            {glow ? (
              <>
                <pattern id={`${gid}e`} patternUnits="userSpaceOnUse" width={GLOW.step} height={GLOW.step}><rect width={GLOW.size} height={GLOW.size} rx={GLOW.corner} fill="#fff" /></pattern>
                <mask id={`${gid}em`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={lay.height}><rect width={w} height={lay.height} fill={`url(#${gid}e)`} /></mask>
                {(["lm", "wm"] as const).map((k) => {
                  const g = cellSets[k];
                  if (!g) return null;
                  // one mask for the blue cells, one for each spark colour
                  return ([["", g.lit], ["s", g.spark], ["v", g.violet], ["x", g.hot]] as const).map(([c, d]) => (
                    <mask key={k + c} id={`${gid}${k}${c}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={lay.height}>
                      <path d={d} fill="#fff" />
                    </mask>
                  ));
                })}
                <filter id={`${gid}bl`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={GLOW.blur} /></filter>
                <filter id={`${gid}hb`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={GLOW.hotBlur} /></filter>
              </>
            ) : dither ? (
              <>
                {Array.from({ length: 17 }, (_, n) => (
                  <pattern key={n} id={`${gid}t${n}`} patternUnits="userSpaceOnUse" width={4 * LOOK.step} height={4 * LOOK.step}><path d={blockCells(n)} fill="#fff" /></pattern>
                ))}
                {[...new Set([...lay.links.filter((l) => !isHl(l)).map((l) => kept(grayDense(l.h))), ...(way.size ? [16] : [])])].map((n) => (
                  <mask key={n} id={`${gid}d${n}`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={lay.height}><rect width={w} height={lay.height} fill={`url(#${gid}t${n})`} /></mask>
                ))}
                {hlSpan && (
                  <mask id={`${gid}p`} maskUnits="userSpaceOnUse" x={0} y={0} width={w} height={lay.height}>
                    {askedStrips(hlSpan[0], hlSpan[1]).map((r) => <rect key={r.x} x={r.x} width={r.w} height={lay.height} fill={`url(#${gid}t${r.n})`} />)}
                  </mask>
                )}
              </>
            ) : (
              (["mid", "quiet"] as const).map((g) => (
                <pattern key={g} id={`${gid}${g}`} patternUnits="userSpaceOnUse" width={128} height={128}><image href={GRAIN[g]} width={128} height={128} /></pattern>
              ))
            )}
          </defs>
          {lay.links.map((l) => (
            <g
              key={l.i}
              className={`snk-link${isHl(l) ? " snk-hl" : ""}${lit(l) ? " snk-on" : ""}`}
              // a mouse reads a band by hovering; a finger has no hover, so a tap opens it and a second tap closes it
              onPointerEnter={(e) => {
                if (e.pointerType !== "mouse") return;
                setByKey(false);
                setActive(l.i);
              }}
              onPointerUp={(e) => {
                if (e.pointerType === "mouse") return;
                setByKey(false);
                setActive(l.i === active ? null : l.i);
              }}
            >
              {(() => {
                const fill = along(l) ? { fill: `url(#${gid}-${l.i})` } : lit(l) ? { fill: `url(#${gid}w)` } : isHl(l) ? { fill: `url(#${gid}h)` } : undefined;
                // glow: the flows asked about, and what a pointed flow or node lights, keep every cell as a dim track, and their lit cells bloom over it
                if (glow && (isHl(l) || lit(l))) {
                  const m = `${gid}${lit(l) ? "wm" : "lm"}`;
                  const cells = `url(#${m})`;
                  // the odd lit cell sparks pink, violet or hot; a hot cell is tinted toward the band's cyan and, in dark, blooms a little, so it reads as light, not a stuck pixel
                  const tint = { s: "var(--snk-glow-spark)", v: "var(--snk-glow-violet)", x: "color-mix(in oklab,var(--snk-glow-hot) 80%,var(--snk-band-glow))" };
                  const sparks = (["s", "v", "x"] as const).map((c) => (
                    <path key={c} className="snk-spark" d={l.d} style={{ fill: tint[c] }} mask={`url(#${m}${c})`} />
                  ));
                  return (
                    <>
                      <path className="snk-band snk-track" d={l.d} style={{ ...fill, opacity: "var(--snk-track)" }} mask={`url(#${gid}em)`} />
                      <g filter={`url(#${gid}bl)`} className="snk-bloom" style={{ opacity: "var(--snk-bloom)" }}><path className="snk-band" d={l.d} style={fill} mask={cells} />{sparks.slice(0, 2)}</g>
                      <path className="snk-band" d={l.d} style={fill} mask={cells} />
                      <g filter={`url(#${gid}hb)`} className="snk-bloom snk-spark" style={{ opacity: "var(--snk-hot-bloom)" }}>{sparks[2]}</g>
                      {sparks}
                    </>
                  );
                }
                return <path className="snk-band" d={l.d} style={fill} mask={glow ? `url(#${gid}em)` : dither ? `url(#${gid}${ditherMask(lit(l), isHl(l), l.h)})` : undefined} />;
              })()}
              {/* solid's grain, laid over the flow in its own shape */}
              {!dither && !glow && <path className="snk-grain" d={l.d} fill={`url(#${gid}${isHl(l) ? "mid" : "quiet"})`} />}
            </g>
          ))}
          {lay.nodes.map((n) => (
            <rect key={n.name} onPointerEnter={hoverNode(n.name)} onPointerLeave={hoverNode(null)} className={`snk-node${onWay(n.name) ? " snk-hl" : ""}${end(n.name)}`} style={path?.includes(n.name) ? { fill: shade(n.name) } : waySpan && ends.has(n.name) ? { fill: blueAt(n.x + NODE_W / 2, waySpan) } : hlSpan && onWay(n.name) ? { fill: blueAt(n.x + NODE_W / 2, hlSpan) } : undefined} x={n.x} y={n.y} width={NODE_W} height={Math.max(1, n.h)} rx={2} />
          ))}
          {lay.nodes.map((n) => (
            <rect key={`c${n.name}`} onPointerEnter={hoverNode(n.name)} onPointerLeave={hoverNode(null)} className="snk-chip" x={n.lx - CHIP} y={n.ly} width={n.lw + 2 * CHIP} height={n.lines.length * LINE} rx={4} />
          ))}
          {lay.nodes.map((n) => (
            <text key={n.name} onPointerEnter={hoverNode(n.name)} onPointerLeave={hoverNode(null)} x={n.lx} y={n.ly + 12} className={`${marked.includes(n.name) ? "snk-hl" : ""}${end(n.name)}` || undefined}>
              <tspan className="snk-name">{n.lines[0]}</tspan>
              {n.lines.length === 1 ? (
                <tspan className="snk-val"> {n.text}</tspan>
              ) : (
                <tspan className="snk-val" x={n.lx} dy={LINE}>{n.lines[1]}</tspan>
              )}
            </text>
          ))}
        </svg>
      )}
      {/* the band of light: once each time a flow or a node is pointed at, along every flow it lights, in the look's own material */}
      {lay && waySpan && (() => {
        const rad = (LIGHT.angle * Math.PI) / 180;
        const [sin, cos] = [Math.sin(rad), Math.cos(rad)];
        const travel = w * Math.abs(sin) + lay.height * Math.abs(cos);
        const at = (x: number) => (x - w / 2) * sin + travel / 2;
        return (
          <i
            key={`${cur?.i ?? ""}|${node ?? ""}`}
            className="snk-light"
            style={{
              width: w,
              height: lay.height,
              clipPath: `path("${onWayOut.map((l) => l.d).join("")}")`,
              ["--snk-from" as string]: `${at(waySpan[0]) - LIGHT.half}px`,
              ["--snk-to" as string]: `${at(waySpan[1])}px`,
              ["--snk-half" as string]: `${LIGHT.half}px`,
              ["--snk-angle" as string]: `${LIGHT.angle}deg`,
            }}
          />
        );
      })()}
      {cur && (
        <div ref={tipRef} className="snk-tip" style={{ left: tip?.x, top: tip?.y }} aria-hidden="true">
          <span className="snk-tip-row">
            <i style={{ background: along(cur) ? "var(--snk-path)" : "var(--snk-highlight)" }} />
            {t.flow(cur.from, cur.to)}
            <em>{fmt(cur.value)}</em>
          </span>
          <small>{share}</small>
          {curNote && <small>{curNote}</small>}
        </div>
      )}
      <span className="snk-sr" aria-live="polite">
        {byKey && cur ? [`${t.flow(cur.from, cur.to)}, ${fmt(cur.value)}`, share, curNote].filter(Boolean).join(". ") + "." : ""}
      </span>
    </div>
  );
}

// One gray for every band, one accent for the bands into and out of the node
// the question was about. No red: the part past a limit is a few percent of the
// whole and would draw as a hairline, so the tooltip says it instead. Bands are solid: translucent gray and blue land too
// close to tell apart. Checked for colour-blind separation in both modes.
// A path is one blue in three steps: dark where it starts, the accent blue halfway
// (#2563eb, #4f8ff7 in dark), light where it ends, and each band fades from its start node to its end node.
// The steps read in order (checked as an ordinal ramp in both modes), and every
// step stays far enough from the gray to tell apart (normal vision ΔE 15+), so
// the light end is a saturated light blue, not a pale one.
// Defaults sit in :where() so any class on the chart (className) can set the
// variables; snk-dark, or a shadcn-style .dark ancestor, switches the preset.
// --snk-surface is the gap between bands and the chip behind labels: set it to your background.
export const SANKEY_CSS = `
:where(.snk,.snk-theme){
  --snk-band:#aeb3ba;--snk-highlight:color-mix(in srgb,var(--garage-accent,#2563eb) 75%,#fff);--snk-node:#4b5563;--snk-node-highlight:var(--garage-accent,#2563eb);--snk-surface:var(--garage-surface,#ffffff);
  --snk-path-start:#1b3478;--snk-path:#2563eb;--snk-path-end:#699bff;--snk-band-lit:#ffffff;--snk-band-dither:#172554;--snk-band-glow:#0e9fbf;--snk-glow-spark:var(--garage-glow-spark,#e11d74);--snk-glow-violet:var(--garage-glow-violet,#7c3aed);--snk-glow-hot:var(--garage-glow-hot,#1e1b4b);--snk-twinkle:#0e9fbf;--snk-track:.2;--snk-bloom:.5;--snk-hot-bloom:0;--snk-lift-lit:1.12;--snk-lift-sat:1.1;
  --snk-text:var(--garage-text,#374151);--snk-text-muted:var(--garage-text-muted,#6b7280);--snk-text-strong:var(--garage-text-strong,#111827);--snk-tip-bg:var(--garage-tip-bg,#ffffff);--snk-tip-text:var(--garage-tip-text,#111827);--snk-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.snk{position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--snk-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.snk:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--snk-node-highlight);border-radius:var(--garage-radius,8px)}
.snk svg{display:block;font:inherit;touch-action:pan-y}
.snk text{font-size:12px;fill:var(--snk-text)}
.snk-chip{fill:var(--snk-surface);rx:var(--garage-radius-mark,4px)}
.snk .snk-val{fill:var(--snk-text-muted)}
.snk .snk-hl .snk-name,.snk text.snk-hl .snk-name{font-weight:var(--garage-weight-strong,600);fill:var(--snk-text-strong)}
.snk-band{fill:var(--snk-band);stroke:var(--snk-surface);stroke-width:var(--garage-stroke-hair,1px);transition:fill var(--garage-duration-state,.15s) ease}
.snk-hl .snk-band{fill:var(--snk-highlight)}
.snk-grain{mix-blend-mode:overlay;pointer-events:none}
.snk-bloom{pointer-events:none;transition:opacity var(--garage-duration-state,.15s) ease}
.snk-glow .snk-link{transition:opacity var(--garage-duration-state,.15s) ease,filter var(--garage-duration-state,.15s) ease}
.snk-glow .snk-on{--snk-bloom:1;filter:brightness(var(--snk-lift-lit)) saturate(var(--snk-lift-sat))}
.snk .snk-twinkle{position:absolute;pointer-events:none;opacity:0;fill:var(--snk-twinkle);animation:snk-twinkle var(--garage-duration-pulse,1.1s) ease}
.snk-away .snk-twinkle{animation:none}
@keyframes snk-twinkle{50%{opacity:1}}
@property --snk-b{syntax:"<length>";inherits:false;initial-value:0px}
.snk-light{--snk-light-fill:color-mix(in srgb,var(--snk-band-lit) 62%,transparent);
  --snk-light-mask:linear-gradient(var(--snk-angle),transparent calc(var(--snk-b) - var(--snk-half)),rgb(0 0 0/30%) calc(var(--snk-b) - var(--snk-half) * .4),black var(--snk-b),rgb(0 0 0/30%) calc(var(--snk-b) + var(--snk-half) * .4),transparent calc(var(--snk-b) + var(--snk-half)));
  --snk-light-cols:linear-gradient(black,black);--snk-light-rows:linear-gradient(black,black);--snk-light-cell:100% 100%;
  position:absolute;top:0;left:0;pointer-events:none;background:var(--snk-light-fill);
  mask-image:var(--snk-light-mask),var(--snk-light-cols),var(--snk-light-rows);mask-size:100% 100%,var(--snk-light-cell),var(--snk-light-cell);mask-composite:intersect;
  animation:snk-light var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both,snk-light-out var(--garage-duration-fade,.35s) ease var(--garage-duration-long,.9s) both}
.snk-dither .snk-light{--snk-light-fill:var(--snk-band-dither);--snk-light-cols:linear-gradient(90deg,black 2px,transparent 2px);--snk-light-rows:linear-gradient(black 2px,transparent 2px);--snk-light-cell:3px 3px}
.snk-glow .snk-light{--snk-light-fill:var(--snk-band-glow);--snk-light-cols:linear-gradient(90deg,black 4px,transparent 4px);--snk-light-rows:linear-gradient(black 4px,transparent 4px);--snk-light-cell:5px 5px}
@keyframes snk-light{from{--snk-b:var(--snk-from)}to{--snk-b:var(--snk-to)}}
@keyframes snk-light-out{from{opacity:1}to{opacity:0}}
.snk-fx{position:relative;z-index:1}
.snk-fx.snk-some{opacity:var(--garage-dim,.35)}
.snk-fx.snk-off{visibility:hidden}
.snk-link,.snk-fx,.snk text,.snk-node{transition:opacity var(--garage-duration-state,.15s) ease}
.snk-some .snk-link:not(.snk-on){opacity:var(--garage-dim,.35)}
.snk-some text:not(.snk-end){opacity:var(--garage-dim,.35)}
.snk-some .snk-node:not(.snk-end){opacity:var(--garage-dim,.35)}
.snk-some .snk-on .snk-band{fill:var(--snk-highlight)}
.snk-some .snk-node.snk-end{fill:var(--snk-node-highlight)}
.snk text.snk-end .snk-name{font-weight:var(--garage-weight-strong,600);fill:var(--snk-text-strong)}
.snk-node{fill:var(--snk-node)}
.snk-node.snk-hl{fill:var(--snk-node-highlight)}
.snk-wait>svg{clip-path:inset(0 100% 0 0)}
.snk-wait .snk-fx{display:none}
.snk-play>svg{animation:snk-grow var(--garage-duration-long,.9s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
@keyframes snk-grow{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){
  .snk-wait>svg{clip-path:none}
  .snk-play>svg{animation:none}
  .snk-light{display:none}
  .snk .snk-twinkle{display:none}
  .snk-band,.snk-link{transition:none}
}
.snk-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--snk-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--snk-tip-bg);color:var(--snk-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.snk-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.snk-tip-title{opacity:var(--garage-tip-note,.6)}
.snk-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.snk-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.snk-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.snk-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.snk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.snk-dark .snk,.snk.snk-dark,.snk-dark .snk-theme,.snk-theme.snk-dark,.dark .snk,.dark .snk-theme,.snk.snk-glow){
  --snk-band:#5b616c;--snk-highlight:var(--garage-accent-dark,#4f8ff7);--snk-node:#979da7;--snk-node-highlight:var(--garage-accent-dark,#4f8ff7);--snk-surface:var(--garage-surface-dark,#1a1b1e);
  --snk-path-start:#2448b0;--snk-path:#4f8ff7;--snk-path-end:#c4dafd;--snk-band-lit:#e6fbff;--snk-band-dither:#e6fbff;--snk-band-glow:#d6f7ff;--snk-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--snk-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--snk-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--snk-twinkle:color-mix(in oklab,#67d4f0,#fff 85%);--snk-track:.26;--snk-bloom:.85;--snk-hot-bloom:1;--snk-lift-lit:1.12;--snk-lift-sat:1.1;
  --snk-text:var(--garage-text-dark,#d1d5db);--snk-text-muted:var(--garage-text-muted-dark,#9ca3af);--snk-text-strong:var(--garage-text-strong-dark,#f9fafb);--snk-tip-bg:var(--garage-tip-bg-dark,#232428);--snk-tip-text:var(--garage-tip-text-dark,#f3f4f6);--snk-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
/* glow is light on dark: on a light page it takes the dark values and paints its own dark panel */
.snk.snk-glow:not(.dark *,.snk-dark *,.snk-dark){padding:var(--garage-panel-padding,16px);border-radius:var(--garage-radius,8px);background:var(--snk-surface)}
@media (forced-colors:active){
.snk{--garage-dim:1!important;--garage-tip-note:1!important}
.snk,.snk-theme{--snk-band:GrayText!important;--snk-highlight:Highlight!important;--snk-node:CanvasText!important;--snk-node-highlight:Highlight!important;--snk-surface:Canvas!important;--snk-path-start:Highlight!important;--snk-path:Highlight!important;--snk-path-end:Highlight!important;--snk-band-lit:Highlight!important;--snk-band-dither:Highlight!important;--snk-band-glow:Highlight!important;--snk-glow-spark:Highlight!important;--snk-glow-violet:Highlight!important;--snk-glow-hot:Highlight!important;--snk-twinkle:Highlight!important;--snk-text:CanvasText!important;--snk-text-muted:CanvasText!important;--snk-text-strong:CanvasText!important;--snk-tip-bg:Canvas!important;--snk-tip-text:CanvasText!important;--snk-tip-border:CanvasText!important}
.snk{forced-color-adjust:none}
.snk .snk-band{mask:none!important}
.snk-grain,.snk-light,.snk-bloom,.snk-spark,.snk .snk-twinkle{display:none}
.snk-glow .snk-on{filter:none}
}
`;
