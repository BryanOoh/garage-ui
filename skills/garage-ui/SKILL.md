---
name: garage-ui
description: Show numbers as a chart with Garage UI (ui.bryangarage.dev), one-file React charts with zero dependencies, made for AI answers. Use when the user asks for a chart, graph or data visualization in a React app, when a tool result with numbers should be shown in an answer, or when they mention Garage UI or @garage.
---

# Garage UI

Garage UI is a set of React charts for AI products: when a tool returns numbers, the answer shows a chart that says
what they mean. Each chart is one `.tsx` file, React only, with zero dependencies. MIT licensed.

## Before drawing a chart by hand

1. Read the list first. https://ui.bryangarage.dev/llms.txt has every chart in one line.
   https://ui.bryangarage.dev/llms-full.txt has each chart's usage example, props, when to use it and theme variables.
2. Pick by the question the answer has to settle, not by the shape of the data:

   | The question | Chart |
   | --- | --- |
   | One number across named things, and one of them was asked about | `bar-chart` |
   | How each period went: a month, a week, a day | `column-chart` |
   | What each total is made of | `stacked-bar-chart` |
   | How two or three things changed over time | `line-chart` |
   | One number and whether it is rising or falling, inside a sentence or a table row | `sparkline` |
   | What share each part has of one whole | `donut-chart` |
   | Where an amount went, in two or three steps | `sankey` |
   | Whether two numbers go together | `scatter-plot` |
   | Where a few named items sit among many readings, against a lower and an upper limit | `box-plot-with-limits` |
   | The same measurement across a few groups, against the same two limits | `grouped-box-plot` |

3. Each chart's entry in llms-full.txt also says when to pick something else. If nothing fits, say so and answer
   with a table. Do not force a chart.

## Installing

- `npx shadcn@latest add https://ui.bryangarage.dev/r/<name>.json` writes one file, `components/<name>.tsx`, and adds
  no packages.
- If the project has no `components.json`, the CLI offers to run `shadcn init`, which installs packages and rewrites
  the global CSS. Add this file at the project root first, and `add` writes only the chart:

  ```json
  {
    "style": "new-york",
    "tailwind": { "css": "", "baseColor": "neutral" },
    "aliases": { "components": "@/components", "utils": "@/lib/utils" }
  }
  ```

- No `@` path alias (a new Vite app has none)? Use `src/components` and `src/lib/utils` in `aliases`.
- Without the CLI, copy the file from `components/<group>/<name>.tsx` in https://github.com/BryanOoh/garage-ui.
- Install or copy the real file. Never rewrite a chart from memory.

## Wiring it to real data

- Map the tool result's rows to the chart's data prop. The numbers in the usage examples and on the site are mock
  data: replace them.
- Say what the question was about. Most charts take `highlight` (the line chart and the grouped box plot call it
  `focus`): pass what the user asked about and the chart draws it in the accent. Where a chart takes `limit` or
  `limits`, pass the threshold and the part past it turns red. The exact shape of each prop is in llms-full.txt.
  Do not recolour by hand.
- Props such as `format` are functions, so in the Next.js App Router the file that renders the chart needs
  `"use client";` at the top.
- A chart redraws for its container's width, so give its parent a width (in a flex column, `width: 100%`). Do not
  scale it with a CSS transform: its text is meant to stay 12px.

## Keep what the chart already does

- Colours are CSS variables. For dark mode add the chart's `<prefix>-dark` class, or render it under a `.dark`
  ancestor. To match a brand, override the variables with one class instead of editing colours in the file.
- To match a brand on every chart at once, set the shared `--garage-*` variables on `:root` or a parent. Every
  design value has one: colours, weights, corner radius, strokes, the tooltip's shadow, padding and width, the
  gaps, opacities, the two easing curves and the five durations. The full list with defaults is
  https://github.com/BryanOoh/garage-ui/blob/main/styles/tokens.css. Loading that file is optional.
- A colour has two names: `--garage-accent` for light and `--garage-accent-dark` for dark. Set both. Other values
  have one name. A colour you choose has not been checked for colour-blind readers, so check it in light and dark.
- Do not change text size or line height: a chart lays its labels out for 12px text on 16px lines, and they are not
  tokens. Do not edit a value inside a chart file to restyle it: set its token, so every chart stays the same.
- The palette is mono on purpose: one gray, one accent for what the reader should look at, red only for past a
  limit. Do not give every series its own colour.
- Every word a chart draws or says comes from its `labels` prop. Use it to rename or translate.
- Keyboard steps, the screen-reader sentence and reduced motion are built in. Keep the chart focusable and do not
  wrap it in `aria-hidden`.
