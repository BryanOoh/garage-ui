import type { ComponentType, ReactNode } from "react";
// Answer · MIT License with Commons Clause · (c) 2026 Bryan Oh · https://ui.bryangarage.dev/components/answer

/** The shapes an answer can take: eleven charts, and a table for when none of them fits. */
export type AnswerForm = "bar" | "column" | "stacked-bar" | "line" | "sparkline" | "donut" | "sankey" | "funnel" | "scatter" | "box-plot" | "grouped-box-plot" | "table";
export const ANSWER_FORMS: readonly AnswerForm[] = ["bar", "column", "stacked-bar", "line", "sparkline", "donut", "sankey", "funnel", "scatter", "box-plot", "grouped-box-plot", "table"];

/** A number is a limit to stay under. `lower` is one to stay above; both make the range a box plot measures against. */
export type AnswerLimit = number | { lower?: number; upper?: number };

/**
 * What a model writes to answer a question with numbers. `asked` is what the question names, spelled as the data
 * spells it: the chart marks it. `limit` is drawn, and what is past it turns red. `say` is the answer in one sentence.
 */
export type AnswerSpec = { form: AnswerForm; data?: unknown; asked?: readonly string[]; limit?: AnswerLimit; unit?: string; title?: string; say?: string };

type Row = Record<string, unknown>;
/** A form's data once read: as its chart takes it, with the names `asked` may point at (null when the form has none to mark). */
type Read = { data: unknown; names: readonly string[] | null; empty: boolean } | string;

const isObj = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
/** A number, or text that is nothing but a number: "12.5" counts; "12.5%", "n/a" and one too large to hold do not. */
function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\s*-?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?\s*$/i.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}
const text = (v: unknown): string | undefined => (typeof v === "string" ? v : typeof v === "number" ? String(v) : undefined);
/** A row's name, under either word a model uses for it. */
const named = (r: Row) => text(r.label ?? r.name);
const uniq = (names: readonly string[]) => [...new Set(names)];

/** Rows of a name and one number, each with the one optional line its chart shows. */
const rows = (extra: "note" | "why") => (data: unknown): Read => {
  if (!Array.isArray(data)) return "data should be a list of rows";
  const out: { label: string; value: number }[] = [];
  for (const r of data) {
    const label = isObj(r) ? named(r) : undefined;
    const value = isObj(r) ? num(r.value) : undefined;
    if (label === undefined || value === undefined) return "each row needs a label and a number for its value";
    const more = text((r as Row)[extra]);
    out.push(more === undefined ? { label, value } : { label, value, [extra]: more });
  }
  return { data: out, names: out.map((r) => r.label), empty: !out.length };
};

function stacked(data: unknown): Read {
  if (!Array.isArray(data)) return "data should be a list of bars";
  const out: { label: string; parts: Record<string, number> }[] = [];
  for (const r of data) {
    const label = isObj(r) ? named(r) : undefined;
    if (label === undefined || !isObj((r as Row).parts)) return "each bar needs a label and its parts";
    const parts: Record<string, number> = {};
    for (const [k, v] of Object.entries((r as Row).parts as Row)) {
      const n = num(v);
      if (n === undefined) return "each part needs a number";
      parts[k] = n;
    }
    out.push({ label, parts });
  }
  return { data: out, names: out.map((r) => r.label), empty: !out.length };
}

/** A list of numbers, where null leaves a gap. */
function numbers(list: unknown): (number | null)[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out = list.map((v) => (v === null ? null : num(v)));
  return out.some((v) => v === undefined) ? undefined : (out as (number | null)[]);
}

function line(data: unknown): Read {
  if (!isObj(data) || !Array.isArray(data.x) || !Array.isArray(data.series)) return "data should be { x, series }";
  const x = data.x.map(text);
  if (x.some((v) => v === undefined)) return "each x should be a name";
  const series: { name: string; values: (number | null)[] }[] = [];
  for (const s of data.series) {
    const name = isObj(s) ? named(s) : undefined;
    const values = isObj(s) ? numbers(s.values) : undefined;
    if (name === undefined || !values) return "each series needs a name and a number or null per x";
    series.push({ name, values });
  }
  return { data: { x, series }, names: series.map((s) => s.name), empty: !x.length || !series.length };
}

function sparkline(data: unknown): Read {
  const values = numbers(data);
  return values ? { data: values, names: null, empty: !values.length } : "data should be a list of numbers";
}

