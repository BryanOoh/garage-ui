"use client";
// Feedback · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/feedback

import { useEffect, useId, useRef, useState } from "react";

export type Rating = "up" | "down";
/** What the person sent from the card: the reasons they picked, in the order shown, and their note, trimmed. */
export type FeedbackReport = { reasons: string[]; note: string };

/** Every word it shows or says. Pass your own to rename or translate. */
export type FeedbackLabels = {
  /** The row's name, for screen readers. */
  group: string;
  copy: string;
  /** Shown and said once the text is on the clipboard, never before. */
  copied: string;
  up: string;
  down: string;
  retry: string;
  /** The card's question, after a thumbs down. */
  ask: string;
  close: string;
  /** The note's placeholder and name. */
  note: string;
  cancel: string;
  send: string;
  /** Said after a thumbs up, and shown and said after Send. */
  thanks: string;
};

export const FEEDBACK_LABELS: FeedbackLabels = {
  group: "Rate this answer",
  copy: "Copy",
  copied: "Copied",
  up: "Good answer",
  down: "Bad answer",
  retry: "Try again",
  ask: "What was off?",
  close: "Close",
  note: "Tell us more (optional)",
  cancel: "Cancel",
  send: "Send",
  thanks: "Thanks for telling us",
};

export const FEEDBACK_REASONS: readonly string[] = ["Got facts wrong", "Old information", "Not what I asked", "Too long", "Other"];

/** The rating after a thumb is pressed: the same thumb again takes it back. */
export const nextRating = (current: Rating | null, pressed: Rating): Rating | null => (current === pressed ? null : pressed);

const COPIED_MS = 1600;

// 16px line drawings, like the rest of the chat group's marks.
const COPY = "M5.5 5.5v-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M3.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z";
const CHECK = "M3.5 8.5l3 3 6-7";
const THUMB = "M5 13.5V7l2.6-4.4a1.3 1.3 0 0 1 2.4.9L9.5 6.5h3a1.5 1.5 0 0 1 1.5 1.8l-.9 4a1.5 1.5 0 0 1-1.5 1.2H5zM5 7H3a.5.5 0 0 0-.5.5v5.5a.5.5 0 0 0 .5.5h2";
const RETRY = "M13 8a5 5 0 1 1-1.6-3.7M11.5 2v2.5H9";
const CROSS = "M4.5 4.5l7 7M11.5 4.5l-7 7";
const PLUS = "M8 3.5v9M3.5 8h9";

function Mark({ d, down, className }: { d: string; down?: boolean; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} transform={down ? "rotate(180 8 8)" : undefined} />
    </svg>
  );
}

export type FeedbackProps = {
  /** The answer as text, for Copy. Without it there is no Copy button. */
  text?: string;
  /** Called when a thumb is pressed: "up", "down", or null when the same thumb is pressed again to take it back. */
  onRate?: (rating: Rating | null) => void;
  /** Called with what the person picked and wrote in the card after a thumbs down, when they press Send. */
  onReport?: (report: FeedbackReport) => void;
  /** Ask for a new answer. Without it there is no Try again button. */
  onRetry?: () => void;
  /** The reasons the card offers. */
  reasons?: readonly string[];
  /** A rating given before, for an answer loaded from history. */
  defaultRating?: Rating | null;
  /** Your own words: every button's name, the card's question, Thanks. */
  labels?: Partial<FeedbackLabels>;
  /** Added to the row. Add fb-dark for the dark preset, or your own theme class. */
  className?: string;
};

