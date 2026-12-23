"use client";
// Donut chart · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/donut-chart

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

export type Slice = { label: string; value: number; /** One more line for the tooltip, like "3,940 on yearly billing". */ note?: string };
/** A slice as drawn: Other carries the names it folded in. */
export type Part = Slice & { folded?: string[] };
export type Measure = (text: string, bold?: boolean) => number;
type Format = (v: number) => string;

const plain: Format = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
const asList = (h?: string | readonly string[]) => (h == null ? [] : Array.isArray(h) ? h : [h]);
const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const sum = (xs: readonly { value: number }[]) => +xs.reduce((a, p) => a + p.value, 0).toPrecision(12);

/**
 * The slices to draw: no non-numbers, zero or negatives, largest first. Past
 * `max` slices the smallest fold into one Other, drawn last whatever its
 * size; a slice asked about never folds. A slice already called Other joins it.
 */
export function parts(data: readonly Slice[], opts: { max?: number; highlight?: string | readonly string[]; other?: string } = {}): Part[] {
  const other = opts.other ?? "Other";
  const max = Math.max(2, Math.floor(opts.max ?? 5));
  const ok = data.filter((d) => Number.isFinite(d.value) && d.value > 0);
  const given = ok.filter((d) => d.label === other);
  const sorted = ok.filter((d) => d.label !== other).sort((a, b) => b.value - a.value);
  const withOther = (rest: readonly Slice[]): Part[] => {
    if (!rest.length && !given.length) return [];
    const folded = rest.map((d) => d.label);
    return [{ label: other, value: sum([...rest, ...given]), ...(folded.length ? { folded } : {}) }];
  };
  if (sorted.length + (given.length ? 1 : 0) <= max) return [...sorted, ...withOther([])];
  const marked = asList(opts.highlight);
  const keep = new Set([...new Set([...sorted.filter((d) => marked.includes(d.label)), ...sorted])].slice(0, max - 1));
  return [...sorted.filter((d) => keep.has(d)), ...withOther(sorted.filter((d) => !keep.has(d)))];
}

/** Whole percents that add up to 100 (largest remainder). A slice that rounds to nothing reads <1%. */
export function shares(values: readonly number[]): string[] {
  const total = values.reduce((a, v) => a + v, 0);
  if (!total) return values.map(() => "0%");
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  const left = 100 - out.reduce((a, v) => a + v, 0);
  // stable: on a tie the earlier (larger) slice gets the point
  raw.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r).slice(0, left).forEach(({ i }) => out[i]++);
  return out.map((p, i) => (p === 0 && values[i] > 0 ? "<1%" : `${p}%`));
}

/** The chart in one sentence, for screen readers. */
export function describe(data: readonly Slice[], opts: { highlight?: string | readonly string[]; format?: Format; max?: number; other?: string } = {}): string {
  const fmt = opts.format ?? plain;
  const ps = parts(data, opts);
  if (!ps.length) return "Donut chart. Nothing to show yet.";
  const sh = shares(ps.map((p) => p.value));
  let out = `Donut chart, ${ps.length} ${ps.length === 1 ? "part" : "parts"}, largest first: ${ps.map((p, i) => `${p.label} ${sh[i]}`).join(", ")}. Total ${fmt(sum(ps))}.`;
  const o = ps.find((p) => p.folded);
  if (o) out += ` ${o.label} is ${and(o.folded!)}.`;
  const marked = asList(opts.highlight);
  ps.forEach((p, i) => {
    if (marked.includes(p.label)) out += ` Marked: ${p.label}, ${fmt(p.value)}, ${sh[i]}.`;
  });
  return out;
}

/** Every word the chart draws or says. Pass any of them as labels to rename or translate. */
export type DonutChartLabels = {
  /** The slice the smallest fold into. */
  other: string;
  /** Tooltip line on Other: the names it holds. */
  holds: (names: string[]) => string;
  /** Tooltip line: a share, already written as a percent. */
  share: (pct: string) => string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
};

export const DONUT_CHART_LABELS: DonutChartLabels = {
  other: "Other",
  holds: (names) => `Holds ${names.length > 4 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : and(names)}`,
  share: (p) => `${p} of the total`,
  summary: describe,
};

const GAP = 2; // px of background between slices, the same at both edges of the ring
/** px a picked slice grows outward. */
export const GROW = 4;
/** Half the band of light's width, in px round the ring's middle: the bar chart's 48px. */
const BAND = 48;
const HOLE = 0.6; // inner radius over outer
const LINE = 16;
const PITCH = 20; // label to label, top to top
const OUT = 24; // ring edge to label text
const PAD = 16;

const r2 = (n: number) => +n.toFixed(2);
const pt = (cx: number, cy: number, rad: number, a: number): [number, number] => [r2(cx + rad * Math.sin(a)), r2(cy - rad * Math.cos(a))];

