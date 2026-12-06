"use client";
// Column chart · MIT License · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/column-chart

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
}) {
  const { data, marked, limit, width: W, height: H, measure, format, active } = opts;
  const n = data.length;
  const T = 22; // room for a number above the tallest column
  const B = Math.max(T + 1, H - 24);
  const axis = valueAxis(data.map((d) => d.value).filter(isNum), limit, B - T);
  const yAt = (v: number) => +(B - (Math.max(0, v) / axis.hi) * (B - T)).toFixed(1);
  const limitY = limit != null ? yAt(limit) : null;
  const limitText = limit != null ? opts.limitWord(format(limit)) : "";
  // the limit is named in the axis column; ticks its name would touch give way
  const yTicks = axis.ticks.map((v) => ({ v, y: yAt(v), text: format(v) })).filter((k) => limitY == null || Math.abs(k.y - limitY) >= 14);
  const L = Math.ceil(Math.max(0, ...yTicks.map((k) => measure(k.text)), limitY != null ? measure(limitText, true) : 0)) + 8;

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

  return { L, T, B, slot, every, yTicks, cols, values, xLabels, limitY, limitText };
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
  /** Tooltip value of a period with no number. */
  noValue: string;
  /** The sentence screen readers hear for the whole chart. */
  summary: typeof describe;
};

export const COLUMN_CHART_LABELS: ColumnChartLabels = {
  limit: (a) => `Limit ${a}`,
  over: (a) => `${a} over the limit`,
  under: (a) => `${a} under the limit`,
  atLimit: "At the limit",
  noValue: "No value",
  summary: describe,
};

