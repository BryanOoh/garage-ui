"use client";
// Eval scorecard · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/eval-scorecard

import type { CSSProperties } from "react";

/** One eval run: its name ("v14") and how many cases passed. */
export type EvalRun = { name: string; passed: number; total: number };
/** One number measured on both runs. better says which way is good: lower reply time, higher accuracy. */
export type EvalMetric = {
  name: string;
  run: number;
  baseline: number;
  better: "lower" | "higher";
  /** How a value and a change read: (v) => `${v.toFixed(1)} s`. Default: the number with the values' decimals. */
  format?: (v: number) => string;
  /** The words for a change up and down: { up: "slower", down: "faster" }. Default: higher, lower. */
  words?: { up: string; down: string };
};
/** A case that failed: what it should have done and what it did. isNew: it passed on the baseline. */
export type EvalCase = { name: string; expected: string; got: string; isNew?: boolean };
export type EvalStatus = "passed" | "regressed";

/** Every word it shows or says. Pass your own to rename or translate. */
export type EvalScorecardLabels = {
  /** The line under the title, between the two runs' names: "v14 against v13". */
  against: string;
  /** The case count at the end of that line. */
  cases: (total: number) => string;
  /** The sentence that says the result. points is already formatted, "2.5". */
  summary: (passed: number, total: number, points: string, change: "better" | "worse" | "same", baseline: string) => string;
  passRate: string;
  /** The pass rate's change in its row. */
  points: (points: string, change: "better" | "worse" | "same") => string;
  /** A metric that did not move. */
  same: string;
  status: Record<EvalStatus, string>;
  /** Said after a metric's change, for screen readers, so the change is not told by colour alone. */
  judged: { better: string; worse: string };
  /** Over the two sides: what got worse goes left, what got better right. */
  worse: string;
  better: string;
  /** Said between the two values, "2.4 s to 2.6 s", where the eye sees an arrow. */
  to: string;
  newFailing: (baseline: string, count: number) => string;
  stillFailing: (baseline: string, count: number) => string;
  expected: string;
  got: string;
  viewAll: (count: number) => string;
  compare: string;
};

export const EVAL_SCORECARD_LABELS: EvalScorecardLabels = {
  against: "against",
  cases: (n) => `${n} cases`,
  summary: (passed, total, points, change, baseline) =>
    `${passed} of ${total} passed, ${change === "same" ? `the same as ${baseline}` : `${points} points ${change} than ${baseline}`}.`,
  passRate: "Pass rate",
  points: (points, change) => (change === "same" ? "No change" : `${points} points ${change}`),
  same: "No change",
  status: { passed: "Passed", regressed: "Regressed" },
  judged: { better: "better", worse: "worse" },
  worse: "← Worse",
  better: "Better →",
  to: "to",
  newFailing: (baseline, n) => `New since ${baseline} · ${n}`,
  stillFailing: (baseline, n) => `Still failing from ${baseline} · ${n}`,
  expected: "Expected",
  got: "Got",
  viewAll: (n) => `View all ${n}`,
  compare: "Compare runs",
};

/** The share of cases that passed, as a percentage; 0 for an empty run. */
export const rateOf = (r: EvalRun) => (r.total > 0 ? (r.passed / r.total) * 100 : 0);

/** Passed unless the pass rate fell below the baseline's. */
export const statusOf = (run: EvalRun, baseline: EvalRun): EvalStatus => (rateOf(run) < rateOf(baseline) ? "regressed" : "passed");

/** Whether a change helps: lower reply time is better, higher pass rate is better. */
export function judge(baseline: number, run: number, better: "lower" | "higher"): "better" | "worse" | "same" {
  if (run === baseline) return "same";
  return (run < baseline) === (better === "lower") ? "better" : "worse";
}

// Every row's bar is its change as a share of the baseline, on one scale for
// all rows, so the longest bar is the biggest change. It takes at most REACH
// of its side, leaving the rest for its words; changes under SPREAD (a tenth)
// are drawn against a tenth, so a small change looks small.
const REACH = 0.6;
const SPREAD = 0.1;

