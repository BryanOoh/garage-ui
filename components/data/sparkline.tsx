"use client";
// Sparkline · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/sparkline

import { useId, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";

/** A limit line. side "upper" (the default): above it is past the limit. "lower": below it is. */
export type Limit = { value: number; side?: "upper" | "lower" };

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Anything that isn't a finite number becomes a gap. */
export const clean = (values: readonly (number | null)[]): (number | null)[] => values.map((v) => (isNum(v) ? v : null));

export const isPast = (v: number | null, limit?: Limit) =>
  v != null && limit != null && (limit.side === "lower" ? v < limit.value : v > limit.value);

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

/** The scale's two ends: the domain you give, or the lowest and highest value. Never zero wide. */
export function extent(values: readonly number[], domain?: readonly [number, number]): [number, number] {
  const all = domain ?? values;
  if (!all.length) return [0, 1];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  return hi > lo ? [lo, hi] : [lo - 0.5, lo + 0.5];
}

/** Where everything goes, in sixteenths of an em: 12 tall, 16 for every em of width. Pure, so it is tested without a browser. */
export function layout(opts: { values: readonly (number | null)[]; limit?: Limit; domain?: readonly [number, number]; width?: number }) {
  const { limit, domain, width = 4 } = opts;
  const values = clean(opts.values);
  const H = 12;
  const W = width * 16;
  const r = 2.25; // the dot's radius, and the room kept for it at both ends
  const pad = 1; // room above and below: enough for the line; the dot may overshoot, as a round letter does
  const n = values.length;
  const [lo, hi] = extent(values.filter(isNum), domain);
  const raw = (v: number) => H - pad - ((v - lo) / (hi - lo)) * (H - 2 * pad);
  const yAt = (v: number) => +Math.min(H - pad, Math.max(pad, raw(v))).toFixed(2);
  const xAt = (i: number) => +(n <= 1 ? W - r : r + (i * (W - 2 * r)) / (n - 1)).toFixed(2);

  // one piece of line per run of values; a value alone between gaps is a round speck
  const runs: string[][] = [];
  let last = -1;
  values.forEach((v, i) => {
    if (!isNum(v)) return;
    if (last !== i - 1 || !runs.length) runs.push([]);
    runs[runs.length - 1].push(`${xAt(i)},${yAt(v)}`);
    last = i;
  });
  const d = runs.map((p) => `M${p.join("L")}${p.length === 1 ? "h0" : ""}`).join("");
  const points = values.map((v, i) => (isNum(v) ? { x: xAt(i), y: yAt(v), past: isPast(v, limit) } : null));
  const v = last >= 0 ? (values[last] as number) : null;
  const dot = v == null ? null : { x: xAt(last), y: yAt(v), past: isPast(v, limit) };

  // The limit is drawn only when it is on the scale: when the values reached
  // it, or the domain holds it. The red part of the line starts half a stroke
  // past it, so a line resting on the limit stays gray.
  const ly = limit ? raw(limit.value) : null;
  const limitY = ly != null && ly >= pad - 0.01 && ly <= H - pad + 0.01 ? +ly.toFixed(2) : null;
  const redFrom = ly == null ? null : +(ly + (limit!.side === "lower" ? 0.75 : -0.75)).toFixed(2);

  return { W, H, r, pad, d, dot, points, xAt, limitY, redFrom };
}

/** The point nearest to x, in the drawing's own units; the first or the last past either end. */
export function pointAt(x: number, n: number, W: number, r: number): number | null {
  if (n < 1) return null;
  if (n === 1) return 0;
  return Math.min(n - 1, Math.max(0, Math.round(((x - r) / (W - 2 * r)) * (n - 1))));
}

/** The point a key moves the reading to: undefined leaves the key alone, null clears the reading. */
export function step(key: string, at: number | null, n: number): number | null | undefined {
  if (n < 1) return undefined;
  if (key === "ArrowRight") return at == null ? n - 1 : Math.min(n - 1, at + 1);
  if (key === "ArrowLeft") return at == null ? n - 1 : Math.max(0, at - 1);
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  if (key === "Escape") return null;
  return undefined;
}

/** The chart in one sentence, for screen readers and the hover tooltip. */
export function describe(values: readonly (number | null)[], limit?: Limit, f: (v: number) => string = String): string {
  const v = values.filter(isNum);
  const n = v.length;
  if (!n) return "Trend: no values yet.";
  let out =
    n === 1
      ? `Trend: one value, ${f(v[0])}.`
      : `Trend over ${n} points: from ${f(v[0])} to ${f(v[n - 1])}, lowest ${f(Math.min(...v))}, highest ${f(Math.max(...v))}.`;
  if (limit) {
    const word = limit.side === "lower" ? "under" : "over";
    const past = v.filter((x) => isPast(x, limit)).length;
    out += ` Limit ${f(limit.value)}: ${
      past ? `${past} ${past === 1 ? "point" : "points"} ${word} it, ${isPast(v[n - 1], limit) ? "the latest included" : "not the latest"}` : `nothing ${word} it`
    }.`;
  }
  return out;
}

/** Every word the chart says. It draws none. Pass your own to rename or translate. */
export type SparklineLabels = {
  /** The sentence screen readers hear, also the hover tooltip; f formats a number. */
  summary: (values: (number | null)[], limit: Limit | undefined, f: (v: number) => string) => string;
  /** A point's name when x gives none; i counts from 0. */
  point: (i: number, n: number) => string;
  /** What a screen reader hears for each point you step to; value is null in a gap. */
  reading: (point: string, value: string | null, past: boolean, limit: Limit | undefined) => string;
};

export const SPARKLINE_LABELS: SparklineLabels = {
  summary: describe,
  point: (i, n) => `Point ${i + 1} of ${n}`,
  reading: (point, value, past, limit) =>
    `${point}: ${value ?? "no value"}${past && limit ? `, ${limit.side === "lower" ? "under" : "over"} the limit` : ""}.`,
};

const isReader = (el: EventTarget | null): el is SVGSVGElement => el instanceof Element && el.matches("svg.spk-reads");

/** The reading sparkline in the next table row up or down, for ↑/↓. */
// ponytail: the first reading sparkline in that row; match the column if a table ever has two per row.
function rowNeighbour(svg: Element, dir: 1 | -1): SVGSVGElement | null {
  let row = svg.closest("tr");
  while ((row = (dir > 0 ? row?.nextElementSibling : row?.previousElementSibling) as HTMLTableRowElement | null)) {
    const s = row.querySelector("svg.spk-reads");
    if (isReader(s)) return s;
  }
  return null;
}

export type SparklineProps = {
  /** The values, oldest first. null leaves a gap. */
  values: readonly (number | null)[];
  /** The line turns red past it, and so does the dot when the latest value is past it. Drawn as a dashed line once the values reach it. */
  limit?: Limit;
  /** The scale's ends, [low, high]. Defaults to fit the values. Give every row of a table the same one to compare rows. */
  domain?: readonly [number, number];
  /** Width in em, so it follows the text size. The height is always 0.75em. */
  width?: number;
  /** Number format for the sentence and the readings. Defaults to the decimals your data has. */
  format?: (v: number) => string;
  /** A name per point, oldest first, for the readings: "Apr 27". */
  x?: readonly string[];
  /** The point being read, by index. Give every row of a table the same one and they move together. */
  active?: number | null;
  /** Turns reading on: pointer and arrow keys pick a point, and you show its value where it belongs. Without it the sparkline is a picture, not a tab stop. */
  onActiveChange?: (i: number | null) => void;
  /** When it reads: 0 (default) is a tab stop, -1 is not. In a table give the first row 0 and the rest -1: Tab stops once, ↑/↓ move between rows. */
  tabIndex?: number;
  /** Your own words: the screen-reader sentence and the readings. */
  labels?: Partial<SparklineLabels>;
  className?: string;
};

export function Sparkline({ values, limit, domain, width = 4, format, x, active, onActiveChange, tabIndex = 0, labels, className }: SparklineProps) {
  const t = labels ? { ...SPARKLINE_LABELS, ...labels } : SPARKLINE_LABELS;
  const id = useId();
  const lim = limit && isNum(limit.value) ? limit : undefined;
  const vals = clean(values);
  const dp = decimalsOf(lim ? [...vals.filter(isNum), lim.value] : vals.filter(isNum));
  const l = layout({ values: vals, limit: lim, domain, width });
  // the gradient switches colour at one height: red on the far side of the limit
  const cut = l.redFrom == null ? 0 : Math.min(1, Math.max(0, l.redFrom / l.H));
  const [above, below] = lim?.side === "lower" ? ["spk-s-line", "spk-s-over"] : ["spk-s-over", "spk-s-line"];
  const f = format ?? ((v: number) => v.toFixed(dp));

  // Reading a point: only with onActiveChange, so a sparkline in a sentence stays a picture.
  const [own, setOwn] = useState<number | null>(null);
  const [byKey, setByKey] = useState(false);
  const n = vals.length;
  const read = onActiveChange ? (active === undefined ? own : active) : null;
  const at = read != null && read >= 0 && read < n ? read : null;
  const go = (i: number | null, key: boolean) => {
    setByKey(key);
    setOwn(i);
    if (i !== read) onActiveChange?.(i);
  };
  const onPoint = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width > 0) go(pointAt(((e.clientX - box.left) / box.width) * l.W, n, l.W, l.r), false);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const to = rowNeighbour(e.currentTarget, e.key === "ArrowDown" ? 1 : -1);
      if (to) {
        e.preventDefault();
        to.focus();
      }
      return;
    }
    const next = step(e.key, at, n);
    if (next === undefined) return;
    e.preventDefault();
    go(next, true);
  };
  const p = at == null ? null : l.points[at];
  const name = at == null ? "" : (x?.[at] ?? t.point(at, n));
  const said = at == null ? "" : t.reading(name, vals[at] == null ? null : f(vals[at] as number), !!p?.past, lim);
  const reading = onActiveChange
    ? {
        tabIndex,
        onPointerMove: onPoint,
        onPointerDown: onPoint,
        onPointerLeave: (e: PointerEvent<SVGSVGElement>) => e.pointerType === "mouse" && go(null, false),
        onKeyDown: onKey,
        // Focus arriving says the reading it lands on, so ↑/↓ to a row reads that row's week.
        onFocus: () => setByKey(true),
        // Moving to another row keeps the shared reading; leaving the rows clears it.
        onBlur: (e: FocusEvent<SVGSVGElement>) => {
          if (!isReader(e.relatedTarget)) return go(null, false);
          setOwn(null);
          setByKey(false);
        },
      }
    : {};

  return (
    <>
      <style href="spk-sparkline" precedence="default">{SPARKLINE_CSS}</style>
      <svg
        className={["spk", onActiveChange && "spk-reads", className].filter(Boolean).join(" ")}
        viewBox={`0 0 ${l.W} ${l.H}`}
        role="img"
        aria-labelledby={`${id}t`}
        {...reading}
      >
        <title id={`${id}t`}>{t.summary(vals, lim, f)}</title>
        {lim && (
          <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={l.H}>
            <stop className={above} offset={cut} />
            <stop className={below} offset={cut} />
          </linearGradient>
        )}
        {l.limitY != null && <line className="spk-limit spk-late" x1={0} x2={l.W} y1={l.limitY} y2={l.limitY} />}
        {l.d && <path className="spk-line" d={l.d} pathLength={1} style={lim ? { stroke: `url(#${id}g)` } : undefined} />}
        {at != null && <line className="spk-cross" x1={l.xAt(at)} x2={l.xAt(at)} y1={0} y2={l.H} />}
        {l.dot && <circle className={`spk-dot spk-late${l.dot.past ? " spk-past" : ""}`} cx={l.dot.x} cy={l.dot.y} r={l.r} />}
        {p && <circle className="spk-read" cx={p.x} cy={p.y} r={l.r} data-past={p.past || undefined} />}
      </svg>
      {onActiveChange && (
        <span className="spk-sr" aria-live="polite">
          {byKey ? said : ""}
        </span>
      )}
    </>
  );
}