function sankey(data: unknown): Read {
  if (!Array.isArray(data)) return "data should be a list of flows";
  const out: { from: string; to: string; value: number }[] = [];
  for (const r of data) {
    const [from, to, value] = isObj(r) ? [text(r.from), text(r.to), num(r.value)] : [];
    if (from === undefined || to === undefined || value === undefined) return "each flow needs from, to and a number for its value";
    out.push({ from, to, value });
  }
  return { data: out, names: uniq(out.flatMap((r) => [r.from, r.to])), empty: !out.length };
}

function scatter(data: unknown): Read {
  const list = Array.isArray(data) ? data : isObj(data) ? data.points : undefined;
  if (!Array.isArray(list)) return "data should be { points }";
  const points: Row[] = [];
  for (const r of list) {
    const [name, x, y] = isObj(r) ? [named(r), num(r.x), num(r.y)] : [];
    if (name === undefined || x === undefined || y === undefined) return "each point needs a name and numbers for x and y";
    const [size, group] = [num((r as Row).size), text((r as Row).group)];
    points.push({ name, x, y, ...(size === undefined ? {} : { size }), ...(group === undefined ? {} : { group }) });
  }
  const axes = isObj(data) ? { ...(text(data.xName) ? { xName: text(data.xName) } : {}), ...(text(data.yName) ? { yName: text(data.yName) } : {}) } : {};
  return { data: { ...axes, points }, names: uniq(points.flatMap((p) => [p.name as string, ...(p.group === undefined ? [] : [p.group as string])])), empty: !points.length };
}

function boxPlot(data: unknown): Read {
  if (!Array.isArray(data)) return "data should be a list of readings";
  const out: (number | { label: string; value: number })[] = [];
  for (const r of data) {
    const value = num(isObj(r) ? r.value : r);
    if (value === undefined) return "each reading should be a number";
    const label = isObj(r) ? named(r) : undefined;
    out.push(label === undefined ? value : { label, value });
  }
  return { data: out, names: out.flatMap((r) => (typeof r === "number" ? [] : [r.label])), empty: !out.length };
}

function groups(data: unknown): Read {
  if (!Array.isArray(data)) return "data should be a list of groups";
  const out: { name: string; values: number[] }[] = [];
  for (const g of data) {
    const name = isObj(g) ? named(g) : undefined;
    const values = isObj(g) ? numbers(g.values) : undefined;
    if (name === undefined || !values || values.includes(null)) return "each group needs a name and its readings as numbers";
    out.push({ name, values: values as number[] });
  }
  return { data: out, names: out.map((g) => g.name), empty: !out.length };
}

const isCell = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
function table(data: unknown): Read {
  if (!Array.isArray(data) || !data.every((r) => isObj(r) && Object.values(r).every(isCell))) return "data should be a list of flat rows";
  return { data, names: data.map((r: Row) => text(Object.values(r)[0]) ?? ""), empty: !data.length };
}

/** How each form reads its data, and the limit its chart can draw: an upper one, one of either side, both, or none. */
const FORMS: Record<AnswerForm, { read: (data: unknown) => Read; limit: "upper" | "one" | "both" | "none" }> = {
  bar: { read: rows("note"), limit: "upper" },
  column: { read: rows("note"), limit: "upper" },
  "stacked-bar": { read: stacked, limit: "none" },
  line: { read: line, limit: "one" },
  sparkline: { read: sparkline, limit: "one" },
  donut: { read: rows("note"), limit: "none" },
  sankey: { read: sankey, limit: "none" },
  funnel: { read: rows("why"), limit: "none" },
  scatter: { read: scatter, limit: "one" },
  "box-plot": { read: boxPlot, limit: "both" },
  "grouped-box-plot": { read: groups, limit: "both" },
  table: { read: table, limit: "none" },
};