/** A change as a share of its baseline: 2.4 to 2.6 is 0.083. */
export const relative = (baseline: number, run: number) => (baseline === 0 ? (run === 0 ? 0 : 1) : Math.abs(run - baseline) / Math.abs(baseline));

/** Each bar's length, as a percentage of its side: the biggest change at REACH. */
export function lengths(changes: readonly number[]): number[] {
  const scale = Math.max(SPREAD, ...changes);
  return changes.map((c) => (c / scale) * REACH * 100);
}

// Solid: the bar chart's own fill, the same code, so a bar here is a bar there.
/** Solid's grain: film grain as one tile of SVG noise, shared by every mark instead of a filter on each. `mid` over the asked-about mark, `quiet` over gray. */
const grainTile = (freq: number, slope: number) => {
  const ch = (c: string) => `<feFunc${c} type='linear' slope='${slope}' intercept='${+((1 - slope) / 2).toFixed(3)}'/>`;
  return "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><filter id='g' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/>` +
    `<feComponentTransfer>${ch("R")}${ch("G")}${ch("B")}<feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='128' height='128' filter='url(#g)'/></svg>`,
  );
};
export const GRAIN = { mid: grainTile(1.55, 1.9), quiet: grainTile(1.7, 0.55) };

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
 * Solid as CSS custom properties for a chart with prefix `p`, whose marks grow along
 * x (a bar) or up (a column) and size themselves as a container (cqw, cqh). `accent` and
 * `over` name the chart's own variables. A band is a slanted gradient about 32 degrees off
 * the way the mark grows; a deep band is `--<p>-deep-bands` times stronger in dark.
 */

export function solidCss(p: string, axis: "x" | "y", accent: string, over: string): string {
  const [long, thick, dir] = axis === "x" ? ["100cqw", "100cqh", "to right"] : ["100cqh", "100cqw", "to top"];
  const v = (name: string) => `var(--${p}-${name})`;
  const colour = bandColour(p);
  const bands = (role: "lit" | "over") => BANDS[role].map(([u, share, cap, name, alpha, tilt]) => {
    const t = 0.55 + tilt;
    const deg = +((axis === "x" ? 90 : 0) + (t * 180) / Math.PI).toFixed(2);
    const s = `${thick} * ${+(Math.sin(t) / 2).toFixed(4)} + ${long} * ${+(u * Math.cos(t)).toFixed(4)}`;
    const h = `min(${cap}px, ${long} * ${share})`;
    const strength = name === "deep" ? `calc(${alpha * 100}% * ${v("deep-bands")})` : `${alpha * 100}%`;
    return `linear-gradient(${deg}deg,transparent calc(${s} - ${h}),color-mix(in srgb,${colour[role][name]} ${strength},transparent) calc(${s}),transparent calc(${s} + ${h}))`;
  }).join(",");
  const ramp = (stops: string) => `linear-gradient(${dir},${stops})`;
  return [
    `--${p}-solid-lit:${bands("lit")},${ramp(`${v("ramp-deep")},${v("ramp-low")} 40%,${v(accent)} 75%,${v("ramp-high")} 95%,${v("ramp-tip")}`)}`,
    // a part that ends at a limit, not at its value: no pale tip, which would bury the limit
    `--${p}-solid-cut:${bands("lit")},${ramp(`${v("ramp-deep")},${v("ramp-low")} 45%,${v(accent)} 80%,${v("ramp-high")}`)}`,
    `--${p}-solid-over:${bands("over")},${ramp(`${v("over-deep")},${v(over)} 40%,${v("over-warm")} 75%,${v("over-high")} 95%,${v("over-tip")}`)}`,
    `--${p}-grain:url("${GRAIN.mid}")`,
    `--${p}-grain-quiet:url("${GRAIN.quiet}")`,
  ].join(";");
}

/** The decimals the values are written with, so 2.4 and 2.6 stay "2.4" and "2.6", and 9 stays "9". */
const decimalsOf = (...vs: number[]) => Math.min(3, Math.max(0, ...vs.map((v) => (String(v).split(".")[1] ?? "").length)));

