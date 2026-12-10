"use client";
// Suggestions · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/suggestions

import { useId, type CSSProperties, type ReactNode } from "react";

/** The charts a suggestion can lead to, each drawn as a small line drawing beside its words. */
export type SuggestionChart = "bar" | "stacked-bar" | "column" | "line" | "donut" | "scatter" | "sankey" | "box-plot";
/** One prompt to offer: "Split it by store". chart draws the answer it leads to; icon is your own mark instead. */
export type Suggestion = { label: string; description?: string; chart?: SuggestionChart; icon?: ReactNode };
/** chips: a row under an answer or the field. cards: a grid for an empty chat. list: a column for a side panel. */
export type SuggestionsLayout = "chips" | "cards" | "list";

/** Every word it shows or says. Pass your own to rename or translate. */
export type SuggestionsLabels = {
  /** The list's name, for screen readers. */
  list: string;
  /** Each chart's name: shown at the end of a row in the list, said after the words in chips and cards. */
  charts: Record<SuggestionChart, string>;
};

export const SUGGESTIONS_LABELS: SuggestionsLabels = {
  list: "Suggestions",
  charts: {
    bar: "Bar chart",
    "stacked-bar": "Stacked bar chart",
    column: "Column chart",
    line: "Line chart",
    donut: "Donut chart",
    scatter: "Scatter plot",
    sankey: "Sankey",
    "box-plot": "Box plot",
  },
};

// Each drawing is one line weight on a 16px grid. pathLength 1 lets the CSS
// draw every one in the same time, whatever its length.
const GLYPHS: Record<SuggestionChart, ReactNode> = {
  // bar, stacked bar and column stand on an axis, so they read as a chart and not as text alignment
  bar: <path pathLength={1} d="M2.5 2.5v11M5 4.5h6.5M5 8h4M5 11.5h8.5" />,
  "stacked-bar": (
    <>
      <path pathLength={1} d="M2.5 2.5v11M5 4.5h3.5M5 8h1.5M5 11.5h5" />
      <path pathLength={1} className="sug-dim" d="M11 4.5h2.5M9 8h4.5M12.5 11.5h1" />
    </>
  ),
  column: <path pathLength={1} d="M2.5 13.5h11M4.5 11V7.5M8 11V3.5M11.5 11V9" />,
  line: (
    <>
      <path pathLength={1} d="M2 11.5l3.5-4 3 2.5L14 4" />
      <path pathLength={1} className="sug-dim" d="M2 13.5l4-2 3 .5 5-3" />
    </>
  ),
  // a ring in three slices: one gap would read as a loading spinner
  donut: <path pathLength={1} d="M9.42 2.69A5.5 5.5 0 0 1 11.89 11.89M9.42 13.31A5.5 5.5 0 0 1 2.69 9.42M2.69 6.58A5.5 5.5 0 0 1 6.58 2.69" />,
  // a loose cloud: dots on one line would read as a dotted line
  scatter: <path pathLength={1} className="sug-dots" d="M3.5 11.5h.01M5.5 13.5h.01M6 8h.01M8.5 10.5h.01M9.5 5.5h.01M11.5 8.5h.01M12.5 3.5h.01M13.5 10.5h.01" />,
  // a node on each side, a wide flow up and a thin one down
  sankey: <path pathLength={1} d="M2.5 4v7.5M13.5 2.5v4M13.5 11.5v2M2.5 4C8 4 8 2.5 13.5 2.5M2.5 8C8 8 8 6.5 13.5 6.5M2.5 10.5C8 10.5 8 12.5 13.5 12.5" />,
  "box-plot": <path pathLength={1} d="M2.5 8h2m7 0h2M4.5 5.5h7v5h-7zM8 5.5v5" />,
};

/**
 * A suggestion's drawing on its own, at any size with the same stroke on screen. Put it where the chart will go while
 * the answer is on its way: what was picked stays in view until the chart it promised arrives.
 */
export function SuggestionDrawing({ chart, size = 16, className }: { chart: SuggestionChart; size?: number; className?: string }) {
  return (
    <>
      <style href="sug-suggestions" precedence="default">{SUGGESTIONS_CSS}</style>
      <svg
        className={["sug-glyph sug-theme", className].filter(Boolean).join(" ")}
        viewBox="0 0 16 16"
        aria-hidden="true"
        style={{ width: size, height: size, "--sug-k": 16 / size } as CSSProperties}
      >
        {GLYPHS[chart]}
      </svg>
    </>
  );
}