const number = { type: "number" };
const string = { type: "string" };
const list = (items: object) => ({ type: "array", items });
const row = (properties: Record<string, object>, required: string[]) => ({ type: "object", properties, required });
/** The data each form takes, said once: the schema describes it this way, and so does the prompt. */
const SHAPES: readonly { forms: readonly AnswerForm[]; description: string; schema: object }[] = [
  {
    forms: ["bar", "column", "donut"],
    description: 'rows of a name and one number: [{ "label": "Supplier B", "value": 12.5 }]. A row may carry a `note`, one more line for its tooltip.',
    schema: list(row({ label: string, value: number, note: string }, ["label", "value"])),
  },
  {
    forms: ["funnel"],
    description: 'the steps, first to last: [{ "label": "Opened the app", "value": 4200 }]. A step may carry `why`, the reason people left there.',
    schema: list(row({ label: string, value: number, why: string }, ["label", "value"])),
  },
  {
    forms: ["stacked-bar"],
    description: 'a bar per row, with the parts that add up to it: [{ "label": "Line 1", "parts": { "Scratches": 14, "Dents": 6 } }].',
    schema: list(row({ label: string, parts: { type: "object", additionalProperties: number } }, ["label", "parts"])),
  },
  {
    forms: ["line"],
    description: 'the points along the bottom, oldest first, and one value per point for each line, null for a gap: { "x": ["Week 1", "Week 2"], "series": [{ "name": "Planner", "values": [91, 93] }] }.',
    schema: row({ x: list(string), series: list(row({ name: string, values: list({ type: ["number", "null"] }) }, ["name", "values"])) }, ["x", "series"]),
  },
  { forms: ["sparkline"], description: "the values alone, oldest first: [120, 132, 128, 151].", schema: list({ type: ["number", "null"] }) },
  {
    forms: ["sankey"],
    description: 'one flow per row: [{ "from": "Visits", "to": "Signed up", "value": 640 }].',
    schema: list(row({ from: string, to: string, value: number }, ["from", "to", "value"])),
  },
  {
    forms: ["scatter"],
    description: 'what the two axes measure, and a point per thing: { "xName": "Prompt tokens", "yName": "Latency (s)", "points": [{ "name": "Planner", "x": 1200, "y": 2.1 }] }. A point may carry a `group` and a `size`.',
    schema: row({ xName: string, yName: string, points: list(row({ name: string, x: number, y: number, size: number, group: string }, ["name", "x", "y"])) }, ["points"]),
  },
  {
    forms: ["box-plot"],
    description: 'every reading as a number, and the ones the question names as a name and a number: [4.91, 5.02, { "label": "Unit 14", "value": 5.21 }]. It needs `limit` with both `lower` and `upper`.',
    schema: list({ anyOf: [number, row({ label: string, value: number }, ["label", "value"])] }),
  },
  {
    forms: ["grouped-box-plot"],
    description: 'a group per row with all its readings: [{ "name": "Line 1", "values": [4.9, 5.0, 5.1] }]. It needs `limit` with both `lower` and `upper`.',
    schema: list(row({ name: string, values: list(number) }, ["name", "values"])),
  },
  {
    forms: ["table"],
    description: 'flat rows that share their keys, the first key naming the row: [{ "run": "Nightly eval", "model": "Planner v3", "passed": 188 }].',
    schema: list({ type: "object", additionalProperties: { type: ["string", "number", "boolean", "null"] } }),
  },
];
const shapeText = (s: (typeof SHAPES)[number], forms: readonly AnswerForm[] = s.forms) => `${forms.map((f) => `\`${f}\``).join(", ")}: ${s.description}`;

/** JSON Schema for an AnswerSpec: hand it to a model as a tool's input, or check against it. */
export const ANSWER_SCHEMA: object = {
  type: "object",
  required: ["form"],
  properties: {
    form: { enum: ANSWER_FORMS, description: "The shape that answers the question. `table` when no chart fits." },
    data: { description: "The numbers, in the shape the form takes. Leave it out when the app passes the data itself.", anyOf: SHAPES.map((s) => ({ ...s.schema, description: shapeText(s) })) },
    asked: { ...list(string), description: "What the question names, spelled as the data spells it. The chart marks it." },
    limit: {
      description: "A limit the question or the data states. A number is one to stay under; `lower` is one to stay above; both make a range.",
      anyOf: [number, { type: "object", properties: { lower: number, upper: number } }],
    },
    unit: { ...string, description: 'What the numbers are in, written after each: "%", "ms", "units". A currency sign goes in front.' },
    title: { ...string, description: "What the chart measures, in a few words." },
    say: { ...string, description: "One sentence that answers the question." },
  },
};

/**
 * Which form answers which question, and when to pick another. The one list: the prompt below, the tool and the
 * library's own guides are all written from it.
 */
export const ANSWER_RULES: readonly { form: AnswerForm; when: string; not?: string }[] = [
  { form: "bar", when: "One number across named things, and one of them was asked about", not: "The things are moments in time: use `line`. Each bar is a whole split into parts: use `stacked-bar`. There are more than about 20 bars: use `table`." },
  { form: "column", when: "How each period went: a month, a week, a day", not: "The question ranks things, not periods (which team, which region): use `bar`. It is a continuous trend, several series, or more than about 24 periods: use `line`." },
  { form: "stacked-bar", when: "What each total is made of", not: "Only the totals matter: use `bar`. The question compares one part across the bars: use `bar` with that part alone. The split changes over time: use `line`, one line per part. More than three parts each need their own name: use `table`." },
  { form: "line", when: "How two or three things changed over time", not: "The points are categories with no order: use `bar`. Only the latest value matters: use `sparkline`." },
  { form: "sparkline", when: "One number and whether it is rising or falling, inside a sentence or a table row", not: "The reader needs a value at a date, or two lines to compare: use `line`. The points are categories with no order: use `bar`." },
  { form: "donut", when: "What share each part has of one whole", not: "The parts are close in size, or there are many of them to rank: use `bar`. The split is compared across several wholes or over time: use `stacked-bar`, one bar per whole. The parts do not add up to one whole: use `bar`." },
  { form: "sankey", when: "Where an amount went, in two or three steps", not: "There is only one split, with no second step: use `bar`. The question is how the parts change over time: use `line`. There are more than about 30 flows, or flows loop back: use `table`." },
  { form: "funnel", when: "Where people drop off on the way through fixed steps, and what fixing one is worth", not: "People take different ways, or come back to a step: use `sankey`. The steps are separate counts, not one group getting smaller: use `bar`. The question is how one step's share changes week to week: use `line`." },
  { form: "scatter", when: "Whether two numbers go together", not: "The x values are dates: use `line`. You compare one number across named things: use `bar`." },
  { form: "box-plot", when: "Where a few named items sit among many readings, against a lower and an upper limit", not: "You are showing change over time: use `line`. There are many groups to compare: use `grouped-box-plot`." },
  { form: "grouped-box-plot", when: "The same measurement across a few groups, against the same two limits", not: "There is one group, and a few named units in it are the question: use `box-plot`. Each group is one number, not a spread: use `bar`. The groups are many points in time and the trend is the question: use `line`." },
  { form: "table", when: "Nothing above fits, or the answer is a list to read rather than a shape to see" },
];

/** The rules as lines for a model, for these forms only: a "not when" that points at a form left out is left out too. */
function ruleLines(forms: readonly AnswerForm[]): string[] {
  return ANSWER_RULES.filter((r) => forms.includes(r.form)).map((r) => {
    const lines = (r.not ?? "").split(". ").map((line, i, all) => (i < all.length - 1 ? `${line}.` : line));
    const not = lines.filter((line) => line && [...line.matchAll(/`([a-z-]+)`/g)].every((m) => forms.includes(m[1] as AnswerForm)));
    return `- \`${r.form}\`: ${r.when}.${not.length ? ` Not when: ${not.join(" ")}` : ""}`;
  });
}

