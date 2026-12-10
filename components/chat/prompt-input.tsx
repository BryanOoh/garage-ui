"use client";
// Prompt input · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/prompt-input

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";

/** idle: ready to send. sending: sent, nothing back yet. streaming: the answer is coming in. */
export type PromptStatus = "idle" | "sending" | "streaming";

/** Every word it shows or says. Screen readers hear all but the placeholder. */
export const PROMPT_INPUT_LABELS = {
  /** The field's name. */
  label: "Message",
  placeholder: "Ask anything",
  /** Said once the field is reached, after its name. */
  hint: "Enter sends, Shift+Enter adds a line.",
  /** The button's name while it sends, and while it stops. */
  send: "Send",
  stop: "Stop",
  /** Said when sending starts, when the answer finishes, and when it was stopped. */
  sent: "Message sent.",
  done: "Answer finished.",
  stopped: "Answer stopped.",
  /** The + button's name, and its menu's. */
  add: "Add",
  /** The menu's first row when you take files. */
  upload: "Upload files",
  /** Said before a picked prompt's name on the button that takes it out ("Remove Eval drop"). */
  remove: "Remove",
  /** The toggle that asks for more thinking. */
  reason: "Reason",
  /** The level button's name, said before the level ("Depth: Standard"), and the slider's. */
  depth: "Depth",
  /** The mic button's name, and its name while it listens. */
  voice: "Dictate",
  voiceStop: "Stop dictating",
  /** Said when listening starts and when it stops. */
  listening: "Listening.",
  heard: "Stopped listening.",
};
export type PromptInputLabels = typeof PROMPT_INPUT_LABELS;

/** One step of the depth picker: how much work the answer should take. */
export type PromptLevel = { id: string; label: string; note?: string };

/** Where a level sits among the levels; an unknown one is the first. */
export const levelIndex = (levels: readonly PromptLevel[], id: string | undefined) => Math.max(0, levels.findIndex((l) => l.id === id));

/**
 * One row of the + menu. With `checked` it is a switch, and the menu stays open
 * when it is pressed; without, an action, and the menu closes. You hold the
 * state: `onSelect` tells you it was pressed. Rows that share a `group` sit
 * under that name. `hint` is shown at the row's end and read as its shortcut;
 * the key itself is yours to handle.
 */
export type PromptMenuItem = { id: string; label: string; icon?: ReactNode; group?: string; hint?: string; checked?: boolean; onSelect?: () => void };

/** A prompt a person picked from your list, shown as a card in the field: its name, a line about it, your icon. */
export type PromptCard = { title: string; note?: string; icon?: ReactNode };

/** What goes with the text when it is sent: whether Reason was on, and the level's id when there are levels. Neither depends on the other. */
export type PromptSent = { reason: boolean; level?: string };
export const sentOf = (on: boolean, levels: readonly PromptLevel[] | undefined, at: number): PromptSent => ({ reason: on, level: levels?.[at]?.id });

/** Where an arrow key, Home or End takes the focus in a menu of `count` rows; any other key leaves it. */
export function menuMove(count: number, at: number, key: string): number {
  if (key === "ArrowDown") return (at + 1) % count;
  if (key === "ArrowUp") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return at;
}

/** Cmd+U on a Mac, Ctrl+U elsewhere: the key that opens the file picker. */
export const isUploadKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }) =>
  (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "u";

/** The line screen readers hear when listening starts or stops, or null. */
export const voiceLine = (was: boolean, now: boolean, t: PromptInputLabels): string | null => (was === now ? null : now ? t.listening : t.heard);

/** Only text that is more than whitespace, and only when nothing is on its way. */
export const canSend = (text: string, status: PromptStatus) => status === "idle" && text.trim() !== "";

/**
 * What a key does in the field. "block" swallows Enter when there is nothing to
 * send, so it neither sends nor adds a line. While an input method is composing
 * (Korean, Japanese), Enter picks the word and nothing else: Safari ends the
 * composition before this keydown, so its keyCode, 229, is the only sign.
 */
export function keyAction(
  e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number },
  status: PromptStatus,
  text: string,
): "send" | "block" | "stop" | null {
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.key === "Enter" && !e.shiftKey) return canSend(text, status) ? "send" : "block";
  if (e.key === "Escape" && status !== "idle") return "stop";
  return null;
}

/** The line screen readers hear when the status changes, or null for nothing to say. */
export function announcement(from: PromptStatus, to: PromptStatus, stopped: boolean, t: PromptInputLabels): string | null {
  if (from === "idle" && to !== "idle") return t.sent;
  if (from !== "idle" && to === "idle") return stopped ? t.stopped : t.done;
  return null;
}

const ARROW = "M8 13V3M3.5 7.5 8 3l4.5 4.5";
const SQUARE = "M5 5h6v6H5z";
const CHEVRON = "M4.5 6.5 8 10l3.5-3.5";
const PLUS = "M8 3v10M3 8h10";
const LOOP = "M8 8C6.8 6.4 5.7 5.5 4.5 5.5a2.5 2.5 0 0 0 0 5C5.7 10.5 6.8 9.6 8 8s2.3-2.5 3.5-2.5a2.5 2.5 0 0 1 0 5C10.3 10.5 9.2 9.6 8 8z";
const CROSS = "M4.5 4.5l7 7M11.5 4.5l-7 7";
const TRAY = "M8 10.5v-8M5 5.5l3-3 3 3M3 10.5v2a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-2";
const MIC = "M8 2.5a2 2 0 0 0-2 2v3a2 2 0 0 0 4 0v-3a2 2 0 0 0-2-2zM4 7.5a4 4 0 0 0 8 0M8 11.5v2";
/** The slider's track, in px. The thumb sits inside it, ring-offset from its edge, so its centre runs from TRACK / 2 to TRACK / 2 from the end. */
const TRACK = 28;
/** Where a stop sits along the track: a fraction of the way between the thumb's first centre, LEAD in, and its last. */
const stopAt = (f: number) => `calc(${TRACK / 2}px + (100% - ${TRACK}px) * ${f})`;
/**
 * The level button's mark: plates stacked one per level, the deepest on top. Each level below the top is a chevron,
 * the top one a whole plate; they light from the bottom up to the level. Centred in a 16px box, 2.5 apart.
 */
