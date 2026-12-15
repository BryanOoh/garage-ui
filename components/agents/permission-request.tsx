"use client";
// Permission request · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/permission-request

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export type PermissionStatus = "waiting" | "allowed" | "always" | "denied" | "expired";
/** What the reader answered: this once, always for this kind of action, or no. */
export type PermissionAnswer = "once" | "always" | "deny";

/** Every word it shows or says. Pass your own to rename or translate. */
export type PermissionRequestLabels = {
  /** The request in one line, for screen readers. */
  name: (agent: string, action: string) => string;
  /** How long it has waited, short: "38s", "4m", "2h". */
  time: (ms: number) => string;
  /** Beside the agent while it waits. */
  waiting: (time: string) => string;
  /** The line under the fact when it can be undone; how is your undo. */
  undo: (how?: string) => string;
  /** The tag on what cannot be undone. */
  noUndo: string;
  once: string;
  /** The choice that sets a rule; rule is your always. */
  always: (rule: string) => string;
  deny: string;
  /** Allow once, in a row. */
  allow: string;
  /** The choices' name, for screen readers. */
  choices: string;
  /** The line once it is answered; by is who answered, when it was not the reader. */
  status: Record<Exclude<PermissionStatus, "waiting">, (by?: string) => string>;
  /** Takes the rule back, after Always allowed. */
  revoke: string;
};

/** How long, short: 38s, 4m, 2h. */
export const ago = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};

export const PERMISSION_REQUEST_LABELS: PermissionRequestLabels = {
  name: (agent, action) => `${agent} asks: ${action}.`,
  time: ago,
  waiting: (time) => `Waiting ${time}`,
  undo: (how) => (how ? `Can be undone: ${how}.` : "Can be undone."),
  noUndo: "Can't be undone",
  once: "Allow once",
  always: (rule) => `Always allow ${rule}`,
  deny: "Deny",
  allow: "Allow",
  choices: "Your answer",
  status: {
    allowed: (by) => (by ? `Allowed by ${by}` : "Allowed once"),
    always: (by) => (by ? `Always allowed by ${by}` : "Always allowed"),
    denied: (by) => (by ? `Denied by ${by}` : "Denied"),
    expired: () => "Expired",
  },
  revoke: "Stop allowing",
};

/** Where an answer leaves the request. */
export const statusAfter = (answer: PermissionAnswer): PermissionStatus => (answer === "once" ? "allowed" : answer === "always" ? "always" : "denied");

/**
 * The choices, in the order they are listed. Always is offered only with a
 * rule to set, and never for what cannot be undone: a mistake there would
 * repeat without anyone being asked.
 */
export const answers = (always: string | undefined, reversible: boolean | undefined): PermissionAnswer[] => (always && reversible !== false ? ["once", "always", "deny"] : ["once", "deny"]);

// The light on the fact while it waits comes in as the agent map's arrival
// light does, from a third of the band as it settles, here out to the far
// edge; holds a moment; then leaves by the far edge, its back edge and its
// last dots going a threshold step at a time. It is made of 2px
// squares on a 3px grid, kept where a 4x4 Bayer threshold falls under the
// density, which is highest at the leading edge and thins to an eighth at the
// far one. They run the charts' ramp as a dithered bar does: palest where they
// are densest. One path per threshold step, 0 to 15, so the light can arrive
// and leave a step at a time.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function lightDots(w: number, h: number) {
  const d = BAYER.map(() => "");
  for (let y = 0, j = 0; y + 2 <= h; y += 3, j++)
    for (let x = 0, i = 0; x + 2 <= w; x += 3, i++) {
      const step = BAYER[(j % 4) * 4 + (i % 4)];
      if (0.12 + 0.73 * Math.pow(1 - x / w, 1.3) > (step + 0.5) / 16) d[step] += `M${x} ${y}h2v2h-2z`;
    }
  return d;
}

const MARK: Record<Exclude<PermissionStatus, "waiting">, string> = {
  allowed: "M3.5 8.5l3 3 6-7",
  always: "M3.5 8.5l3 3 6-7",
  denied: "M4.5 4.5l7 7M11.5 4.5l-7 7",
  expired: "M4 8h8",
};