export type ColumnChartProps = {
  /** One column per period, oldest first. Columns start at zero; a negative value draws no column. */
  data: readonly Period[];
  /** The period, or periods, the question was about: drawn in the accent, with its number on top. */
  highlight?: string | readonly string[];
  /** Draws a line across the chart; the part of a column past it turns red and gets its number. */
  limit?: number;
  /** Number format for values, the axis, the limit and gaps. */
  format?: Format;
  /** Your own words: limit name, tooltip lines, screen-reader sentence. */
  labels?: Partial<ColumnChartLabels>;
  /** Total height in px, names along the bottom included. */
  height?: number;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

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

export function ColumnChart({ data = NONE, highlight, limit, format, labels, height = 240, className, replayKey = 0 }: ColumnChartProps) {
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
  const [font, setFont] = useState(FONT);
  const [w, setW] = useState(0);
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

  // Once the entrance has played, new columns appear without it.
  useEffect(() => {
    if (phase !== "play") return;
    const id = setTimeout(() => setPhase("done"), 1200);
    return () => clearTimeout(id);
  }, [phase, run]);

  const firstReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === firstReplay.current) return;
    firstReplay.current = replayKey;
    setRun((r) => r + 1);
    setPhase("play");
  }, [replayKey]);

  const n = data.length;
  const lv = limit != null && Number.isFinite(limit) ? limit : undefined;
  const marked = asList(highlight);
  // gray only means "not the one asked about": with none asked about, every column takes the accent
  const none = !data.some((d) => marked.includes(d.label));
  const cur = active != null && active < n ? active : null;
  const lay = w > 0 ? layout({ data, marked, limit: lv, width: w, height, measure: measureIn(font), format: fmt, limitWord: t.limit, active: cur }) : null;
  const curP = cur != null ? data[cur] : null;
  const curNote = curP && isNum(curP.value) ? limitNote(curP.value, lv, fmt, t) : "";
  const curVal = curP ? (isNum(curP.value) ? fmt(curP.value) : t.noValue) : "";

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!n) return;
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
    if (next === undefined) return;
    e.preventDefault();
    setByKey(true);
    setActive(next);
  };

  const onPoint = (e: PointerEvent<HTMLDivElement>) => {
    if (!lay || !n) return;
    const r = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const x = rtl ? r.right - e.clientX : e.clientX - r.left;
    setByKey(false);
    setActive(clamp(Math.floor((x - lay.L) / lay.slot), 0, n - 1));
  };

  const cls = ["cch", phase === "wait" ? "cch-wait" : phase === "play" ? "cch-play" : "", className ?? ""].filter(Boolean).join(" ");
  const tipX = lay && cur != null ? lay.L + lay.slot * (cur + 0.5) : 0;
  // beside the column, on the side with room for it (160px), so it never leaves the chart or covers the column
  const room = lay ? lay.slot / 2 + 8 : 0;
  const flip = w - tipX - room < 160 && tipX - room > w - tipX - room;

  return (
    <div
      ref={wrap}
      className={cls}
      style={{ height }}
      role="group"
      aria-label={t.summary(data, { limit: lv, highlight, format: fmt })}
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
          className={`cch-plot${none ? " cch-all" : ""}${cur != null ? " cch-some" : ""}`}
          aria-hidden="true"
          onPointerMove={onPoint}
          onPointerDown={onPoint}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
        >
          {lay.yTicks.map((k) => (
            <div key={k.v}>
              {k.v !== 0 && <i className="cch-grid" style={{ top: k.y, insetInlineStart: lay.L }} />}
              <span className="cch-y" style={{ top: k.y, width: lay.L - 8 }}>{k.text}</span>
            </div>
          ))}
          <i className="cch-base" style={{ top: lay.B, insetInlineStart: lay.L }} />
          {lay.cols.map((c) => (
            <div
              key={c.i}
              className={`cch-col${c.hl ? " cch-hl" : ""}${c.i === cur ? " cch-on" : ""}`}
              style={{ insetInlineStart: c.x - c.w / 2, width: c.w, top: c.top, height: lay.B - c.top, animationDelay: `${Math.round((c.i / Math.max(1, n)) * 300)}ms` }}
            >
              <i className={`cch-in${c.cut != null ? " cch-cut" : ""}`} style={{ height: lay.B - (c.cut ?? c.top) }} />
              {c.cut != null && <i className="cch-over" style={{ height: Math.max(0, c.cut - c.top - 2) }} />}
            </div>
          ))}
          {lay.limitY != null && (
            <>
              <i className="cch-limit cch-late" style={{ top: lay.limitY, insetInlineStart: lay.L }} />
              <span className="cch-y cch-limit-name cch-late" style={{ top: lay.limitY, width: lay.L - 8 }}>{lay.limitText}</span>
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
            <div ref={tipBox} className={`cch-tip${flip ? " cch-flip" : ""}`} style={{ top: lay.T, insetInlineStart: flip ? tipX - lay.slot / 2 : tipX + lay.slot / 2 }}>
              <b>{curP.label}</b>
              <em>{curVal}</em>
              {curNote && <small className={lv != null && curP.value > lv ? "cch-tip-over" : undefined}>{curNote}</small>}
              {curP.note && <small>{curP.note}</small>}
            </div>
          )}
        </div>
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
  --cch-text:var(--garage-text,#374151);--cch-text-muted:var(--garage-text-muted,#6b7280);--cch-text-strong:var(--garage-text-strong,#111827);--cch-tip-bg:var(--garage-tip-bg,#111827);--cch-tip-text:var(--garage-tip-text,#f9fafb);
}
.cch{--cch-x:1;position:relative;font-size:12px;font-weight:var(--garage-weight,400);line-height:16px;color:var(--cch-text);outline:var(--garage-ring,2px) solid transparent;outline-offset:var(--garage-ring-offset,2px);-webkit-tap-highlight-color:transparent}
.cch:dir(rtl){--cch-x:-1}
.cch:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--cch-highlight);border-radius:var(--garage-radius,8px)}
.cch-plot{position:absolute;inset:0;touch-action:pan-y}
.cch-plot i,.cch-plot span{position:absolute;display:block}
.cch-grid,.cch-base,.cch-limit{inset-inline-end:0;height:0;border-top:var(--garage-stroke-hair,1px) solid var(--cch-grid)}
.cch-base{border-top-color:var(--cch-axis)}
.cch-limit{border-top:var(--garage-stroke-hair,1px) dashed var(--cch-limit)}
.cch-y{inset-inline-start:0;transform:translateY(-50%);text-align:end;white-space:nowrap;color:var(--cch-text-muted);font-variant-numeric:tabular-nums}
.cch-plot .cch-limit-name{color:var(--cch-text-strong);font-weight:var(--garage-weight-strong,600);font-variant-numeric:normal}
.cch-x,.cch-val{text-align:center;white-space:nowrap;color:var(--cch-text-muted)}
.cch-val{color:var(--cch-text);background:var(--cch-surface);border-radius:var(--garage-radius-mark,4px)}
.cch-plot .cch-strong{font-weight:var(--garage-weight-strong,600);color:var(--cch-text-strong)}
.cch-plot .cch-pill{line-height:20px;border-radius:10px;background:var(--cch-tip-bg);color:var(--cch-tip-text)}
.cch-col{position:absolute;transform-origin:bottom;transition:opacity var(--garage-duration-state,.15s) ease,top var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),height var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),inset-inline-start var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),width var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.cch-some .cch-col:not(.cch-on){opacity:var(--garage-dim,.35)}
.cch-col i{inset-inline:0;transition:height var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.cch-in{bottom:0;background:var(--cch-column);border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0}
.cch-hl .cch-in,.cch-all .cch-in{background:var(--cch-highlight)}
.cch-in.cch-cut{border-radius:0}
.cch-over{top:0;background:var(--cch-over);border-radius:var(--garage-radius-mark,4px) var(--garage-radius-mark,4px) 0 0}
.cch-wait .cch-col{transform:scaleY(0)}
.cch-wait .cch-late{opacity:0}
.cch-play .cch-col{animation:cch-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.cch-play .cch-late{animation:cch-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) both}
@keyframes cch-grow{from{transform:scaleY(0)}to{transform:none}}
@keyframes cch-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){
  .cch-wait .cch-col{transform:none}
  .cch-wait .cch-late{opacity:1}
  .cch-play .cch-col,.cch-play .cch-late{animation:none}
  .cch-col,.cch-col i{transition:none}
}
.cch-tip{position:absolute;z-index:2;pointer-events:none;transform:translateX(calc(var(--cch-x) * var(--garage-tip-offset,12px)));
  display:grid;gap:var(--garage-tip-gap,4px);width:max-content;min-width:var(--garage-tip-min-width,140px);max-width:var(--garage-tip-max-width,240px);padding:var(--garage-tip-padding,8px 12px);border-radius:var(--garage-radius,8px);background:var(--cch-tip-bg);color:var(--cch-tip-text);
  font-size:12px;line-height:var(--garage-leading-tip,1.35);white-space:nowrap;box-shadow:var(--garage-shadow,0 6px 20px rgba(0,0,0,.18))}