/** One slice of ring from angle a0 to a1 (radians clockwise from 12 o'clock), its edges GAP apart from the next. */
function arc(cx: number, cy: number, R: number, r: number, a0: number, a1: number, whole: boolean): string {
  const P = (rad: number, a: number) => pt(cx, cy, rad, a).join(" ");
  if (whole)
    return `M${P(R, 0)}A${R} ${R} 0 1 1 ${P(R, Math.PI)}A${R} ${R} 0 1 1 ${P(R, 0)}Z` + `M${P(r, 0)}A${r} ${r} 0 1 0 ${P(r, Math.PI)}A${r} ${r} 0 1 0 ${P(r, 0)}Z`;
  const mid = (a0 + a1) / 2;
  // a sliver too thin for its gaps keeps a hairline at its middle
  const trim = (rad: number) => (a1 - a0 > GAP / rad ? [a0 + GAP / 2 / rad, a1 - GAP / 2 / rad] : [mid - 0.002, mid + 0.002]);
  const [o0, o1] = trim(R);
  const [i0, i1] = trim(r);
  const big = o1 - o0 > Math.PI ? 1 : 0;
  return `M${P(R, o0)}A${R} ${R} 0 ${big} 1 ${P(R, o1)}L${P(r, i1)}A${r} ${r} 0 ${big} 0 ${P(r, i0)}Z`;
}

/** How the slices are filled: solid (the default: the slice asked about runs a colour ramp round its arc, with slanted bands of light, and every slice has grain) or dither (2px squares). Glow is drawn as solid: its 4px cells would break a thin ring. */
export type Visual = "solid" | "dither" | "glow";

/**
 * The looks' numbers: dither's grid, how dense a gray slice is, and the density of the slice
 * asked about from where it starts to where it ends (`from` plus `rise` times how far along,
 * to the power `curve`); solid's ramp, a wedge every `wedge` px round the ring's middle.
 */
const LOOK = { size: 2, step: 3, gray: 0.82, from: 0.4, rise: 0.7, curve: 1.4, wedge: 3 };
/** A 4x4 ordered (Bayer) threshold pattern, read row by row. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Where the slice asked about takes each colour of its ramp, start to end. */
const RAMP = [[0, "ramp-deep"], [0.4, "ramp-low"], [0.75, "highlight"], [0.95, "ramp-high"], [1, "ramp-tip"]] as const;
/** [where along the arc, half-width as a share of its length, half-width cap in px, colour, opacity, tilt]: the bar chart's solid bands, deep, cyan and pale. A deep band is `--dnc-deep-bands` times stronger in dark. */
const BANDS = [[0.14, 0.22, 70, "deep", 0.2, 0.06], [0.62, 0.2, 60, "high", 0.36, -0.06], [0.9, 0.12, 38, "tip", 0.5, 0.04]] as const;
/** How far a band leans off square to the arc, in radians: about 32 degrees, as on a bar. */
const LEAN = 0.55;

const mix = (a: string, b: string, t: number) => (t <= 0 ? a : t >= 1 ? b : `color-mix(in oklab,${a},${b} ${+(t * 100).toFixed(1)}%)`);

/** Where dither takes each step of the same ramp: the cyan pulled in to 85%, so the pale tip gets room, as on a bar. */
const DITHER = [[0, "ramp-deep"], [0.35, "ramp-low"], [0.65, "highlight"], [0.85, "ramp-high"], [1, "ramp-tip"]] as const;

/** Dither's colour at `g` (0 where the slice starts, 1 where it ends, in sixteenths): all five steps of the ramp, as on a bar. */
export function ditherAt(g: number): string {
  let i = 0;
  while (i < DITHER.length - 2 && g > DITHER[i + 1][0]) i++;
  const [a, ca] = DITHER[i], [b, cb] = DITHER[i + 1];
  return mix(`var(--dnc-${ca})`, `var(--dnc-${cb})`, (g - a) / (b - a));
}

/** The ramp's colour at `t`, 0 where the slice starts and 1 where it ends. */
export function rampAt(t: number): string {
  let k = 1;
  while (k < RAMP.length - 1 && t > RAMP[k][0]) k++;
  const [a, from] = RAMP[k - 1];
  const [b, to] = RAMP[k];
  const u = Math.round(Math.max(0, Math.min(1, (t - a) / (b - a))) * 100);
  return u <= 0 ? `var(--dnc-${from})` : u >= 100 ? `var(--dnc-${to})` : `color-mix(in oklab,var(--dnc-${from}),var(--dnc-${to}) ${u}%)`;
}

/**
 * Solid for the slice asked about, on a ring R and r: wedges across the ring, each the ramp's
 * colour with the three bands of light laid over it, overlapping the next a little so no seam
 * shows. A wedge leans as a band does on a bar, its outer end ahead, so the bands lie slanted
 * round the arc. Lengths along the arc are measured round the ring's middle. The slice's own
 * path cuts the wedges to shape.
 */