/**
 * The instructions for the model that answers at run time. Put them in its system prompt, then send the question
 * and the data. Pass the forms whose charts you installed to leave the others out; `table` always stays.
 */
export function answerPrompt(forms?: readonly AnswerForm[]): string {
  const mine = ANSWER_FORMS.filter((f) => f === "table" || !forms || forms.includes(f));
  return [
    "You answer a question about numbers with one JSON object, an answer spec. The app draws it as a chart, marks what the question asked about and draws the limit.",
    "",
    "Pick `form` by the question the answer has to settle, not by the shape of the data:",
    ...ruleLines(mine),
    "When no chart fits, use `table`. Never invent a form.",
    "",
    "`data` holds the numbers, copied exactly as you were given them, in the shape the form takes:",
    ...SHAPES.flatMap((s) => (s.forms.some((f) => mine.includes(f)) ? [`- ${shapeText(s, s.forms.filter((f) => mine.includes(f)))}`] : [])),
    "",
    "The other fields:",
    "- `asked`: a list of what the question names, spelled exactly as the data spells it. The chart marks it. Leave it out when the question names nothing that is in the data.",
    '- `limit`: only when the question or the data states one. A number is a limit to stay under. { "lower": 90 } is one to stay above. { "lower": 4.8, "upper": 5.2 } is a range.',
    '- `unit`: what the numbers are in, such as "%" or "ms", when they all share it.',
    "- `title`: what the chart measures, in a few words.",
    "- `say`: one sentence that answers the question.",
    "",
    "Reply with the JSON object alone.",
  ].join("\n");
}