export function plates(n: number): string[] {
  // how far a plate's middle drops below its edges, flatter with five or more so they stay 2.5 apart in 14px
  const d = n >= 5 ? 2 : 2.5;
  const s = n > 1 ? Math.min(2.5, (14 - 2 * d) / (n - 1)) : 0;
  // the top plate's middle line, then the stack moved so it sits in the middle of the box
  const top = 12.5 - (n - 1) * s;
  const dy = 8 - (top - d + 12.5 + d) / 2;
  const f = (v: number) => +(v + dy).toFixed(2);
  return Array.from({ length: n }, (_, i) => {
    const y = 12.5 - i * s;
    return i < n - 1 ? `M3 ${f(y)} 8 ${f(y + d)} 13 ${f(y)}` : `M8 ${f(y - d)} 13 ${f(y)} 8 ${f(y + d)} 3 ${f(y)}z`;
  });
}

/** The fill sits ring-offset inside the track, so it is TRACK - 2 x INSET high and fully round. */
const INSET = 2;

/** A number from 0 to 1 that depends only on its inputs, so a cell looks the same on every render. The bar chart's own. */
function noise(i: number, j: number, s: number): number {
  let h = Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(j + 1, 0x165667b1) ^ Math.imul(s + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/**
 * The fill is the bar chart's glow: 4px cells on a 5px grid. `floor` is the share of lit cells at the start of the track;
 * it rises to 1 at the end on `curve`. About one lit cell in `twinkle` twinkles.
 */
const FILL = { size: 4, step: 5, floor: 0.35, curve: 1.2, twinkle: 4 };
/**
 * One cell of the fill, `x`, `y` px from the fill's top start corner; `g` where it sits along the track (0 to 1);
 * whether it is `lit`, its brightness `n` (0 to 1), its `spark` (0 none, 1 pink, 2 hot, 3 violet), and whether it twinkles (`tw`).
 */
type FillCell = { x: number; y: number; g: number; lit: boolean; n: number; spark: number; tw: boolean };

/** The cells for a fill `w` by `h` px with fully round ends. Pure and seeded by each cell's place. Cells that would poke past the round ends are left out. */
export function fillCells(w: number, h: number): { size: number; cells: FillCell[] } {
  const { size, step, floor, curve } = FILL;
  if (w < size || h < size) return { size, cells: [] };
  const cols = Math.floor((w - size) / step) + 1, rows = Math.floor((h - size) / step) + 1;
  const ox = (w - (cols - 1) * step - size) / 2, oy = (h - (rows - 1) * step - size) / 2;
  const r = h / 2;
  const inside = (px: number, py: number) => {
    const cx = px < r ? r : px > w - r ? w - r : px;
    return (px - cx) ** 2 + (py - r) ** 2 <= r * r + 0.5;
  };
  const cells: FillCell[] = [];
  for (let l = 0; l < cols; l++) {
    const x = ox + l * step;
    const g = (x + size / 2) / w;
    const k = floor + (1 - floor) * Math.pow(g, curve);
    for (let row = 0; row < rows; row++) {
      const y = oy + row * step;
      if (![[x, y], [x + size, y], [x, y + size], [x + size, y + size]].every(([px, py]) => inside(px, py))) continue;
      const lit = noise(l, row, 9) <= 0.55 + 0.6 * k;
      const s = noise(row, l, 0);
      // hot now and then anywhere, pink low and middle, violet mostly near the start; the deep end stays blue and cyan
      const spark = !lit ? 0 : s > 0.975 ? 2 : g >= 0.8 ? 0 : s > 0.9 && g < 0.65 ? 1 : s > 0.9 - 0.5 * Math.min(1, Math.max(0, (0.8 - g) / 0.45)) ? 3 : 0;
      cells.push({ x, y, g, lit, n: lit ? noise(row + 3, l + 7, 0) : 0, spark, tw: lit && noise(l + 5, row + 11, 21) < 1 / FILL.twinkle });
    }
  }
  return { size, cells };
}

/** Cells as one SVG path of rounded squares. */
function cellsPath(cells: readonly FillCell[], size: number): string {
  const r = size / 5, e = size - 2 * r;
  let d = "";
  for (const { x, y } of cells) d += `M${x + r} ${y}h${e}q${r} 0 ${r} ${r}v${e}q0 ${r}-${r} ${r}h${-e}q${-r} 0-${r}-${r}v${-e}q0-${r} ${r}-${r}z`;
  return d;
}
const mixed = (a: string, b: string, f: number) => (f <= 0 ? a : f >= 1 ? b : `color-mix(in oklab,${a},${b} ${Math.round(f * 100)}%)`);

/**
 * The depth slider's fill, drawn over the whole track and shown up to the thumb (the CSS clips it at --pi-at),
 * so the colours stay put and a deeper level shows more of them: deep blue to blue by the middle, cyan toward the end.
 * Lit cells vary in brightness and bloom; a few are pink, violet or hot, and a few twinkle. The cells not lit stay as a dim track.
 */
function TrackFill({ wide, id, run }: { wide: number; id: string; run: number }) {
  const h = TRACK - 2 * INSET;
  const { size, cells } = fillCells(wide, h);
  type G = { key: string; fill: string; opacity: string; cells: FillCell[]; lit: boolean };
  const groups = new Map<string, G>();
  const twinkles: FillCell[] = [];
  for (const c of cells) {
    if (c.tw) {
      twinkles.push(c);
      continue;
    }
    let fill: string, opacity: string, key: string;
    if (!c.lit) {
      key = "t";
      fill = "var(--pi-glow-low)";
      opacity = "var(--pi-glow-track)";
    } else {
      const g = Math.round(c.g * 10) / 10, n = Math.round(c.n * 10) / 10;
      key = `${g} ${n} ${c.spark}`;
      fill = c.spark === 2 ? "var(--pi-glow-hot)" : c.spark === 3 ? "var(--pi-glow-violet)" : c.spark === 1 ? "var(--pi-glow-spark)"
        : g < 0.55 ? mixed("var(--pi-glow-low)", "var(--pi-glow-mid)", g / 0.55) : mixed("var(--pi-glow-mid)", "var(--pi-glow-high)", (g - 0.55) / 0.45);
      opacity = `calc(min(1, var(--pi-glow-base) + ${+(0.8 * g).toFixed(2)}) * (var(--pi-glow-floor) + (1 - var(--pi-glow-floor)) * ${n}))`;
      if (c.spark === 3) opacity = `max(var(--pi-glow-floor), ${opacity})`;
    }
    const group = groups.get(key) ?? { key, fill, opacity, cells: [], lit: c.lit };
    group.cells.push(c);
    groups.set(key, group);
  }
  const draw = (gs: G[]) => gs.map((g) => <path key={g.key} d={cellsPath(g.cells, size)} style={{ fill: g.fill, fillOpacity: g.opacity }} />);
  const all = [...groups.values()];
  return (
    <span className="pi-fill" aria-hidden="true">
      {wide > 0 && (
        <svg width={wide} height={h} style={{ width: wide, height: h }} viewBox={`0 0 ${wide} ${h}`}>
          {/* two blooms under the lit cells: a tight one that makes each cell glow, a wide one that lights the track */}
          <filter id={`${id}b`} x="-10%" y="-50%" width="120%" height="200%">
            <feGaussianBlur stdDeviation="2" />
          </filter>
          <filter id={`${id}w`} x="-10%" y="-100%" width="120%" height="300%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
          {draw(all.filter((g) => !g.lit))}
          <use href={`#${id}l`} filter={`url(#${id}w)`} style={{ opacity: "calc(var(--pi-bloom) * var(--pi-e))" }} />
          <use href={`#${id}l`} filter={`url(#${id}b)`} style={{ opacity: "calc(var(--pi-bloom) * var(--pi-e))" }} />
          <g id={`${id}l`}>
            {draw(all.filter((g) => g.lit))}
            {twinkles.map((c, i) => (
              <path key={i} className="pi-twinkle" d={cellsPath([c], size)} style={{ animationDelay: `${-((noise(c.x, c.y, 4) * 1.1).toFixed(2))}s` }} />
            ))}
          </g>
        </svg>
      )}
      {run > 0 && <span key={run} className="pi-run" />}
    </span>
  );
}

export function PromptInput({
  onSubmit,
  onStop,
  status = "idle",
  value,
  defaultValue = "",
  onValueChange,
  maxRows = 8,
  leading,
  toolbar,
  above,
  prompt,
  onPromptClear,
  menu,
  onFiles,
  reason,
  defaultReason,
  onReasonChange,
  levels,
  level,
  defaultLevel,
  onLevelChange,
  onVoice,
  listening = false,
  labels,
  className,
}: {
  /** Called with the text, trimmed, when Enter or Send sends it, and with whether Reason was on and at which level. The field then empties itself, unless you hold `value`. */
  onSubmit: (text: string, sent: PromptSent) => void;
  /** Called by Stop and by Esc while an answer is coming. Without it, Stop shows but does nothing. */
  onStop?: () => void;
  status?: PromptStatus;
  /** The text, when you hold it in your own state. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (text: string) => void;
  /** How many lines it grows to before it scrolls. */
  maxRows?: number;
  /** Your own controls after + and Reason. */
  leading?: ReactNode;
  /** Your own controls after those, such as a model picker. */
  toolbar?: ReactNode;
  /** Yours, over the text: the files a person attached, say. */
  above?: ReactNode;
  /** A prompt the person picked from your list. It shows as a card at the top of the field; put its text in `value`. */
  prompt?: PromptCard;
  /** Called when the person takes the picked prompt out. With it the card has a remove button; clear `prompt`, and the text if you like. */
  onPromptClear?: () => void;
  /** Your rows of the + menu, at the start of the bar, after Upload files when you take files. */
  menu?: readonly PromptMenuItem[];
  /** Called with the files a person picks. With it the menu starts with Upload files, and Cmd or Ctrl with U opens the picker. Show them where you like, in `above` for one. */
  onFiles?: (files: File[]) => void;
  /** Whether Reason is on, when you hold it in your own state. Reason shows when this, `defaultReason` or `onReasonChange` is given. */
  reason?: boolean;
  defaultReason?: boolean;
  onReasonChange?: (on: boolean) => void;
  /** Steps from least to most work, such as Quick, Standard, Deep. With them a button before the mic and Send names the level and opens a slider through them. */
  levels?: readonly PromptLevel[];
  /** The level's id, when you hold it in your own state. */
  level?: string;
  /** The level it starts on; the first when not given. */
  defaultLevel?: string;
  onLevelChange?: (id: string) => void;
  /** Called when the mic is pressed, to start or stop your own speech recognition. With it a mic sits before the button; write what you hear into `value`. */
  onVoice?: () => void;
  /** Whether you are listening: the mic then reads Stop dictating. */
  listening?: boolean;
  labels?: Partial<PromptInputLabels>;
  className?: string;
}) {
  const t = { ...PROMPT_INPUT_LABELS, ...labels };
  const [own, setOwn] = useState(defaultValue);
  const text = value ?? own;
  const setText = (v: string) => {
    if (value === undefined) setOwn(v);
    onValueChange?.(v);
  };
  const [ownLevel, setOwnLevel] = useState(defaultLevel);
  const at = levels ? levelIndex(levels, level ?? ownLevel) : 0;
  const pickLevel = (i: number) => {
    const id = levels![i].id;
    if (level === undefined) setOwnLevel(id);
    onLevelChange?.(id);
  };
  const hasReason = reason !== undefined || defaultReason !== undefined || !!onReasonChange;
  const [ownReason, setOwnReason] = useState(defaultReason ?? false);
  const reasonOn = hasReason && (reason ?? ownReason);
  const setReason = (on: boolean) => {
    if (reason === undefined) setOwnReason(on);
    onReasonChange?.(on);
  };
  const busy = status !== "idle";
  const field = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const id = useId();

  // grows with the text; the CSS caps it at maxRows and scrolls past that
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  // one line when sending starts and one when it stops; a repeat gets a different
  // trailing space so the live region reads it again
  const [said, setSaid] = useState({ line: "", n: 0 });
  const was = useRef(status);
  const stopped = useRef(false);
  useEffect(() => {
    const line = announcement(was.current, status, stopped.current, t);
    if (status === "idle") stopped.current = false;
    was.current = status;
    if (line) setSaid((s) => ({ line, n: s.n + 1 }));
    // t is new each render; only the status matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const heard = useRef(listening);
  useEffect(() => {
    const line = voiceLine(heard.current, listening, t);
    heard.current = listening;
    if (line) setSaid((s) => ({ line, n: s.n + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening]);

  const submit = () => {
    if (!canSend(text, status)) return;
    onSubmit(text.trim(), sentOf(reasonOn, levels, at));
    setText("");
  };
  const stop = () => {
    if (!busy || !onStop) return;
    stopped.current = true;
    onStop();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const act = keyAction({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode }, status, text);
    if (!act) return;
    e.preventDefault();
    if (act === "send") submit();
    if (act === "stop") stop();
  };
  const off = busy ? !onStop : !canSend(text, status);

  return (
    <div
      className={["pi", className].filter(Boolean).join(" ")}
      style={{ "--pi-rows": maxRows } as CSSProperties}
      // a click on the frame around the text goes to the text
      onClick={(e) => e.target === e.currentTarget && field.current?.focus()}
      onKeyDown={(e) => {
        if (!onFiles || !isUploadKey(e)) return;
        e.preventDefault();
        file.current?.click();
      }}
    >
      <style href="pi-prompt-input" precedence="default">{PROMPT_INPUT_CSS}</style>
      {onFiles && (
        <input
          ref={file}
          type="file"
          multiple
          hidden
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) onFiles([...e.target.files]);
            // the same file can be picked again
            e.target.value = "";
          }}
        />
      )}
      {prompt && (
        <div className="pi-card">
          {prompt.icon && <span className="pi-icon" aria-hidden="true">{prompt.icon}</span>}
          <span className="pi-card-text">
            <b>{prompt.title}</b>
            {prompt.note && <small>{prompt.note}</small>}
          </span>
          {onPromptClear && (
            <button
              type="button"
              className="pi-clear"
              aria-label={`${t.remove} ${prompt.title}`}
              onClick={() => {
                onPromptClear();
                field.current?.focus();
              }}
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
                <path d={CROSS} />
              </svg>
            </button>
          )}
        </div>
      )}
      {above && <div className="pi-above">{above}</div>}
      <label htmlFor={id} className="pi-sr">{t.label}</label>
      <textarea
        ref={field}
        id={id}
        className="pi-field"
        rows={1}
        value={text}
        placeholder={t.placeholder}
        aria-describedby={`${id}-hint`}
        enterKeyHint="send"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <span id={`${id}-hint`} className="pi-sr">{t.hint}</span>
      <div className="pi-bar" onClick={(e) => e.target === e.currentTarget && field.current?.focus()}>
        {(onFiles || !!menu?.length) && (
          <AddMenu items={menu ?? []} upload={onFiles ? { label: t.upload, open: () => file.current?.click() } : undefined} word={t.add} id={`${id}-menu`} done={() => field.current?.focus()} />
        )}
        {hasReason && <ReasonToggle on={reasonOn} setOn={setReason} word={t.reason} />}
        {leading && <div className="pi-lead">{leading}</div>}
        {toolbar && <div className="pi-tools">{toolbar}</div>}
        {!!levels?.length && <Depth levels={levels} at={at} pick={pickLevel} word={t.depth} id={`${id}-depth`} />}
        {onVoice && (
          <button type="button" className="pi-mic" aria-label={listening ? t.voiceStop : t.voice} aria-pressed={listening} onMouseDown={(e) => e.preventDefault()} onClick={onVoice}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={MIC} />
            </svg>
          </button>
        )}
        <button
          type="button"
          className="pi-send"
          aria-label={busy ? t.stop : t.send}
          // aria-disabled, not disabled: the button keeps focus when it turns from Stop back to an empty Send
          aria-disabled={off}
          // a pointer leaves the focus, and a phone's keyboard, in the field
          onMouseDown={(e) => e.preventDefault()}
          onClick={busy ? stop : submit}
        >
          <svg viewBox="0 0 16 16" fill={busy ? "currentColor" : "none"} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={busy ? SQUARE : ARROW} />
          </svg>
        </button>
      </div>
      <span role="status" className="pi-sr">{said.line + (said.n % 2 ? " " : "")}</span>
    </div>
  );
}

const NEVER = () => () => {};

/** Something that opens above the field: a press anywhere else, or the focus leaving, closes it; Esc closes it and goes back to what opened it. */
/**
 * Where a panel's left edge goes, in px from the field's inner left edge: lined up with its button's
 * start (or end, with `end`), then held inside the field. Edges are the field's and the button's, from getBoundingClientRect.
 */
export function popoverLeft(field: { left: number; width: number }, button: { left: number; right: number }, width: number, end: boolean): number {
  const want = (end ? button.right - width : button.left) - field.left;
  return Math.max(0, Math.min(want, field.width - width));
}

/** Whether focus left a popover: it moved to something outside it. Focus moving to nothing (Safari, pressing a slider or a button inside) is not leaving. */
export function focusLeft(next: Node | null, box: Node | null): boolean {
  return !!next && !box?.contains(next);
}

/** A button and the panel it opens just above it: the panel lines up with the button's start (`end` lines it up with its end) and stays inside the field. */
function usePopover<T extends HTMLElement>(end = false) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const opener = useRef<T>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const p = panel.current;
    const b = opener.current;
    const f = p?.offsetParent as HTMLElement | null;
    if (!open || !p || !b || !f) return;
    const place = () => {
      const fr = f.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      // start and end are the reading direction's, so they swap on a right-to-left page
      const rtl = getComputedStyle(f).direction === "rtl";
      const inner = { left: fr.left + f.clientLeft, width: f.clientWidth };
      p.style.insetInline = "auto";
      p.style.left = `${popoverLeft(inner, br, p.offsetWidth, end !== rtl)}px`;
      // from the field's inner bottom edge up to the button's top; the CSS adds the gap
      p.style.setProperty("--pi-lift", `${fr.bottom - f.clientTop - br.top}px`);
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open, end]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  // focus moving to something outside closes it; focus moving to nothing does not: Safari drops focus
  // when a slider or a button inside is pressed, and a press outside is already caught above
  const onBlur = (e: FocusEvent) => focusLeft(e.relatedTarget as Node | null, wrap.current) && setOpen(false);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    opener.current?.focus();
  };
  return { open, setOpen, opener, panel, box: { ref: wrap, onBlur, onKeyDown } };
}

/** The + at the start of the bar, and its menu: your rows, in their groups, one level deep. */
function AddMenu({
  items: yours,
  upload,
  word,
  id,
  done,
}: {
  items: readonly PromptMenuItem[];
  upload?: { label: string; open: () => void };
  word: string;
  id: string;
  done: () => void;
}) {
  const { open, setOpen, opener, panel, box } = usePopover<HTMLButtonElement>();
  // the shortcut as this machine writes it; a server cannot know, so it starts as Ctrl
  const mac = useSyncExternalStore(NEVER, () => /Mac|iP(hone|ad)/.test(navigator.platform), () => false);
  type Row = PromptMenuItem & { keys?: string };
  const items: readonly Row[] = upload
    ? [{ id: "pi-upload", label: upload.label, icon: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d={TRAY} /></svg>, hint: mac ? "⌘U" : "Ctrl+U", keys: "Meta+U Control+U", onSelect: upload.open }, ...yours]
    : yours;
  const list = panel;
  // where the focus lands when it opens: the first row, or the last after Arrow Up
  const from = useRef(0);
  const rows = () => [...(list.current?.querySelectorAll<HTMLButtonElement>(".pi-item") ?? [])];
  useEffect(() => {
    if (open) rows().at(from.current)?.focus();
  }, [open]);
  const openAt = (i: number) => {
    from.current = i;
    setOpen(true);
  };
  // rows that follow each other with the same group sit under one name
  const groups: { name?: string; rows: Row[] }[] = [];
  for (const it of items) {
    const last = groups.at(-1);
    if (last && last.name === it.group) last.rows.push(it);
    else groups.push({ name: it.group, rows: [it] });
  }
  const row = (it: Row) => {
    const toggle = it.checked !== undefined;
    return (
      <button
        key={it.id}
        type="button"
        className="pi-item"
        role={toggle ? "menuitemcheckbox" : "menuitem"}
        aria-checked={toggle ? it.checked : undefined}
        aria-keyshortcuts={it.keys ?? it.hint}
        tabIndex={-1}
        onClick={() => {
          it.onSelect?.();
          if (toggle) return;
          setOpen(false);
          done();
        }}
      >
        {it.icon && <span className="pi-icon" aria-hidden="true">{it.icon}</span>}
        <span>{it.label}</span>
        {it.hint && <span className="pi-hint">{it.hint}</span>}
        {toggle && <span className="pi-switch" aria-hidden="true" />}
      </button>
    );
  };
  return (
    <div {...box} className="pi-add">
      <button
        ref={opener}
        type="button"
        className="pi-plus"
        aria-label={word}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => (open ? setOpen(false) : openAt(0))}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          openAt(e.key === "ArrowDown" ? 0 : -1);
        }}
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path d={PLUS} />
        </svg>
        {items.some((it) => it.checked) && <span className="pi-dot" />}
      </button>
      <div
        ref={list}
        id={id}
        className="pi-menu"
        role="menu"
        aria-label={word}
        hidden={!open}
        onKeyDown={(e) => {
          const all = rows();
          const at = all.indexOf(document.activeElement as HTMLButtonElement);
          const to = menuMove(all.length, at, e.key);
          if (to !== at) {
            e.preventDefault();
            all[to]?.focus();
          }
          // Tab moves on, and the menu closes behind it
          if (e.key === "Tab") setOpen(false);
        }}
      >
        {groups.map((g, i) =>
          g.name ? (
            <div key={i} role="group" aria-label={g.name}>
              <div className="pi-group" aria-hidden="true">{g.name}</div>
              {g.rows.map(row)}
            </div>
          ) : (
            g.rows.map(row)
          ),
        )}
      </div>
    </div>
  );
}