export function Feedback({ text, onRate, onReport, onRetry, reasons = FEEDBACK_REASONS, defaultRating = null, labels, className }: FeedbackProps) {
  const t = labels ? { ...FEEDBACK_LABELS, ...labels } : FEEDBACK_LABELS;
  const [rating, setRating] = useState<Rating | null>(defaultRating);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [said, setSaid] = useState("");
  const [turns, setTurns] = useState(0);
  const id = useId();
  const down = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // a thumbs down takes the focus into the card, to its first reason
  useEffect(() => {
    if (open) card.current?.querySelector<HTMLElement>(".fb-reason")?.focus();
  }, [open]);

  const shut = () => {
    setOpen(false);
    setPicked([]);
    setNote("");
  };
  const close = () => {
    shut();
    down.current?.focus();
  };
  const rate = (pressed: Rating) => {
    const next = nextRating(rating, pressed);
    setRating(next);
    setSent(false);
    setSaid(next === "up" ? t.thanks : "");
    shut();
    if (next === "down") setOpen(true);
    onRate?.(next);
  };
  const copy = () => {
    navigator.clipboard?.writeText(text ?? "").then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => {}, // no clipboard (an insecure page, a denied permission): nothing is said
    );
  };
  const ready = picked.length > 0 || note.trim() !== "";
  const send = () => {
    if (!ready) return;
    onReport?.({ reasons: reasons.filter((r) => picked.includes(r)), note: note.trim() });
    setSent(true);
    setSaid(t.thanks);
    close();
  };

  return (
    <>
      <style href="fb-feedback" precedence="default">{FEEDBACK_CSS}</style>
      <div className={["fb", className].filter(Boolean).join(" ")} data-open={open || undefined}>
        <div className="fb-row" role="group" aria-label={t.group}>
          {text != null && (
            <button type="button" className="fb-i" aria-label={copied ? t.copied : t.copy} onClick={copy}>
              {copied ? <Mark d={CHECK} className="fb-pop" /> : <Mark d={COPY} />}
              <span className="fb-hint" aria-hidden="true">{copied ? t.copied : t.copy}</span>
            </button>
          )}
          <button type="button" className="fb-i" aria-label={t.up} aria-pressed={rating === "up"} onClick={() => rate("up")}>
            <Mark d={THUMB} />
            <span className="fb-hint" aria-hidden="true">{t.up}</span>
          </button>
          <button
            ref={down}
            type="button"
            className="fb-i"
            aria-label={t.down}
            aria-pressed={rating === "down"}
            aria-expanded={open}
            aria-controls={open ? `${id}-card` : undefined}
            onClick={() => rate("down")}
          >
            <Mark d={THUMB} down />
            <span className="fb-hint" aria-hidden="true">{t.down}</span>
          </button>
          {onRetry && (
            <button
              type="button"
              className="fb-i"
              aria-label={t.retry}
              onClick={() => {
                setTurns((n) => n + 1);
                onRetry();
              }}
            >
              {/* a new key restarts the turn on every press */}
              <Mark key={turns} d={RETRY} className={turns ? "fb-turn" : undefined} />
              <span className="fb-hint" aria-hidden="true">{t.retry}</span>
            </button>
          )}
          {sent && <span className="fb-thanks">{t.thanks}</span>}
        </div>
        {open && (
          <div
            ref={card}
            id={`${id}-card`}
            className="fb-card"
            role="group"
            aria-labelledby={`${id}-ask`}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
            }}
          >
            <div className="fb-head">
              <b id={`${id}-ask`}>{t.ask}</b>
              <button type="button" className="fb-x" aria-label={t.close} onClick={close}>
                <Mark d={CROSS} />
              </button>
            </div>
            <div className="fb-reasons">
              {reasons.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="fb-reason"
                  aria-pressed={picked.includes(r)}
                  onClick={() => setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : [...p, r]))}
                >
                  <Mark d={picked.includes(r) ? CHECK : PLUS} />
                  {r}
                </button>
              ))}
            </div>
            <textarea className="fb-note" rows={2} value={note} placeholder={t.note} aria-label={t.note} onChange={(e) => setNote(e.target.value)} />
            <div className="fb-acts">
              <button type="button" className="fb-btn" onClick={close}>
                {t.cancel}
              </button>
              <button type="button" className="fb-btn fb-send" aria-disabled={!ready} onClick={send}>
                {t.send}
              </button>
            </div>
          </div>
        )}
        <span className="fb-sr" aria-live="polite">
          {copied ? t.copied : said}
        </span>
      </div>
    </>
  );
}