export type PermissionRequestProps = {
  /** Who is asking. */
  agent: string;
  /** Which run or session of it, when there are several. */
  session?: string;
  /** What it wants to do, in one line that starts with a verb: "Push 3 commits to main". */
  action: string;
  /** The one fact to judge it by: the exact command, the file, the amount, the recipient. */
  fact: string;
  /** Set the fact as code, for a command or a path. */
  code?: boolean;
  /** Where it would happen: a repository, an account. */
  where?: string;
  /** true: it can be undone. false: it cannot, and Always is not offered. Leave it out when you do not know. */
  reversible?: boolean;
  /** With reversible, how, read after "Can be undone:". With reversible false, one sentence on why not. */
  undo?: string;
  /** The rule Always would set, read after "Always allow": "pushes to main". Without it there is no Always. */
  always?: string;
  /** What each choice leads to, one sentence each. Shown when choices is "list". */
  means?: Partial<Record<PermissionAnswer, string>>;
  /** A small chart or a line that helps decide, under the fact. */
  evidence?: ReactNode;
  /** When it started waiting (ms since 1970), for the time beside the agent. */
  since?: number;
  /** The clock for that time, in ms. Without it the time ticks every second. */
  now?: number;
  /** Where the request stands. Leave it out and the component keeps it, starting from defaultStatus. */
  status?: PermissionStatus;
  defaultStatus?: PermissionStatus;
  /** Who answered, when it was someone else or somewhere else. */
  by?: string;
  /** card: the whole request. row: one line of it, for a list of many. */
  layout?: "card" | "row";
  /** buttons: three buttons in a line. list: a numbered list, each choice with what it leads to. */
  choices?: "buttons" | "list";
  onAnswer?: (answer: PermissionAnswer) => void;
  /** Called by Stop allowing, after Always allowed. */
  onRevoke?: () => void;
  /** In a row: makes the request a button that opens it in full. */
  onOpen?: () => void;
  /** Your own words, to rename or translate. */
  labels?: Partial<PermissionRequestLabels>;
  className?: string;
};

