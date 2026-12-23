<p align="center">
  <a href="https://ui.bryangarage.dev">
    <img src=".github/assets/garage-ui.png" width="100%" alt="Garage UI: React charts built for your AI agents. Under the headline, a mock AI answer with a sankey of where new sign-ups went.">
  </a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT + Commons Clause license" src="https://img.shields.io/badge/license-MIT%20%2B%20Commons%20Clause-18181b?style=flat-square"></a>
  <img alt="0 dependencies" src="https://img.shields.io/badge/dependencies-0-18181b?style=flat-square">
  <img alt="1 file per component" src="https://img.shields.io/badge/1%20file-per%20component-18181b?style=flat-square">
  <a href="#install"><img alt="shadcn registry" src="https://img.shields.io/badge/shadcn-registry-18181b?style=flat-square"></a>
  <a href="#components"><img alt="25 components" src="https://img.shields.io/badge/components-25-2563eb?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://ui.bryangarage.dev"><b>Website</b></a>
  &nbsp;·&nbsp;
  <a href="#showcase"><b>Showcase</b></a>
  &nbsp;·&nbsp;
  <a href="#install"><b>Install</b></a>
  &nbsp;·&nbsp;
  <a href="#theming"><b>Theming</b></a>
  &nbsp;·&nbsp;
  <a href="#components"><b>Components</b></a>
  &nbsp;·&nbsp;
  <a href="https://bryangarage.dev"><b>Bryan Oh</b></a>
</p>

**React charts built for your AI agents.** When a tool returns numbers, the answer shows a
chart that says what the numbers mean: the value you asked about in the accent,
the limit it is near, the gap drawn and named. Around the charts sit the parts
of the conversation itself: a prompt input, messages, feedback, attachments and
suggestions, and for agents, the step they are on, an eval scorecard and what a
run cost.

