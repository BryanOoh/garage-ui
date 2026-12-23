"use client";
// Thinking state · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/thinking-state

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type StepStatus = "done" | "running" | "failed";
/** One thing the agent does: "Searching the docs". detail is a short second line: "4 pages match". */
export type Step = { label: string; status: StepStatus; detail?: string };
export type ThinkingStatus = "thinking" | "done" | "error";

/** Every word it shows or says. Pass your own to rename or translate. */
export type ThinkingStateLabels = {
  /** The line while no step has started yet. */
  thinking: string;
  /** Elapsed time from whole seconds: "8s", "1m 5s". */
  time: (seconds: number) => string;
  /** The line once it is done; time is null when nothing says how long it took. */
  done: (time: string | null) => string;
  /** The line after an error, with the failed step's label when there is one. */
  error: (time: string | null, step: string | null) => string;
  /** Said before each step in the list, for screen readers. */
  status: Record<StepStatus, string>;
  /** The list's name, for screen readers. */
  steps: string;
};

export const THINKING_STATE_LABELS: ThinkingStateLabels = {
  thinking: "Thinking",
  time: (s) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`),
  done: (time) => (time ? `Thought for ${time}` : "Done"),
  error: (time, step) => (step ? `${step} failed${time ? ` after ${time}` : ""}` : time ? `Stopped after ${time}` : "Stopped"),
  status: { done: "Done", running: "Running", failed: "Failed" },
  steps: "Steps",
};

/** The step the line names: the one running, else the last one. */
export const currentStep = (steps: readonly Step[]): Step | undefined => steps.find((s) => s.status === "running") ?? steps[steps.length - 1];

/** The one line: the step while thinking, how long it took once done, what failed after an error. */
export function headline(status: ThinkingStatus, steps: readonly Step[], seconds: number | null, t: ThinkingStateLabels): string {
  const time = seconds == null ? null : t.time(seconds);
  if (status === "done") return t.done(time);
  if (status === "error") return t.error(time, steps.find((s) => s.status === "failed")?.label ?? null);
  return currentStep(steps)?.label ?? t.thinking;
}

/** How long it took, in whole seconds: the duration you give, else the time it ran here, never 0. */
export function finalSeconds(duration: number | undefined, from: number | null, to: number | null): number | null {
  if (duration != null && Number.isFinite(duration)) return Math.max(0, Math.round(duration));
  return from != null && to != null ? Math.max(1, Math.round((to - from) / 1000)) : null;
}

/** Screen readers hear at most one line in this many ms: the latest, never a queue of every step. */
const ANNOUNCE_MS = 2000;
/** How long to wait before saying the next line, given when the last one was said. */
export const announceDelay = (last: number, now: number) => Math.max(0, last + ANNOUNCE_MS - now);

// Three sparks flowing round an infinity sign, a third of a lap apart. The
// eight wraps half way round a sphere and rocks a little, so you see it turn
// in depth but it always reads as the sign. Each spark is a round head
// thinning into a hairline that fades out. Far parts fade into the surface
// colour (not alpha), so a tail crossing itself never piles up. Canvas, one
// frame per rAF; under reduced motion it holds one still frame. Once the run
// ends, a check or a cross takes its place.
const SIZE = 24;
const SPEED = 4.16; // rad/s along the eight: one lap in 1.5 s
const TAIL = 0.4; // seconds of path behind each head
const SAMPLES = 110;
const HEAD = 2.07; // px added to the tail's radius at the head: 5px across in front, 3.5px behind
const REACH = 0.39; // the sign's half-width as a share of SIZE, so a front head still fits
const TAU = Math.PI * 2;
type RGB = [number, number, number];
const hex = (v: string, or: RGB): RGB => {
  const m = /^#([0-9a-f]{6})$/i.exec(v.trim());
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as RGB : or;
};
const mixRGB = (a: RGB, b: RGB, f: number) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
/** Any CSS colour a theme gives (a hex, rgb(), oklch(), a system colour) as RGB, through the canvas's own parser. */
const rgbOf = (ctx: CanvasRenderingContext2D, v: string, or: RGB): RGB => {
  ctx.fillStyle = `rgb(${or.join(",")})`;
  ctx.fillStyle = v.trim() || ctx.fillStyle;
  return hex(String(ctx.fillStyle), or);
};

/** Where spark k is at time u, on a unit sphere (z toward the back). */
function eight(k: number, u: number): RGB {
  const a = u * SPEED + (k * TAU) / 3;
  const m = Math.hypot(Math.cos(a), 0.6 * Math.sin(2 * a), Math.sin(a));
  // half way between a flat infinity sign and one wrapped round the sphere
  const x = (Math.cos(a) + Math.cos(a) / m) / 2;
  const y = (0.62 * Math.sin(2 * a) + (0.6 * Math.sin(2 * a)) / m) / 2;
  const z = (0.55 * Math.sin(a) + Math.sin(a) / m) / 2;
  const tip = 0.275, sway = 0.45 * Math.sin(u * 0.8);
  const y1 = y * Math.cos(tip) - z * Math.sin(tip), z1 = y * Math.sin(tip) + z * Math.cos(tip);
  return [x * Math.cos(sway) + z1 * Math.sin(sway), y1, -x * Math.sin(sway) + z1 * Math.cos(sway)];
}

/** The mark while it thinks: the sparks, in the accent. */
function Sparks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 3);
    cv.width = cv.height = SIZE * dpr;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const t = still ? 0.5 : (now - t0) / 1000;
      const css = getComputedStyle(cv); // read each frame: the theme can flip mid-spin
      const ink = rgbOf(ctx, css.getPropertyValue("--tst-spark"), [37, 99, 235]);
      const bg = rgbOf(ctx, css.getPropertyValue("--tst-surface"), [255, 255, 255]);
      const hot = rgbOf(ctx, css.getPropertyValue("--tst-text-strong"), [17, 24, 39]);
      const dots: { x: number; y: number; r: number; v: number; h: number }[] = [];
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < SAMPLES; i++) {
          const f = 1 - i / SAMPLES; // 1 at the head
          const [x, y, z] = eight(k, t - (i / SAMPLES) * TAIL);
          const near = (1 - z) / 2;
          dots.push({
            x: SIZE / 2 + x * SIZE * REACH,
            y: SIZE / 2 + y * SIZE * REACH,
            r: SIZE * (0.007 + 0.011 * f) * (0.62 + 0.38 * near) + HEAD * f ** 14 * (0.7 + 0.3 * near),
            v: (0.07 + 0.93 * f ** 1.7) * (0.4 + 0.6 * near),
            h: i === 0 ? 0.55 * near : 0,
          });
        }
      dots.sort((p, q) => p.v - q.v); // bright over dim
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, SIZE, SIZE);
      for (const d of dots) {
        let c = mixRGB(bg, ink, d.v);
        if (d.h) c = mixRGB(c as RGB, hot, d.h);
        ctx.fillStyle = `rgb(${c.join(",")})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, TAU);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    // Under reduced motion it draws once. Its colour is transitioned in the CSS,
    // so a theme switch ends in a transitionend, and it redraws in the new colours.
    const redraw = () => {
      if (still) raf = requestAnimationFrame(draw);
    };
    cv.addEventListener("transitionend", redraw);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("transitionend", redraw);
    };
  }, []);
  return <canvas ref={ref} className="tst-mark" aria-hidden="true" />;
}

