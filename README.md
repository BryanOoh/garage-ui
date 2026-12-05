<p align="center">
  <a href="https://ui.bryangarage.dev">
    <img src=".github/assets/garage-ui.png" width="100%" alt="Garage UI: React components built for your AI agents. Under the headline, a mock AI answer with a box plot in it.">
  </a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-18181b?style=flat-square"></a>
  <img alt="0 dependencies" src="https://img.shields.io/badge/dependencies-0-18181b?style=flat-square">
  <img alt="1 file per chart" src="https://img.shields.io/badge/1%20file-per%20chart-18181b?style=flat-square">
  <a href="#install"><img alt="shadcn registry" src="https://img.shields.io/badge/shadcn-registry-18181b?style=flat-square"></a>
  <a href="#charts"><img alt="10 components" src="https://img.shields.io/badge/components-10-2563eb?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://ui.bryangarage.dev"><b>Website</b></a>
  &nbsp;·&nbsp;
  <a href="#charts"><b>Charts</b></a>
  &nbsp;·&nbsp;
  <a href="#install"><b>Install</b></a>
  &nbsp;·&nbsp;
  <a href="#use-it-with-an-ai-agent"><b>Use with AI</b></a>
  &nbsp;·&nbsp;
  <a href="https://bryangarage.dev"><b>Bryan Oh</b></a>
</p>

**React components built for your AI agents.** When a tool returns numbers, the answer shows a
chart that says what the numbers mean: the value you asked about in the accent,
the limit it is near, the gap drawn and named.

