"use client";
// Attachment · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/attachment

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";

/** uploading: on its way, with progress from 0 to 1. done: there. error: it did not get there, and can be tried again. */
export type AttachmentStatus = "uploading" | "done" | "error";

/** One file in the row. You hold the list: the component uploads nothing and reads no file. */
export type AttachmentFile = {
  id: string;
  name: string;
  /** In bytes. */
  size?: number;
  /** The MIME type, if you have it: it picks the mark when the name has no extension. */
  type?: string;
  status?: AttachmentStatus;
  /** From 0 to 1, while it uploads. */
  progress?: number;
  /** An image's preview, as a URL you made. Without it an image shows its mark. */
  thumb?: string;
};

/** Every word it shows or says. {n} is a count, {name} a file's name. */
export const ATTACHMENT_LABELS = {
  /** The row's name. */
  list: "Attached files",
  /** Shown in the row while files are dragged over the field. */
  drop: "Drop to attach",
  dropMany: "Drop to attach {n} files",
  /** Beside it, how many are already attached. */
  attached: "{n} attached",
  /** The line under a name while it uploads, before its percent. */
  uploading: "Uploading",
  failed: "Didn't upload",
  retry: "Retry",
  /** Said before a file's name on its remove button ("Remove Lease renewal.pdf"). */
  remove: "Remove",
  /** The button that holds the files a row has no room for, and its name once opened. */
  more: "Show {n} more files",
  less: "Less",
  lessName: "Show fewer files",
  /** Said when files start, finish, fail and go. */
  started: "Uploading {name}.",
  startedMany: "Uploading {n} files.",
  done: "{name} uploaded.",
  doneMany: "{n} files uploaded.",
  doneSome: "{ok} of {n} files uploaded.",
  error: "{name} didn't upload.",
  removed: "{name} removed.",
};
export type AttachmentLabels = typeof ATTACHMENT_LABELS;

const say = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

/** The part after the last dot, in capitals, or "" when there is none. */
export const extension = (name: string) => (/\.([^./\s]+)$/.exec(name)?.[1] ?? "").toUpperCase();