/** Reason: a toggle of its own. While it is on a band of light passes over its name, again and again. */
function ReasonToggle({ on, setOn, word }: { on: boolean; setOn: (on: boolean) => void; word: string }) {
  // the loop draws itself only when a person turns Reason on, not when it loads on
  const [drew, setDrew] = useState(false);
  return (
    <button
      type="button"
      className="pi-reason"
      aria-pressed={on}
      onClick={() => {
        setDrew(!on);
        setOn(!on);
      }}
    >
      <svg className={on && drew ? "pi-draw" : undefined} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={LOOP} pathLength={1} />
      </svg>
      <span className={on ? "pi-word pi-sweep" : "pi-word"}>
        {word}
      </span>
    </button>
  );
}

/** The level picker, before the mic and Send: a button that names the level, its bars filled to match, and above the field a panel with a slider through the levels. */
function Depth({ levels, at, pick, word, id }: { levels: readonly PromptLevel[]; at: number; pick: (i: number) => void; word: string; id: string }) {
  const { open, setOpen, opener, panel, box } = usePopover<HTMLButtonElement>(true);
  // the slider's thumb shows a ring only for someone using keys
  const [keys, setKeys] = useState(false);
  const range = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) range.current?.focus();
  }, [open]);
  // the cells are drawn in px for the track's width, and again when it changes
  const slide = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const el = slide.current;
    if (!open || !el) return;
    const measure = () => setWide(Math.max(0, el.clientWidth - 2 * INSET));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);
  // each step up runs a streak of light along the fill to the thumb; a step down only dims
  const [ups, setUps] = useState(0);
  const was = useRef(at);
  useEffect(() => {
    if (open && at > was.current) setUps((u) => u + 1);
    was.current = at;
  }, [at, open]);
  const n = levels.length;
  const cur = levels[at];
  return (
    <div {...box} className="pi-pick" data-keys={keys || undefined}>
      <button
        ref={opener}
        type="button"
        className="pi-depth"
        aria-label={`${word}: ${cur.label}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          // a press from the keyboard has no click count
          setKeys(e.detail === 0);
          setOpen(!open);
        }}
      >
        <svg className={at === n - 1 && n > 1 ? "pi-plates pi-top" : "pi-plates"} viewBox="0 0 16 16" aria-hidden="true" style={at === n - 1 && n > 1 ? { stroke: `url(#${id}-ramp)` } : undefined}>
          {/* at the deepest level the plates run the slider's glow ramp, deep at the bottom to cyan on top */}
          <linearGradient id={`${id}-ramp`} gradientUnits="userSpaceOnUse" x1="0" y1="15" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--pi-glow-low)" }} />
            <stop offset=".55" style={{ stopColor: "var(--pi-glow-mid)" }} />
            <stop offset="1" style={{ stopColor: "var(--pi-glow-high)" }} />
          </linearGradient>
          {plates(n).map((d, i) => <path key={i} className={i > at ? "pi-dim" : undefined} d={d} />)}
        </svg>
        {/* every name sits in one cell and only the current one shows, so the pill is as wide as the longest and keeps its width */}
        <span className="pi-names">
          {levels.map((l, i) => (
            <span key={l.id} className={i === at ? undefined : "pi-ghost"}>
              {l.label}
            </span>
          ))}
        </span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={CHEVRON} />
        </svg>
      </button>
      <div ref={panel} id={id} className="pi-panel" hidden={!open}>
        <div className="pi-stops" aria-hidden="true">
          {/* each name sits over its tick: the ends hold to the edges, the rest are centred */}
          {levels.map((l, i) => (
            <span key={l.id} className={i === at ? "pi-at" : undefined} style={i > 0 && i < n - 1 ? { insetInlineStart: stopAt(i / (n - 1)) } : undefined}>
              {l.label}
            </span>
          ))}
        </div>
        {/* only the deepest level twinkles: the sparkle marks the most the answer can do */}
        <div ref={slide} className={at === n - 1 ? "pi-slide pi-max" : "pi-slide"} style={{ "--pi-at": stopAt(n > 1 ? at / (n - 1) : 1), "--pi-e": n > 1 ? at / (n - 1) : 1 } as CSSProperties}>
          {/* the fill: cells over the whole track, shown from the start up to the thumb */}
          <TrackFill wide={wide} id={`${id}-fill`} run={ups} />
          {/* a tick the fill has reached is hidden: the cells mark it */}
          {n > 1 && levels.map((l, i) => <span key={l.id} className={i <= at ? "pi-tick pi-passed" : "pi-tick"} style={{ insetInlineStart: stopAt(i / (n - 1)) }} />)}
          <input
            ref={range}
            type="range"
            className="pi-range"
            min={0}
            max={n - 1}
            step={1}
            value={at}
            aria-label={word}
            aria-valuetext={cur.label}
            onKeyDown={() => setKeys(true)}
            onChange={(e) => pick(Number(e.target.value))}
          />
          {/* the thumb you see: it rides on --pi-at, so it glides with the fill; the range's own thumb is clear and takes the pointer */}
          <span className="pi-thumb" />
        </div>
        {cur.note && <p className="pi-level">{cur.note}</p>}
      </div>
    </div>
  );
}