/** The seconds since `from`, ticking on its own, so only this text re-renders, once a second. */
function Clock({ from, format }: { from: number; format: (seconds: number) => string }) {
  const [now, setNow] = useState(from);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      id = window.setTimeout(tick, 1000 - (Math.max(0, n - from) % 1000)); // on the second
    };
    id = window.setTimeout(tick, 0);
    return () => clearTimeout(id);
  }, [from]);
  return (
    <span className="tst-time" suppressHydrationWarning>
      {format(Math.max(0, Math.floor((now - from) / 1000)))}
    </span>
  );
}

// The check is said once, on the line. In the list a done step has no mark,
// so only the step running (the pulsing dot) and one that failed (the cross)
// stand out.
const CHECK = <path d="M2.5 6.5 5 9l4.5-6" />;
const ICON: Record<StepStatus, ReactNode> = {
  done: null,
  running: <circle cx="6" cy="6" r="3" />,
  failed: <path d="m3 3 6 6m0-6-6 6" />,
};

export type ThinkingStateProps = {
  /** What the agent has done and is doing, oldest first. The line names the running step. */
  steps: readonly Step[];
  /** thinking: the sparks move and the time ticks. done: one quiet line with a check. error: a cross and the failed step. */
  status: ThinkingStatus;
  /** When the run started (a Date, ms since 1970, or an ISO string). Without it, the time counts from when this mounts. */
  startedAt?: Date | number | string;
  /** How long it took, in seconds, for the line once it is done. Without it, the time it ran here. */
  duration?: number;
  /** Show the steps open at first. */
  defaultOpen?: boolean;
  /** Your own words, to rename or translate. */
  labels?: Partial<ThinkingStateLabels>;
  className?: string;
};