export type FileKind = "text" | "sheet" | "image" | "archive" | "code" | "file";
const KINDS: Record<Exclude<FileKind, "file">, string[]> = {
  image: ["PNG", "JPG", "JPEG", "GIF", "WEBP", "HEIC", "AVIF", "SVG"],
  sheet: ["XLS", "XLSX", "CSV", "TSV", "NUMBERS", "ODS"],
  archive: ["ZIP", "RAR", "7Z", "GZ", "TAR"],
  code: ["JSON", "JS", "TS", "TSX", "JSX", "HTML", "CSS", "PY", "MD", "YML", "YAML", "XML", "SQL"],
  text: ["PDF", "DOC", "DOCX", "TXT", "RTF", "PAGES", "KEY", "PPT", "PPTX", "ODT"],
};
const MIMES: [FileKind, RegExp][] = [
  ["image", /^image\//],
  ["sheet", /sheet|excel|csv/],
  ["archive", /zip|compress|tar|rar/],
  ["code", /json|javascript|typescript|html|css|xml|python|sql|markdown|yaml/],
  ["text", /pdf|word|rtf|presentation/],
];
/** Which mark a file gets: from its extension, then its MIME type (all a drag shows of a file before it lands). */
export function fileKind(name: string, type = ""): FileKind {
  const e = extension(name);
  for (const [kind, exts] of Object.entries(KINDS)) if (exts.includes(e)) return kind as FileKind;
  for (const [kind, re] of MIMES) if (re.test(type)) return kind;
  if (type.startsWith("text/")) return "text";
  return "file";
}

/** 2150 -> "2 KB", 1258291 -> "1.2 MB": one decimal under 10 MB, none above. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / 1024 ** 2;
  return mb < 10 ? `${mb.toFixed(1)} MB` : mb < 1024 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(1)} GB`;
}

/**
 * Which chips stay in one row of `room` px: each takes its full width and `gap`, and once any must go, `more` px are
 * kept for the button that holds the rest. Files that are done go first, oldest first, then uploads, oldest first, so
 * what just arrived and what is still moving stay in view. A file that failed never goes: its Retry stays in reach.
 */
export function fold(widths: readonly number[], status: readonly AttachmentStatus[], room: number, gap: number, more: number): boolean[] {
  const shown = widths.map(() => true);
  const used = () => widths.reduce((a, w, i) => a + (shown[i] ? w + gap : 0), -gap);
  if (used() <= room) return shown;
  for (const which of ["done", "uploading"] as const)
    for (let i = 0; i < widths.length && used() + gap + more > room; i++) if (status[i] === which) shown[i] = false;
  return shown;
}

/** What screen readers hear when the list changes, or null. Started, failed and removed files are named; the end of a batch is counted. */
export function announce(before: readonly AttachmentFile[], after: readonly AttachmentFile[], t: AttachmentLabels): string | null {
  const was = new Map(before.map((f) => [f.id, f.status ?? "done"]));
  const now = new Set(after.map((f) => f.id));
  const lines: string[] = [];
  const started = after.filter((f) => (f.status ?? "done") === "uploading" && was.get(f.id) !== "uploading");
  if (started.length === 1) lines.push(say(t.started, { name: started[0].name }));
  else if (started.length > 1) lines.push(say(t.startedMany, { n: started.length }));
  for (const f of after) if (f.status === "error" && was.has(f.id) && was.get(f.id) !== "error") lines.push(say(t.error, { name: f.name }));
  for (const f of before) if (!now.has(f.id)) lines.push(say(t.removed, { name: f.name }));
  // a batch ends when the last upload settles
  const busy = (l: readonly AttachmentFile[]) => l.some((f) => f.status === "uploading");
  if (busy(before) && !busy(after) && after.length) {
    const ok = after.filter((f) => f.status !== "error").length;
    if (ok === after.length) lines.push(after.length === 1 ? say(t.done, { name: after[0].name }) : say(t.doneMany, { n: ok }));
    else if (ok > 0) lines.push(say(t.doneSome, { ok, n: after.length }));
  }
  return lines.length ? lines.join(" ") : null;
}

/** Whether a drag carries files (not text or a link from the page). */
export const carriesFiles = (types: readonly string[] | DOMStringList | undefined) => !!types && Array.from(types as ArrayLike<string>).includes("Files");

/** The whole spread of the arrival's stagger, however many files land: the last one starts this much later. */
const STAGGER_MS = 80;
/** The fan of cards in the drop hint, one per file in hand: how far apart they sit and how far each turns. */
const FAN_STEP = 6;
const FAN_DEG = 12;
/** At most this many cards: a bigger handful is still four cards and a count. */
const FAN_MAX = 4;

type Point = { x: number; y: number };
/** Where files came from: the point they were let go, and the cards they were in the hint, if they were. */
type From = Point & { cards?: { at: Point; turn: number }[] };
/** What the drop wrapper shares with the row: the kinds of the files over it, where the last ones came from (read once), its words, its status line. */
type Shared = { dragging: FileKind[]; take: () => From | null; labels?: Partial<AttachmentLabels>; say: (line: string) => void };
const DropContext = createContext<Shared | null>(null);

const PAGE = "M4 1.75h5l3 3v9.5H4zM9 1.75v3h3";
const MARKS: Record<FileKind, string> = {
  text: PAGE + "M6 8h4M6 10.5h4",
  sheet: PAGE + "M5.75 7.25h4.5v5h-4.5zM5.75 9.75h4.5M8 7.25v5",
  image: "M2.5 3.5h11v9h-11zM2.5 11l3.5-3.5 3 3 1.5-1.5 3 3M10.25 5.75h.01",
  archive: PAGE + "M7 1.75v1M8 3.25v1M7 4.75v1M8 6.25v1M6.75 9h2.5v3h-2.5z",
  code: PAGE + "M7 8.25 5.75 10 7 11.75M9 8.25 10.25 10 9 11.75",
  file: PAGE,
};
const CROSS = "M4.5 4.5l7 7M11.5 4.5l-7 7";
const ALERT = "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5.25v3.25M8 10.75h.01";
const CHECK = "M4 8.5l2.5 2.5L12 5.5";
const Mark = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** A time token in ms, read from the element so a theme that changes it moves the script too. */
function ms(el: Element, name: string, fallback: number): number {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : n * 1000) : fallback;
}