// The field is the surface with an axis-gray edge; the one accent is the button
// and the focus ring. Defaults sit in :where() so any class on it (className)
// can set the variables; pi-dark, or a shadcn-style .dark ancestor, switches the
// preset. Text is 16px: below that a phone zooms the page when the field is focused.
export const PROMPT_INPUT_CSS = `
:where(.pi,.pi-theme){
  --pi-surface:var(--garage-surface,#ffffff);--pi-text:var(--garage-text,#374151);--pi-text-muted:var(--garage-text-muted,#6b7280);--pi-text-strong:var(--garage-text-strong,#111827);
  --pi-border:var(--garage-axis,#c4c8cf);--pi-focus:var(--garage-accent,#2563eb);--pi-off:var(--garage-grid,#eceef1);--pi-knob:var(--pi-surface);
  --pi-glow-low:var(--garage-glow-low,#4a45d8);--pi-glow-mid:var(--garage-glow-mid,#5b5ef0);--pi-glow-high:var(--garage-glow-high,#0e9fbf);--pi-glow-spark:var(--garage-glow-spark,#e11d74);--pi-glow-violet:var(--garage-glow-violet,#7c3aed);--pi-glow-hot:var(--garage-glow-hot,#1e1b4b);--pi-glow-base:.5;--pi-glow-floor:.7;--pi-glow-track:.2;--pi-bloom:.55;--pi-twinkle:var(--pi-glow-high);--pi-e-dim:.5;--pi-e-grey:.5;
}
.pi{--pi-on:color-mix(in srgb,var(--pi-focus) 12%,var(--pi-surface));--pi-hover:color-mix(in srgb,var(--pi-text) 8%,var(--pi-off));container-type:inline-size;position:relative;display:grid;gap:var(--garage-control-gap,8px);padding:var(--garage-box-padding,12px);border:var(--garage-stroke-hair,1px) solid var(--pi-border);border-radius:20px;background:var(--pi-surface);color:var(--pi-text);cursor:text;-webkit-tap-highlight-color:transparent}
.pi-item:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--pi-focus);border-radius:var(--garage-radius,8px)}
.pi-plus:focus-visible,.pi-reason:focus-visible,.pi-depth:focus-visible,.pi-mic:focus-visible,.pi-clear:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--pi-focus)}
.pi-send:focus-visible{box-shadow:0 0 0 var(--garage-ring-offset,2px) var(--pi-surface),0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--pi-focus)}
.pi-pick[data-keys] .pi-range:focus-visible~.pi-thumb{box-shadow:0 0 0 var(--garage-ring,2px) var(--pi-focus)}
.pi-above{display:flex;flex-wrap:wrap;gap:var(--garage-control-gap,8px);min-width:0;cursor:default}
.pi-card{display:flex;align-items:center;gap:var(--garage-control-gap,8px);min-width:0;padding:var(--garage-control-gap,8px) var(--garage-control-gap,8px) var(--garage-control-gap,8px) var(--garage-box-padding,12px);border-radius:var(--garage-radius,8px);background:var(--pi-off);cursor:default}
.pi-card:dir(rtl){padding:var(--garage-control-gap,8px) var(--garage-box-padding,12px) var(--garage-control-gap,8px) var(--garage-control-gap,8px)}
.pi-card-text{display:grid;flex:1;min-width:0}
.pi-card b{overflow:hidden;color:var(--pi-text-strong);font-weight:var(--garage-weight-strong,600);text-overflow:ellipsis;white-space:nowrap}
.pi-card small{overflow:hidden;color:var(--pi-text-muted);font-size:12px;line-height:16px;text-overflow:ellipsis;white-space:nowrap}
.pi-clear{display:grid;place-items:center;flex:none;box-sizing:border-box;width:32px;height:32px;margin:0;padding:0;border:0;border-radius:16px;background:none;color:var(--pi-text-muted);cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.pi-clear:hover{background-color:var(--pi-hover)}
.pi-clear svg{width:16px;height:16px;stroke-width:var(--garage-stroke-line,1.5px)}
.pi-field{display:block;box-sizing:border-box;width:100%;min-width:0;max-height:calc(var(--pi-rows) * 1lh);margin:0 0 var(--garage-control-gap,8px);padding:0;border:0;outline:none;resize:none;overflow-y:auto;scrollbar-width:none;background:transparent;color:inherit;font:inherit;font-size:16px;font-weight:var(--garage-weight,400);line-height:24px;overflow-wrap:anywhere}
.pi-field::-webkit-scrollbar{display:none}
.pi-field::placeholder{color:var(--pi-text-muted);opacity:1}
.pi-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--garage-control-gap,8px);min-width:0;cursor:default}
.pi-lead,.pi-tools{display:flex;align-items:center;gap:var(--garage-control-gap,8px);min-width:0}
.pi-bar button{box-sizing:border-box;margin:0;font:inherit;cursor:pointer;outline:none}
.pi-bar svg{flex:none;width:16px;height:16px}
.pi-send{display:grid;place-items:center;flex:none;width:32px;height:32px;padding:0;border:0;border-radius:16px;background:var(--pi-focus);color:var(--pi-surface);transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.pi-send[aria-disabled=true]{background-color:var(--pi-border);cursor:default}
.pi-send svg{stroke-width:var(--garage-stroke-strong,2px)}
.pi-plus,.pi-reason,.pi-depth{border:var(--garage-stroke-hair,1px) solid transparent;border-radius:16px;background:var(--pi-off);color:var(--pi-text);transition:background-color var(--garage-duration-state,.15s) ease}
.pi-plus:hover,.pi-plus[aria-expanded=true],.pi-reason:hover,.pi-depth:hover,.pi-depth[aria-expanded=true]{background-color:var(--pi-hover)}
.pi-plus,.pi-mic{position:relative;display:grid;place-items:center;flex:none;width:32px;height:32px;padding:0}
.pi-plus svg,.pi-mic svg{stroke-width:var(--garage-stroke-line,1.5px)}
.pi-plus svg{transition:transform var(--garage-duration-state,.15s) ease}
.pi-plus[aria-expanded=true] svg{transform:rotate(45deg)}
.pi-dot{position:absolute;top:0;inset-inline-end:0;box-sizing:border-box;width:var(--garage-swatch,8px);height:var(--garage-swatch,8px);border:var(--garage-stroke-hair,1px) solid var(--pi-surface);border-radius:50%;background:var(--pi-focus)}
.pi-add,.pi-pick{flex:none}
.pi-mic{border:0;border-radius:16px;background:none;color:var(--pi-text);transition:background-color var(--garage-duration-state,.15s) ease,color var(--garage-duration-state,.15s) ease}
.pi-mic:hover{background-color:var(--pi-off)}
.pi-bar .pi-pick,.pi-bar .pi-mic,.pi-bar .pi-send{margin-inline-start:auto}
.pi-bar .pi-pick~.pi-mic,.pi-bar .pi-pick~.pi-send,.pi-bar .pi-mic~.pi-send{margin-inline-start:0}
.pi-mic[aria-pressed=true]{color:var(--pi-focus)}
.pi-mic[aria-pressed=true] svg{animation:pi-pulse var(--garage-duration-pulse,1.1s) ease-in-out infinite alternate}
@keyframes pi-pulse{from{opacity:var(--garage-pulse,.35)}}
.pi-menu,.pi-panel{position:absolute;bottom:calc(var(--pi-lift,100%) + var(--garage-control-gap,8px));z-index:1;box-sizing:border-box;border:var(--garage-stroke-hair,1px) solid var(--pi-border);border-radius:20px;background:var(--pi-surface);color:var(--pi-text);box-shadow:var(--garage-shadow,0 8px 24px -8px rgba(0,0,0,.24));cursor:default}
.pi-menu{inset-inline-start:0;display:grid;width:min(240px,100%);padding:var(--garage-control-gap,8px)}
.pi-menu[hidden]{display:none}
.pi-group{padding:var(--garage-control-gap,8px) var(--garage-control-gap,8px) var(--garage-tip-gap,4px);color:var(--pi-text-muted);font-size:12px;line-height:16px}
.pi-menu .pi-item{display:flex;align-items:center;gap:var(--garage-control-gap,8px);width:100%;min-height:32px;padding:var(--garage-tip-gap,4px) var(--garage-control-gap,8px);border:0;border-radius:var(--garage-radius,8px);background:none;color:inherit;text-align:start}
.pi-item:hover,.pi-item:focus-visible{background-color:var(--pi-off)}
.pi-icon{display:grid;place-items:center;flex:none;width:16px;height:16px;color:var(--pi-text-muted)}
.pi-icon svg{width:16px;height:16px;stroke-width:var(--garage-stroke-line,1.5px)}
.pi-hint{margin-inline-start:auto;color:var(--pi-text-muted);font-size:12px}
.pi-switch{display:flex;flex:none;box-sizing:border-box;width:28px;height:16px;margin-inline-start:auto;padding:var(--garage-ring-offset,2px);border-radius:var(--garage-radius,8px);background:var(--pi-text-muted);transition:background-color var(--garage-duration-state,.15s) ease}
.pi-switch::after{content:"";width:12px;height:12px;border-radius:50%;background:var(--pi-knob)}
.pi-item[aria-checked=true] .pi-switch{justify-content:flex-end;background:var(--pi-focus)}
.pi-reason,.pi-depth{display:flex;align-items:center;gap:var(--garage-control-gap,8px);flex:none;height:32px;padding:0 var(--garage-box-padding,12px)}
.pi-reason svg{color:var(--pi-text-muted);stroke-width:var(--garage-stroke-line,1.5px)}
.pi-reason[aria-pressed=true]{background-color:var(--pi-on)}
.pi-reason[aria-pressed=true]:hover{background-color:color-mix(in srgb,var(--pi-text) 8%,var(--pi-on))}
.pi-reason[aria-pressed=true] svg{color:var(--pi-focus);stroke-width:var(--garage-stroke-strong,2px)}
.pi-reason[aria-pressed=true] .pi-word{color:var(--pi-text-strong)}
.pi-depth{padding-inline-end:var(--garage-control-gap,8px)}
.pi-names{display:grid;text-align:start}
.pi-names>span{grid-area:1/1}
.pi-ghost{visibility:hidden}
.pi-depth svg:last-child{margin-inline-start:calc(0px - var(--garage-tip-gap,4px));color:var(--pi-text-muted);stroke-width:var(--garage-stroke-line,1.5px)}
.pi-plates{fill:none;stroke:var(--pi-text-muted);stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.pi-plates .pi-dim{stroke:var(--pi-border)}
.pi-reason[aria-pressed=true] .pi-sweep{background:linear-gradient(to right,var(--pi-text-strong) 34%,var(--pi-focus) 46%,var(--pi-focus) 54%,var(--pi-text-strong) 66%) 100% 0/300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:pi-sweep calc(var(--garage-duration-pulse,1.1s) * 2) ease-in-out infinite}
.pi-reason[aria-pressed=true] .pi-sweep:dir(rtl){animation-direction:reverse}
@keyframes pi-sweep{from{background-position:100% 0}70%,to{background-position:0 0}}
.pi-reason .pi-draw path{animation:pi-draw var(--garage-duration-long,.9s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) backwards}
@keyframes pi-draw{from{stroke-dasharray:1 1;stroke-dashoffset:1}to{stroke-dasharray:1 1;stroke-dashoffset:0}}
.pi-panel{inset-inline-end:0;display:grid;gap:var(--garage-box-padding,12px);width:min(320px,100%);padding:var(--garage-box-padding,12px) var(--garage-legend-space,16px)}
.pi-panel[hidden]{display:none}
.pi-stops{position:relative;height:16px;color:var(--pi-text-muted);font-size:12px;line-height:16px;white-space:nowrap}
.pi-stops>span{position:absolute;top:0;transform:translateX(-50%)}
.pi-stops>span:dir(rtl){transform:translateX(50%)}
.pi-stops>:first-child{inset-inline-start:0;transform:none}
.pi-stops>:last-child{inset-inline-end:0;transform:none}
.pi-stops .pi-at{color:var(--pi-text);font-weight:var(--garage-weight-strong,600)}
.pi-slide{position:relative;height:28px;border-radius:14px;background:var(--pi-off);transition:--pi-at var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)),--pi-e var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
@property --pi-at{syntax:"<length-percentage>";inherits:true;initial-value:14px}
@property --pi-e{syntax:"<number>";inherits:true;initial-value:1}
.pi-fill{position:absolute;inset:var(--garage-ring-offset,2px);border-radius:12px;overflow:hidden;clip-path:inset(0 calc(100% + 2px - var(--pi-at)) 0 0);pointer-events:none}
.pi-fill:dir(rtl){clip-path:inset(0 0 0 calc(100% + 2px - var(--pi-at)))}
.pi-run{position:absolute;top:0;bottom:0;inset-inline-start:calc(var(--pi-at) - var(--garage-ring-offset,2px) - 64px);width:64px;background:linear-gradient(to right,transparent,var(--pi-twinkle));mix-blend-mode:plus-lighter;opacity:0;animation:pi-run var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.pi-run:dir(rtl){background:linear-gradient(to left,transparent,var(--pi-twinkle))}
@keyframes pi-run{from,to{opacity:0}30%{opacity:1}}
.pi-fill svg{display:block;filter:brightness(calc(var(--pi-e-dim) + (1 - var(--pi-e-dim)) * var(--pi-e))) saturate(calc(var(--pi-e-grey) + (1 - var(--pi-e-grey)) * var(--pi-e)))}
.pi-fill:dir(rtl) svg{transform:scaleX(-1)}
.pi-twinkle{fill:var(--pi-glow-mid)}
.pi-max .pi-twinkle{fill:var(--pi-twinkle);animation:pi-twinkle var(--garage-duration-pulse,1.1s) ease-in-out infinite}
@keyframes pi-twinkle{0%,100%{fill-opacity:.1}50%{fill-opacity:1}}
.pi-thumb{position:absolute;top:var(--garage-ring-offset,2px);inset-inline-start:var(--pi-at);box-sizing:border-box;width:24px;height:24px;border:var(--garage-stroke-hair,1px) solid var(--pi-text-muted);border-radius:50%;background:var(--pi-knob);transform:translateX(-50%);pointer-events:none}
.pi-thumb:dir(rtl){transform:translateX(50%)}
.pi-tick{position:absolute;top:50%;width:4px;height:4px;border-radius:50%;background:var(--pi-border);transform:translate(-50%,-50%)}
.pi-tick:dir(rtl){transform:translate(50%,-50%)}
.pi-passed{visibility:hidden}
.pi-range{-webkit-appearance:none;appearance:none;position:absolute;inset:0;box-sizing:border-box;width:100%;height:100%;margin:0;padding:0 var(--garage-ring-offset,2px);border-radius:14px;background:none;cursor:pointer;outline:none}
.pi-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:24px;height:24px;border:0;background:none}
.pi-range::-moz-range-thumb{width:24px;height:24px;border:0;background:none}
.pi-level{margin:0;color:var(--pi-text-muted)}
.pi-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@container (max-width:320px){
  .pi-reason:has(~.pi-pick),.pi-reason~.pi-pick .pi-depth{padding-inline:var(--garage-control-gap,8px)}
  .pi-reason~.pi-pick .pi-depth>:not(.pi-plates){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
}
@media (prefers-reduced-motion:reduce){
  .pi-bar button,.pi-plus svg,.pi-switch,.pi-clear{transition:none}
  .pi-mic[aria-pressed=true] svg{animation:none}
  .pi-reason[aria-pressed=true] .pi-sweep{animation:none;background:none;color:var(--pi-text-strong)}
  .pi-reason .pi-draw path{animation:none}
  .pi-slide{transition:none}
  .pi-max .pi-twinkle{animation:none}
  .pi-run{display:none}
}
:where(.pi-dark .pi,.pi.pi-dark,.pi-dark .pi-theme,.pi-theme.pi-dark,.dark .pi,.dark .pi-theme){
  --pi-surface:var(--garage-surface-dark,#1a1b1e);--pi-text:var(--garage-text-dark,#d1d5db);--pi-text-muted:var(--garage-text-muted-dark,#9ca3af);--pi-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --pi-border:var(--garage-axis-dark,#4b5058);--pi-focus:var(--garage-accent-dark,#4f8ff7);--pi-off:var(--garage-grid-dark,#26282c);--pi-knob:var(--pi-text-strong);
  --pi-glow-low:var(--garage-glow-low-dark,#3536a8);--pi-glow-mid:var(--garage-glow-mid-dark,#6d86f6);--pi-glow-high:var(--garage-glow-high-dark,#67d4f0);--pi-glow-spark:var(--garage-glow-spark-dark,#f08bd0);--pi-glow-violet:var(--garage-glow-violet-dark,#8b7cf6);--pi-glow-hot:var(--garage-glow-hot-dark,#eaf6ff);--pi-glow-base:.28;--pi-glow-floor:.7;--pi-glow-track:.26;--pi-e-dim:.4;--pi-e-grey:.45;--pi-bloom:1;--pi-twinkle:color-mix(in oklab,var(--pi-glow-high),#fff 85%);
}
@media (forced-colors:active){
.pi,.pi-theme{--pi-surface:Canvas!important;--pi-text:CanvasText!important;--pi-text-muted:CanvasText!important;--pi-text-strong:CanvasText!important;--pi-border:CanvasText!important;--pi-focus:Highlight!important;--pi-off:GrayText!important;--pi-knob:Canvas!important;--pi-glow-low:Highlight!important;--pi-glow-mid:Highlight!important;--pi-glow-high:Highlight!important;--pi-glow-spark:Highlight!important;--pi-glow-violet:Highlight!important;--pi-glow-hot:Highlight!important;--pi-twinkle:Highlight!important}
.pi{forced-color-adjust:none}
.pi-plus,.pi-mic,.pi-reason,.pi-depth,.pi-clear,.pi-card,.pi-menu .pi-item{background-color:Canvas!important}
.pi-plus,.pi-reason,.pi-depth{border-color:CanvasText!important}
.pi-card{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.pi-send[aria-disabled=true]{background-color:GrayText!important}
.pi-fill{background:Highlight}
.pi-fill svg,.pi-run{display:none}
.pi-top{stroke:Highlight!important}
}
`;