Made for everyone building AI products. Designed by
[Bryan Oh](https://bryangarage.dev).

Each chart is one `.tsx` file, React only, with zero dependencies. Install one
with the shadcn CLI, or copy the file into your project and edit any line.

## Charts

Captured from the live previews on [ui.bryangarage.dev](https://ui.bryangarage.dev).
Click one for the live chart, a form to try your own numbers, the props and the code.
Every chart on this page runs on mock data.

<table>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/box-plot-with-limits"><img alt="Box plot with limits: twenty mock readings against a lower and upper limit, three marked units named, and the gap from the highest to the upper limit drawn" src=".github/assets/box-plot-with-limits.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/box-plot-with-limits"><b>Box plot with limits</b></a><br>
<sub>Every value against two limits, with the values you mark named and the gap to the nearest limit drawn.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/grouped-box-plot"><img alt="Grouped box plot: mock speaker readings for three builds against the same two limits, the first build past the upper limit and in the accent" src=".github/assets/grouped-box-plot.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/grouped-box-plot"><b>Grouped box plot</b></a><br>
<sub>Several groups side by side against the same two limits, with each group's room to the nearest limit printed and the closest group in the accent.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/sparkline"><img alt="Sparkline: this week's failure rate for five mock products, each with a small line of its last eight weeks, the one over the 6% limit in red" src=".github/assets/sparkline.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/sparkline"><b>Sparkline</b></a><br>
<sub>A trend in a line of text.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/bar-chart"><img alt="Bar chart: display failure rate for six mock suppliers, highest first" src=".github/assets/bar-chart.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/bar-chart"><b>Bar chart</b></a><br>
<sub>Horizontal bars, highest first, with an accent for the bar you asked about and a limit that turns the part past it red.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/stacked-bar-chart"><img alt="Stacked bar chart: display failure rate for six mock suppliers, each bar split into three failure types and Other" src=".github/assets/stacked-bar-chart.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/stacked-bar-chart"><b>Stacked bar chart</b></a><br>
<sub>Horizontal bars split into up to three named parts and Other, highest total first, with one tooltip that lists every part.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/line-chart"><img alt="Line chart: how one line changed over time against another, with a target and the events that explain a bend" src=".github/assets/line-chart.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/line-chart"><b>Line chart</b></a><br>
<sub>Two or three lines over time against a limit, each named at its end, with one tooltip that reads them all at once.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/sankey"><img alt="Sankey: a mock monthly pay split into bills, food, savings and fun, with food in the accent and the part of eating out past its budget in red" src=".github/assets/sankey.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/sankey"><b>Sankey</b></a><br>
<sub>Where an amount went, step by step, with every node named with its value and only the part past a limit in red.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/donut-chart"><img alt="Donut chart: a mock app's paying subscribers by plan, five slices each named with its share, the Annual plan in the accent and the smallest plans folded into Other" src=".github/assets/donut-chart.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/donut-chart"><b>Donut chart</b></a><br>
<sub>What share each part has of one whole: five slices at most, every slice named with its share, the one asked about in blue.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/scatter-plot"><img alt="Scatter plot: price per night against guest rating for 60 mock holiday listings, three shortlisted listings named in the accent, a trend line and the listings under a 4.0 rating in red" src=".github/assets/scatter-plot.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/scatter-plot"><b>Scatter plot</b></a><br>
<sub>Two numbers per point to show whether they go together, with the points the question names labelled in the accent and an optional trend line that says how strong the link is.</sub>
</td>
<td width="50%" valign="top">
<a href="https://ui.bryangarage.dev/components/column-chart"><img alt="Column chart: how each period went, a vertical bar per week of mock hours worked, oldest first, against a 40-hour limit" src=".github/assets/column-chart.png" width="100%"></a>
<br><a href="https://ui.bryangarage.dev/components/column-chart"><b>Column chart</b></a><br>
<sub>Vertical bars, one per period, oldest first, with an accent for the period you asked about and a limit that turns the part past it red.</sub>
</td>
</tr>
</table>

## What every chart does

- **One file, zero dependencies.** No chart library, no Tailwind requirement, no
  animation library. Each chart is the one file you see in [`registry/`](registry).
- **Mono by default.** One gray for everything, one accent for what the reader
  should look at, red only for past a limit. Light and dark both ship.
- **Keyboard and screen readers.** Focus the chart and the arrow keys step through
  the data, with Home, End and Esc. A screen reader hears one sentence for the
  whole chart, then a line for each step. Reduced motion turns the entrance off.
- **Text stays 12px.** The chart redraws for its width instead of scaling, so
  nothing overlaps or overflows at 390px or 1280px.
- **Your words and your colours.** A `labels` prop covers every word a chart
  draws or says, so you can rename or translate it. Colours are CSS variables you
  override with one class.

## Install

```bash
npx shadcn@latest add https://ui.bryangarage.dev/r/bar-chart.json
```

| Chart | Install |
|---|---|
| [Box plot with limits](https://ui.bryangarage.dev/components/box-plot-with-limits) | `npx shadcn@latest add https://ui.bryangarage.dev/r/box-plot-with-limits.json` |
| [Grouped box plot](https://ui.bryangarage.dev/components/grouped-box-plot) | `npx shadcn@latest add https://ui.bryangarage.dev/r/grouped-box-plot.json` |
| [Sparkline](https://ui.bryangarage.dev/components/sparkline) | `npx shadcn@latest add https://ui.bryangarage.dev/r/sparkline.json` |
| [Bar chart](https://ui.bryangarage.dev/components/bar-chart) | `npx shadcn@latest add https://ui.bryangarage.dev/r/bar-chart.json` |
| [Stacked bar chart](https://ui.bryangarage.dev/components/stacked-bar-chart) | `npx shadcn@latest add https://ui.bryangarage.dev/r/stacked-bar-chart.json` |
| [Line chart](https://ui.bryangarage.dev/components/line-chart) | `npx shadcn@latest add https://ui.bryangarage.dev/r/line-chart.json` |
| [Sankey](https://ui.bryangarage.dev/components/sankey) | `npx shadcn@latest add https://ui.bryangarage.dev/r/sankey.json` |
| [Donut chart](https://ui.bryangarage.dev/components/donut-chart) | `npx shadcn@latest add https://ui.bryangarage.dev/r/donut-chart.json` |
| [Scatter plot](https://ui.bryangarage.dev/components/scatter-plot) | `npx shadcn@latest add https://ui.bryangarage.dev/r/scatter-plot.json` |
| [Column chart](https://ui.bryangarage.dev/components/column-chart) | `npx shadcn@latest add https://ui.bryangarage.dev/r/column-chart.json` |

pnpm, yarn and bun work too (`pnpm dlx`, `yarn dlx`, `bunx`). Or skip the CLI and
copy the file from [`registry/`](registry) into your project.

No `components.json` yet? Without one, the CLI offers to run `shadcn init`, which
installs packages and rewrites your global CSS. Add this file at the project root
first, and `add` writes only the chart:

```json
{
  "style": "new-york",
  "tailwind": { "css": "", "baseColor": "neutral" },
  "aliases": { "components": "@/components", "utils": "@/lib/utils" }
}
```

No `@` path alias (a new Vite app has none)? Use `src/components` and
`src/lib/utils` in `aliases`, or the CLI makes a folder named `@`.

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

Each chart's page has the full props table, the keyboard map and the theme variables.

## Use it with an AI agent

The site publishes [`/llms.txt`](https://ui.bryangarage.dev/llms.txt) and
[`/llms-full.txt`](https://ui.bryangarage.dev/llms-full.txt): what each chart is
for, when to pick something else, its props and its theme variables. Point your
coding agent at either one and ask it to answer with a chart.

## Licence

MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