export type AttachmentDropProps = {
  /** Called with the files a person drops. Show them in <Attachments> and start your upload here. */
  onFiles: (files: File[]) => void;
  /** Your composer, with <Attachments> in it: the Prompt input with the row in its above slot, say. */
  children: ReactNode;
  /** While true, a drop is not taken and nothing lights. */
  disabled?: boolean;
  labels?: Partial<AttachmentLabels>;
  /** Added to the wrapper. Add at-dark for the dark preset, or your own theme class. */
  className?: string;
};

/**
 * Wraps your composer and takes files dropped on it. While files are dragged over the page its edge turns dashed;
 * over it, the edge takes the accent and the row says how many will land. Files that land fly from where they were
 * let go; files picked with a button fly from that button. It holds the screen-reader line for the row too.
 */
export function AttachmentDrop({ onFiles, children, disabled, labels, className }: AttachmentDropProps) {
  const [dragging, setDragging] = useState<FileKind[]>([]);
  const [armed, setArmed] = useState(false);
  const [line, setLine] = useState("");
  const from = useRef<From | null>(null);
  const pressed = useRef<Point | null>(null);
  const over = useRef(0);

  // While files cross the page, the field says it takes them; a drop that misses it must not open the file in the tab
  useEffect(() => {
    if (disabled) return;
    let n = 0;
    const enter = (e: globalThis.DragEvent) => {
      if (carriesFiles(e.dataTransfer?.types) && n++ === 0) setArmed(true);
    };
    const leave = () => {
      if (--n > 0) return;
      n = 0;
      setArmed(false);
    };
    const end = (e: globalThis.DragEvent) => {
      if (carriesFiles(e.dataTransfer?.types)) e.preventDefault();
      if (e.type !== "drop") return;
      n = 0;
      setArmed(false);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", end);
      window.removeEventListener("drop", end);
    };
  }, [disabled]);

  const accepts = (e: DragEvent) => !disabled && carriesFiles(e.dataTransfer.types);
  // the middle of the button that was pressed last, so files picked through it fly from it
  const press = (target: EventTarget) => {
    const el = target instanceof Element ? (target.closest("button,[role=menuitem],textarea,input") ?? target) : null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    pressed.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  // where the files that just arrived came from, once: a later change to the list flies nothing
  const take = () => {
    const at = from.current;
    from.current = null;
    return at;
  };

  return (
    <div
      className={`at-theme at-drop${className ? ` ${className}` : ""}`}
      data-armed={armed && !dragging.length ? "" : undefined}
      data-over={dragging.length ? "" : undefined}
      onPointerDownCapture={(e) => press(e.target)}
      onKeyDownCapture={(e) => press(e.target)}
      onChangeCapture={(e) => {
        if (e.target instanceof HTMLInputElement && e.target.type === "file") from.current = pressed.current;
      }}
      onDragEnter={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        // a drag shows each file's type, not its name: enough for the card it gets in the hint
        const kinds = Array.from(e.dataTransfer.items).filter((i) => i.kind === "file").map((i) => fileKind("", i.type));
        if (over.current++ === 0) setDragging(kinds.length ? kinds : ["file"]);
      }}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        if (--over.current > 0) return;
        over.current = 0;
        setDragging([]);
      }}
      onDrop={(e) => {
        over.current = 0;
        setDragging([]);
        if (!accepts(e)) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files);
        if (!files.length) return;
        // each file flies out of its own card in the hint, read before the hint goes
        const cards = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".at-fan > span"), (c) => {
          const r = c.getBoundingClientRect();
          return { at: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, turn: Number(c.dataset.turn) || 0 };
        });
        from.current = { x: e.clientX, y: e.clientY, cards: cards.length ? cards : undefined };
        onFiles(files);
      }}
    >
      <style href="at-attachment" precedence="default">{ATTACHMENT_CSS}</style>
      <DropContext.Provider value={{ dragging, take, labels, say: setLine }}>{children}</DropContext.Provider>
      <p className="at-sr" role="status" aria-live="polite">
        {line}
      </p>
    </div>
  );
}

