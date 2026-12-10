"use client";
// Message · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/message

import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from "react";

// A small formatter, written here so the component needs nothing else:
// paragraphs, **bold**, *italic*, `code`, fenced code blocks and lists.
// It builds React elements from text, never HTML, so markup in a message
// is shown as written. While a message streams, the last block is read as
// unfinished: a mark that has not closed yet runs to the end, and characters
// that may still become a mark wait for the next chunk, so nothing jumps.

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong" | "em"; children: Inline[] };

export type Block =
  | { type: "p"; inlines: Inline[] }
  | { type: "code"; lang: string; text: string }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] };

const PUNCT = /[!-/:-@[-`{-~]/;
const SPACE = /\s/;
const WORD = /[\p{L}\p{N}]/u;

const runOf = (s: string, at: number, c: string) => {
  let n = 0;
  while (s[at + n] === c) n++;
  return n;
};

/** Where the next run of exactly n backticks starts, or -1. */
function closingTicks(s: string, from: number, n: number): number {
  for (let i = s.indexOf("`", from); i >= 0; i = s.indexOf("`", i)) {
    const len = runOf(s, i, "`");
    if (len === n) return i;
    i += len;
  }
  return -1;
}

const codeText = (t: string) => (t.length > 2 && t.startsWith(" ") && t.endsWith(" ") && t.trim() ? t.slice(1, -1) : t);

/** Inline text from i until `stop` closes it, or the end. */
function inline(s: string, i: number, stop: string, open: boolean): { nodes: Inline[]; end: number; closed: boolean } {
  const nodes: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text) nodes.push({ type: "text", text });
    text = "";
  };
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && PUNCT.test(s[i + 1] ?? "")) {
      text += s[i + 1];
      i += 2;
    } else if (c === "`") {
      const n = runOf(s, i, "`");
      const close = closingTicks(s, i + n, n);
      if (close >= 0 || open) {
        flush();
        nodes.push({ type: "code", text: codeText(s.slice(i + n, close >= 0 ? close : s.length)) });
        i = close >= 0 ? close + n : s.length;
      } else {
        text += s.slice(i, i + n);
        i += n;
      }
    } else if (c === "*" || c === "_") {
      const n = runOf(s, i, c);
      const before = s[i - 1] ?? " ";
      const after = s[i + n] ?? " ";
      // a mark opens before a letter and closes after one; an underscore inside a word is just an underscore
      const canOpen = !SPACE.test(after) && (c === "*" || !WORD.test(before));
      const canClose = !SPACE.test(before) && (c === "*" || !WORD.test(after));
      if (stop[0] === c && canClose && n >= stop.length) {
        flush();
        return { nodes, end: i + stop.length, closed: true };
      }
      let done = false;
      if (canOpen) {
        const size = n >= 2 ? 2 : 1;
        const inner = inline(s, i + size, c.repeat(size), open);
        if (inner.closed || open) {
          flush();
          nodes.push({ type: size === 2 ? "strong" : "em", children: inner.nodes });
          i = inner.end;
          done = true;
        }
      }
      if (!done) {
        text += s.slice(i, i + n);
        i += n;
      }
    } else {
      text += c;
      i++;
    }
  }
  flush();
  return { nodes, end: i, closed: false };
}