export function ThinkingState({ steps, status, startedAt, duration, defaultOpen = false, labels, className }: ThinkingStateProps) {
  const t = labels ? { ...THINKING_STATE_LABELS, ...labels } : THINKING_STATE_LABELS;
  const id = useId();
  const head = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  // The end mark pops in when a run ends here; an earlier answer loads with it in place.
  const [ranHere] = useState(status === "thinking");

  // When this run started and ended here. Read in a timer, not while
  // rendering, so the server and the first render in the browser agree; a new
  // run starts a new span.
  const [span, setSpan] = useState<{ from: number; to: number | null } | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => {
      const now = Date.now();
      setSpan((s) => (status === "thinking" ? (s && s.to == null ? s : { from: now, to: null }) : s && s.to == null ? { ...s, to: now } : s));
    });
    return () => clearTimeout(id);
  }, [status]);
  // Until the end time lands (a moment after status changes), it still shows the run.
  const settled = status === "thinking" || duration != null || span == null || span.to != null;
  const shown = settled ? status : "thinking";
  const given = startedAt == null ? NaN : new Date(startedAt).getTime();
  const from = Number.isFinite(given) ? given : (span?.from ?? null);
  const seconds = shown === "thinking" ? null : finalSeconds(duration, from, span?.to ?? null);
  const line = headline(shown, steps, seconds, t);
  const [firstLine] = useState(line);

  // Screen readers hear the line when it changes, at most once in ANNOUNCE_MS,
  // and always the latest. One that mounts finished (an earlier answer) says nothing.
  const [said, setSaid] = useState("");
  const lastSaid = useRef(0);
  const quiet = useRef(status !== "thinking");
  useEffect(() => {
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    const wait = window.setTimeout(() => {
      lastSaid.current = Date.now();
      setSaid(line);
    }, announceDelay(lastSaid.current, Date.now()));
    return () => clearTimeout(wait);
  }, [line]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    setOpen(false);
    head.current?.focus();
  };

  return (
    <div className={["tst", className].filter(Boolean).join(" ")} data-status={shown} onKeyDown={onKey}>
      <style href="tst-thinking-state" precedence="default">{THINKING_STATE_CSS}</style>
      <button ref={head} type="button" className="tst-head" aria-expanded={open} aria-controls={`${id}l`} onClick={() => setOpen((o) => !o)}>
        {shown === "thinking" ? (
          <Sparks />
        ) : (
          <svg className={`tst-end${ranHere ? " tst-pop" : ""}`} viewBox="-6 -6 24 24" aria-hidden="true">
            {shown === "done" ? CHECK : ICON.failed}
          </svg>
        )}
        <span key={line} className={`tst-now${line === firstLine ? "" : " tst-swap"}`}>
          {line}
        </span>
        {shown === "thinking" && from != null && <Clock from={from} format={t.time} />}
        <svg className="tst-chev" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      <ol className="tst-list" id={`${id}l`} aria-label={t.steps} hidden={!open}>
        {steps.map((s, i) => (
          <li key={i} className="tst-step" data-status={s.status}>
            <svg className="tst-icon" viewBox="0 0 12 12" aria-hidden="true">
              {ICON[s.status]}
            </svg>
            <span>
              <span className="tst-sr">{t.status[s.status]}: </span>
              {s.label}
              {s.detail && <span className="tst-detail">{s.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      <span className="tst-sr" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

// One accent for the sparks while it works, the gray for the check on a
// finished run and its steps, red only on the cross of what failed (never on
// its words).
// Text takes the host's size and font. Defaults sit in :where() so any class
// on it (className) can set the variables; tst-dark, or a shadcn-style .dark
// ancestor, switches the preset. Logical properties only, so it reads right
// to left too.
export const THINKING_STATE_CSS = `
:where(.tst,.tst-theme){
  --tst-spark:var(--garage-accent,#2563eb);--tst-rest:var(--garage-gray,#8b929c);--tst-over:var(--garage-over,#dc2626);
  --tst-surface:var(--garage-surface,#ffffff);--tst-text:var(--garage-text,#374151);--tst-text-muted:var(--garage-text-muted,#6b7280);--tst-text-strong:var(--garage-text-strong,#111827);
}
.tst{display:block;min-width:0;color:var(--tst-text);font-weight:var(--garage-weight,400)}
.tst-head{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px);max-width:100%;padding:.25em;margin:-.25em;border:0;background:none;font:inherit;color:inherit;text-align:start;cursor:pointer;outline:none;border-radius:var(--garage-radius,8px)}
.tst-head:focus-visible{box-shadow:0 0 0 .125em var(--tst-spark);border-radius:var(--garage-radius,8px)}
.tst-mark{flex:none;width:24px;height:24px;color:var(--tst-spark);transition:color var(--garage-duration-state,.15s) ease}
.tst-end{flex:none;width:24px;height:24px;fill:none;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.tst[data-status=done] .tst-end{stroke:var(--tst-rest)}
.tst[data-status=error] .tst-end{stroke:var(--tst-over)}
.tst-end.tst-pop{animation:tst-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.tst-now{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:color var(--garage-duration-state,.15s) ease}
.tst-now.tst-swap{animation:tst-swap var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.tst[data-status=done] .tst-now{color:var(--tst-text-muted)}
.tst-time{flex:none;color:var(--tst-text-muted);font-variant-numeric:tabular-nums}
.tst-chev{flex:none;width:12px;height:12px;fill:none;stroke:var(--tst-text-muted);stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round;transition:transform var(--garage-duration-state,.15s) ease,stroke var(--garage-duration-state,.15s) ease}
.tst-head[aria-expanded=true] .tst-chev{transform:rotate(180deg)}
@media (hover:hover){.tst-head:hover .tst-now{color:var(--tst-text-strong)}.tst-head:hover .tst-chev{stroke:var(--tst-text)}}
.tst-list{display:grid;gap:var(--garage-list-gap,8px);margin:var(--garage-list-gap,8px) 0 0;padding:0;list-style:none}
.tst-list[hidden]{display:none}
.tst-step{display:grid;grid-template-columns:24px 1fr;column-gap:var(--garage-swatch-gap,8px);align-items:start;animation:tst-fade var(--garage-duration-fade,.35s) ease backwards}
.tst-icon{justify-self:center;width:12px;height:1lh;fill:none;stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.tst-step[data-status=failed] .tst-icon{stroke:var(--tst-over)}
.tst-step[data-status=running] .tst-icon circle{fill:var(--tst-spark);stroke:none;animation:tst-pulse var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
.tst-detail{display:block;color:var(--tst-text-muted)}
.tst-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@keyframes tst-fade{from{opacity:0}}
@keyframes tst-pulse{from{opacity:var(--garage-pulse,.35)}}
@keyframes tst-pop{from{transform:scale(.4);opacity:0}}
@keyframes tst-swap{from{opacity:0;filter:blur(.65em);transform:translateY(.35em)}}
@media (prefers-reduced-motion:reduce){.tst-step,.tst-step .tst-icon circle,.tst-end.tst-pop,.tst-now.tst-swap{animation:none}.tst-chev{transition:none}}
:where(.tst-dark .tst,.tst.tst-dark,.tst-dark .tst-theme,.tst-theme.tst-dark,.dark .tst,.dark .tst-theme){
  --tst-spark:var(--garage-accent-dark,#4f8ff7);--tst-rest:var(--garage-gray-dark,#6b7280);--tst-over:var(--garage-over-dark,#ef4444);
  --tst-surface:var(--garage-surface-dark,#1a1b1e);--tst-text:var(--garage-text-dark,#d1d5db);--tst-text-muted:var(--garage-text-muted-dark,#9ca3af);--tst-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
@media (forced-colors:active){
.tst,.tst-theme{--tst-spark:Highlight!important;--tst-rest:CanvasText!important;--tst-over:LinkText!important;--tst-surface:Canvas!important;--tst-text:CanvasText!important;--tst-text-muted:CanvasText!important;--tst-text-strong:CanvasText!important}
.tst{forced-color-adjust:none}
}
`;
