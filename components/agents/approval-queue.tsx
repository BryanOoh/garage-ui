"use client";
// Approval queue · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/approval-queue

import { useEffect, useRef, useState, type ReactNode } from "react";

/** One request waiting for an answer: enough of it to name it in a line. */
export type QueueRequest = {
  /** Stays the same for the life of the request. */
  id: string;
  /** Who is asking. */
  agent: string;
  /** Which run or session of it. */
  session?: string;
  /** What it wants to do, starting with a verb: "Delete 14 files". */
  action: string;
  /** The one fact to judge it by: the command, the amount. */
  fact: string;
  /** Set the fact as code. */
  code?: boolean;
  /** false: it cannot be undone, and its line says so wherever it sits in the queue. */
  reversible?: boolean;
  /** When it started waiting, in ms since 1970. The oldest comes first. */
  since: number;
  /** Requests of the same kind are answered together: the same command from several sessions. */
  kind?: string;
};

/** Every word it shows or says. Pass your own to rename or translate. */
export type ApprovalQueueLabels = {
  /** The queue's name, for screen readers. */
  name: string;
  /** Over a stack, and said when the count changes. */
  waiting: (count: number) => string;
  /** Over the strip: how many wait behind the one in front. */
  more: (count: number) => string;
  /** Under the request in front, when others of its kind wait with it; from is their sessions. */
  same: (from: string[]) => string;
  /** In a line that stands for several requests of one kind. */
  asks: (count: number) => string;
  /** The tag on what cannot be undone. */
  noUndo: string;
  /** How long a request has waited, short. */
  time: (ms: number) => string;
  /** A line's name, for screen readers: it brings that request to the front. */
  show: (agent: string, action: string) => string;
  /** When nothing waits. */
  empty: string;
};

/** How long, short: 38s, 4m, 2h. */
export const ago = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};

export const APPROVAL_QUEUE_LABELS: ApprovalQueueLabels = {
  name: "Requests waiting for you",
  waiting: (count) => `${count} waiting`,
  more: (count) => `${count} more waiting`,
  same: (from) => `Same ask from ${from.length} more ${from.length === 1 ? "session" : "sessions"}: ${from.join(", ")}`,
  asks: (count) => `${count} asks`,
  noUndo: "Can't be undone",
  time: ago,
  show: (agent, action) => `Show ${agent}: ${action}`,
  empty: "Nothing is waiting.",
};

/**
 * The queue in the order it is shown: oldest first, each kind once, as a list
 * of groups. The group with front in it comes first.
 */
export function groups(requests: readonly QueueRequest[], front?: string): QueueRequest[][] {
  const byAge = [...requests].sort((a, b) => a.since - b.since);
  const out: QueueRequest[][] = [];
  const of = new Map<string, QueueRequest[]>();
  for (const r of byAge) {
    const g = r.kind ? of.get(r.kind) : undefined;
    if (g) g.push(r);
    else {
      const fresh = [r];
      if (r.kind) of.set(r.kind, fresh);
      out.push(fresh);
    }
  }
  const at = out.findIndex((g) => g.some((r) => r.id === front));
  if (at >= 0) {
    const [g] = out.splice(at, 1);
    out.unshift([...g.filter((r) => r.id === front), ...g.filter((r) => r.id !== front)]);
  }
  return out;
}

export type ApprovalQueueProps = {
  /** Everything waiting. Take a request out when it is answered and the next comes to the front. */
  requests: readonly QueueRequest[];
  /** strip: the one in front, then a line for each of the rest. stack: the rest as cards behind it, their edges showing. */
  layout?: "strip" | "stack";
  /** Draws the request in front, usually a Permission request; same is the others of its kind, which one answer settles. */
  children: (front: QueueRequest, same: QueueRequest[]) => ReactNode;
  /** The clock for the lines' times, in ms. Without it they tick every second. */
  now?: number;
  labels?: Partial<ApprovalQueueLabels>;
  className?: string;
};