// The line is the text's own colour, lighter, so it sits in any sentence on
// any background; one accent for the latest value, red only past the limit
// (accent and red checked for colour-blind separation in both modes).
// Defaults sit in :where() so any class on the chart (className) can set the
// variables; spk-dark, or a shadcn-style .dark ancestor, switches the preset.
// Sizes are in em and in sixteenths of an em inside the drawing: no pixels.
export const SPARKLINE_CSS = `
:where(.spk,.spk-theme){
  --spk-line:color-mix(in srgb,currentColor 55%,transparent);--spk-limit:color-mix(in srgb,currentColor 40%,transparent);
  --spk-focus:var(--garage-accent,#2563eb);--spk-over:var(--garage-over,#dc2626);
  --spk-read:currentColor;--spk-crosshair:color-mix(in srgb,currentColor 45%,transparent);
}
.spk{display:inline-block;flex:none;width:auto;height:.75em;max-width:100%;vertical-align:baseline;overflow:visible;fill:none}
.spk-line{stroke:var(--spk-line);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;
  animation:spk-draw var(--garage-duration-grow,.7s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) backwards}
.spk-limit{stroke:var(--spk-limit);stroke-width:.75;stroke-dasharray:1.5 1.5}
.spk-dot{fill:var(--spk-focus)}
.spk-dot.spk-past{fill:var(--spk-over)}
.spk-reads{cursor:crosshair;touch-action:pan-y;outline:none;border-radius:.15em}
.spk-reads:focus-visible{box-shadow:0 0 0 .125em var(--spk-focus)}
.spk-cross{stroke:var(--spk-crosshair);stroke-width:.75}
.spk-read{fill:var(--spk-read)}
.spk-read[data-past]{fill:var(--spk-over)}
.spk-sr{position:absolute;width:.0625em;height:.0625em;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.spk-s-line{stop-color:var(--spk-line)}
.spk-s-over{stop-color:var(--spk-over)}
.spk-late{animation:spk-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) backwards}
@keyframes spk-draw{from{stroke-dasharray:1 1;stroke-dashoffset:1}to{stroke-dasharray:1 1;stroke-dashoffset:0}}
@keyframes spk-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.spk-line,.spk-late{animation:none}}
:where(.spk-dark .spk,.spk.spk-dark,.spk-dark .spk-theme,.spk-theme.spk-dark,.dark .spk,.dark .spk-theme){
  --spk-focus:var(--garage-accent-dark,#4f8ff7);--spk-over:var(--garage-over-dark,#ef4444);
}
@media (forced-colors:active){
.spk,.spk-theme{--spk-line:CanvasText!important;--spk-limit:CanvasText!important;--spk-focus:Highlight!important;--spk-over:LinkText!important;--spk-read:CanvasText!important;--spk-crosshair:CanvasText!important}
.spk{forced-color-adjust:none}
}
`;
