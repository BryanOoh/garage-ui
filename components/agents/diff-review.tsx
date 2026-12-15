"use client";
// Diff review · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/diff-review

import { useEffect, useId, useRef, useState } from "react";

export type DiffStatus = "waiting" | "kept" | "changes" | "discarded";
/** What the reader answered: keep the change, send it back with a note, or throw it away. */
export type DiffAnswer = "keep" | "changes" | "discard";

/** One changed file. */
export type DiffFile = {
  path: string;
  added: number;
  removed: number;
  /** The changed lines as in a unified diff: each starts with " ", "+" or "-"; an "@@" line shows as a gap. */
  lines?: readonly string[];
  /** Why a person should look at it: "Deletes a test". Flagged files open at the top, the rest fold into one line. Set it from your own rules, never from the agent that made the change. */
  flag?: string;
};

/** Every word it shows or says. Pass your own to rename or translate. */
export type DiffReviewLabels = {
  /** The change in one line, for screen readers. */
  name: (agent: string, action: string) => string;
  /** How long ago it was done, short: "38s", "4m", "2h". */
  time: (ms: number) => string;
  /** Beside the agent. */
  done: (time: string) => string;
  files: (count: number) => string;
  /** Between a flag and its file: "Deletes a test in tests/old.spec.ts". */
  in: string;
  /** The folded line for the files no rule flagged. */
  rest: (count: number) => string;
  keep: string;
  changes: string;
  discard: string;
  /** The question and the button that ends it, when Discard cannot be undone. */
  confirm: (count: number) => string;
  discardAll: (count: number) => string;
  /** The note's name, its placeholder, and its send button, after Ask for changes. */
  note: string;
  notePlaceholder: string;
  send: string;
  cancel: string;
  /** The choices' name, for screen readers. */
  choices: string;
  /** The line once it is answered; by is who answered, when it was not the reader. */
  status: Record<Exclude<DiffStatus, "waiting">, (by?: string) => string>;
};

/** How long, short: 38s, 4m, 2h. */
export const ago = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};
const num = (n: number) => n.toLocaleString("en-US");

export const DIFF_REVIEW_LABELS: DiffReviewLabels = {
  name: (agent, action) => `${agent} changed code: ${action}.`,
  time: ago,
  done: (time) => `Done ${time} ago`,
  files: (count) => `${num(count)} ${count === 1 ? "file" : "files"}`,
  in: "in",
  rest: (count) => `${num(count)} more ${count === 1 ? "file" : "files"}, no rule matched`,
  keep: "Keep",
  changes: "Ask for changes",
  discard: "Discard",
  confirm: (count) => `Discard ${count === 1 ? "the file" : `all ${num(count)} files`}? This can't be undone.`,
  discardAll: (count) => `Discard ${count === 1 ? "it" : `${num(count)} files`}`,
  note: "What to change",
  notePlaceholder: "Tell the agent what to change",
  send: "Send",
  cancel: "Cancel",
  choices: "Your answer",
  status: {
    kept: (by) => (by ? `Kept by ${by}` : "Kept"),
    changes: (by) => (by ? `Sent back by ${by}` : "Sent back"),
    discarded: (by) => (by ? `Discarded by ${by}` : "Discarded"),
  },
};

const WHOLE = 12;

/**
 * How the files are shown: the flagged ones open at the top, the rest folded.
 * With no flag and at most WHOLE changed lines in all, everything is open.
 */
export function split(files: readonly DiffFile[]) {
  const look = files.filter((f) => f.flag);
  const rest = files.filter((f) => !f.flag);
  const whole = !look.length && files.reduce((n, f) => n + f.added + f.removed, 0) <= WHOLE;
  return whole ? { look: [...files], rest: [], whole } : { look, rest, whole };
}

const MARK: Record<Exclude<DiffStatus, "waiting">, string> = {
  kept: "M3.5 8.5l3 3 6-7",
  changes: "M6.5 4L3.5 7l3 3M4 7h5.5a3 3 0 010 6H8",
  discarded: "M4.5 4.5l7 7M11.5 4.5l-7 7",
};