.cch-tip[data-follow]{inset-inline-start:var(--tip-x)!important;inset-block-start:var(--tip-y)!important;inset-inline-end:auto!important;inset-block-end:auto!important;margin:0!important;transform:none!important;transition:none!important}
.cch-tip.cch-flip{transform:translateX(calc(var(--cch-x) * (-100% - var(--garage-tip-offset,12px))))}
.cch-tip b{font-weight:var(--garage-weight-strong,600)}
.cch-tip em{font-style:normal}
.cch-tip small{font-size:12px;opacity:var(--garage-tip-note,.75);white-space:normal}
.cch-tip small.cch-tip-over{opacity:1}
.cch-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
:where(.cch-dark .cch,.cch.cch-dark,.cch-dark .cch-theme,.cch-theme.cch-dark,.dark .cch,.dark .cch-theme){
  --cch-column:var(--garage-gray-dark,#6b7280);--cch-highlight:var(--garage-accent-dark,#4f8ff7);--cch-over:var(--garage-over-dark,#ef4444);--cch-limit:var(--garage-text-dark,#d1d5db);
  --cch-grid:var(--garage-grid-dark,#26282c);--cch-axis:var(--garage-axis-dark,#4b5058);--cch-surface:var(--garage-surface-dark,#1a1b1e);
  --cch-text:var(--garage-text-dark,#d1d5db);--cch-text-muted:var(--garage-text-muted-dark,#9ca3af);--cch-text-strong:var(--garage-text-strong-dark,#f9fafb);--cch-tip-bg:var(--garage-tip-bg-dark,#f9fafb);--cch-tip-text:var(--garage-tip-text-dark,#111827);
}
@media (forced-colors:active){
.cch{--garage-dim:1!important;--garage-tip-note:1!important}
.cch,.cch-theme{--cch-column:CanvasText!important;--cch-highlight:Highlight!important;--cch-over:LinkText!important;--cch-limit:CanvasText!important;--cch-grid:GrayText!important;--cch-axis:CanvasText!important;--cch-surface:Canvas!important;--cch-text:CanvasText!important;--cch-text-muted:CanvasText!important;--cch-text-strong:CanvasText!important;--cch-tip-bg:Canvas!important;--cch-tip-text:CanvasText!important}
.cch{forced-color-adjust:none}
.cch-tip{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.cch-plot .cch-pill{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
