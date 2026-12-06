"use client";
// Bar chart · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/bar-chart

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
  over: (amount: string) => string;
  under: (amount: string) => string;
  atLimit: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
};

export const BAR_CHART_LABELS: BarChartLabels = {
  limit: (a) => `Limit ${a}`,
  over: (a) => `${a} over the limit`,
  under: (a) => `${a} under the limit`,
  atLimit: "At the limit",
  summary: describe,
};

export type BarChartProps = {
  /** One bar each. Bars start at zero; a negative value draws no bar. */
  data: readonly Bar[];
  /** The label, or labels, the question was about: drawn in the accent. */
  highlight?: string | readonly string[];
  /** Draws a tick on every row; the part of a bar past it turns red. */
  limit?: number;
  /** Highest first by default. false keeps your order. */
  sort?: Sort;
  /** Number format for values, the limit and gaps. */
  format?: Format;
  /** Your own words: limit label, tooltip lines, screen-reader sentence. */
  labels?: Partial<BarChartLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

const NONE: Bar[] = [];

export function BarChart({ data = NONE, highlight, limit, sort = "desc", format, labels, className, replayKey = 0 }: BarChartProps) {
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

  const rows = order(data, sort);
  const lv = limit != null && Number.isFinite(limit) ? limit : undefined;
  const hasLimit = lv !== undefined;
  const max = scaleMax(rows, lv);
  const marked = asList(highlight);
  // gray only means "not the one asked about": with none asked about, every bar takes the accent
  const none = !rows.some((b) => marked.includes(b.label));
  const lim = hasLimit ? pct(lv, max) : 0;
  const cur = active != null && active < rows.length ? rows[active] : null;
  const curNote = cur ? limitNote(cur.value, lv, fmt, t) : "";

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!rows.length) return;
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

  const cls = ["bch", phase === "wait" ? "bch-wait" : phase === "play" ? "bch-play" : "", className ?? ""].filter(Boolean).join(" ");
  // the limit word sits centred on its tick, or inside the chart near an edge
  const anchor = lim < 15 ? " bch-at-start" : lim > 85 ? " bch-at-end" : "";

  return (
    <div
      ref={wrap}
      className={cls}
      role="group"
      aria-label={t.summary(data, { limit: lv, highlight, sort, format: fmt })}
      tabIndex={0}
      onKeyDown={(e) => { mouse.current = null; onKey(e); }}
      onPointerMove={follow}
      onPointerDown={follow}
      onPointerLeave={follow}
      onBlur={() => setActive(null)}
    >
      <style href="bch-bar-chart" precedence="default">{BAR_CHART_CSS}</style>
      {hasLimit && (
        <div className="bch-limit" aria-hidden="true">
          <span className={anchor || undefined} style={{ insetInlineStart: `${lim}%` }}>{t.limit(fmt(lv))}</span>
        </div>
      )}
      <ol ref={list} className={`bch-rows${none ? " bch-all" : ""}${cur ? " bch-some" : ""}`} key={run} aria-hidden="true"
        // once the bars have grown, drop the entrance: a row React moves would otherwise play it again
        onAnimationEnd={(e) => e.animationName.startsWith("bch-grow") && setPhase("done")} onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}>
        {rows.map((b, i) => {
          const v = pct(b.value, max);
          const over = hasLimit && b.value > lv;
          const end = over ? lim : v;
          const on = i === active;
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
            >
              <div className="bch-head">
                <span className="bch-name">{b.label}</span>
                <span className="bch-val">{fmt(b.value)}</span>
              </div>
              <div className="bch-track">
                <div className="bch-bar" style={{ animationDelay: `${i * 45}ms` }}>
                  <i className={`bch-in${over ? " bch-cut" : ""}`} style={{ width: over ? `max(0px, calc(${end}% - 1px))` : `${end}%` }} />
                  {over && <i className="bch-over" style={{ insetInlineStart: `calc(${lim}% + 1px)`, width: `max(0px, calc(${v - lim}% - 1px))` }} />}
                </div>
                {hasLimit && <i className="bch-tick" style={{ insetInlineStart: `${lim}%` }} />}
              </div>
              {on && (
                <div ref={tipBox} className="bch-tip" style={{ insetInlineStart: `clamp(80px, ${v}%, calc(100% - 80px))` }}>
                  <b>{b.label}</b>
                  <em>{fmt(b.value)}</em>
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
  --bch-text:var(--garage-text,#374151);--bch-text-muted:var(--garage-text-muted,#6b7280);--bch-text-strong:var(--garage-text-strong,#111827);--bch-tip-bg:var(--garage-tip-bg,#111827);--bch-tip-text:var(--garage-tip-text,#f9fafb);
}
.bch{--bch-x:1;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--bch-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.bch:dir(rtl){--bch-x:-1}
.bch:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--bch-highlight);border-radius:var(--garage-radius,8px)}
.bch-limit{position:relative;height:16px;margin-bottom:var(--garage-label-gap,4px);color:var(--bch-text-muted);white-space:nowrap}
.bch-limit span{position:absolute;top:0;transform:translateX(calc(var(--bch-x) * -50%))}
.bch-limit .bch-at-start{transform:translateX(calc(var(--bch-x) * -1px))}
.bch-limit .bch-at-end{transform:translateX(calc(var(--bch-x) * (1px - 100%)))}
.bch-rows{display:grid;gap:var(--garage-row-gap,12px);margin:0;padding:0;list-style:none}
.bch-row{position:relative;transition:transform var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.bch-head{display:flex;justify-content:space-between;align-items:baseline;gap:var(--garage-value-gap,12px);margin-bottom:var(--garage-label-gap,4px)}
.bch-name{min-width:0;overflow-wrap:anywhere}
.bch-val{flex:none}
.bch-hl .bch-name,.bch-hl .bch-val,.bch-on .bch-name{font-weight:var(--garage-weight-strong,600);color:var(--bch-text-strong)}
.bch-track{position:relative;height:var(--garage-bar,16px)}
.bch-bar{position:absolute;inset:0;transition:opacity var(--garage-duration-state,.15s) ease}
.bch-some .bch-row:not(.bch-on) .bch-bar{opacity:var(--garage-dim,.35)}
.bch-bar i{position:absolute;top:0;bottom:0;inset-inline-start:0;transition:width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),left var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),right var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.bch-in{background:var(--bch-bar);border-radius:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.bch-hl .bch-in,.bch-all .bch-in{background:var(--bch-highlight)}
.bch-in.bch-cut{border-radius:0}
.bch-over{background:var(--bch-over);border-radius:0;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.bch-tick{position:absolute;top:-3px;bottom:-3px;width:var(--garage-stroke-strong,2px);margin-inline-start:calc(var(--garage-stroke-strong,2px) / -2);border-radius:calc(var(--garage-stroke-strong,2px) / 2);background:var(--bch-limit)}
.bch-wait .bch-bar{clip-path:inset(0 100% 0 0)}
.bch-play .bch-bar{animation:bch-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
@keyframes bch-grow{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.bch-wait:dir(rtl) .bch-bar{clip-path:inset(0 0 0 100%)}
.bch-play:dir(rtl) .bch-bar{animation-name:bch-grow-rtl}
@keyframes bch-grow-rtl{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){
  .bch-wait .bch-bar,.bch-wait:dir(rtl) .bch-bar{clip-path:none}
  .bch-play .bch-bar,.bch-play:dir(rtl) .bch-bar{animation:none}
  .bch-bar,.bch-bar i,.bch-row{transition:none}
}
.bch-tip{position:absolute;z-index:2;bottom:calc(100% + var(--garage-tip-offset,12px));pointer-events:none;transform:translateX(calc(var(--bch-x) * -50%));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,140px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border-radius:var(--garage-radius,8px);background:var(--bch-tip-bg);color:var(--bch-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 6px 20px rgba(0,0,0,.18))}
.bch-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.bch-tip b{font-weight:var(--garage-weight-strong,600)}
.bch-tip em{font-style:normal}
.bch-tip small{font-size:12px;opacity:var(--garage-tip-note,.75);white-space:normal}
.bch-tip small.bch-tip-over{opacity:1}
.bch-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.bch-dark .bch,.bch.bch-dark,.bch-dark .bch-theme,.bch-theme.bch-dark,.dark .bch,.dark .bch-theme){
  --bch-bar:var(--garage-gray-dark,#6b7280);--bch-highlight:var(--garage-accent-dark,#4f8ff7);--bch-over:var(--garage-over-dark,#ef4444);--bch-limit:var(--garage-text-dark,#d1d5db);
  --bch-text:var(--garage-text-dark,#d1d5db);--bch-text-muted:var(--garage-text-muted-dark,#9ca3af);--bch-text-strong:var(--garage-text-strong-dark,#f9fafb);--bch-tip-bg:var(--garage-tip-bg-dark,#f9fafb);--bch-tip-text:var(--garage-tip-text-dark,#111827);
}
@media (forced-colors:active){
.bch{--garage-dim:1!important;--garage-tip-note:1!important}
.bch,.bch-theme{--bch-bar:CanvasText!important;--bch-highlight:Highlight!important;--bch-over:LinkText!important;--bch-limit:CanvasText!important;--bch-text:CanvasText!important;--bch-text-muted:CanvasText!important;--bch-text-strong:CanvasText!important;--bch-tip-bg:Canvas!important;--bch-tip-text:CanvasText!important}
.bch{forced-color-adjust:none}
.bch-tip{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