/** The same thing as a tool a model can call: Anthropic's shape, and the schema is plain JSON Schema for any other. */
export const answerTool: { name: "answer"; description: string; input_schema: object } = {
  name: "answer",
  description: ["Answer a question about numbers with a chart or a table. Pick `form` by the question, not by the shape of the data:", ...ruleLines(ANSWER_FORMS), "When no chart fits, use `table`. Never invent a form."].join("\n"),
  input_schema: ANSWER_SCHEMA,
};

const PENDING = Symbol("not finished");
/** Whether JSON text stops before its object closes: a model is still writing it. */
function open(json: string): boolean {
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return false;
  }
  return true;
}
/** The object in a model's reply: bare JSON, inside a code fence, or with words around it. */
function parse(reply: string): unknown {
  const fence = reply.match(/```[a-z]*\s*([\s\S]*?)(?:```|$)/i);
  const body = (fence ? fence[1] : reply).trim();
  const from = body.indexOf("{");
  if (from < 0) return body === "" ? PENDING : undefined;
  const json = body.slice(from);
  for (const candidate of [json, json.slice(0, json.lastIndexOf("}") + 1)]) {
    try {
      return JSON.parse(candidate);
    } catch {}
  }
  return open(json) ? PENDING : undefined;
}

const median = (sorted: readonly number[]) => (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
const cells = (r: Row): Row => Object.fromEntries(Object.entries(r).filter(([, v]) => isCell(v)));
/** Any data as flat rows for a table, whatever shape it came in and whether or not its form could read it. */
export function rowsOf(data: unknown): Row[] {
  if (isObj(data)) {
    if (Array.isArray(data.points)) return rowsOf(data.points).map(({ x, y, ...rest }) => ({ name: rest.name ?? rest.label, [text(data.xName) || "x"]: x, [text(data.yName) || "y"]: y, ...rest }));
    if (!Array.isArray(data.x) || !Array.isArray(data.series)) return [];
    const series = data.series.filter(isObj);
    return data.x.map((x, i) => ({ "": x, ...Object.fromEntries(series.map((s) => [named(s) ?? "", Array.isArray(s.values) ? s.values[i] : null])) }));
  }
  if (!Array.isArray(data)) return [];
  return data.flatMap((r): Row[] => {
    if (!isObj(r)) return isCell(r) ? [{ label: "", value: r }] : [];
    if (isObj(r.parts)) return [{ ...cells(r), ...cells(r.parts) }];
    if (!Array.isArray(r.values)) return [cells(r)];
    const sorted = r.values.flatMap((v) => num(v) ?? []).sort((a, b) => a - b);
    return [{ ...cells(r), readings: sorted.length, ...(sorted.length ? { low: sorted[0], median: median(sorted), high: sorted[sorted.length - 1] } : {}) }];
  });
}

/** A limit as written, tidied: a number for an upper one, else its sides. null when it cannot be read, or names neither side. */
function readLimit(v: unknown): AnswerLimit | undefined | null {
  if (v === undefined || v === null) return undefined;
  const upper = num(v);
  if (upper !== undefined) return upper;
  if (!isObj(v)) return null;
  const sides: { lower?: number; upper?: number } = {};
  for (const side of ["lower", "upper"] as const) {
    if (v[side] === undefined || v[side] === null) continue;
    const n = num(v[side]);
    if (n === undefined) return null;
    sides[side] = n;
  }
  if (sides.lower === undefined && sides.upper === undefined) return null;
  return sides.lower === undefined ? sides.upper : sides;
}
const sidesOf = (limit: AnswerLimit | undefined) => (typeof limit === "number" ? { upper: limit } : limit ?? {});

export type AnswerRead =
  | { ok: true; spec: AnswerSpec }
  /** `rows` is whatever of the data can still go in a table, `say` the sentence. `pending`: the text is JSON that has not closed yet, which is how a reply looks mid-stream and how one cut short looks at its end. */
  | { ok: false; why: string; rows?: readonly Record<string, unknown>[]; say?: string; pending?: true };

const key = (s: string) => s.trim().toLowerCase();
const words = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/**
 * Reads what a model wrote: an object, a JSON string, or JSON inside a code fence. It never throws.
 * A spec that reads comes back tidied: numbers as numbers, `asked` spelled as the data spells it.
 * `data`, when the app has the numbers itself, takes the place of the spec's.
 */
export function readAnswer(input: unknown, data?: unknown): AnswerRead {
  const raw = typeof input === "string" ? parse(input) : input;
  if (raw === PENDING) return { ok: false, why: "The spec is not finished.", pending: true };
  if (!isObj(raw)) return { ok: false, why: "The spec is not a JSON object." };
  const given = data === undefined || data === null ? raw.data : data;
  const say = words(raw.say);
  const fail = (why: string): AnswerRead => ({ ok: false, why, rows: rowsOf(given), ...(say ? { say } : {}) });

  const form = key(text(raw.form) ?? "") as AnswerForm;
  if (!ANSWER_FORMS.includes(form)) return fail(raw.form === undefined ? "The spec names no form." : `"${text(raw.form) ?? typeof raw.form}" is not a form.`);
  const read = FORMS[form].read(given);
  if (typeof read === "string") return fail(`For ${form}, ${read}.`);
  if (read.empty) return fail("There is no data.");

  const asked: string[] = [];
  for (const one of Array.isArray(raw.asked) ? raw.asked : raw.asked === undefined || raw.asked === null ? [] : [raw.asked]) {
    const name = text(one);
    if (name === undefined) return fail("asked should be a list of names.");
    const match = read.names ? read.names.find((n) => key(n) === key(name)) : name.trim();
    if (match === undefined) return fail(`asked names "${name.trim()}", which is not in the data.`);
    if (!asked.includes(match)) asked.push(match);
  }

  const limit = readLimit(raw.limit);
  const { lower, upper } = sidesOf(limit ?? undefined);
  const fits = { none: true, upper: lower === undefined, one: lower === undefined || upper === undefined, both: lower !== undefined && upper !== undefined }[FORMS[form].limit];
  if (limit === null) return fail("limit should be a number, or { lower, upper }.");
  if (!fits) return fail({ upper: `${form} draws a limit to stay under, not one to stay above.`, one: `${form} draws one limit, not two.`, both: `${form} needs limit as { lower, upper }.`, none: "" }[FORMS[form].limit]);

  const [unit, title] = [words(raw.unit), words(raw.title)];
  return { ok: true, spec: { form, data: read.data, ...(asked.length ? { asked } : {}), ...(limit === undefined ? {} : { limit }), ...(unit ? { unit } : {}), ...(title ? { title } : {}), ...(say ? { say } : {}) } };
}

const figure = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 6 });
const FORMATS = new Map<string, (v: number) => string>();
/** A number with its unit: no space for a symbol (45%, 8s), a space before a word (340 KB), a currency sign in front. One function per unit, so a chart is not handed a new one on every render. */
function withUnit(unit: string): (v: number) => string {
  const made = FORMATS.get(unit) ?? (/^[$€£¥₩]$/.test(unit) ? (v: number) => `${v < 0 ? "-" : ""}${unit}${figure(Math.abs(v))}` : (v: number) => `${figure(v)}${/^[a-z]{2}/i.test(unit) ? " " : ""}${unit}`);
  FORMATS.set(unit, made);
  return made;
}