export function solidWedges(cx: number, cy: number, R: number, r: number, a0: number, a1: number): { d: string; fill: string }[] {
  const mid = (R + r) / 2;
  const len = (a1 - a0) * mid;
  const [inner, outer] = [r - 2, R + GROW + 2];
  const lean = Math.tan(LEAN);
  const reach = (outer - mid) * lean + LOOK.wedge;
  const n = Math.max(2, Math.ceil((len + 2 * reach) / LOOK.wedge));
  const step = (len + 2 * reach) / n;
  const at = (rad: number, s: number) => pt(cx, cy, rad, a0 + (s + (rad - mid) * lean) / mid).join(" ");
  return Array.from({ length: n }, (_, k) => {
    const s = -reach + k * step;
    const e = s + step * 1.5;
    const c = s + step / 2;
    let fill = rampAt(c / len);
    // painted as a bar's are, the deep band on top
    for (const [u, share, cap, name, alpha, tilt] of [...BANDS].reverse()) {
      const o = alpha * (1 - (Math.abs(c - u * len) * Math.cos(LEAN + tilt)) / Math.min(cap, len * share));
      if (o <= 0) continue;
      const pct = `${+(o * 100).toFixed(1)}%`;
      fill = `color-mix(in srgb,${fill},var(--dnc-sheen-${name}) ${name === "deep" ? `calc(${pct} * var(--dnc-deep-bands))` : pct})`;
    }
    return { d: `M${at(inner, s)}L${at(outer, s)}L${at(outer, e)}L${at(inner, e)}Z`, fill };
  });
}

/**
 * Dither for the slice asked about: the 2px squares between radius r and R, from angle a0 to
 * a1, denser toward its end (every square with `whole`, for the band of light), grouped by how
 * far along they are in sixteenths (`g`), which picks their colour. On the chart's own 3px grid, so
 * they line up with the gray slices.
 */
export function askedCells(cx: number, cy: number, R: number, r: number, a0: number, a1: number, whole = false): { g: number; d: string }[] {
  const { size, step, from, rise, curve } = LOOK;
  const groups = new Map<number, string>();
  for (let j = Math.floor((cy - R) / step); j * step <= cy + R; j++)
    for (let i = Math.floor((cx - R) / step); i * step <= cx + R; i++) {
      const x = i * step + size / 2 - cx;
      const y = j * step + size / 2 - cy;
      const rad = Math.hypot(x, y);
      if (rad < r || rad > R) continue;
      let a = Math.atan2(x, -y);
      if (a < 0) a += 2 * Math.PI;
      if (a < a0 || a > a1) continue;
      const along = (a - a0) / Math.max(1e-9, a1 - a0);
      if (!whole && from + rise * Math.pow(along, curve) <= (BAYER[(((j % 4) + 4) % 4) * 4 + (((i % 4) + 4) % 4)] + 0.5) / 16) continue;
      const g = Math.round(along * 16) / 16;
      groups.set(g, (groups.get(g) ?? "") + `M${i * step} ${j * step}h${size}v${size}h-${size}z`);
    }
  return [...groups].sort((p, q) => p[0] - q[0]).map(([g, d]) => ({ g, d }));
}

/** The 2px cap across a slice's end, inside its gap: dither draws it bright while the slice is pointed at. None on a slice too thin for it. */
export function endCap(cx: number, cy: number, R: number, r: number, a0: number, a1: number): string {
  if ((a1 - a0) * r <= GAP + 2) return "";
  const P = (rad: number, px: number) => pt(cx, cy, rad, a1 - (GAP / 2 + px) / rad).join(" ");
  return `M${P(r, 0)}L${P(R, 0)}L${P(R, 2)}L${P(r, 2)}Z`;
}

/** Dither for a gray slice: one 4x4 Bayer block of squares at the gray density, repeated. */
const GRAY_CELLS = (() => {
  let d = "";
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (LOOK.gray > (BAYER[j * 4 + i] + 0.5) / 16) d += `M${i * LOOK.step} ${j * LOOK.step}h${LOOK.size}v${LOOK.size}h-${LOOK.size}z`;
  return d;
})();

/** Solid's grain: film grain as one tile of SVG noise, laid over each slice. `mid` over the slice asked about, `quiet` over gray. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

export type Label = { i: number; x: number; y: number; w: number; anchor: "start" | "end"; lead: [number, number][] };

/**
 * Where everything goes at this width. Labels sit beside the ring, each on a
 * leader from its slice, right of it for slices on the right and left for the
 * left; on each side they push apart until none touch. When the names do not
 * fit beside a ring `size` wide, they drop below it as a list (mode "list")
 * and the ring takes at most the width.
 */