// Quiet by default: bare marks in the muted text colour, so the answer above
// stays the thing to read. A pressed thumb and a picked reason take a wash of
// the accent, as Reason does in the prompt input; Send is the one solid accent.
// Names show in the tooltip's card on hover and focus. Defaults sit in :where()
// so any class on the row (className) can set the variables; fb-dark, or a
// shadcn-style .dark ancestor, switches the preset.
export const FEEDBACK_CSS = `
:where(.fb,.fb-theme){
  --fb-text:var(--garage-text,#374151);--fb-text-strong:var(--garage-text-strong,#111827);--fb-text-muted:var(--garage-text-muted,#6b7280);
  --fb-surface:var(--garage-surface,#ffffff);--fb-border:var(--garage-axis,#c4c8cf);--fb-off:var(--garage-grid,#eceef1);--fb-focus:var(--garage-accent,#2563eb);
  --fb-tip-bg:var(--garage-tip-bg,#ffffff);--fb-tip-text:var(--garage-tip-text,#111827);--fb-tip-border:var(--garage-tip-border,rgba(17,24,39,.1));
}
.fb-note:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--fb-focus);border-radius:var(--garage-radius,8px)}
.fb{--fb-on:color-mix(in srgb,var(--fb-focus) 12%,var(--fb-surface));--fb-hover:color-mix(in srgb,var(--fb-text) 8%,var(--fb-off));--fb-hover-on:color-mix(in srgb,var(--fb-text) 8%,var(--fb-on));position:relative;display:grid;justify-items:start;gap:var(--garage-control-gap,8px);min-width:0;color:var(--fb-text)}
.fb button{box-sizing:border-box;margin:0;font:inherit;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent;transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.fb svg{flex:none;width:16px;height:16px;stroke-width:var(--garage-stroke-line,1.5px)}
.fb-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--garage-control-gap,8px);margin-inline-start:calc(0px - var(--garage-control-gap,8px))}
.fb-i,.fb-x{position:relative;display:grid;place-items:center;flex:none;width:32px;height:32px;padding:0;border:0;border-radius:16px;background:none;color:var(--fb-text-muted)}
.fb-i[aria-pressed=true]{background-color:var(--fb-on);color:var(--fb-focus)}
.fb-i[aria-pressed=true] svg{stroke-width:var(--garage-stroke-strong,2px)}
.fb-i:focus-visible,.fb-x:focus-visible,.fb-reason:focus-visible,.fb-btn:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--fb-focus)}
.fb-send:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--fb-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--fb-focus)}
.fb-hint{position:absolute;top:calc(100% + var(--garage-control-gap,8px));inset-inline-start:0;z-index:1;width:max-content;padding:var(--garage-tip-padding,8px 12px);border:var(--garage-stroke-hair,1px) solid var(--fb-tip-border);border-radius:var(--garage-radius-tip,12px);background:var(--fb-tip-bg);color:var(--fb-tip-text);box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24));font-size:12px;font-weight:var(--garage-weight,400);line-height:var(--garage-leading-tip,1.35);pointer-events:none;opacity:0;transition:opacity var(--garage-duration-state,.15s) ease}
.fb-i:focus-visible .fb-hint{opacity:1}
@media (hover:hover){
.fb-i:hover,.fb-x:hover,.fb-btn:hover{background-color:var(--fb-off);color:var(--fb-text)}
.fb-i[aria-pressed=true]:hover{background-color:var(--fb-hover-on);color:var(--fb-focus)}
.fb-reason:hover{background-color:var(--fb-hover)}
.fb-reason[aria-pressed=true]:hover{background-color:var(--fb-hover-on)}
.fb-i:hover .fb-hint{opacity:1;transition-delay:var(--garage-delay-late,.6s)}
}
.fb-row:has(:focus-visible) .fb-i:not(:focus-visible) .fb-hint{opacity:0}
.fb[data-open] .fb-hint{display:none}
.fb-thanks{color:var(--fb-text-muted);font-size:12px;line-height:16px;animation:fb-fade var(--garage-duration-fade,.35s) ease backwards}
.fb-card{box-sizing:border-box;display:grid;gap:var(--garage-box-padding,12px);width:100%;max-width:440px;padding:var(--garage-box-padding,12px);border:var(--garage-stroke-hair,1px) solid var(--fb-border);border-radius:20px;background:var(--fb-surface);animation:fb-in var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.fb-head{display:flex;align-items:center;justify-content:space-between;gap:var(--garage-control-gap,8px);margin-block:calc(0px - var(--garage-tip-gap,4px))}
.fb-head .fb-x{margin-inline-end:calc(0px - var(--garage-control-gap,8px))}
.fb-head b{color:var(--fb-text-strong);font-weight:var(--garage-weight-strong,600)}
.fb-reasons{display:flex;flex-wrap:wrap;gap:var(--garage-control-gap,8px)}
.fb-reason{display:flex;align-items:center;gap:var(--garage-tip-gap,4px);min-height:32px;padding:var(--garage-tip-gap,4px) var(--garage-box-padding,12px) var(--garage-tip-gap,4px) var(--garage-control-gap,8px);border:0;border-radius:16px;background:var(--fb-off);color:var(--fb-text);text-align:start}
.fb-reason:dir(rtl){padding:var(--garage-tip-gap,4px) var(--garage-control-gap,8px) var(--garage-tip-gap,4px) var(--garage-box-padding,12px)}
.fb-reason svg{color:var(--fb-text-muted)}
.fb-reason[aria-pressed=true]{background-color:var(--fb-on);color:var(--fb-text-strong)}
.fb-reason[aria-pressed=true] svg{color:var(--fb-focus);stroke-width:var(--garage-stroke-strong,2px)}
.fb-note{box-sizing:border-box;display:block;width:100%;margin:0;padding:var(--garage-control-gap,8px) var(--garage-box-padding,12px);border:var(--garage-stroke-hair,1px) solid var(--fb-border);border-radius:var(--garage-radius,8px);outline:none;resize:none;background:var(--fb-surface);color:var(--fb-text);font:inherit;font-size:16px;line-height:24px}
.fb-note::placeholder{color:var(--fb-text-muted);opacity:1}
.fb-acts{display:flex;justify-content:flex-end;gap:var(--garage-control-gap,8px)}
.fb-btn{height:32px;padding:0 var(--garage-box-padding,12px);border:0;border-radius:16px;background:none;color:var(--fb-text)}
.fb-btn.fb-send{background-color:var(--fb-focus);color:var(--fb-surface)}
.fb-btn.fb-send[aria-disabled=true]{background-color:var(--fb-border);cursor:default}
.fb-pop{animation:fb-pop var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.fb-turn{animation:fb-turn var(--garage-duration-long,.9s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.fb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@keyframes fb-pop{from{transform:scale(.4)}}
@keyframes fb-turn{from{transform:rotate(-1turn)}}
@keyframes fb-fade{from{opacity:0}}
@keyframes fb-in{from{opacity:0;transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){
  .fb button,.fb-hint{transition:none}
  .fb-card,.fb-thanks,.fb-pop,.fb-turn{animation:none}
}
:where(.fb-dark .fb,.fb.fb-dark,.fb-dark .fb-theme,.fb-theme.fb-dark,.dark .fb,.dark .fb-theme){
  --fb-text:var(--garage-text-dark,#d1d5db);--fb-text-strong:var(--garage-text-strong-dark,#f9fafb);--fb-text-muted:var(--garage-text-muted-dark,#9ca3af);
  --fb-surface:var(--garage-surface-dark,#1a1b1e);--fb-border:var(--garage-axis-dark,#4b5058);--fb-off:var(--garage-grid-dark,#26282c);--fb-focus:var(--garage-accent-dark,#4f8ff7);
  --fb-tip-bg:var(--garage-tip-bg-dark,#232428);--fb-tip-text:var(--garage-tip-text-dark,#f3f4f6);--fb-tip-border:var(--garage-tip-border-dark,rgba(255,255,255,.08));
}
@media (forced-colors:active){
.fb,.fb-theme{--fb-text:CanvasText!important;--fb-text-strong:CanvasText!important;--fb-text-muted:CanvasText!important;--fb-surface:Canvas!important;--fb-border:CanvasText!important;--fb-off:GrayText!important;--fb-focus:Highlight!important;--fb-tip-bg:Canvas!important;--fb-tip-text:CanvasText!important;--fb-tip-border:CanvasText!important}
.fb{forced-color-adjust:none}
.fb-i:hover,.fb-x:hover,.fb-btn:hover,.fb-reason{background-color:Canvas!important}
.fb-reason{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.fb-i[aria-pressed=true],.fb-reason[aria-pressed=true],.fb-reason[aria-pressed=true] svg{background-color:Highlight!important;color:Canvas!important}
.fb-btn.fb-send[aria-disabled=true]{background-color:GrayText!important}
}
`;