/**
 * The props a spec gives its form's chart: `asked` under the name that chart marks by (`highlight` or `focus`),
 * the limit in the shape it draws, the unit as its number format. A limit or a name the chart has no place for is
 * left out. Nothing here lets the reader change the chart: no handlers, and the funnel's what-if is off.
 * `data`, in the form's shape, takes the place of the spec's; in another shape it throws, with the reason.
 */
export function chartProps(spec: AnswerSpec, data?: unknown): Record<string, unknown> {
  let d = spec.data;
  if (data !== undefined && data !== null && spec.form !== "table") {
    const read = FORMS[spec.form].read(data);
    if (typeof read === "string") throw new Error(`For ${spec.form}, ${read}.`);
    d = read.data;
  }
  const asked = spec.asked ?? [];
  const { lower, upper } = sidesOf(spec.limit);
  const one = upper !== undefined ? { limit: { value: upper, side: "upper" } } : lower !== undefined ? { limit: { value: lower, side: "lower" } } : {};
  const all = asked.length ? { highlight: asked } : {};
  const format = spec.unit ? { format: withUnit(spec.unit) } : {};
  switch (spec.form) {
    case "bar":
    case "column":
      return { data: d, ...all, ...(upper === undefined ? {} : { limit: upper }), ...format };
    case "donut":
    case "stacked-bar":
    case "sankey":
      return { data: d, ...all, ...format };
    case "funnel":
      return { data: d, ...(asked.length ? { highlight: asked[0] } : {}), whatIf: false, ...format };
    case "line":
      return { ...(d as { x: string[]; series: unknown[] }), ...(asked.length ? { focus: asked[0] } : {}), ...one, ...format };
    case "sparkline":
      return { values: d, ...one, ...format };
    case "scatter": {
      const { points, ...axes } = d as { points: unknown[]; xName?: string; yName?: string };
      return { data: points, ...axes, ...all, ...one, trend: true };
    }
    case "box-plot": {
      const readings = d as (number | { label: string; value: number })[];
      const marked = readings.filter((r) => typeof r !== "number" && asked.includes(r.label));
      return { values: readings.map((r) => (typeof r === "number" ? r : r.value)), limits: { lower, upper }, ...(marked.length ? { highlight: marked } : {}), ...format };
    }
    case "grouped-box-plot":
      return { groups: d, limits: { lower, upper }, ...(asked.length ? { focus: asked[0] } : {}), ...format };
    default:
      return {};
  }
}