export function layout(opts: { parts: readonly Part[]; width: number; size: number; measure: Measure }) {
  const { parts: ps, width: W, size, measure } = opts;
  const total = sum(ps);
  const sh = shares(ps.map((p) => p.value));
  let a = 0;
  const spans = ps.map((p) => {
    const a0 = a;
    a += (p.value / total) * 2 * Math.PI;
    return { a0, a1: a, mid: (a0 + a) / 2 };
  });
  const text = ps.map((p, i) => ({ i, w: measure(`${p.label} ${sh[i]}`, true), right: Math.sin(spans[i].mid) > 1e-9 }));
  const widest = (right: boolean) => Math.max(0, ...text.filter((t) => t.right === right).map((t) => t.w));
  let R = size / 2;
  const lo = R + OUT + widest(false);
  const hi = W - R - OUT - widest(true);
  const beside = ps.length > 0 && lo <= hi;
  let cx: number, cy: number, height: number;
  const labels: Label[] = [];
  if (beside) {
    const most = Math.max(...[true, false].map((s) => text.filter((t) => t.right === s).length));
    height = Math.max(size + 2 * PAD, most * PITCH);
    cx = Math.min(hi, Math.max(lo, W / 2));
    cy = height / 2;
    for (const right of [true, false]) {
      const side = text
        .filter((t) => t.right === right)
        .map((t) => ({ ...t, y: cy - (R + 12) * Math.cos(spans[t.i].mid) - LINE / 2 }))
        .sort((p, q) => p.y - q.y);
      // push down past the one above, then back up from the bottom edge
      side.forEach((s, k) => (s.y = Math.max(s.y, 0, k ? side[k - 1].y + PITCH : 0)));
      for (let k = side.length - 1; k >= 0; k--) side[k].y = Math.min(side[k].y, k < side.length - 1 ? side[k + 1].y - PITCH : height - LINE);
      for (const s of side) {
        const x = right ? cx + R + OUT : cx - R - OUT;
        const ym = s.y + LINE / 2;
        const dir = right ? 1 : -1;
        labels.push({
          i: s.i,
          x: r2(x),
          y: r2(s.y),
          w: s.w,
          anchor: right ? "start" : "end",
          lead: [pt(cx, cy, R + 2, spans[s.i].mid), pt(cx, cy, R + 12, spans[s.i].mid), [r2(x - dir * 10), r2(ym)], [r2(x - dir * 4), r2(ym)]],
        });
      }
    }
    labels.sort((p, q) => p.i - q.i);
  } else {
    R = Math.max(8, Math.min(R, W / 2 - GROW));
    height = 2 * (R + GROW);
    cx = W / 2;
    cy = R + GROW;
  }
  const r = R * HOLE;
  const whole = ps.length === 1;
  const arcs = spans.map((s) => ({ d: arc(cx, cy, R, r, s.a0, s.a1, whole), dOn: arc(cx, cy, R + GROW, r, s.a0, s.a1, whole), mid: s.mid, a0: s.a0, a1: s.a1 }));
  return { mode: beside ? ("beside" as const) : ("list" as const), width: W, height, cx: r2(cx), cy: r2(cy), R, r, arcs, labels, shares: sh };
}

/**
 * Where a tooltip of this size goes for slice `i`: as close as it can get to
 * just above the slice's outer edge, inside the chart, never over the slice
 * itself or its label. Where that spot is taken it slides to the nearest
 * free one, which puts it beside the slice, or over the hole or the far side
 * of the ring. It keeps off the other labels too when there is room.
 */