/** One paragraph's text as inline nodes. `open`: it is still streaming. */
export function parseInline(src: string, open = false): Inline[] {
  return inline(open ? src.replace(/[*_`\\]+$/, "") : src, 0, "", open).nodes;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)/;
const ITEM = /^( {0,3})(?:([-*+])|(\d{1,9})[.)])(?:[ \t]+(.*))?$/;
const BLANK = /^\s*$/;
const indentOf = (line: string) => line.match(/^ */)![0].length;

/** Text as blocks. `streaming`: the text is still arriving, so its last block may be unfinished. */
export function parseBlocks(src: string, streaming = false): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const last = lines.length - 1;
  const blocks: Block[] = [];
  let i = 0;
  while (i <= last) {
    const line = lines[i];
    if (BLANK.test(line)) {
      i++;
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const [, mark, lang] = fence;
      const closer = new RegExp(`^ {0,3}${mark[0]}{${mark.length},}\\s*$`);
      const body: string[] = [];
      const writing = streaming && i === last; // the language may not be finished
      let closed = false;
      for (i++; i <= last; i++) {
        if (closer.test(lines[i])) {
          closed = true;
          i++;
          break;
        }
        body.push(lines[i]);
      }
      // a closing fence still being written is not code
      if (!closed && streaming && body.length && new RegExp(`^ {0,3}\\${mark[0]}+$`).test(body[body.length - 1])) body.pop();
      blocks.push({ type: "code", lang: writing ? "" : lang, text: body.join("\n") });
      continue;
    }

    const item = line.match(ITEM);
    if (item) {
      const ordered = item[3] !== undefined;
      const same = (m: RegExpMatchArray | null) => !!m && (m[3] !== undefined) === ordered;
      const items: string[][] = [];
      let inner = 0; // where the current item's text starts: a marker indented that far belongs to it
      while (i <= last) {
        const l = lines[i];
        const m = l.match(ITEM);
        if (same(m) && (!items.length || indentOf(l) < inner)) {
          // mid-stream, a marker with nothing after it yet waits
          if (streaming && i === last && !m![4]) break;
          items.push([m![4] ?? ""]);
          inner = m![1].length + (m![2] ?? m![3] + ".").length + 1;
          i++;
        } else if (BLANK.test(l)) {
          let next = i + 1;
          while (next <= last && BLANK.test(lines[next])) next++;
          if (next > last || !(indentOf(lines[next]) >= 2 || same(lines[next].match(ITEM)))) break;
          items[items.length - 1].push("");
          i++;
        } else if (indentOf(l) >= 2 || /^\t/.test(l)) {
          items[items.length - 1].push(l.replace(/^\t/, "    "));
          i++;
        } else break;
      }
      if (!items.length) {
        i++; // only a marker still waiting for its text
        continue;
      }
      const toEnd = i > last;
      blocks.push({
        type: "list",
        ordered,
        start: ordered ? Number(item[3]) : 1,
        items: items.map((text, k) => parseBlocks(dedent(text), streaming && toEnd && k === items.length - 1)),
      });
      continue;
    }

    const para: string[] = [];
    while (i <= last && !BLANK.test(lines[i]) && !FENCE.test(lines[i]) && !ITEM.test(lines[i])) para.push(lines[i++]);
    const open = streaming && i > last;
    // mid-stream, a number alone on the last line may be the start of a numbered list
    if (open && /^ {0,3}\d{1,9}$/.test(para[para.length - 1])) para.pop();
    const inlines = parseInline(para.join("\n"), open);
    if (inlines.length) blocks.push({ type: "p", inlines });
  }
  return blocks;
}

/** An item's lines with the indent they share taken off, so a nested list or code block reads as its own. */
function dedent(lines: string[]): string {
  const [first, ...rest] = lines;
  const pad = Math.min(...rest.filter((l) => !BLANK.test(l)).map(indentOf), 4);
  return [first, ...rest.map((l) => l.slice(Math.min(pad, indentOf(l))))].join("\n");
}

/** Every word the message says. It draws none of its own, so these are what a screen reader hears. Pass your own to rename or translate. */
export type MessageLabels = {
  /** Read before a user message. */
  user: string;
  /** Read before an assistant message: name your assistant here. */
  assistant: string;
  /** The code block's button, and what it says once it has copied. */
  copy: string;
  copied: string;
  /** The name of a code block's scrolling region; lang is "" when the block names none. */
  code: (lang: string) => string;
};

export const MESSAGE_LABELS: MessageLabels = {
  user: "You said:",
  assistant: "Assistant said:",
  copy: "Copy",
  copied: "Copied",
  code: (lang) => (lang ? `${lang} code` : "Code"),
};

const COPIED_MS = 1600;

/** reveal: the message has streamed since it mounted, so its words keep their spans and the last ones finish fading in. */
type Ctx = { streaming: boolean; reveal: boolean; plain: boolean; labels: MessageLabels };
const MessageCtx = createContext<Ctx>({ streaming: false, reveal: false, plain: false, labels: MESSAGE_LABELS });

function CodeBlock({ lang, text, labels }: { lang: string; text: string; labels: MessageLabels }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), COPIED_MS);
      },
      () => {}, // no clipboard (an insecure page, a denied permission): the code stays selectable
    );
  };
  return (
    <div className="msg-code">
      <div className="msg-code-head">
        <span>{lang}</span>
        <button type="button" className="msg-copy" onClick={copy}>
          {copied ? labels.copied : labels.copy}
        </button>
        <span className="msg-sr" aria-live="polite">
          {copied ? labels.copied : ""}
        </span>
      </div>
      <pre dir="ltr" tabIndex={0} role="region" aria-label={labels.code(lang)}>
        <code>
          <Reveal text={text} lines />
        </code>
      </pre>
    </div>
  );
}

/**
 * While a message streams, each word, and each line of a code block, is its
 * own span, keyed by its place. React keeps the spans it has and mounts only
 * the new ones, so only what just arrived plays the reveal. A message that
 * never streamed is plain text.
 */
function Reveal({ text, lines }: { text: string; lines?: boolean }) {
  const { reveal } = useContext(MessageCtx);
  if (!reveal) return text;
  if (lines)
    return (text.match(/[^\n]*\n|[^\n]+/g) ?? []).map((line, k) => (
      <span key={k} className="msg-new">
        {line}
      </span>
    ));
  // a word rises, so it is an inline block; the spaces stay outside it, where the line can break
  return text.split(/(\s+)/).map((part, k) =>
    k % 2 ? part : part && (
      <span key={k} className="msg-new msg-word">
        {part}
      </span>
    ),
  );
}

function Inlines({ nodes }: { nodes: Inline[] }) {
  return nodes.map((n, i) =>
    n.type === "text" ? (
      <Fragment key={i}>
        <Reveal text={n.text} />
      </Fragment>
    ) : n.type === "code" ? (
      <code key={i} className="msg-ic">
        {n.text}
      </code>
    ) : n.type === "strong" ? (
      <strong key={i}>
        <Inlines nodes={n.children} />
      </strong>
    ) : (
      <em key={i}>
        <Inlines nodes={n.children} />
      </em>
    ),
  );
}

/** Blocks as elements. */
function Blocks({ blocks, labels }: { blocks: Block[]; labels: MessageLabels }) {
  return blocks.map((b, i) => {
    if (b.type === "p")
      return (
        <p key={i}>
          <Inlines nodes={b.inlines} />
        </p>
      );
    if (b.type === "code") return <CodeBlock key={i} lang={b.lang} text={b.text} labels={labels} />;
    const List = b.ordered ? "ol" : "ul";
    return (
      <List key={i} start={b.ordered && b.start !== 1 ? b.start : undefined}>
        {b.items.map((item, k) => (
          <li key={k}>
            <Blocks blocks={item} labels={labels} />
          </li>
        ))}
      </List>
    );
  });
}

/** Formatted text. Message uses it for `text`; put more of it among children, after a chart say. */
export function MessageText({ text }: { text: string }) {
  const { streaming, plain, labels } = useContext(MessageCtx);
  if (plain) return text ? <div className="msg-text">{text}</div> : null;
  const blocks = parseBlocks(text, streaming);
  if (!blocks.length) return null;
  return (
    <div className="msg-text">
      <Blocks blocks={blocks} labels={labels} />
    </div>
  );
}

export type MessageProps = {
  /** Who is speaking. A user message sits at the end side in a quiet bubble and shows its text as typed; an assistant message takes the full width and is formatted. */
  role: "user" | "assistant";
  /** The message's text. For the assistant: paragraphs, **bold**, *italic*, `code`, fenced code blocks and lists. */
  text?: string;
  /** "streaming" while the text is still arriving: new words rise out of a blur, and unfinished marks render sanely. */
  status?: "streaming" | "done";
  /** Anything after the text, such as a chart. Use MessageText for more text after it. */
  children?: ReactNode;
  /** Your own words: who is speaking, the copy button, the code region's name. */
  labels?: Partial<MessageLabels>;
  /** Added to the message. Add msg-dark for the dark preset, or your own theme class. */
  className?: string;
};

export function Message({ role, text = "", status = "done", children, labels, className }: MessageProps) {
  const t = labels ? { ...MESSAGE_LABELS, ...labels } : MESSAGE_LABELS;
  const user = role === "user";
  const streaming = status === "streaming";
  // once it has streamed, the spans stay, so the last words are not cut short when it is done
  const [streamed, setStreamed] = useState(streaming);
  if (streaming && !streamed) setStreamed(true);
  return (
    <>
      <style href="msg-message" precedence="default">{MESSAGE_CSS}</style>
      <article
        className={["msg", user ? "msg-user" : "msg-assistant", className].filter(Boolean).join(" ")}
        aria-busy={streaming || undefined}
      >
        <span className="msg-sr">{user ? t.user : t.assistant}</span>
        <div className="msg-body" dir={user ? "auto" : undefined}>
          <MessageCtx.Provider value={{ streaming, reveal: streamed, plain: user, labels: t }}>
            {text && <MessageText text={text} />}
            {children}
          </MessageCtx.Provider>
        </div>
      </article>
    </>
  );
}

// Quiet by default: the host's font and text size, the text colour for words,
// one fill made from that colour for what is set apart (the user's bubble,
// code), and the accent only for focus. Sizes are in em so the message follows
// the host's text size; only the code block's small header is 12px.
// Defaults sit in :where() so any class on the message (className) can set the
// variables; msg-dark, or a shadcn-style .dark ancestor, switches the preset.
export const MESSAGE_CSS = `
:where(.msg,.msg-theme){
  --msg-text:var(--garage-text,#374151);--msg-text-strong:var(--garage-text-strong,#111827);--msg-text-muted:var(--garage-text-muted,#6b7280);
  --msg-focus:var(--garage-accent,#2563eb);--msg-fill:color-mix(in srgb,currentColor 7%,transparent);
}
.msg{position:relative;display:flex;flex-direction:column;min-width:0;color:var(--msg-text);line-height:1.5;overflow-wrap:anywhere}
.msg-user{align-items:flex-end}
.msg-body{min-width:0;max-width:100%}
.msg-user .msg-body{max-width:80%;padding:.5em .75em;border-radius:1em;background:var(--msg-fill);white-space:pre-wrap}
.msg-text :is(p,ul,ol,pre){margin:0}
.msg-body>*+*,.msg .msg-text>*+*{margin-block-start:.75em}
.msg-text :is(p,li){white-space:pre-line}
.msg-text :is(ul,ol){padding-inline-start:1.25em}
.msg-text ul{list-style-type:disc}
.msg-text ul ul{list-style-type:circle}
.msg-text ol>li::marker{font-variant-numeric:proportional-nums}
.msg-text li+li,.msg-text li>*+*{margin-block-start:.25em}
.msg-text strong{font-weight:var(--garage-weight-strong,600);color:var(--msg-text-strong)}
.msg-ic{padding:0 .25em;border-radius:var(--garage-radius-mark,4px);background:var(--msg-fill);font-size:.875em}
.msg-code{min-width:0;border-radius:var(--garage-radius,8px);background:var(--msg-fill)}
.msg-code-head{display:flex;align-items:center;justify-content:space-between;padding:.25em .25em 0 .75em;font-size:12px;color:var(--msg-text-muted)}
.msg-copy{font:inherit;color:inherit;background:none;border:0;padding:.25em .5em;border-radius:var(--garage-radius,8px);cursor:pointer}
.msg-copy:focus-visible{outline:none;box-shadow:0 0 0 var(--garage-ring,2px) var(--msg-focus);border-radius:var(--garage-radius,8px)}
.msg-code pre:focus-visible{outline:none;box-shadow:0 0 0 var(--garage-ring,2px) var(--msg-focus);border-radius:var(--garage-radius,8px)}
.msg-copy:hover{color:var(--msg-text-strong)}
.msg-code pre{overflow-x:auto;padding:.5em .75em .75em;font-size:.875em}
.msg-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.msg-new{animation:msg-reveal var(--garage-duration-long,.9s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) backwards}
.msg-word{display:inline-block}
@keyframes msg-reveal{from{opacity:0;filter:blur(.65em);transform:translateY(.35em)}}
@media (prefers-reduced-motion:reduce){.msg-new{animation:none}}
:where(.msg-dark .msg,.msg.msg-dark,.msg-dark .msg-theme,.msg-theme.msg-dark,.dark .msg,.dark .msg-theme){
  --msg-text:var(--garage-text-dark,#d1d5db);--msg-text-strong:var(--garage-text-strong-dark,#f9fafb);--msg-text-muted:var(--garage-text-muted-dark,#9ca3af);
  --msg-focus:var(--garage-accent-dark,#4f8ff7);
}
@media (forced-colors:active){
.msg,.msg-theme{--msg-text:CanvasText!important;--msg-text-strong:CanvasText!important;--msg-text-muted:CanvasText!important;--msg-focus:Highlight!important;--msg-fill:Canvas!important}
.msg{forced-color-adjust:none}
.msg-user .msg-body,.msg-code{outline:var(--garage-stroke-hair,1px) solid CanvasText}
}
`;
