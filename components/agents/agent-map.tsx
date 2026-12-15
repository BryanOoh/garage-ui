"use client";
// Agent map · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/agent-map

import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

export type AgentStatus = "running" | "waiting" | "idle" | "done" | "failed";
export type AgentKind = "lead" | "agent" | "tool";
/**
 * One agent or tool. Calls point at it by name. note is what it is doing now;
 * action is the one button shown when it is picked; since is when it entered
 * its status (ms since 1970), for the time beside it. kind is read from the
 * calls (the lead nobody calls, an agent that calls, a tool that does not);
 * pass it for an agent that has not called anything yet.
 */
export type AgentNode = { name: string; kind?: AgentKind; status?: AgentStatus; needsYou?: boolean; note?: string; action?: string; since?: number };
/**
 * A caller calling a callee, perMinute times a minute lately. 0 draws a link that stays still.
 * said is what the caller handed over last, in a few words; it shows over the map when the callee is picked.
 */
export type AgentCall = { from: string; to: string; perMinute: number; said?: string };

/** The map's shape: every name, its column and kind, and the columns in the order they are drawn. Calls are clean. */
export type AgentGraph = {
  nodes: Map<string, AgentNode>;
  calls: AgentCall[];
  col: Map<string, number>;
  cols: string[][];
  kind: Map<string, AgentKind>;
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Drops calls with no number, a node calling itself, and any call that would loop back. Keeps your order. */
export function clean(calls: readonly AgentCall[]): AgentCall[] {
  const next = new Map<string, string[]>();
  const reaches = (a: string, b: string) => {
    const seen = new Set<string>();
    const stack = [a];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === b) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(next.get(n) ?? []));
    }
    return false;
  };
  const out: AgentCall[] = [];
  for (const c of calls) {
    if (!isNum(c.perMinute) || c.perMinute < 0 || c.from === c.to || reaches(c.to, c.from)) continue;
    next.set(c.from, [...(next.get(c.from) ?? []), c.to]);
    out.push({ from: c.from, to: c.to, perMinute: c.perMinute, said: c.said });
  }
  return out;
}

/**
 * Columns come from the calls: a node sits one column past its furthest caller,
 * so the lead (nobody calls it) is first and the tools come last. Each column
 * is ordered by where its callers sit, so links cross as little as they can.
 */
export function graph(nodes: readonly AgentNode[], calls: readonly AgentCall[]): AgentGraph {
  const c = clean(calls);
  const by = new Map<string, AgentNode>();
  for (const n of nodes) if (!by.has(n.name)) by.set(n.name, n);
  for (const x of c) for (const name of [x.from, x.to]) if (!by.has(name)) by.set(name, { name });
  const names = [...by.keys()];
  const col = new Map(names.map((n) => [n, 0]));
  for (let pass = 0; pass < names.length; pass++) for (const x of c) col.set(x.to, Math.max(col.get(x.to)!, col.get(x.from)! + 1));
  const count = names.length ? Math.max(...col.values()) + 1 : 0;
  const cols: string[][] = Array.from({ length: count }, () => []);
  for (const n of names) cols[col.get(n)!].push(n);
  for (let k = 1; k < count; k++) {
    // where a caller sits in its column, 0 at the top and 1 at the bottom
    const at = new Map(cols.slice(0, k).flatMap((list) => list.map((n, i) => [n, (i + 0.5) / list.length] as const)));
    const mean = (n: string) => {
      const ps = c.filter((x) => x.to === n).map((x) => at.get(x.from)!);
      return ps.reduce((a, p) => a + p, 0) / ps.length;
    };
    cols[k].sort((a, b) => mean(a) - mean(b)); // level nodes keep the order you list them in
  }
  const kind = new Map(names.map((n) => [n, by.get(n)!.kind ?? (col.get(n) === 0 ? "lead" : c.some((x) => x.from === n) ? "agent" : "tool")] as [string, AgentKind]));
  return { nodes: by, calls: c, col, cols, kind };
}

/** Everything on a node's paths: what led to it, up to the lead, and everything it calls, down to the tools. */
export function traced(calls: readonly AgentCall[], name: string | null): { nodes: Set<string>; calls: Set<AgentCall> } {
  const nodes = new Set<string>();
  const out = new Set<AgentCall>();
  if (name == null) return { nodes, calls: out };
  nodes.add(name);
  const walk = (n: string, back: boolean) => {
    for (const x of calls) {
      if ((back ? x.to : x.from) !== n || out.has(x)) continue;
      out.add(x);
      const next = back ? x.from : x.to;
      nodes.add(next);
      walk(next, back);
    }
  };
  walk(name, true);
  walk(name, false);
  return { nodes, calls: out };
}

/**
 * How often a pulse leaves, against the busiest call: every pulse (1), every
 * second (2), third (3) or fourth (4); 0 for a call with no traffic, which stays still.
 */
export const beat = (perMinute: number, busiest: number) => {
  if (!(perMinute > 0) || !(busiest > 0)) return 0;
  const r = perMinute / busiest;
  return r > 0.75 ? 1 : r > 0.4 ? 2 : r > 0.15 ? 3 : 4;
};

/** How far into its beat a link's pulses start, in pulse lengths, so links side by side do not pulse together. */
const lag = (i: number, b: number) => (i * 0.37) % b;

// The light a card takes when a call comes in is the Permission request's: 2px
// squares on a 3px grid, kept where a 4x4 Bayer threshold falls under the
// density, which is highest at the edge the call comes in by and thins to an
// eighth at the far one. On the picked path they run the ramp turned round,
// palest where they are densest. One path per threshold step, 0 to 15, so the
// light can arrive and leave a step at a time.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function lightSteps(w: number, h: number) {
  const d = BAYER.map(() => "");
  for (let y = 0, j = 0; y + 2 <= h; y += 3, j++)
    for (let x = 0, i = 0; x + 2 <= w; x += 3, i++) {
      const step = BAYER[(j % 4) * 4 + (i % 4)];
      if (0.12 + 0.73 * Math.pow(1 - x / w, 1.3) > (step + 0.5) / 16) d[step] += `M${x} ${y}h2v2h-2z`;
    }
  return d;
}

const WIRE_MIN = 1;
const WIRE_MAX = 4;
/** A link's width in px, by its calls against the busiest, as a Sankey band is by its amount: 1 for none, up to 4. */
export const weight = (perMinute: number, busiest: number) =>
  perMinute > 0 && busiest > 0 ? WIRE_MIN + (WIRE_MAX - WIRE_MIN) * Math.sqrt(Math.min(1, perMinute / busiest)) : WIRE_MIN;

const and = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The map in one sentence, for screen readers: who leads, how many agents and tools, how busy, and who needs you. */
export function describe(nodes: readonly AgentNode[], calls: readonly AgentCall[]): string {
  const g = graph(nodes, calls);
  if (!g.nodes.size) return "Agent map. No agents yet.";
  const of = (k: AgentKind) => [...g.kind].filter(([, v]) => v === k).map(([n]) => n);
  const total = g.calls.reduce((a, x) => a + x.perMinute, 0);
  let out = `Agent map. ${and(of("lead"))} ${of("lead").length === 1 ? "leads" : "lead"} ${plural(of("agent").length, "agent", "agents")} and ${plural(of("tool").length, "tool", "tools")}, ${plural(total, "call", "calls")} a minute in all.`;
  const needs = [...g.nodes.values()].filter((n) => n.needsYou).map((n) => n.name);
  if (needs.length) out += ` ${and(needs)} ${needs.length === 1 ? "needs" : "need"} you.`;
  const failed = [...g.nodes.values()].filter((n) => n.status === "failed").map((n) => n.name);
  if (failed.length) out += ` ${and(failed)} failed.`;
  return out;
}

/** How long, short: 38s, 4m, 2h. */
export const ago = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
};