export type EvalScorecardProps = {
  /** What was evaluated: "Refund replies". */
  title: string;
  /** This run. */
  run: EvalRun;
  /** The run it is measured against, usually the last version. */
  baseline: EvalRun;
  /** A few numbers measured on both runs, each with the way that is better. */
  metrics?: readonly EvalMetric[];
  /** The failing cases to show, the new ones first. The rest wait behind View all. */
  cases?: readonly EvalCase[];
  /** How many fail in all, new and still failing. Default: counted from cases. */
  failing?: { new: number; still: number };
  /** Passed or regressed. Default: regressed when the pass rate fell below the baseline's. */
  status?: EvalStatus;
  /** Shows View all, for the whole list of failing cases. */
  onViewAll?: () => void;
  /** Shows Compare runs. */
  onCompare?: () => void;
  /** Your own words, to rename or translate. */
  labels?: Partial<EvalScorecardLabels>;
  className?: string;
};

const CHECK = <path d="M2.5 6.5 5 9l4.5-6" />;
const CROSS = <path d="m3 3 6 6m0-6-6 6" />;

type Row = { name: string; was: string; now: string; change: string; judged: "better" | "worse" | "same"; said?: string; rel: number };

/** One row: the name and both values, then the change as a bar to the left (worse) or the right (better), its words beside it. */
function Line({ row, i, width, t }: { row: Row; i: number; width: number; t: EvalScorecardLabels }) {
  const side = row.judged === "worse" ? "worse" : "better";
  const bar = (
    <>
      {row.judged !== "same" && (
        <span className="evs-bar" aria-hidden="true">
          <b className="evs-solid" />
        </span>
      )}
      <span className="evs-words">
        {row.change}
        {row.said && <span className="evs-sr"> ({row.said})</span>}
      </span>
    </>
  );
  return (
    <div className="evs-row" data-judged={row.judged} style={{ "--i": i, "--evs-w": `${width}%` } as CSSProperties}>
      <dt>{row.name}</dt>
      <dd className="evs-from">
        {row.was}
        <span aria-hidden="true"> → </span>
        <span className="evs-sr"> {t.to} </span>
        {row.now}
      </dd>
      <dd className="evs-half evs-worse" aria-hidden={side === "worse" ? undefined : true}>
        {side === "worse" && bar}
      </dd>
      <dd className="evs-half evs-better" aria-hidden={side === "better" ? undefined : true}>
        {side === "better" && bar}
      </dd>
    </div>
  );
}