export type DiffReviewProps = {
  /** Who made the change. */
  agent: string;
  /** Which run or session of it. */
  session?: string;
  /** What it did, in one line that starts with a verb: "Add a coupon field to checkout". */
  action: string;
  files: readonly DiffFile[];
  /** What the checks said, one line: "Tests pass, 1 test removed". */
  checks?: string;
  /** false: Discard cannot be undone, so it asks once more before it discards. */
  reversible?: boolean;
  /** One sentence on what Discard does, over the buttons. */
  undo?: string;
  /** When the change was done (ms since 1970). */
  since?: number;
  /** The clock for that time, in ms. Without it the time ticks every second. */
  now?: number;
  /** Where it stands. Leave it out and the component keeps it, starting from defaultStatus. */
  status?: DiffStatus;
  defaultStatus?: DiffStatus;
  /** Who answered, when it was someone else. */
  by?: string;
  /** note is the reader's words, with Ask for changes. */
  onAnswer?: (answer: DiffAnswer, note?: string) => void;
  labels?: Partial<DiffReviewLabels>;
  className?: string;
};

const after: Record<DiffAnswer, Exclude<DiffStatus, "waiting">> = { keep: "kept", changes: "changes", discard: "discarded" };

export function DiffReview({ agent, session, action, files, checks, reversible, undo, since, now, status, defaultStatus = "waiting", by, onAnswer, labels, className }: DiffReviewProps) {
  const t = labels ? { ...DIFF_REVIEW_LABELS, ...labels } : DIFF_REVIEW_LABELS;
  const root = useRef<HTMLDivElement>(null);
  const noteBox = useRef<HTMLTextAreaElement>(null);
  const restId = `dfr-${useId().replace(/[^\w-]/g, "")}`;
  const [own, setOwn] = useState<DiffStatus>(defaultStatus);
  const shown = status ?? own;
  const waiting = shown === "waiting";
  const [askedHere] = useState(waiting);
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const discardBtn = useRef<HTMLButtonElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);

  const timed = waiting && since != null && now === undefined;
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    if (!timed) return;
    const tick = () => setClock(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [timed]);
  const at = now ?? clock;
  const time = since != null && at != null ? t.time(at - since) : null;

  useEffect(() => {
    if (writing) noteBox.current?.focus();
  }, [writing]);
  const wasSure = useRef(false);
  useEffect(() => {
    if (sure) cancelBtn.current?.focus();
    else if (wasSure.current) discardBtn.current?.focus();
    wasSure.current = sure;
  }, [sure]);

  const words = waiting ? "" : `${t.status[shown](by)} · ${action}`;
  const [said, setSaid] = useState("");
  const quiet = useRef(true);
  useEffect(() => {
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    const id = setTimeout(() => setSaid(words));
    return () => clearTimeout(id);
  }, [words]);

  const answer = (a: DiffAnswer, words?: string) => {
    if (root.current?.contains(document.activeElement)) root.current.focus();
    setWriting(false);
    setSure(false);
    setOwn(after[a]);
    onAnswer?.(a, words);
  };

  const cls = ["dfr", className].filter(Boolean).join(" ");
  const style = <style href="dfr-diff-review" precedence="default">{DIFF_REVIEW_CSS}</style>;
  const sr = (
    <span className="dfr-sr" aria-live="polite">
      {said}
    </span>
  );

  if (!waiting)
    return (
      <div ref={root} className={cls} data-status={shown} tabIndex={-1}>
        {style}
        <div className="dfr-done">
          <svg className={`dfr-mark${askedHere ? " dfr-pop" : ""}`} viewBox="0 0 16 16" aria-hidden="true">
            <path d={MARK[shown]} />
          </svg>
          <span className="dfr-done-what">
            <span className="dfr-state">{t.status[shown](by)}</span> · {action}
          </span>
          <span className="dfr-done-who">{agent}</span>
        </div>
        {sr}
      </div>
    );

  const file = (f: DiffFile) => (
    <div key={f.path} className="dfr-file">
      <div className="dfr-file-head">
        {f.flag && <span className="dfr-why">{f.flag} </span>}
        {f.flag && `${t.in} `}
        <code className="dfr-path">{f.path}</code>
      </div>
      {f.lines && f.lines.length > 0 && (
        <div className="dfr-hunk">
          {f.lines.map((l, i) => {
            if (l.startsWith("@@"))
              return (
                <div key={i} className="dfr-gap" aria-hidden="true">
                  ⋯
                </div>
              );
            const s = l[0];
            const body = <code>{l.slice(1) || " "}</code>;
            return s === "+" ? (
              <ins key={i} className="dfr-ln" data-sign="+">
                <span aria-hidden="true">+</span>
                {body}
              </ins>
            ) : s === "-" ? (
              <del key={i} className="dfr-ln" data-sign="-">
                <span aria-hidden="true">{"−"}</span>
                {body}
              </del>
            ) : (
              <div key={i} className="dfr-ln">
                <span />
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const { look, rest } = split(files);
  const confirmId = `${restId}-sure`;

  return (
    <div ref={root} className={cls} data-status="waiting" role="group" aria-label={t.name(agent, action)} tabIndex={-1}>
      {style}
      <div className="dfr-who">
        <span className="dfr-from">
          <span className="dfr-agent">{agent}</span>
          {session && ` · ${session}`}
        </span>
        {time && (
          <span className="dfr-time" suppressHydrationWarning>
            {t.done(time)}
          </span>
        )}
      </div>
      <div className="dfr-ask">{action}</div>
      <div className="dfr-meta">
        {t.files(files.length)}
        {checks && ` · ${checks}`}
      </div>
      {look.length > 0 && <div className="dfr-look">{look.map(file)}</div>}
      {rest.length > 0 && (
        <div className="dfr-rest">
          <button type="button" className="dfr-fold" aria-expanded={open} aria-controls={restId} onClick={() => setOpen((o) => !o)}>
            <svg className="dfr-chev" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 4l4 4-4 4" />
            </svg>
            <span>{t.rest(rest.length)}</span>
          </button>
          <div id={restId} hidden={!open}>
            {open && rest.map(file)}
          </div>
        </div>
      )}
      {undo && <div className="dfr-undo">{undo}</div>}
      {writing ? (
        <form
          className="dfr-note"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim()) answer("changes", note.trim());
          }}
        >
          <label className="dfr-sr" htmlFor={`${restId}-note`}>
            {t.note}
          </label>
          <textarea ref={noteBox} id={`${restId}-note`} rows={2} value={note} placeholder={t.notePlaceholder} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => {
            if (e.key === "Escape") setWriting(false);
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }} />
          <span className="dfr-pair">
            <button type="submit" className="dfr-btn dfr-go" disabled={!note.trim()}>
              {t.send}
            </button>
            <button type="button" className="dfr-btn" onClick={() => setWriting(false)}>
              {t.cancel}
            </button>
          </span>
        </form>
      ) : sure ? (
        <div
          className="dfr-sure"
          role="group"
          aria-labelledby={confirmId}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSure(false);
          }}
        >
          <span id={confirmId}>{t.confirm(files.length)}</span>
          <span className="dfr-pair">
            <button ref={cancelBtn} type="button" className="dfr-btn" onClick={() => setSure(false)}>
              {t.cancel}
            </button>
            <button type="button" className="dfr-btn dfr-go" onClick={() => answer("discard")}>
              {t.discardAll(files.length)}
            </button>
          </span>
        </div>
      ) : (
        <div className="dfr-acts" role="group" aria-label={t.choices}>
          <span className="dfr-pair">
            <button type="button" className="dfr-btn dfr-go" onClick={() => answer("keep")}>
              {t.keep}
            </button>
            <button type="button" className="dfr-btn" onClick={() => setWriting(true)}>
              {t.changes}
            </button>
          </span>
          <button ref={discardBtn} type="button" className="dfr-btn dfr-quiet" onClick={() => (reversible === false ? setSure(true) : answer("discard"))}>
            {t.discard}
          </button>
        </div>
      )}
      {sr}
    </div>
  );
}