/** Every word it shows or says. Pass your own to rename or translate. */
export type AnswerLabels = {
  /** The one line shown when there is no chart, no table and no sentence to show. */
  cant: string;
  /** Under a table cut at 50 rows: how many it does not show. */
  more: (rows: number) => string;
  /** The table's name for screen readers, when the spec has no title. */
  table: string;
  /** Column headings for the keys a spec's data uses. A key that is not listed shows as it is. */
  columns: Record<string, string>;
};
export const ANSWER_LABELS: AnswerLabels = {
  cant: "This answer can't be drawn.",
  more: (rows) => `${figure(rows)} more ${rows === 1 ? "row" : "rows"}`,
  table: "Table",
  columns: { label: "Name", name: "Name", value: "Value", note: "Note", why: "Why", from: "From", to: "To", group: "Group", size: "Size", readings: "Readings", low: "Low", median: "Median", high: "High" },
};

export type AnswerProps = {
  /** What the model wrote: an object, a JSON string, or the text of its reply. */
  spec: unknown;
  /** "streaming" while the model is still writing: nothing is drawn until the spec reads. "done" (the default): a spec that does not read is drawn as its table, its sentence or one line, never left blank. */
  status?: "streaming" | "done";
  /** The charts you installed, by form: { bar: BarChart, line: LineChart }. A form with no chart here is drawn as a table. A chart is handed a number format, a function, so render Answer from a client file. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  charts?: Partial<Record<Exclude<AnswerForm, "table">, ComponentType<any>>>;
  /** The numbers, when your app has them: they take the place of the spec's `data`, in the same shape. */
  data?: unknown;
  /** Your own words: the line for an answer that cannot be drawn, the table's headings and its count of rows not shown. */
  labels?: Partial<AnswerLabels>;
  className?: string;
};

const MAX_ROWS = 50;
const blank = (v: unknown) => v === "" || v === null || v === undefined;