export type AttachmentsProps = {
  /** The files, in the order they were added. */
  files: readonly AttachmentFile[];
  /** Called with a file's id when its remove button is pressed. Without it there is no remove button. */
  onRemove?: (id: string) => void;
  /** Called with a failed file's id when Retry is pressed. Without it a failed file only says so. */
  onRetry?: (id: string) => void;
  labels?: Partial<AttachmentLabels>;
  /** Added to the row. Add at-dark for the dark preset, or your own theme class. */
  className?: string;
};

/**
 * The attached files as one row of chips: a mark or a preview, the name, and a line that says how far the upload is,
 * with a line growing along the chip's foot as it goes. What the row has no room for waits behind "+N". Put it in the
 * Prompt input's above slot, inside <AttachmentDrop>.
 */
export function Attachments({ files, onRemove, onRetry, labels, className }: AttachmentsProps) {
  const drop = useContext(DropContext);
  const t = { ...ATTACHMENT_LABELS, ...drop?.labels, ...labels };
  const kinds = drop?.dragging ?? [];
  const dragging = kinds.length;
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const row = useRef<HTMLUListElement>(null);
  const seen = useRef<Set<string> | null>(null);
  const before = useRef<readonly AttachmentFile[]>(files);
  const refocus = useRef<string | null>(null);

  // the screen-reader line: through the drop wrapper when there is one, so it outlives the last chip.
  // A file that lands turns its mark over to a check and back.
  useEffect(() => {
    if (before.current === files) return;
    const line = announce(before.current, files, { ...ATTACHMENT_LABELS, ...drop?.labels, ...labels });
    const was = new Map(before.current.map((f) => [f.id, f.status ?? "done"]));
    before.current = files;
    if (line) (drop?.say ?? setOwn)(line);
    const ul = row.current;
    if (!ul || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const turn = ms(ul, "--garage-duration-move", 500);
    const hold = ms(ul, "--garage-delay-late", 600);
    const settle = getComputedStyle(ul).getPropertyValue("--garage-ease-settle").trim() || "cubic-bezier(.22,1,.36,1)";
    const at = (deg: number) => ({ transform: `perspective(200px) rotateY(${deg}deg)`, easing: settle });
    for (const f of files) {
      if (was.get(f.id) !== "uploading" || (f.status ?? "done") !== "done") continue;
      const mark = ul.querySelector(`:scope > [data-id="${CSS.escape(f.id)}"]:not([data-fold]) .at-mark`);
      const all = turn * 2 + hold;
      mark?.animate([{ ...at(0), offset: 0 }, { ...at(180), offset: turn / all }, { ...at(180), offset: (turn + hold) / all }, { ...at(360), offset: 1 }], all);
    }
  }, [files, drop, labels]);

  // fold what does not fit, measured before paint and again whenever the row's width changes
  useLayoutEffect(() => {
    const ul = row.current;
    if (!ul) return;
    const measure = () => {
      // while files are over the field the hint is the whole row, and the chips keep their fold for after
      if (dragging) return;
      const chips = Array.from(ul.querySelectorAll<HTMLElement>(":scope > .at-chip"));
      const more = ul.querySelector<HTMLElement>(":scope > .at-fold");
      chips.forEach((c) => c.removeAttribute("data-fold"));
      more?.removeAttribute("data-fold");
      if (open) return setHidden((h) => (h.length ? [] : h));
      const gap = parseFloat(getComputedStyle(ul).columnGap) || 0;
      // each chip at its full width: a chip folds before any is squeezed and its name cut short
      ul.setAttribute("data-measure", "");
      const widths = chips.map((c) => c.offsetWidth);
      ul.removeAttribute("data-measure");
      const shown = fold(widths, chips.map((c) => (c.dataset.status ?? "done") as AttachmentStatus), ul.clientWidth, gap, more?.offsetWidth ?? 0);
      chips.forEach((c, i) => !shown[i] && c.setAttribute("data-fold", ""));
      const ids = chips.filter((_, i) => !shown[i]).map((c) => c.dataset.id!);
      if (!ids.length) more?.setAttribute("data-fold", "");
      setHidden((h) => (h.join("\n") === ids.join("\n") ? h : ids));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ul);
    return () => ro.disconnect();
  }, [files, open, dragging, hidden.length]);

  // files that arrive fly from where they were dropped or picked; on first render they are simply there
  useLayoutEffect(() => {
    const ul = row.current;
    const known = seen.current;
    seen.current = new Set(files.map((f) => f.id));
    const fresh = known ? files.filter((f) => !known.has(f.id)) : [];
    // the point is taken only once new files are here, so a render in between does not use it up
    const at = fresh.length ? drop?.take() : null;
    if (!ul || !at || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const scale = ul.offsetWidth / (ul.getBoundingClientRect().width || 1);
    const settle = getComputedStyle(ul).getPropertyValue("--garage-ease-settle").trim() || "cubic-bezier(.22,1,.36,1)";
    const duration = ms(ul, "--garage-duration-move", 500);
    let intoMore = false;
    const cards = at.cards;
    fresh.forEach((f, i) => {
      const card = cards?.[Math.min(i, cards.length - 1)];
      const start = card?.at ?? at;
      let el: HTMLElement | null = ul.querySelector(`:scope > [data-id="${CSS.escape(f.id)}"]`);
      if (el?.hasAttribute("data-fold")) {
        if (intoMore) return;
        intoMore = true;
        el = ul.querySelector(":scope > .at-fold");
      }
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = (start.x - r.left - r.width / 2) * scale;
      const dy = (start.y - r.top - r.height / 2) * scale;
      // out of a card it is already in sight, so it only travels; from a bare point it also fades in
      el.animate([{ transform: `translate(${dx}px,${dy}px) scale(.4) rotate(${card?.turn ?? 0}deg)`, opacity: card ? 1 : 0 }, { opacity: 1, offset: 0.25 }, { transform: "none", opacity: 1 }], {
        duration,
        delay: fresh.length > 1 ? (i / (fresh.length - 1)) * STAGGER_MS : 0,
        easing: settle,
        fill: "backwards",
      });
    });
  }, [files, drop]);

  // after a remove, the focus goes to the next chip's remove button, or the one before; to +N if that one is folded
  useEffect(() => {
    const id = refocus.current;
    refocus.current = null;
    const ul = row.current;
    if (!id || !ul) return;
    const chip = ul.querySelector<HTMLElement>(`:scope > [data-id="${CSS.escape(id)}"]`);
    (chip && !chip.hasAttribute("data-fold") ? chip.querySelector<HTMLElement>(".at-x") : ul.querySelector<HTMLElement>(".at-more"))?.focus();
  }, [files]);

  const remove = (i: number) => {
    const next = files[i + 1] ?? files[i - 1];
    refocus.current = next?.id ?? null;
    onRemove?.(files[i].id);
  };

  const folded = files.filter((f) => hidden.includes(f.id));
  const busy = folded.filter((f) => f.status === "uploading");
  const share = folded.length ? folded.reduce((a, f) => a + (f.status === "uploading" ? (f.progress ?? 0) : 1), 0) / folded.length : 0;
  const lost = folded.some((f) => f.status === "error");
  const empty = !files.length && !dragging;

  return (
    <>
      {!drop && (
        <>
          <style href="at-attachment" precedence="default">{ATTACHMENT_CSS}</style>
          <p className="at-sr" role="status" aria-live="polite">
            {own}
          </p>
        </>
      )}
      {!empty && (
        <ul ref={row} className={`at${className ? ` ${className}` : ""}`} aria-label={t.list} data-open={open ? "" : undefined} data-drag={dragging ? "" : undefined}>
          {files.map((f, i) => {
            const status = f.status ?? "done";
            const p = Math.min(1, Math.max(0, f.progress ?? 0));
            const kind = fileKind(f.name, f.type);
            const ext = extension(f.name);
            return (
              <li key={f.id} className="at-chip" data-id={f.id} data-status={status} style={{ "--at-p": status === "uploading" ? p : 0 } as CSSProperties}>
                {status === "uploading" ? (
                  <span className="at-fill" role="progressbar" aria-label={f.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} />
                ) : (
                  <span className="at-fill" />
                )}
                <span className="at-mark">
                  {status === "error" ? <Mark d={ALERT} /> : f.thumb ? <span className="at-thumb" style={{ backgroundImage: `url(${JSON.stringify(f.thumb)})` }} /> : <Mark d={MARKS[kind]} />}
                  {status !== "error" && (
                    <span className="at-ok">
                      <Mark d={CHECK} />
                    </span>
                  )}
                </span>
                <span className="at-text">
                  <b className="at-name" title={f.name}>
                    {f.name}
                  </b>
                  <small className="at-meta">
                    {status === "uploading" ? (
                      `${t.uploading} ${Math.round(p * 100)}%`
                    ) : status === "error" ? (
                      <>
                        <span className="at-why">{t.failed}</span>
                        {onRetry && (
                          <>
                            <span className="at-dot">{"\u00a0·\u00a0"}</span>
                            <button type="button" className="at-retry" aria-label={`${t.retry} ${f.name}`} onClick={() => onRetry(f.id)}>
                              {t.retry}
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      [ext, f.size !== undefined ? formatSize(f.size) : ""].filter(Boolean).join(" · ")
                    )}
                  </small>
                </span>
                {onRemove && (
                  <button type="button" className="at-x" aria-label={`${t.remove} ${f.name}`} onClick={() => remove(i)}>
                    <Mark d={CROSS} />
                  </button>
                )}
              </li>
            );
          })}
          {files.length > 0 && (
            <li className="at-fold">
              <button
                type="button"
                className="at-more"
                aria-expanded={open}
                aria-label={open ? t.lessName : say(t.more, { n: folded.length })}
                style={{ "--at-p": busy.length ? share : 0 } as CSSProperties}
                onClick={() => setOpen(!open)}
              >
                {busy.length > 0 && <span className="at-fill" />}
                <span>{open ? t.less : `+${folded.length}`}</span>
                {!open && lost && (
                  <span className="at-lost">
                    <Mark d={ALERT} />
                  </span>
                )}
              </button>
            </li>
          )}
          {dragging > 0 && (
            <li className="at-hint" aria-hidden="true">
              <span className="at-fan">
                {kinds.slice(0, FAN_MAX).map((k, i, all) => {
                  const off = i - (all.length - 1) / 2;
                  return (
                    <span key={i} data-turn={off * FAN_DEG} style={{ "--i": i, transform: `translateX(${off * FAN_STEP}px) rotate(${off * FAN_DEG}deg)` } as CSSProperties}>
                      <Mark d={MARKS[k]} />
                    </span>
                  );
                })}
              </span>
              <span className="at-why">{dragging > 1 ? say(t.dropMany, { n: dragging }) : t.drop}</span>
              {files.length > 0 && <span className="at-count">{say(t.attached, { n: files.length })}</span>}
            </li>
          )}
        </ul>
      )}
    </>
  );
}

// Chips sit on the quiet ground; while one uploads a line of the accent grows along its foot over a faint wash. While
// files are over the field the hint holds a card for each, and when one lands its mark turns over to a check. The
// accent is otherwise only the focus ring and the drop edge. Defaults sit in :where() so any class can set the variables; at-dark, or a
// shadcn-style .dark ancestor, switches the preset.
export const ATTACHMENT_CSS = `
:where(.at,.at-theme){
  --at-surface:var(--garage-surface,#ffffff);--at-text:var(--garage-text,#374151);--at-text-muted:var(--garage-text-muted,#6b7280);--at-text-strong:var(--garage-text-strong,#111827);
  --at-off:var(--garage-grid,#eceef1);--at-focus:var(--garage-accent,#2563eb);--at-over:var(--garage-over,#dc2626);
}
.at,.at-drop{--at-wash:color-mix(in srgb,var(--at-focus) 9%,var(--at-off));--at-hover:color-mix(in srgb,var(--at-text) 8%,var(--at-off))}
.at-x:focus-visible,.at-more:focus-visible,.at-retry:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--at-focus);border-radius:var(--garage-radius,8px)}
.at{display:flex;flex:1 1 100%;gap:var(--garage-control-gap,8px);box-sizing:border-box;width:100%;min-width:0;min-height:44px;margin:0;padding:0;list-style:none;color:var(--at-text);cursor:default}
.at[data-open]{flex-wrap:wrap}
.at>[data-fold],.at[data-drag]>:not(.at-hint){display:none}
.at[data-measure]>.at-chip{flex-shrink:0}
.at-chip{position:relative;display:flex;align-items:center;gap:var(--garage-control-gap,8px);flex:0 1 auto;box-sizing:border-box;min-width:168px;max-width:224px;height:44px;padding:0 var(--garage-tip-gap,4px) 0 var(--garage-tip-gap,4px);border-radius:var(--garage-radius,8px);background:var(--at-off)}
.at-chip[data-status=error]{max-width:none}
.at-chip[data-status=error] .at-meta{display:flex;overflow:visible}
.at-why{min-width:0;overflow:hidden;text-overflow:ellipsis}
.at-dot,.at-retry{flex:none}
.at-fill{position:absolute;inset:0;overflow:hidden;border-radius:inherit;background:var(--at-wash);clip-path:inset(0 calc(100% - var(--at-p) * 100%) 0 0);transition:clip-path var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1));pointer-events:none}
.at-fill::after{content:"";position:absolute;right:0;bottom:0;left:0;height:var(--garage-stroke-strong,2px);background:var(--at-focus)}
.at-fill:dir(rtl){clip-path:inset(0 0 0 calc(100% - var(--at-p) * 100%))}
.at-chip:not([data-status=uploading]) .at-fill{opacity:0;transition:opacity var(--garage-duration-fade,.35s) ease}
.at-mark{position:relative;display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:6px;background:var(--at-surface);color:var(--at-text-muted);transform-style:preserve-3d;transition:transform var(--garage-duration-move,.5s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))}
.at-mark svg{width:16px;height:16px;stroke-width:var(--garage-stroke-line,1.5px)}
.at-mark>*{backface-visibility:hidden}
.at-thumb{width:100%;height:100%;border-radius:inherit;background:center/cover no-repeat}
.at-ok{position:absolute;inset:0;display:grid;place-items:center;border-radius:inherit;background:var(--at-surface);color:var(--at-focus);transform:rotateY(180deg)}
.at-chip[data-status=error] .at-mark{transform:rotate(-8deg)}
.at-chip[data-status=error] .at-mark{color:var(--at-over)}
.at-text{position:relative;display:grid;flex:1;min-width:0}
.at-name{overflow:hidden;color:var(--at-text-strong);font-weight:var(--garage-weight-strong,600);text-overflow:ellipsis;white-space:nowrap}
.at-meta{overflow:hidden;color:var(--at-text);font-size:12px;line-height:16px;text-overflow:ellipsis;white-space:nowrap}
.at-chip[data-status=uploading] .at-meta{font-variant-numeric:tabular-nums}
.at-retry{margin:0;padding:0;border:0;background:none;color:var(--at-text-strong);font:inherit;font-weight:var(--garage-weight-strong,600);text-decoration:underline;cursor:pointer;outline:none;position:relative}
.at-retry::before{content:"";position:absolute;top:50%;left:50%;width:max(100%,24px);height:24px;transform:translate(-50%,-50%)}
.at-x{position:relative;display:grid;place-items:center;flex:none;width:32px;height:32px;margin:0;padding:0;border:0;border-radius:16px;background:none;color:var(--at-text-muted);cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.at-x:hover{background-color:var(--at-hover)}
.at-x svg,.at-hint svg{width:16px;height:16px;stroke-width:var(--garage-stroke-line,1.5px)}
.at-fold{display:flex;flex:none}
.at-hint{display:flex;flex:1;min-width:0;overflow:hidden}
.at-hint svg,.at-count{flex:none}
.at-fan{display:grid;flex:none;width:48px;height:32px}
.at-fan>span{grid-area:1/1;place-self:center;display:grid;place-items:center;width:20px;height:26px;border-radius:var(--garage-radius-mark,4px);background:var(--at-surface);box-shadow:0 0 0 var(--garage-stroke-hair,1px) var(--at-text-muted);color:var(--at-text-muted);transform-origin:50% 100%;animation:at-sway var(--garage-duration-pulse,1.1s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) infinite alternate;animation-delay:calc(var(--i) * var(--garage-duration-state,.15s) * -1)}
.at-fan svg{width:12px;height:12px}
@keyframes at-sway{to{rotate:6deg;translate:0 -2px}}
.at-count{margin-inline-start:auto;color:var(--at-text);font-size:12px;font-weight:var(--garage-weight,400)}
.at-more{position:relative;display:flex;align-items:center;gap:var(--garage-tip-gap,4px);box-sizing:border-box;min-width:44px;height:44px;margin:0;padding:0 var(--garage-box-padding,12px);border:0;border-radius:var(--garage-radius,8px);background:var(--at-off);color:var(--at-text-strong);font:inherit;font-weight:var(--garage-weight-strong,600);cursor:pointer;outline:none;transition:background-color var(--garage-duration-state,.15s) ease}
.at-more:hover{background-color:var(--at-hover)}
.at-more .at-fill{opacity:1}
.at-more>:not(.at-fill){position:relative}
.at-lost{display:grid;color:var(--at-over)}
.at-lost svg{width:12px;height:12px;stroke-width:var(--garage-stroke-strong,2px)}
.at-hint{align-items:center;gap:var(--garage-control-gap,8px);box-sizing:border-box;height:44px;color:var(--at-text-strong);font-weight:var(--garage-weight-strong,600);white-space:nowrap;animation:at-in var(--garage-duration-state,.15s) ease}
@keyframes at-in{from{opacity:0}}
.at-drop{position:relative}
.at-drop::after{content:"";position:absolute;inset:0;box-sizing:border-box;border:var(--garage-stroke-hair,1px) dashed var(--at-text-muted);border-radius:20px;opacity:0;pointer-events:none;transition:opacity var(--garage-duration-state,.15s) ease}
.at-drop[data-armed]::after{opacity:1}
.at-drop[data-over]::after{border-width:var(--garage-stroke-line,1.5px);border-color:var(--at-focus);background:color-mix(in srgb,var(--at-focus) 8%,transparent);opacity:1}
.at-drop .pi-above:empty{display:none}
.at-sr{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (prefers-reduced-motion:reduce){
  .at-fill,.at-x,.at-more,.at-mark,.at-drop::after{transition:none}
  .at-hint,.at-fan>span{animation:none}
}
:where(.at-dark .at,.at.at-dark,.at-dark .at-theme,.at-theme.at-dark,.dark .at,.dark .at-theme){
  --at-surface:var(--garage-surface-dark,#1a1b1e);--at-text:var(--garage-text-dark,#d1d5db);--at-text-muted:var(--garage-text-muted-dark,#9ca3af);--at-text-strong:var(--garage-text-strong-dark,#f9fafb);
  --at-off:var(--garage-grid-dark,#26282c);--at-focus:var(--garage-accent-dark,#4f8ff7);--at-over:var(--garage-over-dark,#ef4444);
}
@media (forced-colors:active){
.at,.at-theme{--at-surface:Canvas!important;--at-text:CanvasText!important;--at-text-muted:CanvasText!important;--at-text-strong:CanvasText!important;--at-off:GrayText!important;--at-focus:Highlight!important;--at-over:LinkText!important}
.at,.at-drop{forced-color-adjust:none}
.at-chip,.at-more{background-color:Canvas!important;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.at-fill{background:none!important}
.at-fill::after{background:Highlight!important}
.at-mark{outline:var(--garage-stroke-hair,1px) solid CanvasText}
.at-fan>span{box-shadow:none;outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