// The card shows what a rule flagged and folds the rest: the agent that made
// the change never picks what the reader looks at. The only bands are the
// changed lines, and the question before a discard that cannot be undone.
// Added lines carry the accent, removed ones the gray: red means failed or
// past a limit, and a removed line is neither. The sign stays at the start of
// every line, so the colour is never the only cue. Lines wrap, never scroll.
export const DIFF_REVIEW_CSS = `
:where(.dfr,.dfr-theme){
  --dfr-highlight:var(--garage-accent,#2563eb);--dfr-dot:var(--garage-gray,#8b929c);
  --dfr-axis:var(--garage-axis,#c4c8cf);--dfr-grid:var(--garage-grid,#eceef1);--dfr-surface:var(--garage-surface,#ffffff);
  --dfr-text:var(--garage-text,#374151);--dfr-text-muted:var(--garage-text-muted,#6b7280);--dfr-text-strong:var(--garage-text-strong,#111827);
}
.dfr{display:block;min-width:0;container:dfr/inline-size;color:var(--dfr-text);font-weight:var(--garage-weight,400);line-height:var(--garage-leading-host,1.5);outline:none}
.dfr-fold:focus-visible{box-shadow:0 0 0 .125em var(--dfr-highlight);border-radius:var(--garage-radius,8px)}
.dfr:focus-visible{box-shadow:0 0 0 .125em var(--dfr-highlight);border-radius:var(--garage-radius,8px)}
.dfr[data-status=waiting]{padding:var(--garage-panel-padding,16px);border:var(--garage-stroke-hair,1px) solid var(--dfr-axis);border-radius:var(--garage-radius-tip,12px);background:var(--dfr-surface)}
.dfr[data-status=waiting]:focus-visible{border-radius:var(--garage-radius-tip,12px)}
.dfr-who{display:flex;justify-content:space-between;gap:var(--garage-value-gap,12px)}
.dfr-from{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dfr-agent,.dfr-ask,.dfr-state{color:var(--dfr-text-strong);font-weight:var(--garage-weight-strong,600)}
.dfr-time{flex:none;color:var(--dfr-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.dfr-ask{margin-block-start:var(--garage-label-gap,4px)}
.dfr-meta{color:var(--dfr-text-muted)}
.dfr-file{margin-block-start:var(--garage-value-gap,12px)}
.dfr-file-head{min-width:0;overflow:hidden;color:var(--dfr-text-muted);text-overflow:ellipsis;white-space:nowrap}
.dfr-why{color:var(--dfr-text-strong);font-weight:var(--garage-weight-strong,600)}
.dfr-hunk{margin:var(--garage-label-gap,4px) calc(var(--garage-panel-padding,16px) * -1) 0}
.dfr-ln{display:grid;grid-template-columns:1lh minmax(0,1fr);gap:var(--garage-label-gap,4px);padding-inline:var(--garage-list-gap,8px) var(--garage-panel-padding,16px);color:var(--dfr-text);text-decoration:none}
.dfr-ln>span{color:var(--dfr-text-muted);text-align:center}
.dfr-ln code{white-space:pre-wrap;overflow-wrap:anywhere}
.dfr-ln[data-sign]{color:var(--dfr-text-strong)}
.dfr-ln[data-sign="+"]{background:color-mix(in srgb,var(--dfr-highlight) 14%,transparent)}
.dfr-ln[data-sign="+"]>span{color:var(--dfr-highlight)}
.dfr-ln[data-sign="-"]{background:color-mix(in srgb,var(--dfr-dot) 18%,transparent)}
.dfr-gap{padding-inline:calc(var(--garage-list-gap,8px) + 1lh + var(--garage-label-gap,4px));color:var(--dfr-text-muted)}
.dfr-rest{margin-block-start:var(--garage-list-gap,8px)}
.dfr-fold{display:flex;align-items:flex-start;gap:var(--garage-label-gap,4px);width:100%;min-height:var(--garage-control,32px);padding:var(--garage-label-gap,4px) 0;border:0;background:none;color:var(--dfr-text-muted);font:inherit;text-align:start;cursor:pointer;outline:none;transition:color var(--garage-duration-state,.15s) ease}
.dfr-chev{flex:none;width:var(--garage-icon,16px);height:1lh;fill:none;stroke:currentColor;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round;transition:transform var(--garage-duration-state,.15s) ease}
.dfr-fold[aria-expanded=true] .dfr-chev{transform:rotate(90deg)}
.dfr-fold>span{min-width:0}
.dfr-undo{margin-block-start:var(--garage-value-gap,12px)}
.dfr-acts,.dfr-note{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--garage-control-gap,8px);margin-block-start:var(--garage-value-gap,12px)}
.dfr-sure{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:var(--garage-control-gap,8px);margin:var(--garage-value-gap,12px) calc(var(--garage-panel-padding,16px) * -1) calc(var(--garage-panel-padding,16px) * -1);padding:var(--garage-box-padding,12px) var(--garage-panel-padding,16px);border-radius:0 0 calc(var(--garage-radius-tip,12px) - var(--garage-stroke-hair,1px)) calc(var(--garage-radius-tip,12px) - var(--garage-stroke-hair,1px));background:var(--dfr-grid);color:var(--dfr-text-strong)}
.dfr-sure .dfr-btn:not(.dfr-go){background:var(--dfr-surface)}
.dfr-pair{display:flex;flex-wrap:wrap;align-items:center;gap:var(--garage-control-gap,8px);min-width:0}
.dfr-note textarea{flex:1 0 100%;box-sizing:border-box;padding:var(--garage-list-gap,8px) var(--garage-value-gap,12px);border:var(--garage-stroke-hair,1px) solid var(--dfr-axis);border-radius:var(--garage-radius,8px);background:var(--dfr-surface);color:var(--dfr-text-strong);font:inherit;resize:vertical;outline:none}
.dfr-note textarea::placeholder{color:var(--dfr-text-muted)}
.dfr-note textarea:focus-visible{box-shadow:0 0 0 .125em var(--dfr-highlight)}
.dfr-btn{flex:none;max-width:100%;height:var(--garage-control,32px);padding:0 var(--garage-value-gap,12px);overflow:hidden;border:0;border-radius:var(--garage-radius-pill,999px);background:var(--dfr-grid);color:var(--dfr-text);font:inherit;line-height:var(--garage-control,32px);text-overflow:ellipsis;white-space:nowrap;cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.dfr-go{background:var(--dfr-text-strong);color:var(--dfr-surface);font-weight:var(--garage-weight-strong,600)}
.dfr-quiet{background:none;color:var(--dfr-text-muted)}
.dfr-btn:disabled{cursor:default;opacity:var(--garage-dim,.35)}
.dfr-btn:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-grid)))}
.dfr-go:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-text-strong))}
.dfr-quiet:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-grid))}
.dfr-sure .dfr-btn:not(.dfr-go):active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-surface)))}
.dfr-btn:focus-visible{box-shadow:0 0 0 .125em var(--dfr-highlight)}
.dfr-go:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--dfr-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--dfr-highlight)}
.dfr-done{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--garage-swatch-gap,8px)}
.dfr-mark{flex:none;width:var(--garage-icon,16px);height:var(--garage-icon,16px);fill:none;stroke:var(--dfr-dot);stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.dfr-pop{animation:dfr-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.dfr-done-what{min-width:0;overflow-wrap:anywhere}
.dfr-done-who{color:var(--dfr-text-muted)}
@media (hover:hover){
.dfr-btn:hover:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-grid))}
.dfr-go:hover:enabled{background:var(--dfr-text-strong)}
.dfr-btn:hover:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-grid)))}
.dfr-go:hover:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-text-strong))}
.dfr-quiet:hover:enabled{background:var(--dfr-grid);color:var(--dfr-text)}
.dfr-quiet:hover:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-grid))}
.dfr-sure .dfr-btn:not(.dfr-go):hover:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-surface))}
.dfr-sure .dfr-btn:not(.dfr-go):hover:active:enabled{background:color-mix(in srgb,var(--dfr-text) 8%,color-mix(in srgb,var(--dfr-text) 8%,var(--dfr-surface)))}
.dfr-fold:hover{color:var(--dfr-text-strong)}
}
.dfr-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@keyframes dfr-pop{from{transform:scale(.4);opacity:0}}
@media (prefers-reduced-motion:reduce){.dfr-pop{animation:none}.dfr-chev{transition:none}}
:where(.dfr-dark .dfr,.dfr.dfr-dark,.dfr-dark .dfr-theme,.dfr-theme.dfr-dark,.dark .dfr,.dark .dfr-theme){
  --dfr-highlight:var(--garage-accent-dark,#4f8ff7);--dfr-dot:var(--garage-gray-dark,#6b7280);
  --dfr-axis:var(--garage-axis-dark,#4b5058);--dfr-grid:var(--garage-grid-dark,#26282c);--dfr-surface:var(--garage-surface-dark,#1a1b1e);
  --dfr-text:var(--garage-text-dark,#d1d5db);--dfr-text-muted:var(--garage-text-muted-dark,#9ca3af);--dfr-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
@media (forced-colors:active){
.dfr,.dfr-theme{--dfr-highlight:Highlight!important;--dfr-dot:CanvasText!important;--dfr-axis:CanvasText!important;--dfr-grid:GrayText!important;--dfr-surface:Canvas!important;--dfr-text:CanvasText!important;--dfr-text-muted:CanvasText!important;--dfr-text-strong:CanvasText!important}
.dfr{forced-color-adjust:none;--garage-dim:1!important}
.dfr-sure,.dfr-btn,.dfr-btn:hover,.dfr-sure .dfr-btn:not(.dfr-go){background:Canvas;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.dfr-ln[data-sign]{background:Canvas}
.dfr-go,.dfr-go:hover{background:Highlight;color:Canvas}
}
`;