/** Every word the map shows or says. Pass any of them as labels to rename or translate. */
export type AgentMapLabels = {
  kind: Record<AgentKind, string>;
  status: Record<AgentStatus, string>;
  needsYou: string;
  /** A column's heading: "Lead", "Agents", "Tools". */
  column: (kind: AgentKind) => string;
  /** A call's rate beside a lit link: "12/min". */
  rate: (perMinute: number) => string;
  /** The time beside a node, from its since: "4m". */
  time: (ms: number) => string;
  /** The line over the map: how many run, and how many wait on you. */
  running: (n: number) => string;
  needing: (n: number) => string;
  /** Under the picked node's words, before the names: who calls it, and what it calls. leads stands in for a node nothing calls. */
  from: string;
  leads: string;
  to: string;
  /** With nothing picked and nothing waiting. */
  pick: string;
  /** A node the phone layout shows a second time, under another caller. */
  also: (firstCaller: string) => string;
  /** What a screen reader hears for a node; kind and status are already words. */
  node: (name: string, kind: string, status: string, needsYou: boolean) => string;
  /** The sentence screen readers hear for the whole map. */
  summary: typeof describe;
};

export const AGENT_MAP_LABELS: AgentMapLabels = {
  kind: { lead: "Lead", agent: "Agent", tool: "Tool" },
  status: { running: "running", waiting: "waiting", idle: "idle", done: "done", failed: "failed" },
  needsYou: "Needs you",
  column: (k) => ({ lead: "Lead", agent: "Agents", tool: "Tools" })[k],
  rate: (v) => `${v}/min`,
  time: ago,
  running: (n) => `${n} running`,
  needing: (n) => `${n} ${n === 1 ? "needs" : "need"} you`,
  from: "From",
  leads: "Leads the team",
  to: "Calls",
  pick: "Pick an agent or a tool to see what it is doing.",
  also: (from) => `also under ${from}`,
  node: (name, kind, status, needsYou) => `${name}, ${kind.toLowerCase()}, ${status}${needsYou ? ", needs you" : ""}`,
  summary: describe,
};

const CARD_W = 176;
const TOOL_W = 188;
const NODE_MIN = 120;
const LEAD_H = 70;
const AGENT_H = 54;
const TOOL_H = 26;
const GAP = 12;
const TOOL_GAP = 8;
const GUTTER = 40;
const HEAD = 28;
const ROW = 24;
const ROW_TWO = 44;
const INDENT = 20;
const INSET = 8;
const JOINT = 12;
const JOINT_CHIP = 8;
const EDGE = 16;
const EDGE_W = 1;
const MOVE_MS = 500;
const PULSE_MS = 1100;
const ENTER_MS = 1600;

/** One node as drawn. In the phone layout a node called from two places is drawn twice; `via` is the caller it sits under. */
export type Box = { key: string; name: string; col: number; x: number; y: number; w: number; h: number; depth: number; via: string | null; again: boolean };
/** A link as drawn: where it leaves and where it arrives. */
export type Wire = { call: AgentCall; x0: number; y0: number; x1: number; y1: number; row?: number };
export type Layout = { mode: "columns" | "outline"; boxes: Box[]; wires: Wire[]; heads: { x: number; text: AgentKind; n: number }[]; height: number };

/** A link's path: a curve between columns, an elbow down the outline. */
export const path = (x: Wire, mode: Layout["mode"]) => {
  if (mode === "outline") return `M${x.x0},${x.y0}V${x.y1 - 6}Q${x.x0},${x.y1} ${x.x0 + 6},${x.y1}H${x.x1}`;
  const xm = (x.x0 + x.x1) / 2;
  return `M${x.x0},${x.y0}C${xm},${x.y0} ${xm},${x.y1} ${x.x1},${x.y1}`;
};

/**
 * Where a link meets a node: a fillet of radius `r` between the link and the
 * node's edge, the way a drop meets a surface. It rides the link's own curve,
 * leaves the edge flush and meets the link at its exact width, so there is
 * no step at either end. `end` 0 is the caller's side, 1 the callee's.
 */
export function joint(x: Wire, end: 0 | 1, r: number, width: number, round = 0) {
  const xm = (x.x0 + x.x1) / 2;
  const at = (t: number) => {
    const u = 1 - t;
    return [u ** 3 * x.x0 + 3 * u * t * (u + t) * xm + t ** 3 * x.x1, (u ** 3 + 3 * u * u * t) * x.y0 + (3 * u * t * t + t ** 3) * x.y1];
  };
  // the curve in fine steps from this end, with its length so far, to find a point any distance along
  const steps = 200;
  const pts = Array.from({ length: steps + 1 }, (_, i) => at(end ? 1 - i / steps : i / steps));
  const run = [0];
  for (let i = 1; i <= steps; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const along = (d: number) => {
    let i = 1;
    while (i < steps && run[i] < d) i++;
    const k = (d - run[i - 1]) / (run[i] - run[i - 1] || 1);
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const m = Math.hypot(bx - ax, by - ay) || 1;
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, tx: (bx - ax) / m, ty: (by - ay) / m };
  };
  const reach = Math.min(r, run[steps] / 3);
  const half = width / 2;
  const top: string[] = [], bot: string[] = [];
  const dir = end ? -1 : 1;
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const d = (reach * i) / n;
    const p = along(d);
    // a quarter circle: as wide as the radius at the edge, the link's own width where it ends
    const w = half + reach - Math.sqrt(Math.max(0, d * (2 * reach - d)));
    // on a chip's round end the fillet sinks in until its corners sit on the curve;
    // on a card it starts a little under the edge, so no seam shows
    const sink = round ? round - Math.sqrt(Math.max(0, round * round - (half + reach) ** 2)) : 0;
    const sx = p.x - dir * (sink + (i ? 0 : 1));
    top.push(`${(sx - p.ty * w).toFixed(2)},${(p.y + p.tx * w).toFixed(2)}`);
    bot.push(`${(sx + p.ty * w).toFixed(2)},${(p.y - p.tx * w).toFixed(2)}`);
  }
  return `M${top.join("L")}L${bot.reverse().join("L")}Z`;
}

/** The light along a card's edge where its links meet it: thickest at the joint, thinning to nothing `reach` up and down. */
export const edge = (x: number, y: number, dir: 1 | -1, reach: number) => `M${x},${(y - reach).toFixed(1)}Q${x + dir * EDGE_W * 2},${y} ${x},${(y + reach).toFixed(1)}Z`;

const height = (g: AgentGraph, name: string) => {
  const k = g.kind.get(name);
  return k === "lead" ? LEAD_H : k === "agent" ? AGENT_H : TOOL_H;
};

/**
 * Where everything goes at this width. Wide enough for every column at
 * NODE_MIN: the columns, left to right, the lead and agents as cards and the
 * tools as chips. Narrower: one outline, the lead, then what it calls indented
 * under it, and so on, so the map still reads at 390px.
 */