function Cases({ title, cases, t, dot }: { title: string; cases: readonly EvalCase[]; t: EvalScorecardLabels; dot?: boolean }) {
  return (
    <div className="evs-group">
      <div className="evs-label">
        {dot && <i aria-hidden="true" />}
        {title}
      </div>
      {cases.length > 0 && (
        <ul className="evs-list">
          {cases.map((c, i) => (
            <li key={i} className="evs-case">
              <span className="evs-name">{c.name}</span>
              <dl>
                <div>
                  <dt>{t.expected}</dt>
                  <dd>{c.expected}</dd>
                </div>
                <div>
                  <dt>{t.got}</dt>
                  <dd>{c.got}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EvalScorecard({ title, run, baseline, metrics = [], cases = [], failing, status, onViewAll, onCompare, labels, className }: EvalScorecardProps) {
  const t = labels ? { ...EVAL_SCORECARD_LABELS, ...labels } : EVAL_SCORECARD_LABELS;
  const now = rateOf(run), was = rateOf(baseline);
  const shown = status ?? statusOf(run, baseline);
  const points = Math.abs(now - was).toFixed(1);
  const passJudged = judge(Number(was.toFixed(1)), Number(now.toFixed(1)), "higher");
  const pct = (v: number) => `${v.toFixed(1)}%`;

  const rows: Row[] = [
    { name: t.passRate, was: pct(was), now: pct(now), change: t.points(points, passJudged), judged: passJudged, rel: passJudged === "same" ? 0 : relative(was, now) },
    ...metrics.map((m) => {
      const dp = decimalsOf(m.run, m.baseline);
      const f = m.format ?? ((v: number) => v.toFixed(dp));
      const j = judge(m.baseline, m.run, m.better);
      const words = m.words ?? { up: "higher", down: "lower" };
      const amount = f(Number(Math.abs(m.run - m.baseline).toFixed(dp)));
      return {
        name: m.name,
        was: f(m.baseline),
        now: f(m.run),
        change: j === "same" ? t.same : `${amount} ${m.run > m.baseline ? words.up : words.down}`,
        judged: j,
        said: j === "same" ? undefined : t.judged[j],
        rel: j === "same" ? 0 : relative(m.baseline, m.run),
      };
    }),
  ];

  const widths = lengths(rows.map((r) => r.rel));

  const fresh = cases.filter((c) => c.isNew);
  const still = cases.filter((c) => !c.isNew);
  const count = failing ?? { new: fresh.length, still: still.length };
  const all = count.new + count.still;

  return (
    <section className={["evs", className].filter(Boolean).join(" ")} data-status={shown} aria-label={title}>
      <style href="evs-eval-scorecard" precedence="default">{EVAL_SCORECARD_CSS}</style>
      <div className="evs-head">
        <span className="evs-title">{title}</span>
        <span className="evs-runs">
          {run.name} {t.against} {baseline.name} · {t.cases(run.total)}
        </span>
        <span className="evs-status">
          <svg viewBox="0 0 12 12" aria-hidden="true">
            {shown === "passed" ? CHECK : CROSS}
          </svg>
          {t.status[shown]}
        </span>
      </div>
      <div className="evs-say">{t.summary(run.passed, run.total, points, passJudged, baseline.name)}</div>
      <div className="evs-scale" aria-hidden="true">
        <span className="evs-worse">{t.worse}</span>
        <span className="evs-better">{t.better}</span>
      </div>
      <dl className="evs-rows">
        {rows.map((r, i) => (
          <Line key={i} row={r} i={i} width={widths[i]} t={t} />
        ))}
      </dl>
      {all > 0 && (
        <>
          {(count.new > 0 || fresh.length > 0) && <Cases title={t.newFailing(baseline.name, count.new)} cases={fresh} t={t} dot />}
          {(count.still > 0 || still.length > 0) && <Cases title={t.stillFailing(baseline.name, count.still)} cases={still} t={t} />}
        </>
      )}
      {(onViewAll || onCompare) && (
        <div className="evs-actions">
          {onViewAll && (
            <button type="button" className="evs-btn" onClick={onViewAll}>
              {t.viewAll(all)}
            </button>
          )}
          {onCompare && (
            <button type="button" className="evs-btn" onClick={onCompare}>
              {t.compare}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// Gray for everything; red only for what got worse: its bar on the left, the
// cross on a regressed run and the dot by the new failures. What got better
// is a gray bar on the right; its words say how, and screen readers hear
// "better" or "worse" after each change, so neither side nor colour says it
// alone.
// Text takes the host's size and font. Defaults sit in :where() so any class
// on it (className) can set the variables; evs-dark, or a shadcn-style .dark
// ancestor, switches the preset. Logical properties only, so it reads right
// to left too.
export const EVAL_SCORECARD_CSS = `
:where(.evs,.evs-theme){
  --evs-focus:var(--garage-accent,#2563eb);--evs-over:var(--garage-over,#dc2626);--evs-rest:var(--garage-gray,#8b929c);
  --evs-grid:var(--garage-grid,#eceef1);--evs-axis:var(--garage-axis,#c4c8cf);--evs-off:var(--garage-grid,#eceef1);
  --evs-text:var(--garage-text,#374151);--evs-text-muted:var(--garage-text-muted,#6b7280);--evs-text-strong:var(--garage-text-strong,#111827);
  --evs-over-deep:var(--garage-over-deep,#b32020);--evs-over-warm:var(--garage-over-warm,#f05a28);--evs-over-high:var(--garage-over-high,#fb923c);--evs-over-tip:var(--garage-over-tip,#fdba74);--evs-deep-bands:1;--evs-over-sheen-deep:#991b1b;--evs-over-sheen-high:#fb923c;--evs-over-sheen-tip:#fde3b0;
}
.evs{display:block;min-width:0;container:evs/inline-size;color:var(--evs-text);font-weight:var(--garage-weight,400)}
.evs{${solidCss("evs", "x", "focus", "over")}}
:where(.evs) :where(dl,dd,ul){margin:0;padding:0}
.evs-head{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:var(--garage-control-gap,8px)}
.evs-title{font-weight:var(--garage-weight-strong,600);color:var(--evs-text-strong)}
.evs-status{display:inline-flex;align-items:center;gap:var(--garage-label-gap,4px);margin-inline-start:auto;white-space:nowrap}
.evs-status svg{width:1em;height:1em;fill:none;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round;stroke:var(--evs-rest)}
.evs[data-status=regressed] .evs-status svg{stroke:var(--evs-over)}
.evs-runs{order:1;flex-basis:100%;color:var(--evs-text-muted)}
.evs-say{margin-block-start:var(--garage-control-gap,8px)}
.evs-scale,.evs-row{display:grid;grid-template-columns:1fr 1fr;grid-template-areas:"name from" "worse better"}
.evs-scale{grid-template-areas:"worse better";margin-block-start:var(--garage-box-padding,12px);color:var(--evs-text-muted)}
.evs-rows{padding-block-end:var(--garage-control-gap,8px);border-block-end:var(--garage-stroke-hair,1px) solid var(--evs-grid)}
.evs-row{align-items:center}
.evs-row dt{grid-area:name;min-width:0;padding-block-start:var(--garage-control-gap,8px)}
.evs-from{grid-area:from;padding-block-start:var(--garage-control-gap,8px);color:var(--evs-text-muted);text-align:end;white-space:nowrap}
.evs-worse{grid-area:worse;text-align:end}
.evs-better{grid-area:better}
.evs-scale .evs-worse{padding-inline-end:var(--garage-control-gap,8px)}
.evs-scale .evs-better{padding-inline-start:var(--garage-control-gap,8px)}
.evs-half{display:flex;align-items:center;align-self:stretch;gap:var(--garage-control-gap,8px);padding-block:var(--garage-label-gap,4px)}
.evs-half.evs-worse,.evs-scale .evs-worse{flex-direction:row-reverse;border-inline-end:var(--garage-stroke-hair,1px) solid var(--evs-axis)}
.evs-bar{position:relative;flex:none;width:var(--evs-w);height:var(--garage-bar,16px);overflow:hidden;container-type:size;border-start-end-radius:var(--garage-radius-mark,4px);border-end-end-radius:var(--garage-radius-mark,4px)}
.evs-worse .evs-bar{border-radius:0;border-start-start-radius:var(--garage-radius-mark,4px);border-end-start-radius:var(--garage-radius-mark,4px)}
.evs-solid{position:absolute;inset:0;isolation:isolate;background:var(--evs-rest)}
.evs-solid::after{content:"";position:absolute;inset:0;background:var(--evs-grain-quiet);mix-blend-mode:overlay}
.evs-worse .evs-solid{background:var(--evs-solid-over);transform:scaleX(-1)}
.evs-worse .evs-solid::after{background:var(--evs-grain)}
.evs:dir(rtl) .evs-worse .evs-solid{transform:none}
.evs:dir(rtl) .evs-better .evs-solid{transform:scaleX(-1)}
.evs-words{min-width:0}
.evs-row[data-judged=same] .evs-words{color:var(--evs-text-muted)}
.evs-group{margin-block-start:var(--garage-legend-space,16px)}
.evs-label{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px);color:var(--evs-text-muted)}
.evs-label i{flex:none;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border-radius:50%;background:var(--evs-over)}
.evs-list{list-style:none;margin-block-start:var(--garage-label-gap,4px)}
.evs-case{padding-block:var(--garage-control-gap,8px);border-block-start:var(--garage-stroke-hair,1px) solid var(--evs-grid)}
.evs-name{display:block;font-weight:var(--garage-weight-strong,600);color:var(--evs-text-strong)}
.evs-case dl{display:grid;grid-template-columns:1fr 1fr;column-gap:var(--garage-box-padding,12px);margin-block-start:var(--garage-label-gap,4px)}
.evs-case dt{color:var(--evs-text-muted)}
.evs-actions{display:flex;flex-wrap:wrap;gap:var(--garage-control-gap,8px);margin-block-start:var(--garage-box-padding,12px)}
.evs-btn{height:32px;padding-inline:var(--garage-box-padding,12px);border:0;border-radius:16px;background:var(--evs-off);color:var(--evs-text);font:inherit;cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
@media (hover:hover){.evs-btn:hover{background:color-mix(in srgb,var(--evs-text) 8%,var(--evs-off))}}
.evs-btn:focus-visible{box-shadow:0 0 0 .125em var(--evs-focus)}
.evs-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@container evs (min-width:36em){
.evs-runs{order:0;flex-basis:auto}
.evs-scale,.evs-row{grid-template-columns:minmax(0,10em) 1fr 1fr}
.evs-row dt,.evs-from{padding-inline-end:var(--garage-box-padding,12px)}
.evs-scale{grid-template-areas:". worse better"}
.evs-row{grid-template-areas:"name worse better" "from worse better"}
.evs-from{text-align:start}
.evs-row dt{padding-block-start:var(--garage-label-gap,4px)}
.evs-from{padding-block:0 var(--garage-label-gap,4px)}
.evs-case{display:grid;grid-template-columns:minmax(0,10em) 1fr;column-gap:var(--garage-box-padding,12px)}
.evs-case dl{margin-block-start:0}
}
@container evs (min-width:44em){
.evs-scale,.evs-row{grid-template-columns:minmax(0,10em) 8em 1fr 1fr}
.evs-scale{grid-template-areas:". . worse better"}
.evs-row{grid-template-areas:"name from worse better"}
.evs-from{padding-block-start:var(--garage-label-gap,4px)}
.evs-row dt{padding-block-end:var(--garage-label-gap,4px)}
}
@container evs (max-width:24em){.evs-case dl{grid-template-columns:auto 1fr}.evs-case dl div{display:contents}}
@media (prefers-reduced-motion:no-preference){
.evs-bar{animation:evs-grow var(--garage-duration-grow,.7s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards;animation-delay:calc(var(--i) * 60ms)}
.evs-words{animation:evs-fade var(--garage-duration-fade,.35s) ease var(--garage-delay-late,.6s) backwards}
}
@keyframes evs-grow{from{width:0}}
@keyframes evs-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.evs-bar,.evs-words{animation:none}.evs-btn{transition:none}}
:where(.evs-dark .evs,.evs.evs-dark,.evs-dark .evs-theme,.evs-theme.evs-dark,.dark .evs,.dark .evs-theme){
  --evs-focus:var(--garage-accent-dark,#4f8ff7);--evs-over:var(--garage-over-dark,#ef4444);--evs-rest:var(--garage-gray-dark,#6b7280);
  --evs-grid:var(--garage-grid-dark,#26282c);--evs-axis:var(--garage-axis-dark,#4b5058);--evs-off:var(--garage-grid-dark,#26282c);
  --evs-text:var(--garage-text-dark,#d1d5db);--evs-text-muted:var(--garage-text-muted-dark,#9ca3af);--evs-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --evs-over-deep:var(--garage-over-deep-dark,#a31919);--evs-over-warm:var(--garage-over-warm-dark,#f8572f);--evs-over-high:var(--garage-over-high-dark,#ffab5c);--evs-over-tip:var(--garage-over-tip-dark,#ffcf8a);--evs-deep-bands:1.3;--evs-over-sheen-deep:#7a1414;--evs-over-sheen-high:#ff9a3c;--evs-over-sheen-tip:#ffe3b0;
}
@media (forced-colors:active){
.evs,.evs-theme{--evs-focus:Highlight!important;--evs-over:LinkText!important;--evs-rest:CanvasText!important;--evs-grid:GrayText!important;--evs-axis:CanvasText!important;--evs-off:GrayText!important;--evs-text:CanvasText!important;--evs-text-muted:CanvasText!important;--evs-text-strong:CanvasText!important;--evs-over-deep:LinkText!important;--evs-over-warm:LinkText!important;--evs-over-high:LinkText!important;--evs-over-tip:LinkText!important;--evs-over-sheen-deep:LinkText!important;--evs-over-sheen-high:LinkText!important;--evs-over-sheen-tip:LinkText!important}
.evs{forced-color-adjust:none}
.evs-btn{background:Canvas;border:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