export type SuggestionsProps = {
  /** The prompts to offer, in order. Three or four read best in chips; four in cards. */
  items: readonly Suggestion[];
  /** Called with the suggestion's words when it is picked: put them in your field, or send them. */
  onSelect: (label: string, item: Suggestion) => void;
  layout?: SuggestionsLayout;
  /** Your own words, to rename or translate. */
  labels?: Partial<Omit<SuggestionsLabels, "charts">> & { charts?: Partial<SuggestionsLabels["charts"]> };
  className?: string;
};

export function Suggestions({ items, onSelect, layout = "chips", labels, className }: SuggestionsProps) {
  const t = labels ? { ...SUGGESTIONS_LABELS, ...labels, charts: { ...SUGGESTIONS_LABELS.charts, ...labels.charts } } : SUGGESTIONS_LABELS;
  const id = useId();
  const kind = layout === "cards" ? "card" : layout === "list" ? "row" : "chip";
  return (
    <ul className={["sug", className].filter(Boolean).join(" ")} data-layout={layout} aria-label={t.list}>
      <style href="sug-suggestions" precedence="default">{SUGGESTIONS_CSS}</style>
      {items.map((s, i) => {
        const mark = s.chart ? (
          <svg className="sug-glyph" viewBox="0 0 16 16" aria-hidden="true">
            {GLYPHS[s.chart]}
          </svg>
        ) : s.icon ? (
          <span className="sug-icon" aria-hidden="true">
            {s.icon}
          </span>
        ) : null;
        return (
          // keyed by its words alone: a new suggestion rises in, one that stays keeps its place (with its index in the
          // key, removing an earlier one re-keyed every later one and they all rose again)
          <li key={s.label} style={{ "--sug-i": i } as CSSProperties}>
            {/* named in one string: read from its spans, the name came out with a stray space before the comma and the
                words run into the description; the description is said after, as a description */}
            <button
              type="button"
              className={`sug-item sug-${kind}`}
              aria-label={s.chart ? `${s.label}, ${t.charts[s.chart]}` : s.label}
              aria-describedby={kind !== "chip" && s.description ? `${id}${i}` : undefined}
              onClick={() => onSelect(s.label, s)}
            >
              {kind !== "card" && mark}
              <span className="sug-text">
                <span className="sug-label">{s.label}</span>
                {kind === "card" && s.description && (
                  <span className="sug-note" id={`${id}${i}`}>
                    {s.description}
                  </span>
                )}
                {/* in the list the chart's name goes under the words, after any description: at the end of the row it took
                    the width the words needed, and a side panel is narrow. It is in the button's name already, so not said twice */}
                {kind === "row" && (s.description || s.chart) && (
                  <span className="sug-meta">
                    {s.description && (
                      <span className="sug-note" id={`${id}${i}`}>
                        {s.description}
                      </span>
                    )}
                    {s.chart && (
                      <span className="sug-kind" aria-hidden="true">
                        {t.charts[s.chart]}
                      </span>
                    )}
                  </span>
                )}
              </span>
              {kind === "card" && mark}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// The words take the host's size and font; only a description is 12px. Each
// item is a native button. Under the pointer the words go one step darker and
// the drawing takes the accent: it is the answer you would get. Defaults sit
// in :where() so any class on it (className) can set the variables; sug-dark,
// or a shadcn-style .dark ancestor, switches the preset. Logical properties
// only, so it reads right to left too.
export const SUGGESTIONS_CSS = `
:where(.sug,.sug-theme){
  --sug-surface:var(--garage-surface,#ffffff);--sug-text:var(--garage-text,#374151);--sug-text-muted:var(--garage-text-muted,#6b7280);--sug-text-strong:var(--garage-text-strong,#111827);
  --sug-border:var(--garage-axis,#c4c8cf);--sug-focus:var(--garage-accent,#2563eb);
}
.sug{display:flex;flex-wrap:wrap;gap:var(--garage-control-gap,8px);min-width:0;margin:0;padding:0;list-style:none;color:var(--sug-text);font-weight:var(--garage-weight,400)}
.sug[data-layout=cards]{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15em),1fr))}
.sug[data-layout=list]{display:grid;gap:0}
.sug>li{display:flex;min-width:0;max-width:100%}
.sug-row:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--sug-focus);border-radius:var(--garage-radius,8px)}
.sug-chip:focus-visible,.sug-card:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--sug-focus)}
.sug-item{display:flex;align-items:center;gap:var(--garage-control-gap,8px);box-sizing:border-box;min-width:0;max-width:100%;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;transition:color var(--garage-duration-state,.15s) ease,transform var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.sug-chip{min-height:32px;padding:var(--garage-tip-gap,4px) var(--garage-box-padding,12px) var(--garage-tip-gap,4px) var(--garage-control-gap,8px);border:var(--garage-stroke-hair,1px) solid var(--sug-border);border-radius:16px;background:var(--sug-surface)}
.sug-card{justify-content:space-between;width:100%;padding:var(--garage-box-padding,12px);border:var(--garage-stroke-hair,1px) solid var(--sug-border);border-radius:12px;background:var(--sug-surface)}
.sug-row{width:100%;min-height:32px;padding:var(--garage-tip-gap,4px) var(--garage-control-gap,8px);border-radius:var(--garage-radius,8px)}
.sug-text{display:grid;gap:var(--garage-tip-gap,4px);flex:1;min-width:0}
.sug-card .sug-label{color:var(--sug-text-strong);font-weight:var(--garage-weight-strong,600)}
.sug-note,.sug-kind{color:var(--sug-text-muted);font-size:12px;line-height:16px}
.sug-meta{display:flex;flex-wrap:wrap;column-gap:var(--garage-tip-gap,4px)}
.sug-note+.sug-kind::before{content:"· "}
.sug-row{align-items:flex-start}
.sug-row .sug-glyph,.sug-row .sug-icon{height:1lh}
.sug-glyph,.sug-icon{flex:none;width:16px;height:16px;color:var(--sug-text-muted);transition:color var(--garage-duration-state,.15s) ease}
.sug-icon{display:grid;place-items:center}
.sug-card .sug-icon{width:40px;height:40px}
.sug-card .sug-icon>svg{width:100%;height:100%}
.sug-card .sug-icon *{vector-effect:non-scaling-stroke}
.sug-glyph{fill:none;stroke:currentColor;stroke-width:calc(var(--garage-stroke-line,1.5px) * var(--sug-k,1));stroke-linecap:round;stroke-linejoin:round}
.sug-glyph .sug-dim{opacity:var(--garage-dim,.35)}
.sug-glyph .sug-dots{stroke-width:calc(var(--garage-stroke-strong,2px) * var(--sug-k,1))}
.sug-card .sug-glyph{width:40px;height:40px;--sug-k:calc(16 / 40)}
.sug-item:focus-visible .sug-glyph{color:var(--sug-focus)}
.sug-item:active{color:var(--sug-text-strong)}
.sug-item:active .sug-glyph{color:var(--sug-focus)}
@media (hover:hover){
.sug-item:hover{color:var(--sug-text-strong)}
.sug-item:hover .sug-glyph{color:var(--sug-focus)}
.sug-chip:hover,.sug-card:hover{transform:translateY(-2px)}
}
@media (prefers-reduced-motion:no-preference){
.sug>li{animation:sug-rise var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both;animation-delay:calc(var(--sug-i) * 60ms)}
.sug-glyph *{stroke-dasharray:1;animation:sug-draw var(--garage-duration-grow,.7s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both;animation-delay:calc((var(--sug-i) + 1) * 60ms)}
.sug[data-layout=chips]>li{animation-delay:calc(var(--garage-delay-late,.6s) + var(--sug-i) * 60ms)}
.sug[data-layout=chips] .sug-glyph *{animation-delay:calc(var(--garage-delay-late,.6s) + (var(--sug-i) + 1) * 60ms)}
}
@media (prefers-reduced-motion:reduce){
.sug>li{animation:sug-fade var(--garage-duration-fade,.35s) ease both;animation-delay:calc(var(--sug-i) * 60ms)}
.sug-item{transition:color var(--garage-duration-state,.15s) ease}
.sug-chip:hover,.sug-card:hover{transform:none}
}
@keyframes sug-rise{from{opacity:0;transform:translateY(8px)}}
@keyframes sug-fade{from{opacity:0}}
@keyframes sug-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
:where(.sug-dark .sug,.sug.sug-dark,.sug-dark .sug-theme,.sug-theme.sug-dark,.dark .sug,.dark .sug-theme){
  --sug-surface:var(--garage-surface-dark,#1a1b1e);--sug-text:var(--garage-text-dark,#d1d5db);--sug-text-muted:var(--garage-text-muted-dark,#9ca3af);--sug-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --sug-border:var(--garage-axis-dark,#4b5058);--sug-focus:var(--garage-accent-dark,#4f8ff7);
}
@media (forced-colors:active){
.sug,.sug-theme{--sug-surface:Canvas!important;--sug-text:CanvasText!important;--sug-text-muted:CanvasText!important;--sug-text-strong:CanvasText!important;--sug-border:CanvasText!important;--sug-focus:Highlight!important}
.sug{forced-color-adjust:none;--garage-dim:1!important}
}
`;