export function PermissionRequest({
  agent,
  session,
  action,
  fact,
  code = false,
  where,
  reversible,
  undo,
  always,
  means,
  evidence,
  since,
  now,
  status,
  defaultStatus = "waiting",
  by,
  layout = "card",
  choices = "buttons",
  onAnswer,
  onRevoke,
  onOpen,
  labels,
  className,
}: PermissionRequestProps) {
  const t = labels ? { ...PERMISSION_REQUEST_LABELS, ...labels } : PERMISSION_REQUEST_LABELS;
  const root = useRef<HTMLDivElement>(null);
  const factBox = useRef<HTMLDivElement>(null);
  const ramp = `prq-${useId().replace(/[^\w-]/g, "")}`;
  const [own, setOwn] = useState<PermissionStatus>(defaultStatus);
  const shown = status ?? own;
  const waiting = shown === "waiting";
  // The end mark pops in when the answer lands here; one answered earlier loads with it in place.
  const [askedHere] = useState(waiting);

  // The time ticks once a second while it waits, unless you pass the clock.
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

  // The light's dots are laid out for the fact's size, and its loop rests out of view.
  const lit = waiting && layout === "card";
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = factBox.current;
    if (!lit || !el) return;
    const ro = new ResizeObserver(() => setBox({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) }));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, [lit]);

  // Screen readers hear the answer when it lands. One that mounts answered says nothing.
  const words = waiting ? "" : `${t.status[shown](by)} · ${shown === "always" && always ? always : action}`;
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

  const settle = (next: PermissionStatus) => {
    // the buttons go with the answer, so the keyboard stays on the request
    if (root.current?.contains(document.activeElement)) root.current.focus();
    setOwn(next);
  };
  const answer = (a: PermissionAnswer) => {
    settle(statusAfter(a));
    onAnswer?.(a);
  };
  const revoke = () => {
    settle("allowed");
    onRevoke?.();
  };

  const list = answers(always, reversible);
  const word = (a: PermissionAnswer) => (a === "once" ? t.once : a === "always" ? t.always(always ?? "") : t.deny);
  // In the list, 1 to 3 answer, and the arrow keys move between the choices.
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = Number(e.key);
    if (n >= 1 && n <= list.length && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      answer(list[n - 1]);
      return;
    }
    const opts = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const i = opts.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? opts.length - 1 : -1;
    if (to < 0 || to >= opts.length || (i < 0 && e.key.startsWith("Arrow"))) return;
    e.preventDefault();
    opts[to].focus();
  };

  const cls = ["prq", className].filter(Boolean).join(" ");
  const style = <style href="prq-permission-request" precedence="default">{PERMISSION_REQUEST_CSS}</style>;
  const sr = (
    <span className="prq-sr" aria-live="polite">
      {said}
    </span>
  );
  const tag = reversible === false && <span className="prq-tag">{t.noUndo}</span>;
  const theFact = code ? <code>{fact}</code> : <span className="prq-value">{fact}</span>;

  if (!waiting)
    return (
      <div ref={root} className={cls} data-status={shown} data-layout={layout} tabIndex={-1}>
        {style}
        <div className="prq-done">
          <svg className={`prq-mark${askedHere ? " prq-pop" : ""}`} viewBox="0 0 16 16" aria-hidden="true">
            <path d={MARK[shown]} />
          </svg>
          <span className="prq-done-what">
            <span className="prq-state">{t.status[shown](by)}</span> · {shown === "always" && always ? always : action}
          </span>
          <span className="prq-done-who">{agent}</span>
          {shown === "always" && onRevoke && (
            <button type="button" className="prq-link" onClick={revoke}>
              {t.revoke}
            </button>
          )}
        </div>
        {sr}
      </div>
    );

  if (layout === "row") {
    const main = (
      <>
        <span className="prq-agent">{agent}</span>
        <span className="prq-what">
          <span className="prq-what-do">{action}</span> · <span className="prq-what-fact">{theFact}</span>
        </span>
        {tag}
        {time && (
          <span className="prq-time" aria-label={t.waiting(time)} suppressHydrationWarning>
            {time}
          </span>
        )}
      </>
    );
    return (
      <div ref={root} className={cls} data-status={shown} data-layout="row" role="group" aria-label={t.name(agent, action)} tabIndex={-1}>
        {style}
        <div className="prq-row">
          {onOpen ? (
            <button type="button" className="prq-main" onClick={onOpen}>
              {main}
            </button>
          ) : (
            <span className="prq-main">{main}</span>
          )}
          <span className="prq-acts" role="group" aria-label={t.choices}>
            <button type="button" className="prq-btn" onClick={() => answer("once")}>
              {t.allow}
            </button>
            <button type="button" className="prq-btn" onClick={() => answer("deny")}>
              {t.deny}
            </button>
          </span>
        </div>
        {sr}
      </div>
    );
  }

  return (
    <div ref={root} className={cls} data-status={shown} data-layout="card" data-seen={seen || undefined} role="group" aria-label={t.name(agent, action)} tabIndex={-1}>
      {style}
      <div className="prq-who">
        <span className="prq-from">
          <span className="prq-agent">{agent}</span>
          {session && ` · ${session}`}
        </span>
        {time && (
          <span className="prq-time" suppressHydrationWarning>
            {t.waiting(time)}
          </span>
        )}
      </div>
      <div className="prq-ask">{action}</div>
      <div ref={factBox} className="prq-fact">
        <span className="prq-light" aria-hidden="true">
          <svg className="prq-ramp" width="0" height="0">
            <linearGradient id={ramp} gradientUnits="userSpaceOnUse" x1={box.w} x2="0">
              {[0, 0.35, 0.65, 0.85, 1].map((at) => (
                <stop key={at} offset={at} />
              ))}
            </linearGradient>
          </svg>
          <span className="prq-pulse">
            <span className="prq-glow" />
            {lightDots(box.w, box.h).map((d, k) => (
              <span key={k} className="prq-step" style={{ "--prq-k": k } as CSSProperties}>
                <span className="prq-leave">
                  <svg width={box.w} height={box.h}>
                    <path d={d} fill={`url(#${ramp})`} />
                  </svg>
                </span>
              </span>
            ))}
          </span>
        </span>
        <span className="prq-fact-what">{theFact}</span>
        {where && <span className="prq-where">{where}</span>}
      </div>
      {evidence && <div className="prq-evidence">{evidence}</div>}
      {(tag || reversible || undo) && (
        <div className="prq-undo">
          {tag} {reversible === false ? undo : reversible ? t.undo(undo) : undo}
        </div>
      )}
      {choices === "list" ? (
        <div className="prq-list" role="group" aria-label={t.choices} onKeyDown={onListKey}>
          {list.map((a, i) => (
            <button key={a} type="button" className="prq-opt" data-go={a === "once" || undefined} aria-keyshortcuts={String(i + 1)} onClick={() => answer(a)}>
              <span className="prq-key" aria-hidden="true">
                <span>{i + 1}</span>
              </span>
              <span>
                <span className="prq-opt-name">{word(a)}</span>
                {means?.[a] && <span className="prq-opt-means">{means[a]}</span>}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="prq-acts" role="group" aria-label={t.choices}>
          <span className="prq-pair">
            <button type="button" className="prq-btn prq-go" onClick={() => answer("once")}>
              {t.once}
            </button>
            <button type="button" className="prq-btn" onClick={() => answer("deny")}>
              {t.deny}
            </button>
          </span>
          {list.includes("always") && (
            <button type="button" className="prq-btn" onClick={() => answer("always")}>
              {word("always")}
            </button>
          )}
        </div>
      )}
      {sr}
    </div>
  );
}

// The card's one colour is the light on the fact, a band from edge to edge,
// so the eye lands on what will run before it lands on a button. Allow once
// is the primary, in ink. What cannot be undone is said in ink too, a tag,
// never in red: red means failed or past a limit, and a request is neither.
// Text takes the host's size and font.
// Defaults sit in :where() so any class on it (className) can set the
// variables; prq-dark, or a shadcn-style .dark ancestor, switches the preset.
export const PERMISSION_REQUEST_CSS = `
:where(.prq,.prq-theme){
  --prq-highlight:var(--garage-accent,#2563eb);--prq-ramp-deep:var(--garage-ramp-deep,#4347c9);--prq-ramp-low:var(--garage-ramp-low,#3f52e0);--prq-ramp-high:var(--garage-ramp-high,#0369a1);--prq-ramp-tip:var(--garage-ramp-tip,#67e8f9);--prq-dot:var(--garage-gray,#8b929c);
  --prq-axis:var(--garage-axis,#c4c8cf);--prq-grid:var(--garage-grid,#eceef1);--prq-surface:var(--garage-surface,#ffffff);
  --prq-text:var(--garage-text,#374151);--prq-text-muted:var(--garage-text-muted,#6b7280);--prq-text-strong:var(--garage-text-strong,#111827);
}
.prq{display:block;min-width:0;container:prq/inline-size;color:var(--prq-text);font-weight:var(--garage-weight,400);line-height:var(--garage-leading-host,1.5);outline:none}
.prq-opt:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--prq-highlight);border-radius:var(--garage-radius,8px)}
.prq:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--prq-highlight);border-radius:var(--garage-radius,8px)}
.prq[data-layout=card][data-status=waiting]{padding:var(--garage-panel-padding,16px);border:var(--garage-stroke-hair,1px) solid var(--prq-axis);border-radius:var(--garage-radius-tip,12px);background:var(--prq-surface)}
.prq[data-layout=card][data-status=waiting]:focus-visible{border-radius:var(--garage-radius-tip,12px)}
.prq-who{display:flex;justify-content:space-between;gap:var(--garage-value-gap,12px)}
.prq-from,.prq-main .prq-agent,.prq-what-do,.prq-what-fact{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.prq-agent,.prq-ask,.prq-value,.prq-state,.prq-opt-name{color:var(--prq-text-strong);font-weight:var(--garage-weight-strong,600)}
.prq code,.prq-where{color:var(--prq-text-strong)}
.prq-time{flex:none;color:var(--prq-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.prq-ask{margin-block:var(--garage-label-gap,4px) var(--garage-value-gap,12px)}
.prq-fact{position:relative;display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 var(--garage-value-gap,12px);margin-inline:calc(var(--garage-panel-padding,16px) * -1);padding:var(--garage-box-padding,12px) var(--garage-panel-padding,16px);overflow:hidden;background:var(--prq-grid)}
.prq-fact-what,.prq-where{position:relative;min-width:0;overflow-wrap:anywhere}
.prq-light,.prq-pulse,.prq-glow,.prq-step,.prq-leave{position:absolute;inset:0;pointer-events:none}
.prq-ramp{position:absolute}
.prq-ramp :nth-child(1){stop-color:var(--prq-ramp-deep)}.prq-ramp :nth-child(2){stop-color:var(--prq-ramp-low)}.prq-ramp :nth-child(3){stop-color:var(--prq-highlight)}.prq-ramp :nth-child(4){stop-color:var(--prq-ramp-high)}.prq-ramp :nth-child(5){stop-color:var(--prq-ramp-tip)}
.prq-pulse{display:none}
.prq[data-seen] .prq-pulse{display:block}
.prq-pulse *{animation-duration:calc(var(--garage-duration-pulse,1.1s) * 3);animation-timing-function:linear;animation-iteration-count:infinite}
.prq-glow{animation-name:prq-light-in,prq-light-out}
.prq-step{--prq-lag:calc((15 - var(--prq-k)) * 1.6px);animation-name:prq-light-front}
.prq-leave{animation-name:prq-light-out,prq-light-step;animation-delay:calc(var(--prq-k) * 26ms)}
.prq-glow{transform-origin:0 50%;opacity:var(--garage-dim,.35);background:linear-gradient(to right,var(--prq-ramp-high),var(--prq-highlight) 30%,color-mix(in srgb,var(--prq-ramp-deep) 55%,transparent) 65%,transparent),radial-gradient(at 0 50%,var(--prq-ramp-tip),transparent 45%)}
.prq-step svg{display:block;opacity:var(--garage-tip-note,.6);filter:drop-shadow(0 0 2px var(--prq-highlight))}
.prq-evidence{margin-block-start:var(--garage-value-gap,12px)}
.prq-undo{margin-block-start:var(--garage-value-gap,12px)}
.prq-tag{display:inline-block;padding:0 var(--garage-label-gap,4px);border-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--prq-text-strong) 12%,transparent);color:var(--prq-text-strong);font-size:12px;white-space:nowrap}
.prq-acts{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--garage-control-gap,8px)}
.prq[data-layout=card] .prq-acts,.prq-list{margin-block-start:var(--garage-panel-padding,16px)}
.prq-pair{display:flex;gap:var(--garage-control-gap,8px)}
.prq-row .prq-acts{justify-content:flex-start}
.prq-btn{flex:none;max-width:100%;height:var(--garage-control,32px);padding:0 var(--garage-value-gap,12px);overflow:hidden;border:0;border-radius:var(--garage-radius-pill,999px);background:var(--prq-grid);color:var(--prq-text);font:inherit;line-height:var(--garage-control,32px);text-overflow:ellipsis;white-space:nowrap;cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.prq-go{background:var(--prq-text-strong);color:var(--prq-surface);font-weight:var(--garage-weight-strong,600)}
.prq-btn:active{background:color-mix(in srgb,var(--prq-text) 8%,color-mix(in srgb,var(--prq-text) 8%,var(--prq-grid)))}
.prq-go:active{background:color-mix(in srgb,var(--prq-text) 8%,var(--prq-text-strong))}
.prq-btn:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--prq-highlight)}
.prq-go:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--prq-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--prq-highlight)}
.prq-list{display:grid;gap:var(--garage-label-gap,4px);margin-inline:calc(var(--garage-list-gap,8px) * -1);margin-block-end:calc(var(--garage-list-gap,8px) * -1)}
.prq-opt{display:flex;align-items:flex-start;gap:var(--garage-control-gap,8px);min-height:var(--garage-control,32px);padding:var(--garage-list-gap,8px);border:0;border-radius:var(--garage-radius,8px);background:none;color:var(--prq-text);font:inherit;text-align:start;cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.prq-opt:active{background:color-mix(in srgb,var(--prq-text) 8%,var(--prq-grid))}
.prq-key{flex:none;display:grid;place-items:center;block-size:1lh}
.prq-key span{display:grid;place-items:center;box-sizing:border-box;inline-size:1lh;block-size:1lh;border:var(--garage-stroke-hair,1px) solid var(--prq-axis);border-radius:var(--garage-radius-mark,4px);color:var(--prq-text);font-size:12px}
.prq-opt[data-go] .prq-key span{border-color:var(--prq-text-strong);background:var(--prq-text-strong);color:var(--prq-surface);font-weight:var(--garage-weight-strong,600)}
.prq-opt-means{display:block}
.prq-done{display:flex;flex-wrap:wrap;align-items:center;gap:0 var(--garage-swatch-gap,8px)}
.prq-mark{flex:none;width:var(--garage-icon,16px);height:var(--garage-icon,16px);fill:none;stroke:var(--prq-dot);stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.prq-pop{animation:prq-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.prq-done-what{min-width:0;overflow-wrap:anywhere}
.prq-done-who{color:var(--prq-text-muted)}
.prq-link{position:relative;padding:0;border:0;background:none;color:var(--prq-text-strong);font:inherit;font-weight:var(--garage-weight-strong,600);text-decoration:underline;white-space:nowrap;cursor:pointer;outline:none;border-radius:var(--garage-radius-mark,4px);transition:color var(--garage-duration-state,.15s) ease}
.prq-link::after{content:"";position:absolute;inset-inline:0;top:50%;height:24px;transform:translateY(-50%)}
.prq-link:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--prq-highlight)}
.prq-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--garage-value-gap,12px)}
.prq-main{display:grid;grid-template-columns:7em minmax(0,1fr) [tag] auto [time] auto;align-items:center;gap:0 var(--garage-value-gap,12px);min-width:0;min-height:var(--garage-control,32px);padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;outline:none;border-radius:var(--garage-radius,8px)}
button.prq-main{cursor:pointer;transition:color var(--garage-duration-state,.15s) ease}
button.prq-main:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--prq-highlight)}
.prq-what{display:flex;gap:0 var(--garage-label-gap,4px);min-width:0}
.prq-what-fact{flex:none;max-width:100%}
.prq-main .prq-tag{grid-column:tag}
.prq-main .prq-time{grid-column:time}
@container prq (max-width:30em){
.prq-row{grid-template-columns:minmax(0,1fr);gap:var(--garage-list-gap,8px)}
.prq-main{display:flex;flex-wrap:wrap;gap:0 var(--garage-control-gap,8px)}
.prq-main .prq-agent{flex:0 1 auto}
.prq-main .prq-time{margin-inline-start:auto}
.prq-what{display:block;order:1;flex:1 0 100%}
.prq-what-do,.prq-what-fact{white-space:normal;overflow-wrap:anywhere}
}
@media (hover:hover){
.prq-btn:hover{background:color-mix(in srgb,var(--prq-text) 8%,var(--prq-grid))}
.prq-go:hover{background:var(--prq-text-strong)}
.prq-btn:hover:active{background:color-mix(in srgb,var(--prq-text) 8%,color-mix(in srgb,var(--prq-text) 8%,var(--prq-grid)))}
.prq-go:hover:active{background:color-mix(in srgb,var(--prq-text) 8%,var(--prq-text-strong))}
.prq-opt:hover{background:var(--prq-grid)}
.prq-opt:hover:active{background:color-mix(in srgb,var(--prq-text) 8%,var(--prq-grid))}
button.prq-main:hover,.prq-link:hover{color:var(--prq-text-strong)}
}
.prq-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@keyframes prq-light-in{0%{transform:scaleX(.3);animation-timing-function:var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}33%,to{transform:none}}
@keyframes prq-light-front{0%{clip-path:inset(0 calc(70% - var(--prq-lag)) 0 0);animation-timing-function:var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}33%,to{clip-path:inset(0)}}
@keyframes prq-light-out{0%,40%{clip-path:inset(0);animation-timing-function:ease}62%,to{clip-path:inset(0 0 0 100%)}}
@keyframes prq-light-step{0%,56%{opacity:1}58%,to{opacity:0}}
@keyframes prq-pop{from{transform:scale(.4);opacity:0}}
@media (prefers-reduced-motion:reduce){.prq-pop{animation:none}.prq[data-seen] .prq-pulse{display:none}}
:where(.prq-dark .prq,.prq.prq-dark,.prq-dark .prq-theme,.prq-theme.prq-dark,.dark .prq,.dark .prq-theme){
  --prq-highlight:var(--garage-accent-dark,#4f8ff7);--prq-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--prq-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--prq-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--prq-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--prq-dot:var(--garage-gray-dark,#6b7280);
  --prq-axis:var(--garage-axis-dark,#4b5058);--prq-grid:var(--garage-grid-dark,#26282c);--prq-surface:var(--garage-surface-dark,#1a1b1e);
  --prq-text:var(--garage-text-dark,#d1d5db);--prq-text-muted:var(--garage-text-muted-dark,#9ca3af);--prq-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
@media (forced-colors:active){
.prq,.prq-theme{--prq-highlight:Highlight!important;--prq-ramp-deep:Highlight!important;--prq-ramp-low:Highlight!important;--prq-ramp-high:Highlight!important;--prq-ramp-tip:Highlight!important;--prq-dot:CanvasText!important;--prq-axis:CanvasText!important;--prq-grid:GrayText!important;--prq-surface:Canvas!important;--prq-text:CanvasText!important;--prq-text-muted:CanvasText!important;--prq-text-strong:CanvasText!important}
.prq{forced-color-adjust:none;--garage-dim:1!important;--garage-tip-note:1!important}
.prq-light{display:none}
.prq-fact,.prq-tag,.prq-btn,.prq-btn:hover,.prq-opt:hover{background:Canvas;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.prq-go,.prq-go:hover{background:Highlight;color:Canvas}
}
`;