export function layout(g: AgentGraph, width: number): Layout {
  const n = g.cols.length;
  if (!n || width <= 0) return { mode: "columns", boxes: [], wires: [], heads: [], height: 0 };
  const slot = (width - (n - 1) * GUTTER) / n;
  if (slot >= NODE_MIN) {
    const card = Math.min(CARD_W, slot);
    const last = Math.min(TOOL_W, width - (n - 1) * (card + GUTTER));
    const xOf = (k: number) => (n > 1 ? (k * (width - last)) / (n - 1) : 0);
    const tall = g.cols.map((c) => c.reduce((a, name) => a + height(g, name), 0) + c.reduce((a, name, i) => a + (i ? (g.kind.get(name) === "tool" ? TOOL_GAP : GAP) : 0), 0));
    const inner = Math.max(...tall);
    const boxes: Box[] = [];
    const at = new Map<string, Box>();
    g.cols.forEach((c, k) => {
      let y = HEAD + (inner - tall[k]) / 2;
      c.forEach((name, i) => {
        if (i) y += g.kind.get(name) === "tool" ? TOOL_GAP : GAP;
        const b: Box = { key: name, name, col: k, x: xOf(k), y, w: k === n - 1 ? last : card, h: height(g, name), depth: k, via: null, again: false };
        boxes.push(b);
        at.set(name, b);
        y += b.h;
      });
    });
    // a node's links all leave from one point mid its right edge and arrive at one mid its left, where the joint gathers them
    const wires = g.calls.map((call) => {
      const a = at.get(call.from)!, b = at.get(call.to)!;
      return { call, x0: a.x + a.w, y0: a.y + a.h / 2, x1: b.x, y1: b.y + b.h / 2 };
    });
    const heads = g.cols.map((c, k) => ({ x: xOf(k), text: c.every((name) => g.kind.get(name) === "tool") ? ("tool" as const) : k ? ("agent" as const) : ("lead" as const), n: c.length }));
    return { mode: "columns", boxes, wires, heads, height: HEAD + inner };
  }
  const order = new Map(g.cols.flat().map((name, i) => [name, i]));
  const boxes: Box[] = [];
  const wires: Wire[] = [];
  const seen = new Set<string>();
  let y = 0;
  const walk = (name: string, depth: number, via: string | null, parent: Box | null) => {
    const again = seen.has(name);
    const two = g.kind.get(name) !== "tool" || again || !!g.nodes.get(name)?.needsYou;
    const b: Box = { key: `${via ?? ""}>${name}`, name, col: g.col.get(name)!, x: depth * INDENT, y, w: width - depth * INDENT, h: two ? ROW_TWO : ROW, depth, via, again };
    y += b.h;
    seen.add(name);
    boxes.push(b);
    if (parent) {
      // from under the caller's mark, down and round into the callee's
      const call = g.calls.find((x) => x.from === parent.name && x.to === name)!;
      wires.push({ call, x0: parent.x + 2 * INSET - 2, y0: parent.y + ROW, x1: b.x + INSET - 2, y1: b.y + ROW / 2, row: boxes.length - 1 });
    }
    if (again) return;
    const kids = g.calls.filter((x) => x.from === name).sort((p, q) => order.get(p.to)! - order.get(q.to)!);
    for (const x of kids) walk(x.to, depth + 1, name, b);
  };
  for (const root of g.cols[0]) walk(root, 0, null, null);
  return { mode: "outline", boxes, wires, heads: [], height: y };
}