export function tipBox(l: ReturnType<typeof layout>, i: number, size: { w: number; h: number }, gap = 12) {
  const a = l.arcs[i];
  const outer = l.R + GROW;
  const [px, py] = pt(l.cx, l.cy, outer, a.mid);
  // points over the whole slice, no more than 6px apart along the ring
  const pts: [number, number][] = [];
  const n = Math.max(2, Math.ceil(((a.a1 - a.a0) * outer) / 6));
  for (let k = 0; k <= n; k++)
    for (let rad = l.r; rad <= outer + 0.01; rad += (outer - l.r) / Math.max(1, Math.ceil((outer - l.r) / 6)))
      pts.push(pt(l.cx, l.cy, rad, a.a0 + ((a.a1 - a.a0) * k) / n));
  const rect = (b: Label) => [b.anchor === "start" ? b.x : b.x - b.w, b.y, b.w, LINE];
  const own = l.labels.filter((b) => b.i === i).map(rect);
  const others = l.labels.filter((b) => b.i !== i).map(rect);
  const hits = (x: number, y: number, [rx, ry, rw, rh]: number[]) => x < rx + rw && x + size.w > rx && y < ry + rh && y + size.h > ry;
  const want = { x: px - size.w / 2, y: py - size.h - gap };
  const maxX = Math.max(0, l.width - size.w);
  const maxY = Math.max(0, l.height - size.h);
  const steps = (max: number) => [...Array.from({ length: Math.floor(max / 4) + 1 }, (_, k) => k * 4), max];
  let best = { left: 0, top: 0, score: Infinity };
  // ponytail: a 4px grid search, a few ms per pick; fine for five slices
  for (const x of steps(maxX))
    for (const y of steps(maxY)) {
      let score = Math.hypot(x - want.x, y - want.y);
      if (score >= best.score) continue;
      if (own.some((r) => hits(x, y, r))) score += 1e4;
      if (pts.some(([qx, qy]) => qx > x && qx < x + size.w && qy > y && qy < y + size.h)) score += 1e4;
      score += 200 * others.filter((r) => hits(x, y, r)).length;
      if (score < best.score) best = { left: x, top: y, score };
    }
  return { left: r2(best.left), top: r2(best.top) };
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

/** A length token read from the chart, in px, else the default. */
function pxOf(el: Element | null, name: string, fallback: number): number {
  const n = el ? parseFloat(getComputedStyle(el).getPropertyValue(name)) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

let canvas: CanvasRenderingContext2D | null | undefined;
/** Text width at 12px in the chart's own font, plus 2px to spare. */
function measureIn(font: Font): Measure {
  return (s, bold) => {
    if (canvas === undefined) canvas = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (!canvas) return s.length * 7.5;
    canvas.font = `${bold ? font.strong : font.regular} 12px ${font.family}`;
    return canvas.measureText(s).width + 2;
  };
}

export type DonutChartProps = {
  /** One slice each. Zero, negative and missing values are left out. */
  data: readonly Slice[];
  /** The label, or labels, the question was about: drawn in the accent. They never fold into Other. */
  highlight?: string | readonly string[];
  /** Most slices drawn, Other included. Past it the smallest fold into Other. */
  max?: number;
  /** Number format for values and the total. Shares are always whole percents. */
  format?: Format;
  /** Your own words: Other, tooltip lines, the screen-reader sentence. */
  labels?: Partial<DonutChartLabels>;
  /** Width of the ring in px. On a narrow screen it shrinks to fit. */
  size?: number;
  /** How the slices are filled: "solid" (the default) or "dither". "glow" draws as solid. */
  visual?: Visual;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

const NONE: Slice[] = [];

export function DonutChart({ data = NONE, highlight, max = 5, format, labels, size = 200, visual = "solid", className, replayKey = 0 }: DonutChartProps) {
  const dither = visual === "dither";
  const t = labels ? { ...DONUT_CHART_LABELS, ...labels } : DONUT_CHART_LABELS;
  const fmt = format ?? plain;
  const wrap = useRef<HTMLDivElement>(null);
  const mask = `dnc-sweep-${useId().replace(/[^\w-]/g, "")}`;
  const [font, setFont] = useState(FONT);
  const [w, setW] = useState(0);
  const [phase, setPhase] = useState<"wait" | "play">("wait");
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

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const ps = parts(data, { max, highlight, other: t.other });
  const lay = w > 0 && ps.length ? layout({ parts: ps, width: w, size, measure: measureIn(font) }) : null;
  const marked = asList(highlight);
  // with none asked about, every slice keeps its gray step
  // the slice asked about runs its ramp in either look; a gray slice keeps its step
  const paint = (i: number) => (marked.includes(ps[i].label) ? `url(#${mask}r${i})` : fill(i));
  const fill = (i: number) => (marked.includes(ps[i].label) ? "var(--dnc-highlight)" : `var(--dnc-${Math.min(i + 1, 5)})`);
  const cur = active != null && active < ps.length ? ps[active] : null;
  const curShare = cur && lay ? t.share(lay.shares[active!]) : "";
  const curLines = cur ? [cur.folded && t.holds(cur.folded), cur.note].filter(Boolean) : [];

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!ps.length) return;
    const first = Math.max(0, ps.findIndex((p) => marked.includes(p.label)));
    let next: number | null | undefined;
    // clockwise is the reading order, so → and ↓ both go to the next slice
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = active == null ? first : Math.min(ps.length - 1, active + 1);
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = active == null ? first : Math.max(0, active - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = ps.length - 1;
    else if (e.key === "Escape") next = null;
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };
  // a mouse picks on hover; a finger picks on lift (a scroll is a cancel, not a lift) and a second tap closes
  const pick = (i: number) => ({
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      setByKey(false);
      setActive(i);
    },
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      setByKey(false);
      setActive(i === active ? null : i);
    },
  });

  // the band of light runs on the slice asked about while it is pointed at, never with reduced motion (the CSS hides it)
  const band = lay && active != null && lay.arcs[active] && marked.includes(ps[active]?.label) ? lay.arcs[active] : null;
  const cls = ["dnc", phase === "wait" ? "dnc-wait" : "dnc-play", cur ? "dnc-some" : "", dither ? "dnc-dither" : "", className ?? ""].filter(Boolean).join(" ");
  const tip = cur && lay ? tipBox(lay, active!, { w: 150, h: 70 }) : null;
  // once drawn, place it again for its real size
  const tipEl = useRef<HTMLDivElement>(null);
  // the tooltip follows a mouse pointer; a tap or a key puts it back on its target
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const follow = (e: PointerEvent) => {
    mouse.current = e.pointerType === "mouse" && e.type !== "pointerleave" ? { x: e.clientX, y: e.clientY } : null;
    followPointer(wrap.current, tipEl.current, mouse.current);
  };
  useLayoutEffect(() => followPointer(wrap.current, tipEl.current, mouse.current));
  useLayoutEffect(() => {
    const el = tipEl.current;
    if (!el || !lay || active == null || !lay.arcs[active]) return;
    const b = tipBox(lay, active, { w: el.offsetWidth, h: el.offsetHeight }, pxOf(el, "--garage-tip-offset", 12));
    el.style.left = `${b.left}px`;
    el.style.top = `${b.top}px`;
  });

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={t.summary(data, { highlight, format: fmt, max, other: t.other })}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="dnc-donut-chart" precedence="default">{DONUT_CHART_CSS}</style>
      {lay && (
        <div key={run} className="dnc-stage" onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)} aria-hidden="true">
          <svg viewBox={`0 0 ${lay.width} ${lay.height}`} width={lay.width} height={lay.height}>
            <defs>
              {/* the ring is revealed through this: one stroke round it, drawn clockwise from 12 o'clock */}
              <mask id={mask}>
                <circle
                  className="dnc-sweep"
                  cx={lay.cx}
                  cy={lay.cy}
                  r={(lay.R + GROW + lay.r) / 2}
                  strokeWidth={lay.R + GROW - lay.r + 4}
                  pathLength={1}
                  transform={`rotate(-90 ${lay.cx} ${lay.cy})`}
                />
              </mask>
              {lay.arcs.map((a, i) =>
                marked.includes(ps[i].label) ? (
                  <pattern key={i} id={`${mask}r${i}`} patternUnits="userSpaceOnUse" width={lay.width} height={lay.height}>
                    {dither
                      ? askedCells(lay.cx, lay.cy, lay.R + GROW, lay.r, a.a0, a.a1, i === active).map((c) => <path key={c.g} d={c.d} style={{ fill: ditherAt(c.g) }} />)
                      : solidWedges(lay.cx, lay.cy, lay.R, lay.r, a.a0, a.a1).map((w, k) => <path key={k} d={w.d} style={{ fill: w.fill }} />)}
                  </pattern>
                ) : null,
              )}
              {dither ? (
                <>
                  <pattern id={`${mask}t`} patternUnits="userSpaceOnUse" width={4 * LOOK.step} height={4 * LOOK.step}><path d={GRAY_CELLS} fill="#fff" /></pattern>
                  <mask id={`${mask}g`} maskUnits="userSpaceOnUse" x={0} y={0} width={lay.width} height={lay.height}><rect width={lay.width} height={lay.height} fill={`url(#${mask}t)`} /></mask>
                  <pattern id={`${mask}u`} patternUnits="userSpaceOnUse" width={LOOK.step} height={LOOK.step}><path d={`M0 0h${LOOK.size}v${LOOK.size}h-${LOOK.size}z`} fill="#fff" /></pattern>
                  <mask id={`${mask}w`} maskUnits="userSpaceOnUse" x={0} y={0} width={lay.width} height={lay.height}><rect width={lay.width} height={lay.height} fill={`url(#${mask}u)`} /></mask>
                </>
              ) : (
                (["mid", "quiet"] as const).map((g) => (
                  <pattern key={g} id={`${mask}${g}`} patternUnits="userSpaceOnUse" width={128} height={128}><image href={GRAIN[g]} width={128} height={128} /></pattern>
                ))
              )}
            </defs>
            <g className="dnc-ring" mask={`url(#${mask})`}>
              {lay.arcs.map((a, i) => {
                const lit = marked.includes(ps[i].label);
                const d = i === active ? a.dOn : a.d;
                const on = i === active ? " dnc-on" : "";
                return [
                  <path key={i} className={`dnc-arc${lit ? " dnc-lit" : ""}${on}`} d={d} fillRule="evenodd" style={{ fill: paint(i) }} mask={dither && !lit ? `url(#${mask}${on ? "w" : "g"})` : undefined} {...pick(i)} />,
                  // solid's grain, laid over the slice in its own shape
                  dither ? null : <path key={`g${i}`} className={`dnc-arc dnc-grain${on}`} d={d} fillRule="evenodd" fill={`url(#${mask}${lit ? "mid" : "quiet"})`} />,
                ];
              })}
              {dither && cur && <path className="dnc-cap" d={endCap(lay.cx, lay.cy, lay.R + GROW, lay.r, lay.arcs[active!].a0, lay.arcs[active!].a1)} />}
            </g>
            {lay.labels.map((b) => (
              <g key={b.i} className={`dnc-label${marked.includes(ps[b.i].label) ? " dnc-hl" : ""}${b.i === active ? " dnc-on" : ""}`} {...pick(b.i)}>
                <polyline className="dnc-lead" points={b.lead.map((p) => p.join(",")).join(" ")} />
                <text x={b.x} y={b.y + 12} textAnchor={b.anchor}>
                  <tspan className="dnc-name">{ps[b.i].label}</tspan>
                  <tspan className="dnc-share"> {lay.shares[b.i]}</tspan>
                </text>
              </g>
            ))}
          </svg>
          {/* the band of light: once each time the slice asked about is pointed at, round its arc from start to end */}
          {band && (
            <i
              key={active}
              className="dnc-band"
              style={{
                left: `calc(50% - ${lay.width / 2}px)`,
                width: lay.width,
                height: lay.height,
                clipPath: `path("${dither ? askedCells(lay.cx, lay.cy, lay.R + GROW, lay.r, band.a0, band.a1, true).map((c) => c.d).join("") : band.dOn}")`,
                ["--dnc-x" as string]: `${lay.cx}px`,
                ["--dnc-y" as string]: `${lay.cy}px`,
                ["--dnc-a0" as string]: `${band.a0}rad`,
                ["--dnc-a1" as string]: `${band.a1}rad`,
                ["--dnc-w" as string]: `${BAND / ((lay.R + lay.r) / 2)}rad`,
              }}
            />
          )}
          {lay.mode === "list" && (
            <ol className="dnc-list">
              {ps.map((p, i) => (
                <li key={i} className={`${marked.includes(p.label) ? "dnc-hl" : ""}${i === active ? " dnc-on" : ""}`.trim() || undefined} {...pick(i)}>
                  <i style={{ background: fill(i) }} />
                  <span className="dnc-name">
                    {p.label}
                    {[p.folded && t.holds(p.folded), p.note].filter(Boolean).map((s) => (
                      <small key={s as string}>{s}</small>
                    ))}
                  </span>
                  <span className="dnc-val">{fmt(p.value)}</span>
                  <span className="dnc-share">{lay.shares[i]}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {cur && tip && (
        <div ref={tipEl} className="dnc-tip" style={{ left: tip.left, top: tip.top }} aria-hidden="true">
          <span className="dnc-tip-row">
            <i style={{ background: fill(active!) }} />
            {cur.label}
            <em>{fmt(cur.value)}</em>
          </span>
          <small>{curShare}</small>
          {curLines.map((s) => (
            <small key={s}>{s}</small>
          ))}
        </div>
      )}
      <span className="dnc-sr" aria-live="polite">
        {byKey && cur ? [`${cur.label}, ${fmt(cur.value)}`, curShare, ...curLines].filter(Boolean).join(". ") + "." : ""}
      </span>
    </div>
  );
}

// Five gray steps, largest slice faintest so its size does not outweigh the
// accent and slivers stay visible, and one accent for the slice the question was about. The steps are checked as an ordinal ramp and the accent
// against each of them for colour-blind separation, in both modes; the names
// on every slice, not the grays, say which slice is which. The gaps between
// slices are cut out of the ring, so any background shows through.
// Defaults sit in :where() so any class on the chart (className) can set the
// variables; dnc-dark, or a shadcn-style .dark ancestor, switches the preset.
export const DONUT_CHART_CSS = `
:where(.dnc,.dnc-theme){
  --dnc-1:#abb1ba;--dnc-2:#969ca6;--dnc-3:#818893;--dnc-4:#6d747f;--dnc-5:#5a616c;--dnc-highlight:var(--garage-accent,#2563eb);--dnc-lead:#9ca3af;--dnc-ramp-deep:var(--garage-ramp-deep,#4347c9);--dnc-ramp-low:var(--garage-ramp-low,#3f52e0);--dnc-ramp-high:var(--garage-ramp-high,#0369a1);--dnc-ramp-tip:var(--garage-ramp-tip,#67e8f9);--dnc-sheen-deep:#3730a3;--dnc-sheen-high:#22d3ee;--dnc-sheen-tip:#cffafe;--dnc-deep-bands:1;--dnc-band-lit:#ffffff;--dnc-band-dither:#172554;--dnc-cap-hot:#172554;
  --dnc-text:var(--garage-text,#374151);--dnc-text-muted:var(--garage-text-muted,#6b7280);--dnc-text-strong:var(--garage-text-strong,#111827);--dnc-tip-bg:var(--garage-tip-bg,#ffffff);--dnc-tip-text:var(--garage-tip-text,#111827);--dnc-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.dnc{position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--dnc-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.dnc:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--dnc-highlight);border-radius:var(--garage-radius,8px)}
.dnc svg{display:block;margin:0 auto;font:inherit;overflow:visible;touch-action:pan-y}
.dnc text{font-size:12px;fill:var(--dnc-text)}
.dnc-share{font-weight:var(--garage-weight-strong,600);fill:var(--dnc-text-strong);color:var(--dnc-text-strong)}
.dnc-hl .dnc-name{font-weight:var(--garage-weight-strong,600);fill:var(--dnc-text-strong);color:var(--dnc-text-strong)}
.dnc-lead{fill:none;stroke:var(--dnc-lead);stroke-width:var(--garage-stroke-hair,1px)}
.dnc-arc,.dnc-label,.dnc-list li{transition:opacity var(--garage-duration-state,.15s) ease}
.dnc-arc{transition:opacity var(--garage-duration-state,.15s) ease,fill var(--garage-duration-state,.15s) ease,d var(--garage-duration-state,.15s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.dnc-grain{mix-blend-mode:overlay;pointer-events:none}
.dnc-cap{fill:var(--dnc-cap-hot);pointer-events:none}
.dnc-some .dnc-arc:not(.dnc-on),.dnc-some .dnc-label:not(.dnc-on),.dnc-some .dnc-list li:not(.dnc-on){opacity:var(--garage-dim,.35)}
.dnc-list{display:grid;gap:var(--garage-list-gap,8px);margin:var(--garage-legend-space,16px) 0 0;padding:0;list-style:none}
.dnc-list li{display:flex;align-items:baseline;gap:var(--garage-swatch-gap,8px)}
.dnc-list i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:50%;align-self:flex-start;margin-top:4px}
.dnc-list .dnc-name{flex:1;min-width:0;overflow-wrap:anywhere}
.dnc-list small{display:block;font-size:12px;font-weight:var(--garage-weight,400);color:var(--dnc-text-muted)}
.dnc-list .dnc-val{flex:none;color:var(--dnc-text-muted)}
.dnc-list .dnc-share{flex:none;min-width:36px;text-align:end}
.dnc-sweep{fill:none;stroke:#fff;stroke-dasharray:1 1}
@property --dnc-b{syntax:"<angle>";inherits:false;initial-value:0deg}
.dnc-stage{position:relative}
.dnc-band{--dnc-band-fill:color-mix(in srgb,var(--dnc-band-lit) 62%,transparent);
  --dnc-band-mask:conic-gradient(from 0deg at var(--dnc-x) var(--dnc-y),transparent calc(var(--dnc-b) - var(--dnc-w)),rgb(0 0 0/30%) calc(var(--dnc-b) - var(--dnc-w) * .4),black var(--dnc-b),rgb(0 0 0/30%) calc(var(--dnc-b) + var(--dnc-w) * .4),transparent calc(var(--dnc-b) + var(--dnc-w)));
  position:absolute;top:0;pointer-events:none;background:var(--dnc-band-fill);mask-image:var(--dnc-band-mask);
  animation:dnc-band var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both,dnc-band-out var(--garage-duration-fade,.35s) ease var(--garage-duration-long,.9s) both}
.dnc-dither .dnc-band{background:var(--dnc-band-dither)}
@keyframes dnc-band{from{--dnc-b:calc(var(--dnc-a0) - var(--dnc-w))}to{--dnc-b:var(--dnc-a1)}}
@keyframes dnc-band-out{from{opacity:1}to{opacity:0}}
.dnc-wait .dnc-sweep{stroke-dashoffset:1}
.dnc-wait .dnc-label,.dnc-wait .dnc-list{opacity:0}
.dnc-play .dnc-sweep{animation:dnc-sweep var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both}
@keyframes dnc-sweep{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.dnc-play .dnc-label,.dnc-play .dnc-list{animation:dnc-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes dnc-fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){
  .dnc-wait .dnc-label,.dnc-wait .dnc-list{opacity:1}
  .dnc-wait .dnc-sweep,.dnc-play .dnc-sweep{animation:none;stroke-dashoffset:0}
  .dnc-play .dnc-label,.dnc-play .dnc-list{animation:none}
  .dnc-arc,.dnc-label,.dnc-list li{transition:none}
  .dnc-band{display:none}
}
.dnc-tip{position:absolute;z-index:2;pointer-events:none;
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,160px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--dnc-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--dnc-tip-bg);color:var(--dnc-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24))}
.dnc-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.dnc-tip-title{opacity:var(--garage-tip-note,.6)}
.dnc-tip-row{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px)}
.dnc-tip-row i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.dnc-tip-row em{margin-inline-start:auto;padding-inline-start:var(--garage-value-gap,12px);font-style:normal}
.dnc-tip small{font-size:12px;opacity:var(--garage-tip-note,.6);white-space:normal}
.dnc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.dnc-dark .dnc,.dnc.dnc-dark,.dnc-dark .dnc-theme,.dnc-theme.dnc-dark,.dark .dnc,.dark .dnc-theme){
  --dnc-1:#4c525d;--dnc-2:#5d646f;--dnc-3:#6f7681;--dnc-4:#828994;--dnc-5:#979da7;--dnc-highlight:var(--garage-accent-dark,#4f8ff7);--dnc-lead:#6b7280;--dnc-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--dnc-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--dnc-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--dnc-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--dnc-sheen-deep:#2b318f;--dnc-sheen-high:#7fe0fa;--dnc-sheen-tip:#e6fbff;--dnc-deep-bands:1.3;--dnc-band-lit:#e6fbff;--dnc-band-dither:#e6fbff;--dnc-cap-hot:#ffffff;
  --dnc-text:var(--garage-text-dark,#d1d5db);--dnc-text-muted:var(--garage-text-muted-dark,#9ca3af);--dnc-text-strong:var(--garage-text-strong-dark,#f9fafb);--dnc-tip-bg:var(--garage-tip-bg-dark,#232428);--dnc-tip-text:var(--garage-tip-text-dark,#f3f4f6);--dnc-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
@media (forced-colors:active){
.dnc{--garage-dim:1!important;--garage-tip-note:1!important}
.dnc,.dnc-theme{--dnc-1:CanvasText!important;--dnc-2:CanvasText!important;--dnc-3:CanvasText!important;--dnc-4:CanvasText!important;--dnc-5:CanvasText!important;--dnc-highlight:Highlight!important;--dnc-lead:CanvasText!important;--dnc-ramp-deep:Highlight!important;--dnc-ramp-low:Highlight!important;--dnc-ramp-high:Highlight!important;--dnc-ramp-tip:Highlight!important;--dnc-sheen-deep:Highlight!important;--dnc-sheen-high:Highlight!important;--dnc-sheen-tip:Highlight!important;--dnc-band-lit:Highlight!important;--dnc-band-dither:Highlight!important;--dnc-cap-hot:CanvasText!important;--dnc-text:CanvasText!important;--dnc-text-muted:CanvasText!important;--dnc-text-strong:CanvasText!important;--dnc-tip-bg:Canvas!important;--dnc-tip-text:CanvasText!important;--dnc-tip-border:CanvasText!important}
.dnc{forced-color-adjust:none}
.dnc .dnc-arc{mask:none!important}
/* the slice asked about drops its pattern, ramp, bands of light and squares with it, for the plain accent */
.dnc .dnc-lit{fill:var(--dnc-highlight)!important}
.dnc-grain,.dnc-band{display:none}
}
`;