Made for everyone building AI products. Designed by
[Bryan Oh](https://bryangarage.dev).

Each component is one `.tsx` file, React only, with zero dependencies. Install
one with the shadcn CLI, or copy the file into your project and edit any line.

## Showcase

Recorded from the live previews on [ui.bryangarage.dev](https://ui.bryangarage.dev):
each component plays its entrance, then steps through what its props add.
Click one for the live preview, a form to try your own numbers, the props and the code.
Everything on this page runs on mock data.

<table>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/box-plot-with-limits"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/box-plot-with-limits-dark.gif">
<img alt="Box plot with limits: twenty mock readings against a lower and upper limit, three marked units named, and the gap from the highest to the upper limit drawn" src=".github/assets/showcase/box-plot-with-limits.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/box-plot-with-limits"><b>Box plot with limits</b></a><br>
<sub>Every value against two limits, with the values you mark named and the gap to the nearest limit drawn.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/grouped-box-plot"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/grouped-box-plot-dark.gif">
<img alt="Grouped box plot: mock speaker readings for three builds against the same two limits, the first build past the upper limit and in the accent" src=".github/assets/showcase/grouped-box-plot.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/grouped-box-plot"><b>Grouped box plot</b></a><br>
<sub>Several groups side by side against the same two limits, with each group's room to the nearest limit printed and the closest group in the accent.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/sparkline"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/sparkline-dark.gif">
<img alt="Sparkline: this week's failure rate for five mock products, each with a small line of its last eight weeks, the one over the 6% limit in red" src=".github/assets/showcase/sparkline.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/sparkline"><b>Sparkline</b></a><br>
<sub>A trend in a line of text.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/bar-chart"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/bar-chart-dark.gif">
<img alt="Bar chart: display failure rate for six mock suppliers, highest first, shown in its solid, dither and glow looks" src=".github/assets/showcase/bar-chart.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/bar-chart"><b>Bar chart</b></a><br>
<sub>Horizontal bars, highest first, with an accent for the bar you asked about and a limit that turns the part past it red.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/stacked-bar-chart"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/stacked-bar-chart-dark.gif">
<img alt="Stacked bar chart: display failure rate for six mock suppliers, each bar split into three failure types and Other, shown in its solid, dither and glow looks" src=".github/assets/showcase/stacked-bar-chart.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/stacked-bar-chart"><b>Stacked bar chart</b></a><br>
<sub>Horizontal bars split into up to three named parts and Other, highest total first, with one tooltip that lists every part.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/line-chart"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/line-chart-dark.gif">
<img alt="Line chart: how one line changed over time against another, with a target and the events that explain a bend, shown in its solid, dither and glow looks" src=".github/assets/showcase/line-chart.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/line-chart"><b>Line chart</b></a><br>
<sub>Two or three lines over time against a limit, each named at its end, with one tooltip that reads them all at once.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/sankey"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/sankey-dark.gif">
<img alt="Sankey: where a mock app's visitors went in a month, step by step from where they came in to sign-up, activation and churn, with the part the question asked about in the accent, shown in its solid, dither and glow looks" src=".github/assets/showcase/sankey.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/sankey"><b>Sankey</b></a><br>
<sub>Where an amount went, step by step, with every node named with its value and only the part past a limit in red.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/funnel"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/funnel-dark.gif">
<img alt="Funnel: where people drop off on the way from a mock recipe app's first visit to paying, one shape that narrows step by step with each step's share and reason under it, the whole shape in the accent, the biggest drop named in bold, and a share dragged to show what fixing it is worth, shown in its solid, dither and glow looks" src=".github/assets/showcase/funnel.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/funnel"><b>Funnel</b></a><br>
<sub>Where people drop off, step by step: one shape that narrows, each step's share and reason under it, the biggest drop in blue, and a share to drag to see what fixing it is worth.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/donut-chart"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/donut-chart-dark.gif">
<img alt="Donut chart: a mock app's paying subscribers by plan, five slices each named with its share, the Annual plan in the accent and the smallest plans folded into Other, shown in its solid and dither looks" src=".github/assets/showcase/donut-chart.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/donut-chart"><b>Donut chart</b></a><br>
<sub>What share each part has of one whole: five slices at most, every slice named with its share, the one asked about in blue.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/scatter-plot"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/scatter-plot-dark.gif">
<img alt="Scatter plot: price per night against guest rating for 60 mock holiday listings, three shortlisted listings named in the accent, a trend line and the listings under a 4.0 rating in red" src=".github/assets/showcase/scatter-plot.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/scatter-plot"><b>Scatter plot</b></a><br>
<sub>Two numbers per point to show whether they go together, with the points the question names labelled in the accent and an optional trend line that says how strong the link is.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/column-chart"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/column-chart-dark.gif">
<img alt="Column chart: how each period went, a vertical bar per week of mock hours worked, oldest first, against a 40-hour limit, shown in its solid, dither and glow looks" src=".github/assets/showcase/column-chart.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/column-chart"><b>Column chart</b></a><br>
<sub>Vertical bars, one per period, oldest first, with an accent for the period you asked about and a limit that turns the part past it red.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/prompt-input"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/prompt-input-dark.gif">
<img alt="Prompt input: where a person writes to an assistant, with one button that sends and turns into Stop while a mock reply streams in" src=".github/assets/showcase/prompt-input.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/prompt-input"><b>Prompt input</b></a><br>
<sub>Where a person writes to an assistant: it grows with the text, sends on Enter, and its one button turns into Stop while the answer comes in.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/message"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/message-dark.gif">
<img alt="Message: a user question and an assistant answer that streams in without jumping, with formatted text, a code block with Copy, a list, and a live bar chart inside the answer, on mock data" src=".github/assets/showcase/message.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/message"><b>Message</b></a><br>
<sub>A user or assistant chat message with light formatting, code blocks with Copy, room for a chart inside the answer, and text that streams in without jumping.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/thinking-state"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/thinking-state-dark.gif">
<img alt="Thinking state: what an agent is doing while it works, the step it is on in words beside a moving infinity mark and a ticking time, folded to one line once it is done" src=".github/assets/showcase/thinking-state.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/thinking-state"><b>Thinking state</b></a><br>
<sub>The step an agent is on and how long it has run, folded to one line when it is done, with every step a click away.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/feedback"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/feedback-dark.gif">
<img alt="Feedback: the row under an assistant answer to copy it, rate it up or down and ask again, with a short card after a thumbs down that asks what was off, on mock data" src=".github/assets/showcase/feedback.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/feedback"><b>Feedback</b></a><br>
<sub>The row under an answer: Copy, a thumb up or down, and Try again, with a short card that asks what was off after a thumbs down.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/attachment"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/attachment-dark.gif">
<img alt="Attachment: three files dropped on a prompt input fly out of a fan of cards into a row of chips, each with a line along its foot as a mock upload; one fails and shows Retry" src=".github/assets/showcase/attachment.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/attachment"><b>Attachment</b></a><br>
<sub>Files dropped on the field or picked from +, as chips with a line along their foot while they upload, Retry for one that failed and +N for the rest.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/suggestions"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/suggestions-dark.gif">
<img alt="Suggestions: follow-up prompts under an answer, each with a small drawing of the chart it leads to; picking one sends it and the answer comes back with that chart, on mock household spending" src=".github/assets/showcase/suggestions.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/suggestions"><b>Suggestions</b></a><br>
<sub>Follow-up prompts as chips, cards or a list, each with a small drawing of the chart it leads to.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/eval-scorecard"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/eval-scorecard-dark.gif">
<img alt="Eval scorecard: one eval run of a mock refund agent against its last version, the pass rate in a sentence, each metric as a bar, left when worse and right when better, and the cases that broke, with only what got worse in red" src=".github/assets/showcase/eval-scorecard.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/eval-scorecard"><b>Eval scorecard</b></a><br>
<sub>One eval run against the last version: the pass rate in a sentence, each metric as a bar, left when worse and right when better, and the cases that broke, with only what got worse in red.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/spend-breakdown"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/spend-breakdown-dark.gif">
<img alt="Spend breakdown: what one agent run cost, a bar per step split by model, each step starting where the last one ended, against a budget tick on every row, with what is spent past it in red, on mock data" src=".github/assets/showcase/spend-breakdown.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/spend-breakdown"><b>Spend breakdown</b></a><br>
<sub>What one agent run cost, a bar per step split by model, each step starting where the last one ended, against a budget whose tick runs down every row.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/agent-map"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/agent-map-dark.gif">
<img alt="Agent map: a mock team of agents comes in, the lead, its agents and their tools; the one that waits for a person asks its question over the map, with the button that answers it" src=".github/assets/showcase/agent-map.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/agent-map"><b>Agent map</b></a><br>
<sub>Who calls whom in a team of agents: what waits for you asked first, then each agent with its status, time and calls.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/permission-request"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/permission-request-dark.gif">
<img alt="Permission request: a mock coding agent asks before it pushes to main, with the exact command, whether it can be undone and three choices; then a request to spend money with a chart of the last runs, one to delete files, the same choices as a list, and three requests as rows" src=".github/assets/showcase/permission-request.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/permission-request"><b>Permission request</b></a><br>
<sub>An agent asks before it acts: what it wants to do, the exact command or amount, and whether it can be undone, with Allow once, Always allow and Deny.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/approval-queue"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/approval-queue-dark.gif">
<img alt="Approval queue: three mock requests waiting, a push open in front and a line each for a spend and a delete that cannot be undone; then the same test run asked by four sessions, answered once; then the rest as a stack of cards" src=".github/assets/showcase/approval-queue.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/approval-queue"><b>Approval queue</b></a><br>
<sub>Everything your agents are waiting on: one request in front, the rest a line each with whether it can be undone, and the same ask answered once.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/diff-review"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/diff-review-dark.gif">
<img alt="Diff review: a mock coding agent's finished change, a three-line fix shown whole; then a React upgrade of 23 files where a rule flagged two and the rest fold into one line; then a coupon field with a deleted test and a new dependency flagged" src=".github/assets/showcase/diff-review.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/diff-review"><b>Diff review</b></a><br>
<sub>An agent's finished change: what your rules flagged opens line by line, the rest folds into one line, with Keep, Ask for changes and Discard.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/context"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/context-dark.gif">
<img alt="Context: a mock coding session's context window, how many turns fit before older messages are summarised, two items picked to go with the room now and after, then the same session with plenty of room, past the point and just summarised, in solid, dither and glow, on mock data" src=".github/assets/showcase/context.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/context"><b>Context</b></a><br>
<sub>What fills a model's context window and how many turns fit before older messages are summarised: what can go, by kind or by turn.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/answer"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/assets/showcase/answer-dark.gif">
<img alt="Answer: a model's small JSON spec drawn as the chart for its form, with what the question asked about marked and the limit drawn; the same rows as a table when no chart is handed in, and the sentence alone when the spec does not read, on mock supplier data" src=".github/assets/showcase/answer.gif" width="100%">
</picture></a>
<br><a href="https://ui.bryangarage.dev/components/answer"><b>Answer</b></a><br>
<sub>A model writes one small JSON spec and this draws it: the chart for its form with what the question asked about marked and the limit drawn, or a table when no chart fits.</sub>
</td>
</tr>
</table>

## What every component does

- **One file, zero dependencies.** No chart library, no Tailwind requirement, no
  animation library. Each component is the one file you see in [`components/`](components).
- **Mono by default.** One gray for everything, one accent for what the reader
  should look at, red only for past a limit. Light and dark both ship.
- **Keyboard and screen readers.** Every component works from the keyboard. In a
  chart the arrow keys step through the data, with Home, End and Esc, and a
  screen reader hears one sentence for the whole chart, then a line for each
  step. Reduced motion turns every entrance off.
- **Charts keep 12px text.** A chart redraws for its width instead of scaling, so
  its labels never overlap. No component overflows at 390px or 1280px.
- **One design standard.** Every component takes the same colours, type, corners,
  spacing and motion from one set of tokens, so they read as one library. A
  test holds every component to them. See [Theming](#theming).
- **Your words.** A `labels` prop covers every word a component draws or says, so
  you can rename or translate it.

## Install

Every component needs React and nothing else: no packages to add, no CSS to paste.

### Copy the file

Copy a file from [`components/`](components) into your project and import it. That is
the whole install, and every line is yours to edit.

### With the shadcn CLI

```bash
npx shadcn@latest add @garage/bar-chart
```

Swap `bar-chart` for any name under [Components](#components), or list them all
with `npx shadcn@latest search @garage`. pnpm, yarn and bun work too
(`pnpm dlx`, `yarn dlx`, `bunx`). Garage UI is in the shadcn registry index, so
`@garage` needs no setup. The full address works as well:
`npx shadcn@latest add https://ui.bryangarage.dev/r/bar-chart.json`.

No `components.json` yet? Without one, the CLI offers to run `shadcn init`, which
installs packages and rewrites your global CSS. Add this file at the project root
first, and `add` writes only the component:

```json
{
  "style": "new-york",
  "tailwind": { "css": "", "baseColor": "neutral" },
  "aliases": { "components": "@/components", "utils": "@/lib/utils" }
}
```

No `@` path alias (a new Vite app has none)? Use `src/components` and
`src/lib/utils` in `aliases`, or the CLI makes a folder named `@`.

### With your coding agent

- **Prompt.** Tell Claude Code, Cursor or Codex:
  `Add the bar chart from https://ui.bryangarage.dev/r/bar-chart.json to components/, then render it once on the home page with its usage example from https://ui.bryangarage.dev/llms-full.txt. Change nothing else.`
- **llms.txt.** The site publishes [`/llms.txt`](https://ui.bryangarage.dev/llms.txt)
  and [`/llms-full.txt`](https://ui.bryangarage.dev/llms-full.txt): what each
  component is for, when to pick something else, its props and its theme
  variables. Point your agent at either one and ask it to answer with a chart.
- **Skill.** Add the Garage UI skill so your agent picks one of these charts before
  it draws one by hand:

  ```bash
  npx skills add BryanOoh/garage-ui
  ```

  The skill is [`skills/garage-ui`](skills/garage-ui/SKILL.md): which chart answers
  which question, how to install it, and how to wire it to a tool result.

## Use

```tsx
"use client";

import { BarChart } from "@/components/bar-chart";

// When a tool returns a rate per supplier, answer with the chart, not a table.
export function SupplierAnswer({ result }: { result: SupplierResult }) {
  return (
    <BarChart
      data={result.rows.map((r) => ({ label: r.supplier, value: r.failureRate }))}
      highlight={result.asked} // the supplier the question named
      limit={result.limit}
      format={(v) => `${v}%`}
    />
  );
}
```

Each component's page has the full props table, the keyboard map and the theme variables.

## Theming

Every component reads its design values from shared CSS variables named
`--garage-*`, with its own default as the fallback. Set one on `:root` or on any
parent and every component follows:

```css
:root {
  --garage-accent: #7c3aed;       /* what the reader should look at */
  --garage-accent-dark: #a78bfa;  /* the same, in dark mode */
  --garage-radius: 4px;           /* tooltip and focus ring corners */
}
```

[`styles/tokens.css`](styles/tokens.css) lists all of them with their defaults.
Loading it is optional: without it, every component draws exactly the same.

| Group | Tokens |
| --- | --- |
| Colour | accent, over (past a limit), gray, text, text muted, text strong, surface, grid, axis, tooltip background and text |
| Type | regular and strong weight, tooltip line height |
| Shape | corner radius, bar and swatch sizes, focus ring width |
| Stroke | hairline, line and strong widths |
| Elevation | tooltip shadow |
| Space | tooltip padding and offset, and the gaps between rows, labels, list items and legend items, on a 4px scale |
| Size | tooltip minimum and maximum width |
| Opacity | dimmed marks, tooltip notes, the loading pulse |
| Motion | two easing curves, five durations, the delay before labels fade in |

- **Light and dark are set separately.** A colour has two names: `--garage-accent`
  for light and `--garage-accent-dark` for dark. A colour that works on white
  rarely works on near-black. Values that are not colours have one name.
- **A class on one component still wins.** Each one also has its own variables
  (`--bch-highlight` on the bar chart), and those beat the shared ones.
- **Text size is fixed.** Charts lay their labels out for 12px text on 16px
  lines, so those two are not tokens: a different size would make labels collide.
- **Only the default colours are checked.** They pass a colour-blind check in
  light and dark. A colour you set has not been through it.

## Components

All 25 components, grouped the same way as on the site. Each name links to
its live page; the source is `components/<group>/<name>.tsx`.

| Group | Components | Source |
| --- | --- | --- |
| **Data** (11) | [Box plot with limits](https://ui.bryangarage.dev/components/box-plot-with-limits) · [Grouped box plot](https://ui.bryangarage.dev/components/grouped-box-plot) · [Sparkline](https://ui.bryangarage.dev/components/sparkline) · [Bar chart](https://ui.bryangarage.dev/components/bar-chart) · [Stacked bar chart](https://ui.bryangarage.dev/components/stacked-bar-chart) · [Line chart](https://ui.bryangarage.dev/components/line-chart) · [Sankey](https://ui.bryangarage.dev/components/sankey) · [Funnel](https://ui.bryangarage.dev/components/funnel) · [Donut chart](https://ui.bryangarage.dev/components/donut-chart) · [Scatter plot](https://ui.bryangarage.dev/components/scatter-plot) · [Column chart](https://ui.bryangarage.dev/components/column-chart) | [`data/`](components/data) |
| **Chat** (6) | [Prompt input](https://ui.bryangarage.dev/components/prompt-input) · [Message](https://ui.bryangarage.dev/components/message) · [Feedback](https://ui.bryangarage.dev/components/feedback) · [Attachment](https://ui.bryangarage.dev/components/attachment) · [Suggestions](https://ui.bryangarage.dev/components/suggestions) · [Answer](https://ui.bryangarage.dev/components/answer) | [`chat/`](components/chat) |
| **Agents** (8) | [Thinking state](https://ui.bryangarage.dev/components/thinking-state) · [Eval scorecard](https://ui.bryangarage.dev/components/eval-scorecard) · [Spend breakdown](https://ui.bryangarage.dev/components/spend-breakdown) · [Agent map](https://ui.bryangarage.dev/components/agent-map) · [Permission request](https://ui.bryangarage.dev/components/permission-request) · [Approval queue](https://ui.bryangarage.dev/components/approval-queue) · [Diff review](https://ui.bryangarage.dev/components/diff-review) · [Context](https://ui.bryangarage.dev/components/context) | [`agents/`](components/agents) |

## Licence

MIT with the [Commons Clause](https://commonsclause.com): use the components in anything you make, including client work and products you sell, but do not sell the components themselves, on their own or as a kit, library or template. See [LICENSE](LICENSE).

What is not covered, as written in [NOTICE](NOTICE): the site at ui.bryangarage.dev, the name "Garage UI" and its mark, and the site's fonts. Copies taken while Garage UI was MIT alone stay MIT.