/** cubic-bezier(.22,1,.36,1), the settle curve, as a function of time from 0 to 1. */
function settle(t: number) {
  const bx = (s: number) => 3 * (1 - s) ** 2 * s * 0.22 + 3 * (1 - s) * s * s * 0.36 + s ** 3;
  const by = (s: number) => 3 * (1 - s) ** 2 * s + 3 * (1 - s) * s * s + s ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (bx(mid) < t) lo = mid;
    else hi = mid;
  }
  return by((lo + hi) / 2);
}
/** Calls back each frame with how far through ms it is, 0 to 1, until 1. Returns the stop. */
function frames(ms: number, on: (k: number) => void) {
  const start = performance.now();
  let raf = 0;
  const step = () => {
    const k = Math.min(1, (performance.now() - start) / ms);
    on(k);
    if (k < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
/** A duration token read from the page, in ms, else the default. */
function msOf(el: Element | null, name: string, fallback: number): number {
  const v = el ? getComputedStyle(el).getPropertyValue(name).trim() : "";
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : n * 1000) : fallback;
}

export type AgentMapProps = {
  /** The agents and tools, with their status. A name that only appears in calls is drawn idle. */
  nodes: readonly AgentNode[];
  /** Who calls whom and how often. Columns come from these: the lead, the agents it calls, the tools they use. */
  calls: readonly AgentCall[];
  /** The node picked at first: its paths light up and its words and action sit over the map. With none, what waits for you sits there. */
  defaultSelected?: string | null;
  /** Called when the reader picks a node, or null when they clear it. */
  onSelect?: (name: string | null) => void;
  /** Called with the node's name when the reader presses its action. */
  onAction?: (name: string) => void;
  /** Show the picked node's words and action over the map. Leave it off when your page shows them elsewhere. */
  panel?: boolean;
  /** The clock for the times beside nodes, in ms. Without it the times tick every second. */
  now?: number;
  /** Your own words: kinds, statuses, times, the line over the map and the screen-reader sentence. */
  labels?: Partial<AgentMapLabels>;
  className?: string;
  /** Change it to play the entrance again. */
  replayKey?: number;
};

const NONE_N: AgentNode[] = [];
const NONE_C: AgentCall[] = [];
const callKey = (x: AgentCall) => `${x.from}>${x.to}`;

export function AgentMap({ nodes = NONE_N, calls = NONE_C, defaultSelected = null, onSelect, onAction, panel = true, now, labels, className, replayKey = 0 }: AgentMapProps) {
  const t = labels ? { ...AGENT_MAP_LABELS, ...labels } : AGENT_MAP_LABELS;
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<string | null>(defaultSelected);
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const moved = useRef(false);
  const [said, setSaid] = useState("");
  const [phase, setPhase] = useState<"wait" | "play">("wait");
  const [seen, setSeen] = useState(false);
  const [time, setTime] = useState<string | null>(null);
  const [clock, setClock] = useState<number | null>(null);
  // what has been drawn, for this play: a node or link not in it yet comes in, its link drawing first
  const [drawn, setDrawn] = useState<{ play: number; keys: ReadonlySet<string> }>({ play: replayKey, keys: new Set() });
  // positions glide from where they were to where they go
  const shown = useRef<Map<string, Box>>(new Map());
  const [glide, setGlide] = useState<{ from: Map<string, Box>; k: number } | null>(null);

  useEffect(() => {
    const el = root.current, m = map.current;
    if (!el || !m) return;
    const ro = new ResizeObserver(() => setW(Math.round(m.getBoundingClientRect().width)));
    ro.observe(m);
    const pulse = msOf(el, "--garage-duration-pulse", PULSE_MS), move = msOf(el, "--garage-duration-move", MOVE_MS);
    if (pulse !== PULSE_MS || move !== MOVE_MS) setTime(`${pulse}-${move}`);
    // the loops run only while the map is in view, and the entrance plays once a quarter of it is
    const io = new IntersectionObserver(
      ([e]) => {
        setSeen(e.isIntersecting);
        if (e.intersectionRatio >= 0.25) setPhase("play");
      },
      { threshold: [0, 0.25] },
    );
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // the times tick once a second while any node has one, unless you pass the clock
  const timed = nodes.some((x) => isNum(x.since));
  useEffect(() => {
    if (now !== undefined || !timed || !seen) return;
    const tick = () => setClock(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [now, timed, seen]);
  const at = now ?? clock;

  const g = graph(nodes, calls);
  const target = w > 0 ? layout(g, w) : null;
  const sig = target ? target.boxes.map((b) => `${b.key}:${b.x},${b.y},${b.h}`).join("|") : "";

  // a new layout starts a glide from the positions last drawn
  useEffect(() => {
    if (!target) return;
    const before = shown.current;
    shown.current = new Map(target.boxes.map((b) => [b.key, b]));
    const moves = target.boxes.some((b) => {
      const o = before.get(b.key);
      return o && (o.x !== b.x || o.y !== b.y);
    });
    if (!moves || phase !== "play" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return frames(msOf(root.current, "--garage-duration-move", MOVE_MS), (k) => setGlide(k < 1 ? { from: before, k: settle(k) } : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const lay = target && glide ? mix(target, glide.from, glide.k) : target;
  const boxes = lay?.boxes ?? [];

  // what comes in this time: everything on the first play, then whatever is new
  const keys = [...boxes.map((b) => b.key), ...g.calls.map(callKey)];
  const isNew = (key: string) => phase === "play" && !(drawn.play === replayKey && drawn.keys.has(key));
  const coming = keys.filter(isNew).join("|");
  useEffect(() => {
    if (!coming || !target) return;
    // once in, it stays drawn; a replay starts the set again
    const id = setTimeout(() => setDrawn((d) => ({ play: replayKey, keys: new Set([...(d.play === replayKey ? d.keys : []), ...coming.split("|")]) })), ENTER_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coming, replayKey]);

  const lit = traced(g.calls, sel && g.nodes.has(sel) ? sel : null);
  const busiest = Math.max(0, ...g.calls.map((x) => x.perMinute));
  const statusOf = (name: string) => g.nodes.get(name)?.status ?? "idle";
  const kindWord = (name: string) => t.kind[g.kind.get(name) ?? "tool"];
  const nodeLabel = (name: string) => t.node(name, kindWord(name), t.status[statusOf(name)], !!g.nodes.get(name)?.needsYou);
  const timeOf = (name: string) => {
    const s = g.nodes.get(name)?.since;
    return isNum(s) && at != null ? t.time(at - s) : null;
  };
  // one node takes Tab: the one last moved to, else the one picked, else the first
  const picked = boxes.findIndex((b) => b.name === sel);
  const tabAt = Math.min(focusAt ?? (picked >= 0 ? picked : 0), Math.max(0, boxes.length - 1));

  const pick = (name: string | null) => {
    setSel(name);
    onSelect?.(name);
    const note = name ? g.nodes.get(name)?.note : undefined;
    setSaid(name ? `${nodeLabel(name)}.${note ? ` ${note}` : ""}` : "");
  };

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    btns.current[tabAt]?.focus();
  }, [tabAt]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!lay || !boxes.length) return;
    if (e.key === "Escape") {
      if (sel == null) return;
      e.preventDefault();
      pick(null);
      return;
    }
    const i = tabAt, cur = boxes[i];
    let next = -1;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = boxes.length - 1;
    else if (lay.mode === "outline") {
      if (e.key === "ArrowDown") next = i + 1;
      else if (e.key === "ArrowUp") next = i - 1;
      else if (e.key === "ArrowRight") next = boxes[i + 1]?.depth === cur.depth + 1 ? i + 1 : -1;
      else if (e.key === "ArrowLeft") for (let j = i - 1; j >= 0 && next < 0; j--) if (boxes[j].depth === cur.depth - 1) next = j;
    } else {
      const column = boxes.filter((b) => b.col === cur.col);
      const here = column.indexOf(cur);
      const find = (name?: string) => boxes.findIndex((b) => b.name === name);
      if (e.key === "ArrowDown") next = boxes.indexOf(column[here + 1]);
      else if (e.key === "ArrowUp") next = boxes.indexOf(column[here - 1]);
      else if (e.key === "ArrowRight") next = find(g.calls.find((x) => x.from === cur.name)?.to);
      else if (e.key === "ArrowLeft") next = find(g.calls.find((x) => x.to === cur.name)?.from);
    }
    if (next < 0 || next >= boxes.length) return;
    e.preventDefault();
    moved.current = true;
    setFocusAt(next);
    pick(boxes[next].name);
  };

  const needs = [...g.nodes.values()].filter((n) => n.needsYou).map((n) => n.name);
  const running = [...g.nodes.values()].filter((n) => n.status === "running").length;
  // over the map: the node picked, else the first one waiting on you
  const about = sel && g.nodes.has(sel) ? sel : (needs[0] ?? null);
  const node = about ? g.nodes.get(about) : undefined;
  const handed = about ? g.calls.filter((x) => x.to === about && x.said) : [];
  const callers = about ? g.calls.filter((x) => x.to === about && !x.said).map((x) => x.from) : [];
  const callees = about ? g.calls.filter((x) => x.from === about).map((x) => x.to) : [];
  // who calls it, with what each caller handed over, then what it calls: one row each, the word only on a kind's first row
  const froms: [string, string | null][] = [...handed.map((x): [string, string] => [x.from, x.said ?? ""]), ...(callers.length ? [[and(callers), null] as [string, null]] : [])];
  const io: [string, string, string | null][] = [
    ...froms.map(([who, said], i): [string, string, string | null] => [i ? "" : t.from, who, said]),
    ...(about && !froms.length ? [[t.leads, "", null] as [string, string, null]] : []),
    ...(callees.length ? [[t.to, and(callees), null] as [string, string, null]] : []),
  ];
  // lit links are drawn last, so a gray one sharing a stretch never sits on top
  const wires = [...(lay?.wires ?? [])].sort((a, b) => Number(lit.calls.has(a.call)) - Number(lit.calls.has(b.call)));
  const cls = ["amp", phase === "wait" ? "amp-wait" : "amp-play", className ?? ""].filter(Boolean).join(" ");
  const weights = new Map(g.calls.map((x) => [x, weight(x.perMinute, busiest)]));
  const blur = `amp-${useId().replace(/[^\w-]/g, "")}`;
  // where links meet the nodes, in the columns: a joint at each end, a light along each card edge that has links
  const columns = lay?.mode === "columns";
  const isTool = (name: string) => g.kind.get(name) === "tool";
  // a node that comes in with a new link into it arrives late, after the link has drawn; what sits on it arrives with it
  const late = (key: string, name: string) => isNew(key) && g.calls.some((x) => x.to === name && isNew(callKey(x)));
  const joints = (x: Wire) =>
    ([0, 1] as const).map((end) => {
      const name = end ? x.call.to : x.call.from;
      const fresh = isNew(callKey(x.call)) || isNew(name);
      const b = boxes.find((o) => o.name === name);
      return {
        end,
        d: joint(x, end, isTool(name) ? JOINT_CHIP : JOINT, weights.get(x.call) ?? WIRE_MIN, isTool(name) && b ? b.h / 2 : 0),
        fresh,
        late: fresh && (end === 1 || late(name, name)),
      };
    });
  const edges = columns
    ? boxes.flatMap((b) =>
        isTool(b.name)
          ? []
          : ([1, -1] as const)
              .map((dir) => ({ b, dir, links: g.calls.filter((x) => (dir > 0 ? x.from : x.to) === b.name) }))
              .filter((e) => e.links.length)
              .map(({ b, dir, links }) => ({
                key: `${b.key}${dir}`,
                d: edge(dir > 0 ? b.x + b.w : b.x, b.y + b.h / 2, dir, Math.min(EDGE, b.h / 2 - INSET)),
                lit: links.some((x) => lit.calls.has(x)),
                fresh: isNew(b.key),
                late: late(b.key, b.name),
              })),
      )
    : [];

  return (
    <div ref={root} className={cls} data-off={!seen || undefined} data-time={time ?? undefined}>
      {time && <style href={`amp-time-${time}`} precedence="default">{arriveCss(...(time.split("-").map(Number) as [number, number]), time)}</style>}
      <style href="amp-agent-map" precedence="default">{AGENT_MAP_CSS}</style>
      <p className="amp-tally">
        {t.running(running)}
        {needs.length > 0 && (
          <>
            {" · "}
            <button type="button" className="amp-you" onClick={() => pick(needs[0])}>
              {t.needing(needs.length)}
            </button>
          </>
        )}
      </p>
      {panel && (
        <div className="amp-ask" data-go={node?.needsYou || undefined} data-stack={lay?.mode === "outline" || undefined}>
          {node ? (
            <div key={node.name} className="amp-ask-body">
              <div className="amp-ask-text">
                {node.note && (
                  <p className="amp-q">
                    {node.needsYou && <span className="amp-badge">{t.needsYou}</span>}
                    {node.note}
                  </p>
                )}
                <p className="amp-who">
                  {!node.note && node.needsYou && <span className="amp-badge">{t.needsYou}</span>}
                  {node.name} · {kindWord(node.name).toLowerCase()} · {t.status[statusOf(node.name)]}
                  {timeOf(node.name) && ` ${timeOf(node.name)}`}
                </p>
              </div>
              {io.length > 0 && (
                <div className="amp-io">
                  {io.map(([word, who, said], i) => (
                    <Fragment key={i}>
                      <span className={who ? undefined : "amp-io-row"}>{word}</span>
                      {!who ? null : said == null ? (
                        <span className="amp-io-all">{who}</span>
                      ) : (
                        <>
                          <span className="amp-by">{who}<span className="amp-sr">:</span></span>
                          <span className="amp-said">{said}</span>
                        </>
                      )}
                    </Fragment>
                  ))}
                </div>
              )}
              {node.action && (
                <button type="button" className="amp-act" data-go={node.needsYou || undefined} onClick={() => onAction?.(node.name)}>
                  {node.action}
                </button>
              )}
            </div>
          ) : (
            <p className="amp-ctx">{t.pick}</p>
          )}
        </div>
      )}
      <div ref={map} className="amp-map" role="group" aria-label={t.summary(nodes, calls)} onKeyDown={onKey}>
        {lay && (
          <div className="amp-stage" data-mode={lay.mode} style={{ height: lay.height }}>
            {lay.heads.map((h, k) => (
              <span key={k} className="amp-head" style={{ left: h.x }} aria-hidden="true">
                {t.column(h.text)}
                {h.text !== "lead" && <i>{h.n}</i>}
              </span>
            ))}
            <svg width={w} height={lay.height} aria-hidden="true">
              {columns && (
                <>
                  <filter id={blur} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation={3} />
                  </filter>
                  <g className="amp-halo" filter={`url(#${blur})`}>
                    {wires
                      .filter((x) => lit.calls.has(x.call))
                      .flatMap((x) => joints(x).map((j) => <path key={`h${callKey(x.call)}${j.end}`} d={j.d} data-new={j.fresh || undefined} data-late={j.late || undefined} />))}
                  </g>
                </>
              )}
              {edges.map((e) => (
                <path key={`e${e.key}`} className="amp-edge" d={e.d} data-lit={e.lit || undefined} data-new={e.fresh || undefined} data-late={e.late || undefined} />
              ))}
              {wires.map((x) => (
                <g key={`w${callKey(x.call)}`}>
                {columns &&
                  joints(x).map((j) => (
                    <path
                      key={j.end}
                      className="amp-joint"
                      d={j.d}
                      data-lit={lit.calls.has(x.call) || undefined}
                      data-new={j.fresh || undefined}
                      data-late={j.late || undefined}
                    />
                  ))}
                <path
                  className="amp-wire"
                  data-lit={lit.calls.has(x.call) || undefined}
                  data-still={x.call.perMinute === 0 || undefined}
                  data-new={isNew(callKey(x.call)) || undefined}
                  d={path(x, lay.mode)}
                  pathLength={x.call.perMinute === 0 ? undefined : 1}
                  strokeWidth={lay.mode === "columns" ? weights.get(x.call) : undefined}
                />
                </g>
              ))}
              {wires.map((x, i) => {
                const b = beat(x.call.perMinute, busiest);
                return b ? (
                  <path
                    key={`p${callKey(x.call)}`}
                    className="amp-pulse"
                    data-beat={b}
                    data-lit={lit.calls.has(x.call) || undefined}
                    data-new={isNew(callKey(x.call)) || undefined}
                    d={path(x, lay.mode)}
                    pathLength={100}
                    strokeWidth={lay.mode === "columns" ? (weights.get(x.call) ?? WIRE_MIN) / 2 : undefined}
                    style={{ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * -${lag(i, b).toFixed(2)})` }}
                  />
                ) : null;
              })}
            </svg>
            {boxes.map((b, i) => {
              const n = g.nodes.get(b.name)!;
              const kind = g.kind.get(b.name)!;
              const row = lay.mode === "outline";
              const into = row ? lay.wires.find((x) => x.row === i) : undefined;
              const fresh = isNew(b.key);
              const time = timeOf(b.name);
              const chip = !row && kind === "tool";
              // in the columns a node one link from the picked one shows that link's rate after its name
              const link = !row && sel && sel !== b.name ? g.calls.find((x) => (x.from === sel && x.to === b.name) || (x.to === sel && x.from === b.name)) : undefined;
              // in the columns a node lights from the edge its busiest moving call comes in by, each time that call's pulse lands
              const inc = row ? undefined : wires.filter((x) => x.call.to === b.name && beat(x.call.perMinute, busiest)).sort((p, q) => q.call.perMinute - p.call.perMinute)[0];
              const incBeat = inc ? beat(inc.call.perMinute, busiest) : 0;
              // a pulse's head reaches the far end 79% of the way through its run (ease-in-out over the dash and the link)
              const landing = inc ? ({ animationDelay: `calc(var(--garage-duration-pulse,1.1s) * ${(0.79 - lag(wires.indexOf(inc), incBeat)).toFixed(2)})`, "--amp-at": `calc(var(--garage-duration-pulse,1.1s) * ${(0.79 - lag(wires.indexOf(inc), incBeat)).toFixed(2)})` } as CSSProperties) : undefined;
              const incNew = inc ? isNew(callKey(inc.call)) || undefined : undefined;
              // the rate turns to ink while the light is under it, so it stays readable, then back to the accent
              const rate = link ? (
                <span className="amp-rate" data-beat={incBeat || undefined} data-new={incNew} style={landing}>
                  {t.rate(link.perMinute)}
                </span>
              ) : null;
              return (
                <button
                  key={b.key}
                  ref={(el) => {
                    btns.current[i] = el;
                  }}
                  type="button"
                  className="amp-node"
                  data-kind={kind}
                  data-row={row || undefined}
                  data-sel={sel === b.name || undefined}
                  data-lit={lit.nodes.has(b.name) || undefined}
                  data-you={n.needsYou || undefined}
                  data-new={fresh || undefined}
                  data-late={late(b.key, b.name) || undefined}
                  aria-pressed={sel === b.name}
                  aria-label={nodeLabel(b.name)}
                  tabIndex={i === tabAt ? 0 : -1}
                  style={chip ? { left: b.x, top: b.y, maxWidth: b.w, height: b.h } : { left: b.x, top: b.y, width: b.w, height: b.h }}
                  onClick={() => {
                    setFocusAt(i);
                    pick(sel === b.name ? null : b.name);
                  }}
                >
                  {inc && (
                    <span
                      className="amp-arrive"
                      aria-hidden="true"
                      data-beat={incBeat}
                      data-lit={lit.calls.has(inc.call) || undefined}
                      data-new={incNew}
                      style={landing}
                    >
                      <span className="amp-arrive-glow" />
                      <span className="amp-arrive-dots">
                        {lit.calls.has(inc.call) && (
                          <svg className="amp-ramp" width="0" height="0">
                            <linearGradient id={`${blur}r${i}`} gradientUnits="userSpaceOnUse" x1={b.w} x2={0} y1={0} y2={0}>
                              {(["ramp-deep", "ramp-low", "highlight", "ramp-high", "ramp-tip"] as const).map((c, k) => <stop key={k} offset={[0, 0.35, 0.65, 0.85, 1][k]} stopColor={`var(--amp-${c})`} />)}
                            </linearGradient>
                          </svg>
                        )}
                        {lightSteps(b.w, b.h).map((d, k) => (
                          <span key={k} className="amp-step" style={{ "--amp-k": k } as CSSProperties}>
                            <span className="amp-leave">
                              <svg width={b.w} height={b.h}>
                                <path d={d} fill={lit.calls.has(inc.call) ? `url(#${blur}r${i})` : undefined} />
                              </svg>
                            </span>
                          </span>
                        ))}
                      </span>
                    </span>
                  )}
                  <span className="amp-line">
                    <Mark status={n.needsYou ? "you" : statusOf(b.name)} />
                    <span className="amp-name">{b.name}</span>
                    {/* a chip has room for one word after its name: the rate while it shows, else "Needs you" (the ink still says it) */}
                    {chip && (rate ?? (n.needsYou && <span className="amp-tag">{t.needsYou}</span>))}
                    {/* in a row the badge shows only when it fits whole, so the name is never cut for it */}
                    {row && n.needsYou && (
                      <span className="amp-fit">
                        <span className="amp-badge">{t.needsYou}</span>
                      </span>
                    )}
                    {row && into && <span className="amp-end">{t.rate(into.call.perMinute)}</span>}
                    {!row && !chip && time && <span className="amp-end">{time}</span>}
                  </span>
                  {!chip && (b.h > ROW || !row) && (
                    <span className="amp-note">
                      {!row && !chip && rate && (
                        <>
                          {rate}
                          {" · "}
                        </>
                      )}
                      {b.again && b.via ? t.also(g.calls.find((x) => x.to === b.name)!.from) : [row && time, kind === "tool" && row && !n.needsYou ? null : n.note].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <span className="amp-sr" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

/** The layout part of the way from where it was: boxes and links glide together. */
function mix(to: Layout, from: Map<string, Box>, k: number): Layout {
  const pos = (b: Box) => {
    const o = from.get(b.key);
    return o ? { ...b, x: o.x + (b.x - o.x) * k, y: o.y + (b.y - o.y) * k } : b;
  };
  const boxes = to.boxes.map(pos);
  const by = new Map(boxes.map((b) => [b.key, b]));
  const was = new Map(to.boxes.map((b) => [b.key, b]));
  const wires = to.wires.map((x) => {
    // a link moves with the boxes at its ends
    const a = to.mode === "outline" ? to.boxes.find((b) => b.name === x.call.from && !b.again)! : was.get(x.call.from)!;
    const b = to.mode === "outline" ? to.boxes[x.row!] : was.get(x.call.to)!;
    const a2 = by.get(a.key)!, b2 = by.get(b.key)!;
    return { ...x, x0: x.x0 + a2.x - a.x, y0: x.y0 + a2.y - a.y, x1: x.x1 + b2.x - b.x, y1: x.y1 + b2.y - b.y };
  });
  return { ...to, boxes, wires };
}

/** A node's status as a mark: a turning ring while it runs, a ring while it waits, a tick, a dash, a cross. */
function Mark({ status }: { status: AgentStatus | "you" }) {
  return (
    <svg className="amp-mark" data-status={status} viewBox="0 0 12 12" aria-hidden="true">
      {status === "running" && (
        <>
          <circle className="amp-track" cx="6" cy="6" r="4.5" />
          <path className="amp-turn" d="M6 1.5a4.5 4.5 0 0 1 4.5 4.5" />
        </>
      )}
      {status === "waiting" && <circle cx="6" cy="6" r="4.5" />}
      {status === "done" && <path d="M2.5 6.3l2.3 2.2 4.7-5" />}
      {status === "idle" && <path d="M3 6h6" />}
      {status === "failed" && <path d="M3.2 3.2l5.6 5.6M8.8 3.2l-5.6 5.6" />}
      {status === "you" && <circle className="amp-full" cx="6" cy="6" r="3.5" />}
    </svg>
  );
}

// The light a card takes as a call's pulse lands, one set per beat, timed from
// the landing: it grows from a third of the card to the whole of it over
// duration-move as it settles, each threshold step's front a little behind the
// one before, then leaves by its back edge over duration-move again, its last
// dots going a step at a time, as the Permission request's light does.
/** The arrival's keyframes for a beat of `pulse` ms, growing over `move` ms and then leaving by its back edge over `move` ms. With `time`, scoped to a map whose tokens differ from the defaults. */
export function arriveCss(pulse: number, move: number, time?: string) {
  const on = time ? `.amp[data-time="${time}"] ` : "";
  return ["whole", "half", "third", "quarter"]
    .map((w, i) => {
      const b = i + 1;
      const n = time ? `${w}-${time}` : w;
      const at = (ms: number) => `${((ms / (pulse * b)) * 100).toFixed(2)}%`;
      const settle = "animation-timing-function:var(--garage-ease-settle,cubic-bezier(.22,1,.36,1))";
      const ease = "animation-timing-function:ease";
      return (
        `@keyframes amp-arrive-${n}{0%,to{opacity:1}}` +
        `@keyframes amp-arrive-glow-${n}{0%{transform:scaleX(.3);clip-path:inset(0);${settle}}${at(move)}{transform:none;clip-path:inset(0);${ease}}${at(move * 2)},to{transform:none;clip-path:inset(0 0 0 100%)}}` +
        `@keyframes amp-step-${n}{0%{clip-path:inset(0 calc(70% - var(--amp-lag)) 0 0);${settle}}${at(move)},to{clip-path:inset(0)}}` +`@keyframes amp-leave-${n}{0%,${at(move)}{clip-path:inset(0);${ease}}${at(move * 2)},to{clip-path:inset(0 0 0 100%)}}` +`@keyframes amp-cut-${n}{0%,${at(move * 1.73)}{opacity:1}${at(move * 1.73 + 20)},to{opacity:0}}` +
        `@keyframes amp-arrive-ink-${n}{0%,${at(move)}{color:var(--amp-text-strong);${ease}}${at(move * 2)},to{color:var(--amp-highlight)}}` +
        (time ? "" : `.amp-arrive[data-beat="${b}"],.amp-arrive[data-beat="${b}"] *,.amp-rate[data-beat="${b}"]{animation-duration:calc(var(--garage-duration-pulse,1.1s) * ${b})}`) +
        `${on}.amp-node:not([data-you]) .amp-rate[data-beat="${b}"]{animation-name:amp-arrive-ink-${n}}` +
        `${on}.amp-arrive[data-beat="${b}"]{animation-name:amp-arrive-${n}}${on}.amp-arrive[data-beat="${b}"] .amp-arrive-glow{animation-name:amp-arrive-glow-${n}}${on}.amp-arrive[data-beat="${b}"] .amp-step{animation-name:amp-step-${n}}${on}.amp-arrive[data-beat="${b}"] .amp-leave{animation-name:amp-leave-${n},amp-cut-${n}}`
      );
    })
    .join("\n");
}
const ARRIVE_CSS = arriveCss(PULSE_MS, MOVE_MS);

// One gray for every node and link, the accent for the paths of the node
// picked, with the glow's light blue (glow-high) for the pulses on them, red
// only on the mark of a node that failed. The map's text is 12px, laid out
// like a chart's; the words over it take the host's size. Defaults sit in
// :where() so a class can set the variables; amp-dark, or a shadcn-style
// .dark ancestor, switches the preset.
export const AGENT_MAP_CSS = `
:where(.amp,.amp-theme){
  --amp-highlight:var(--garage-accent,#2563eb);--amp-glow-high:var(--garage-glow-high,#0e9fbf);
  --amp-ramp-deep:var(--garage-ramp-deep,#4347c9);--amp-ramp-low:var(--garage-ramp-low,#3f52e0);--amp-ramp-high:var(--garage-ramp-high,#0369a1);--amp-ramp-tip:var(--garage-ramp-tip,#67e8f9);--amp-over:var(--garage-over,#dc2626);--amp-dot:var(--garage-gray,#8b929c);
  --amp-axis:var(--garage-axis,#c4c8cf);--amp-grid:var(--garage-grid,#eceef1);--amp-surface:var(--garage-surface,#ffffff);
  --amp-text:var(--garage-text,#374151);--amp-text-muted:var(--garage-text-muted,#6b7280);--amp-text-strong:var(--garage-text-strong,#111827);
}
.amp{display:grid;gap:var(--garage-legend-space,16px);min-width:0;color:var(--amp-text);font-weight:var(--garage-weight,400)}
.amp p{margin:0}
.amp-tally{color:var(--amp-text-muted)}
.amp-you{padding:0;border:0;background:none;color:var(--amp-text-strong);font:inherit;font-weight:var(--garage-weight-strong,600);cursor:pointer;outline:none;text-decoration:underline;text-decoration-color:var(--amp-axis)}
.amp-you:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--amp-highlight);border-radius:var(--garage-radius,8px)}
.amp-ask{padding:var(--garage-value-gap,12px) var(--garage-legend-space,16px);border-radius:var(--garage-radius-tip,12px);background:var(--amp-grid)}
.amp-ask-body{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--garage-value-gap,12px) var(--garage-legend-space,16px);animation:amp-open var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.amp-ask-text{display:flex;flex-direction:column;gap:var(--garage-label-gap,4px);min-width:0}
.amp-io{grid-column:1/-1;display:grid;grid-template-columns:max-content max-content minmax(0,1fr);gap:var(--garage-label-gap,4px) var(--garage-value-gap,12px);color:var(--amp-text)}
.amp-io-all{grid-column:2/-1}
.amp-io-row{grid-column:1/-1}
.amp-io .amp-by{color:var(--amp-text-strong)}
.amp-ask[data-stack] .amp-ask-body{grid-template-columns:minmax(0,1fr)}
.amp-ask[data-stack] .amp-act{grid-column:1;grid-row:auto;justify-self:start}
.amp-ask[data-stack] .amp-io{grid-template-columns:max-content minmax(0,1fr)}
.amp-ask[data-stack] .amp-said{grid-column:2;margin-block-start:calc(var(--garage-label-gap,4px) * -1)}
.amp-who{display:flex;flex-wrap:wrap;align-items:center;gap:var(--garage-label-gap,4px) var(--garage-control-gap,8px);color:var(--amp-text);font-variant-numeric:tabular-nums}
.amp-q{color:var(--amp-text-strong);font-weight:var(--garage-weight-strong,600)}
.amp-ctx{color:var(--amp-text)}
.amp-badge{display:inline-block;padding:0 var(--garage-control-gap,8px);border-radius:var(--garage-radius,8px);background:var(--amp-text-strong);color:var(--amp-surface);font-weight:var(--garage-weight-strong,600);white-space:nowrap}
.amp-ask .amp-badge{margin-inline-start:calc(var(--garage-label-gap,4px) * -1);padding:0 var(--garage-label-gap,4px);border-radius:var(--garage-radius-mark,4px);background:color-mix(in srgb,var(--amp-text-strong) 12%,transparent);color:var(--amp-text-strong);font-size:12px;line-height:20px}
.amp-q .amp-badge{margin-inline-end:var(--garage-control-gap,8px)}
.amp-act{grid-column:2;grid-row:1;padding:var(--garage-label-gap,4px) var(--garage-value-gap,12px);border:var(--garage-stroke-hair,1px) solid var(--amp-axis);border-radius:var(--garage-radius,8px);background:var(--amp-surface);color:var(--amp-text-strong);font:inherit;white-space:nowrap;cursor:pointer;outline:none}
.amp-act[data-go]{border-color:var(--amp-text-strong);background:var(--amp-text-strong);color:var(--amp-surface)}
.amp-act:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--amp-highlight)}
.amp-map{position:relative;min-width:0;font-size:12px;line-height:16px}
.amp-stage{position:relative}
.amp-stage>svg{position:absolute;inset:0;overflow:visible;pointer-events:none}
.amp-head{position:absolute;top:0;color:var(--amp-text-muted);white-space:nowrap}
.amp-head i{margin-inline-start:var(--garage-label-gap,4px);font-style:normal;color:var(--amp-text)}
.amp-wire{fill:none;stroke:var(--amp-axis);transition:stroke var(--garage-duration-state,.15s) ease}
.amp-wire[data-lit]{stroke:var(--amp-highlight)}
.amp-wire[data-still]{stroke-dasharray:2 4}
.amp-wire:not([stroke-width]),.amp-pulse:not([stroke-width]){stroke-width:var(--garage-stroke-line,1.5px)}
.amp-pulse{fill:none;stroke:var(--amp-text-muted);stroke-linecap:round;stroke-dasharray:10 200;animation:amp-run-whole var(--garage-duration-pulse,1.1s) ease-in-out infinite}
.amp-pulse[data-lit]{stroke:var(--amp-glow-high)}
.amp-pulse[data-beat="2"]{animation:amp-run-half calc(var(--garage-duration-pulse,1.1s) * 2) ease-in-out infinite}
.amp-pulse[data-beat="3"]{animation:amp-run-third calc(var(--garage-duration-pulse,1.1s) * 3) ease-in-out infinite}
.amp-pulse[data-beat="4"]{animation:amp-run-quarter calc(var(--garage-duration-pulse,1.1s) * 4) ease-in-out infinite}
.amp-joint,.amp-edge{fill:var(--amp-axis);transition:fill var(--garage-duration-state,.15s) ease}
.amp-joint[data-lit],.amp-edge[data-lit]{fill:var(--amp-highlight)}
.amp-halo{fill:var(--amp-glow-high);opacity:var(--garage-dim,.35)}
.amp-node{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:var(--garage-label-gap,4px);min-width:0;
  margin:0;padding:var(--garage-control-gap,8px) var(--garage-box-padding,12px);border:var(--garage-stroke-hair,1px) solid var(--amp-axis);border-radius:var(--garage-radius,8px);background:var(--amp-surface);color:inherit;font:inherit;text-align:start;cursor:pointer;outline:none;
  transition:border-color var(--garage-duration-state,.15s) ease,background-color var(--garage-duration-state,.15s) ease,box-shadow var(--garage-duration-state,.15s) ease}
.amp-node[data-kind=tool]:not([data-row]){padding-block:0;border-radius:var(--garage-radius-tip,12px);white-space:nowrap}
.amp-node[data-row]{justify-content:flex-start;padding:var(--garage-label-gap,4px) var(--garage-control-gap,8px);border-color:transparent;background:none}
.amp-node:focus-visible{box-shadow:0 0 0 var(--garage-ring,2px) var(--amp-highlight);border-radius:var(--garage-radius,8px)}
.amp-node[data-lit]{border-color:var(--amp-highlight)}
.amp-node[data-sel]{background:color-mix(in srgb,var(--amp-highlight) 12%,var(--amp-surface))}
.amp-node[data-row][data-lit]{border-color:transparent}
.amp-node[data-you]:not([data-row]){border-color:var(--amp-text-strong);background:var(--amp-text-strong);color:var(--amp-surface)}
.amp-node[data-you][data-lit]:not([data-row]){box-shadow:0 0 0 var(--garage-ring,2px) var(--amp-surface),0 0 0 calc(var(--garage-ring,2px) * 2) var(--amp-highlight)}
.amp-node[data-you][data-lit]:not([data-row]):focus-visible{box-shadow:0 0 0 calc(var(--garage-ring-offset,2px) + var(--garage-ring,2px)) var(--amp-highlight)}
.amp-line{display:flex;align-items:center;gap:var(--garage-swatch-gap,8px);min-width:0}
.amp-mark{flex:none;width:12px;height:12px;fill:none;stroke:var(--amp-dot);stroke-width:var(--garage-stroke-line,1.5px);stroke-linecap:round;stroke-linejoin:round}
.amp-node[data-lit] .amp-mark{stroke:var(--amp-highlight)}
.amp-mark[data-status=failed],.amp-node[data-lit] .amp-mark[data-status=failed]{stroke:var(--amp-over)}
.amp-node[data-you]:not([data-row]) .amp-mark{stroke:var(--amp-surface)}
.amp-full{fill:currentColor;stroke:none}
.amp-node[data-row] .amp-full{color:var(--amp-highlight)}
.amp-track{opacity:var(--garage-dim,.35)}
.amp-turn{transform-origin:50% 50%;transform-box:view-box;animation:amp-spin var(--garage-duration-pulse,1.1s) linear infinite}
.amp-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--amp-text-strong)}
.amp-node:not([data-kind=tool]) .amp-name{font-weight:var(--garage-weight-strong,600)}
.amp-node[data-you]:not([data-row]) .amp-name{color:var(--amp-surface)}
.amp-rate{flex:none;color:var(--amp-highlight);white-space:nowrap;animation-timing-function:linear;animation-iteration-count:infinite}
.amp-node[data-you]:not([data-row]) .amp-rate{color:inherit}
.amp-tag{flex:none;font-weight:var(--garage-weight-strong,600);white-space:nowrap}
.amp-fit{flex:1 1 0;display:flex;flex-wrap:wrap;min-width:0;height:16px;overflow:hidden}
.amp-fit::before{content:"";height:100%}
.amp-end{flex:none;margin-inline-start:auto;color:var(--amp-text-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.amp-node[data-row][data-lit] .amp-end{color:var(--amp-highlight)}
.amp-node[data-sel] .amp-end{color:var(--amp-text)}
.amp-node[data-row][data-sel] .amp-end{color:var(--amp-text-strong)}
.amp-note{padding-inline-start:calc(12px + var(--garage-swatch-gap,8px));color:var(--amp-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.amp-node[data-kind=lead]:not([data-row]) .amp-note{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}
@media (hover:hover){.amp-node:hover:not([data-lit]):not([data-you]){border-color:var(--amp-text-muted)}.amp-node[data-row]:hover:not([data-lit]){border-color:transparent;background:var(--amp-grid)}.amp-you:hover{text-decoration-color:currentColor}}
.amp-line,.amp-note{position:relative}
.amp-arrive,.amp-arrive *{animation-timing-function:linear;animation-iteration-count:infinite}
.amp[data-off] :is(.amp-pulse,.amp-turn,.amp-rate,.amp-arrive,.amp-arrive *){animation-play-state:paused}
.amp-arrive{position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;opacity:0}
.amp-arrive>*{position:absolute;inset:0;transform-origin:0 50%;animation-delay:inherit}
.amp-arrive-glow{opacity:var(--garage-dim,.35);background:linear-gradient(to right,var(--amp-text-muted),transparent 85%),radial-gradient(at 0 50%,var(--amp-text-muted),transparent 50%)}
.amp-step,.amp-leave{position:absolute;inset:0}.amp-step{--amp-lag:calc((15 - var(--amp-k)) * 1.6px);animation-delay:var(--amp-at)}.amp-leave{animation-delay:calc(var(--amp-at) + var(--amp-k) * 26ms)}.amp-ramp{position:absolute}
.amp-arrive[data-lit] .amp-arrive-glow{background:linear-gradient(to right,var(--amp-ramp-high),var(--amp-highlight) 30%,color-mix(in srgb,var(--amp-ramp-deep) 55%,transparent) 65%,transparent),radial-gradient(at 0 50%,var(--amp-ramp-tip),transparent 45%)}
.amp-arrive-dots svg{display:block;fill:var(--amp-text-muted);opacity:var(--garage-tip-note,.6);filter:drop-shadow(0 0 2px var(--amp-text-muted))}
.amp-arrive[data-lit] .amp-arrive-dots svg{filter:drop-shadow(0 0 2px var(--amp-highlight))}
${ARRIVE_CSS}
.amp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.amp-wait .amp-stage{opacity:0}
.amp-play .amp-wire[data-new]{animation:amp-draw var(--garage-duration-move,.5s) var(--garage-ease-draw,cubic-bezier(.65,0,.35,1)) both}
.amp-play .amp-node[data-new]{animation:amp-rise var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.amp-play .amp-node[data-late]{animation-delay:var(--garage-delay-late,.6s)}
.amp-play .amp-pulse[data-new],.amp-play .amp-arrive[data-new]{visibility:hidden}
.amp-play .amp-rate[data-new]{animation-name:none}
.amp-play .amp-joint[data-new],.amp-play .amp-edge[data-new],.amp-play .amp-halo [data-new]{animation:amp-fade var(--garage-duration-fade,.35s) var(--garage-ease-settle,cubic-bezier(.22,1,.36,1)) both}
.amp-play .amp-joint[data-late],.amp-play .amp-edge[data-late],.amp-play .amp-halo [data-late]{animation-delay:var(--garage-delay-late,.6s)}
@keyframes amp-draw{from{stroke-dasharray:1 1;stroke-dashoffset:1}to{stroke-dasharray:1 1;stroke-dashoffset:0}}
@keyframes amp-fade{from{opacity:0}}
@keyframes amp-rise{from{opacity:0;transform:translateY(6px)}}
@keyframes amp-open{from{opacity:0;transform:translateY(-4px)}}
@keyframes amp-spin{to{transform:rotate(360deg)}}
@keyframes amp-run-whole{from{stroke-dashoffset:10}to{stroke-dashoffset:-100}}
@keyframes amp-run-half{from{stroke-dashoffset:10}50%,to{stroke-dashoffset:-100}}
@keyframes amp-run-third{from{stroke-dashoffset:10}33.3%,to{stroke-dashoffset:-100}}
@keyframes amp-run-quarter{from{stroke-dashoffset:10}25%,to{stroke-dashoffset:-100}}
@media (prefers-reduced-motion:reduce){
  .amp-pulse,.amp-arrive{display:none}
  .amp-wait .amp-stage{opacity:1}
  .amp-play .amp-wire[data-new],.amp-play .amp-node[data-new],.amp-play .amp-joint[data-new],.amp-play .amp-edge[data-new],.amp-play .amp-halo [data-new],.amp-ask-body,.amp-turn,.amp-rate{animation:none}
  .amp-wire,.amp-node,.amp-joint,.amp-edge{transition:none}
}
:where(.amp-dark .amp,.amp.amp-dark,.amp-dark .amp-theme,.amp-theme.amp-dark,.dark .amp,.dark .amp-theme){
  --amp-highlight:var(--garage-accent-dark,#4f8ff7);--amp-glow-high:var(--garage-glow-high-dark,#67d4f0);
  --amp-ramp-deep:var(--garage-ramp-deep-dark,#3d46c2);--amp-ramp-low:var(--garage-ramp-low-dark,#4a5fe6);--amp-ramp-high:var(--garage-ramp-high-dark,#7fe0fa);--amp-ramp-tip:var(--garage-ramp-tip-dark,#d6f7ff);--amp-over:var(--garage-over-dark,#ef4444);--amp-dot:var(--garage-gray-dark,#6b7280);
  --amp-axis:var(--garage-axis-dark,#4b5058);--amp-grid:var(--garage-grid-dark,#26282c);--amp-surface:var(--garage-surface-dark,#1a1b1e);
  --amp-text:var(--garage-text-dark,#d1d5db);--amp-text-muted:var(--garage-text-muted-dark,#9ca3af);--amp-text-strong:var(--garage-text-strong-dark,#f9fafb);
}
@media (forced-colors:active){
.amp,.amp-theme{--amp-highlight:Highlight!important;--amp-glow-high:Highlight!important;--amp-ramp-deep:Highlight!important;--amp-ramp-low:Highlight!important;--amp-ramp-high:Highlight!important;--amp-ramp-tip:Highlight!important;--amp-over:LinkText!important;--amp-dot:CanvasText!important;--amp-axis:CanvasText!important;--amp-grid:GrayText!important;--amp-surface:Canvas!important;--amp-text:CanvasText!important;--amp-text-muted:CanvasText!important;--amp-text-strong:CanvasText!important}
.amp{forced-color-adjust:none;--garage-dim:1!important;--garage-tip-note:1!important}
.amp-ask{background:Canvas;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.amp-ask .amp-badge{background:Canvas;outline:var(--garage-stroke-hair,1px) solid CanvasText}
.amp-halo,.amp-arrive{display:none}
.amp-rate{animation:none}
}
`;
