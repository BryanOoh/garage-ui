"use client";
// Stacked bar chart · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/stacked-bar-chart

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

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
};

const NONE: StackedBar[] = [];

export function StackedBarChart({ data = NONE, parts, highlight, sort = "desc", format, labels, className, replayKey = 0 }: StackedBarChartProps) {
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

  const cls = ["sbc", phase === "wait" ? "sbc-wait" : phase === "play" ? "sbc-play" : "", className ?? ""].filter(Boolean).join(" ");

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
              <i style={{ background: colour(j) }} />
              {n}
            </li>
          ))}
        </ul>
      )}
      <ol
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
                      className={last ? "sbc-seg sbc-end" : "sbc-seg"}
                      // a 2px gap of background between parts, not an outline
                      style={{ insetInlineStart: `${+s.start.toFixed(3)}%`, width: last ? `${s.w}%` : `max(0px, calc(${s.w}% - 2px))`, background: colour(s.j) }}
                    />
                  );
                })}
              </div>
              {i === active && (
                // the top half opens it below, the bottom half above, so it stays inside the chart
                <div ref={tipBox} className={`sbc-tip${i < rows.length / 2 ? " sbc-tip-below" : ""}`} style={{ insetInlineStart: `clamp(90px, ${v}%, calc(100% - 90px))` }}>
                  <b>{r.label}</b>
                  <em>{fmt(r.total)}</em>
                  <ul>
                    {names.map((n, j) => (
                      <li key={n}>
                        <i style={{ background: colour(j) }} />
                        <span>{n}</span>
                        <strong>{fmt(r.values[j])}</strong>
                      </li>
                    ))}
                  </ul>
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

// Three hues for the first three parts and one gray for Other, checked for
// colour-blind separation against each other in both modes. Colour is spent on
// the parts, so the bar asked about is marked by its bold name and total.
// Defaults sit in :where() so any class on the chart (className) can set the
// variables; sbc-dark, or a shadcn-style .dark ancestor, switches the preset.
export const STACKED_BAR_CHART_CSS = `
:where(.sbc,.sbc-theme){
  --sbc-part-1:var(--garage-accent,#2563eb);--sbc-part-2:#00a383;--sbc-part-3:#8a428e;--sbc-other:#aeb3ba;
  --sbc-text:var(--garage-text,#374151);--sbc-text-muted:var(--garage-text-muted,#6b7280);--sbc-text-strong:var(--garage-text-strong,#111827);--sbc-tip-bg:var(--garage-tip-bg,#111827);--sbc-tip-text:var(--garage-tip-text,#f9fafb);
}
.sbc{--sbc-x:1;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--sbc-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.sbc:dir(rtl){--sbc-x:-1}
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
}
.sbc-tip{position:absolute;z-index:2;bottom:calc(100% + var(--garage-tip-offset,12px));pointer-events:none;transform:translateX(calc(var(--sbc-x) * -50%));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,140px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border-radius:var(--garage-radius,8px);background:var(--sbc-tip-bg);color:var(--sbc-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 6px 20px rgba(0,0,0,.18))}
.sbc-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.sbc-tip.sbc-tip-below{bottom:auto;top:calc(100% + var(--garage-tip-offset,12px))}
.sbc-tip b{font-weight:var(--garage-weight-strong,600)}
.sbc-tip em{font-style:normal}
.sbc-tip ul{display:grid;grid-template-columns:auto 1fr auto;gap:var(--garage-tip-gap,4px) var(--garage-swatch-gap,8px);align-items:center;margin:0;padding:0;list-style:none}
.sbc-tip li{display:contents}
.sbc-tip li i{width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:var(--garage-radius-swatch,2px)}
.sbc-tip li span{opacity:var(--garage-tip-note,.75)}
.sbc-tip li strong{padding-left:calc(var(--garage-value-gap,12px) - var(--garage-swatch-gap,8px));font-weight:var(--garage-weight-strong,600);text-align:end}
.sbc-tip small{font-size:12px;opacity:var(--garage-tip-note,.75);white-space:normal}
.sbc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.sbc-dark .sbc,.sbc.sbc-dark,.sbc-dark .sbc-theme,.sbc-theme.sbc-dark,.dark .sbc,.dark .sbc-theme){
  --sbc-part-1:var(--garage-accent-dark,#4f8ff7);--sbc-part-2:#14ab8d;--sbc-part-3:#9e4f98;--sbc-other:#585e69;
  --sbc-text:var(--garage-text-dark,#d1d5db);--sbc-text-muted:var(--garage-text-muted-dark,#9ca3af);--sbc-text-strong:var(--garage-text-strong-dark,#f9fafb);--sbc-tip-bg:var(--garage-tip-bg-dark,#f9fafb);--sbc-tip-text:var(--garage-tip-text-dark,#111827);
}
@media (forced-colors:active){
.sbc{--garage-dim:1!important;--garage-tip-note:1!important}
.sbc,.sbc-theme{--sbc-part-1:Highlight!important;--sbc-part-2:CanvasText!important;--sbc-part-3:LinkText!important;--sbc-other:GrayText!important;--sbc-text:CanvasText!important;--sbc-text-muted:CanvasText!important;--sbc-text-strong:CanvasText!important;--sbc-tip-bg:Canvas!important;--sbc-tip-text:CanvasText!important}
.sbc{forced-color-adjust:none}
.sbc-tip{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