const EDGES = 3;

export function ApprovalQueue({ requests, layout = "strip", children, now, labels, className }: ApprovalQueueProps) {
  const t = labels ? { ...APPROVAL_QUEUE_LABELS, ...labels } : APPROVAL_QUEUE_LABELS;
  const [picked, setPicked] = useState<string>();
  const list = groups(requests, picked);
  const [lead, ...same] = list[0] ?? [];
  const rest = list.slice(1);
  const behind = rest.reduce((n, g) => n + g.length, 0);

  const [clock, setClock] = useState<number | null>(null);
  const timed = now === undefined && requests.length > 0;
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

  // When the one in front is answered and taken out, the focus goes to the next, not to the page.
  const frontBox = useRef<HTMLDivElement>(null);
  const shown = useRef(lead?.id);
  useEffect(() => {
    const was = shown.current;
    shown.current = lead?.id;
    if (was && lead && was !== lead.id && !requests.some((r) => r.id === was)) frontBox.current?.focus();
  }, [lead, requests]);

  const line = (g: QueueRequest[], i: number) => {
    const r = g[0];
    const tag = g.some((x) => x.reversible === false);
    return (
      <li key={r.id} className="apq-item" style={layout === "stack" ? { ["--apq-i" as string]: i } : undefined}>
        <button type="button" className="apq-line" aria-label={t.show(r.agent, r.action)} onClick={() => setPicked(r.id)}>
          <span className="apq-what">
            <span className="apq-agent">{r.agent}</span> {r.action}
            {g.length > 1 ? <span className="apq-muted"> · {t.asks(g.length)}</span> : layout === "strip" && <span className="apq-fact"> · {r.code ? <code>{r.fact}</code> : r.fact}</span>}
          </span>
          {tag && <span className="apq-tag">{t.noUndo}</span>}
          {layout === "strip" && at != null && <span className="apq-time">{t.time(at - r.since)}</span>}
        </button>
      </li>
    );
  };

  return (
    <section className={`apq${className ? ` ${className}` : ""}`} data-layout={layout} aria-label={t.name}>
      <style href="apq-approval-queue" precedence="default">{APPROVAL_QUEUE_CSS}</style>
      <p className="apq-sr" aria-live="polite">
        {requests.length ? t.waiting(requests.length) : t.empty}
      </p>
      {!lead ? (
        <p className="apq-empty">{t.empty}</p>
      ) : (
        <>
          {layout === "stack" && requests.length > 1 && <p className="apq-head">{t.waiting(requests.length)}</p>}
          <div className="apq-deck">
            <div key={lead.id} ref={frontBox} className="apq-front" tabIndex={-1}>
              {children(lead, same)}
              {same.length > 0 && <p className="apq-same">{t.same(same.map((r) => r.session ?? r.agent))}</p>}
            </div>
            {rest.length > 0 &&
              (layout === "stack" ? (
                <ul className="apq-edges">
                  {rest.slice(0, EDGES).map((g, i) => (i === EDGES - 1 && rest.length > EDGES ? <li key="more" className="apq-item apq-more" style={{ ["--apq-i" as string]: i }}>{t.more(rest.slice(i).reduce((n, x) => n + x.length, 0))}</li> : line(g, i)))}
                </ul>
              ) : (
                <div className="apq-strip">
                  <p className="apq-strip-head">{t.more(behind)}</p>
                  <ul>{rest.map(line)}</ul>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}

export const APPROVAL_QUEUE_CSS = `
:where(.apq,.apq-theme){
  --apq-highlight:var(--garage-accent,#2563eb);
  --apq-axis:var(--garage-axis,#c4c8cf);--apq-grid:var(--garage-grid,#eceef1);--apq-surface:var(--garage-surface,#ffffff);
  --apq-text:var(--garage-text,#374151);--apq-text-muted:var(--garage-text-muted,#6b7280);--apq-text-strong:var(--garage-text-strong,#111827);
}
.apq{display:block;min-width:0;container:apq/inline-size;color:var(--apq-text);font-weight:var(--garage-weight,400);line-height:var(--garage-leading-host,1.5)}
.apq ul{margin:0;padding:0;list-style:none}
.apq-head,.apq-empty,.apq-strip-head{margin:0;color:var(--apq-text-muted)}
.apq-head{margin-block-end:var(--garage-list-gap,8px)}
.apq-line:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--apq-highlight);border-radius:var(--garage-radius,8px)}
.apq-front{position:relative;z-index:1;border-radius:var(--garage-radius-tip,12px);outline:none}
.apq-front:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--apq-highlight)}
.apq-same{margin:var(--garage-list-gap,8px) 0 0;color:var(--apq-text-muted)}
.apq-line{display:flex;align-items:center;gap:var(--garage-control-gap,8px);width:100%;min-height:var(--garage-control,32px);padding:0;border:0;background:none;color:var(--apq-text);font:inherit;text-align:start;cursor:pointer;outline:none;transition:color var(--garage-duration-state,.15s) ease}
.apq-what{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.apq-agent{color:var(--apq-text-strong);font-weight:var(--garage-weight-strong,600)}
.apq code{color:var(--apq-text-strong)}
.apq-muted,.apq-time{color:var(--apq-text-muted)}
.apq-time{flex:none;font-variant-numeric:tabular-nums;white-space:nowrap}
.apq-tag{flex:none;padding:0 var(--garage-label-gap,4px);border-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--apq-text-strong) 12%,transparent);color:var(--apq-text-strong);font-size:12px;white-space:nowrap}
.apq-strip{margin-block-start:var(--garage-list-gap,8px);padding:var(--garage-list-gap,8px) var(--garage-value-gap,12px);border-radius:var(--garage-radius-tip,12px);background:var(--apq-grid)}
.apq-edges .apq-item{position:relative;z-index:0;margin-inline:calc((var(--apq-i) + 1) * var(--garage-list-gap,8px));padding:0 var(--garage-value-gap,12px);border:var(--garage-stroke-hair,1px) solid var(--apq-axis);border-block-start:0;border-radius:0 0 var(--garage-radius-tip,12px) var(--garage-radius-tip,12px);background:var(--apq-surface)}
.apq-more{display:flex;align-items:center;min-height:var(--garage-control,32px);color:var(--apq-text-muted)}
.apq[data-layout=stack] .apq-front{animation:apq-rise var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
@container apq (max-width:30em){
.apq-fact{display:none}
}
@media (hover:hover){
.apq-line:hover{color:var(--apq-text-strong)}
}
.apq-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@keyframes apq-rise{from{transform:translateY(var(--garage-list-gap,8px));opacity:0}}
@media (prefers-reduced-motion:reduce){.apq[data-layout=stack] .apq-front{animation:none}}
:where(.apq-dark .apq,.apq.apq-dark,.apq-dark .apq-theme,.apq-theme.apq-dark,.dark .apq,.dark .apq-theme){
  --apq-highlight:var(--garage-accent-dark,#4f8ff7);
  --apq-axis:var(--garage-axis-dark,#4b5058);--apq-grid:var(--garage-grid-dark,#26282c);--apq-surface:var(--garage-surface-dark,#1a1b1e);
  --apq-text:var(--garage-text-dark,#d1d5db);--apq-text-muted:var(--garage-text-muted-dark,#9ca3af);--apq-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
@media (forced-colors:active){
.apq,.apq-theme{--apq-highlight:Highlight!important;--apq-axis:CanvasText!important;--apq-grid:GrayText!important;--apq-surface:Canvas!important;--apq-text:CanvasText!important;--apq-text-muted:CanvasText!important;--apq-text-strong:CanvasText!important}
.apq{forced-color-adjust:none}
.apq-strip,.apq-tag{background:Canvas;outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