function Table({ rows, asked, unit, name, t }: { rows: readonly Row[]; asked: readonly string[]; unit?: string; name: string; t: AnswerLabels }) {
  const shown = rows.slice(0, MAX_ROWS);
  const keys = uniq(shown.flatMap(Object.keys)).filter((k) => shown.some((r) => !blank(r[k])));
  const numeric = keys.map((k) => shown.every((r) => blank(r[k]) || typeof r[k] === "number"));
  const mark = (v: unknown) => (typeof v === "string" && asked.includes(v) ? "ans-asked" : undefined);
  const cell = (k: string, v: unknown) => (typeof v === "number" ? (unit && k !== "readings" ? withUnit(unit)(v) : figure(v)) : blank(v) ? "" : String(v));
  return (
    <>
      <div className="ans-scroll" role="region" aria-label={name} tabIndex={0}>
        <table className="ans-table">
          <thead>
            <tr>
              {keys.map((k, j) => (
                <th key={k} scope="col" className={[numeric[j] && "ans-num", mark(k)].filter(Boolean).join(" ") || undefined}>{Object.prototype.hasOwnProperty.call(t.columns, k) ? t.columns[k] : k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {keys.map((k, j) => (
                  <td key={k} className={numeric[j] ? "ans-num" : mark(r[k])}>{cell(k, r[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > MAX_ROWS && <p className="ans-more">{t.more(rows.length - MAX_ROWS)}</p>}
    </>
  );
}

/**
 * Draws a model's answer: the sentence, then the chart for the spec's form with what was asked about marked and
 * the limit drawn. With no chart for that form, or a spec that does not read, the same data as a table; with no
 * rows, the sentence alone; with no sentence, one fixed line. Never a blank and never an error, except while
 * `status` says the reply is still streaming and the spec does not read yet. The chart is read-only, so it
 * cannot come to disagree with the sentence.
 */
export function Answer({ spec, status = "done", charts, data, labels, className }: AnswerProps): ReactNode {
  if (spec === null || spec === undefined) return null;
  const read = readAnswer(spec, data);
  if (!read.ok && status === "streaming") return null;
  const t: AnswerLabels = { ...ANSWER_LABELS, ...labels, columns: { ...ANSWER_LABELS.columns, ...labels?.columns } };
  const got = read.ok ? read.spec : undefined;
  const Chart = got && got.form !== "table" ? charts?.[got.form] : undefined;
  const rows = got ? rowsOf(got.data) : (read as { rows?: readonly Row[] }).rows ?? [];
  const say = got ? got.say : (read as { say?: string }).say;
  // a sparkline is a trend in a line of text: with a sentence to sit in, it goes at its end
  const inline = Chart && got!.form === "sparkline" && say ? <Chart {...chartProps(got!)} /> : null;
  const drawn = inline ? null : Chart ? (
    <div className="ans-chart">
      <Chart {...chartProps(got!)} />
    </div>
  ) : rows.length ? (
    <Table rows={rows} asked={got?.asked ?? []} unit={got && got.form !== "scatter" && got.form !== "table" ? got.unit : undefined} name={got?.title ?? t.table} t={t} />
  ) : null;
  return (
    <div className={`ans${className ? ` ${className}` : ""}`}>
      <style href="ans-answer" precedence="default">{ANSWER_CSS}</style>
      {say && (
        <p className="ans-say">
          {say}
          {inline && " "}
          {inline}
        </p>
      )}
      {drawn && got?.title && <p className="ans-title">{got.title}</p>}
      {drawn}
      {!drawn && !say && <p className="ans-say">{t.cant}</p>}
    </div>
  );
}

export const ANSWER_CSS = `
:where(.ans,.ans-theme){
  --ans-text:var(--garage-text,#374151);--ans-text-strong:var(--garage-text-strong,#111827);--ans-text-muted:var(--garage-text-muted,#6b7280);
  --ans-grid:var(--garage-grid,#eceef1);--ans-focus:var(--garage-accent,#2563eb);
}
.ans{display:grid;gap:.75em;min-width:0;color:var(--ans-text);font-weight:var(--garage-weight,400);line-height:var(--garage-leading-host,1.5);overflow-wrap:anywhere}
.ans-say,.ans-title,.ans-more{margin:0}
.ans-title{color:var(--ans-text-strong);font-weight:var(--garage-weight-strong,600)}
.ans-title+*{margin-block-start:-.25em}
.ans-chart{min-width:0}
.ans-scroll{min-width:0;overflow-x:auto;scrollbar-width:none;outline:none}
.ans-scroll::-webkit-scrollbar{display:none}
.ans-scroll:focus-visible{box-shadow:0 0 0 .125em var(--ans-focus);border-radius:var(--garage-radius,8px)}
.ans-table{min-width:100%;border-collapse:collapse}
.ans-table th,.ans-table td{padding:.25em .5em;border-bottom:var(--garage-stroke-hair,1px) solid var(--ans-grid);font-weight:var(--garage-weight,400);text-align:start;vertical-align:top;overflow-wrap:normal}
.ans-table th:first-child,.ans-table td:first-child{padding-inline-start:0}
.ans-table th:last-child,.ans-table td:last-child{padding-inline-end:0}
.ans-table th{color:var(--ans-text-muted)}
.ans-table .ans-num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.ans-table .ans-asked{color:var(--ans-text-strong);font-weight:var(--garage-weight-strong,600)}
.ans-more{color:var(--ans-text-muted)}
@media (prefers-reduced-motion:reduce){.ans-scroll{scroll-behavior:auto}}
:where(.ans-dark .ans,.ans.ans-dark,.ans-dark .ans-theme,.ans-theme.ans-dark,.dark .ans,.dark .ans-theme){
  --ans-text:var(--garage-text-dark,#d1d5db);--ans-text-strong:var(--garage-text-strong-dark,#f9fafb);--ans-text-muted:var(--garage-text-muted-dark,#9ca3af);
  --ans-grid:var(--garage-grid-dark,#26282c);--ans-focus:var(--garage-accent-dark,#4f8ff7);
}
@media (forced-colors:active){
.ans,.ans-theme{--ans-text:CanvasText!important;--ans-text-strong:CanvasText!important;--ans-text-muted:CanvasText!important;--ans-grid:GrayText!important;--ans-focus:Highlight!important}
.ans{forced-color-adjust:none}
}
`;
