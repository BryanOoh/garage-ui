---
name: garage-ui
description: Show numbers as a chart with Garage UI (ui.bryangarage.dev), one-file React charts with zero dependencies, made for AI answers, plus a prompt input for the chat around them. Use when the user asks for a chart, graph or data visualization in a React app, when a tool result with numbers should be shown in an answer, or when they mention Garage UI or @garage.
---

# Garage UI

Garage UI is a set of React charts for AI products: when a tool returns numbers, the answer shows a chart that says
what they mean. Each chart is one `.tsx` file, React only, with zero dependencies. MIT License with the Commons Clause: use them in anything you build, do not resell them.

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
   | Where people drop off on the way through fixed steps, and what fixing one is worth | `funnel` |
   | Whether two numbers go together | `scatter-plot` |
   | Where a few named items sit among many readings, against a lower and an upper limit | `box-plot-with-limits` |
   | The same measurement across a few groups, against the same two limits | `grouped-box-plot` |
   | Not a chart: the field where a person writes to the assistant, with Send and Stop | `prompt-input` |
   | Not a chart: the chat message that holds the answer, its text, code and any chart above | `message` |
   | Not a chart: the row under an answer to copy it, rate it and ask again, with a card that asks what was off | `feedback` |
   | Not a chart: the files a person attaches in the field, each with a line along its foot as it uploads | `attachment` |
   | Not a chart: the next questions to offer under an answer, in an empty chat or in a side panel | `suggestions` |
   | Not a chart: what an agent is doing while it works, then what it did | `thinking-state` |
   | Not a chart: whether an eval run got better or worse than the last version, and which cases broke | `eval-scorecard` |
   | What one agent run cost, step by step and by model, against a budget | `spend-breakdown` |
   | Not a chart: who calls whom in a team of agents and tools, and which one waits for a person | `agent-map` |
   | What fills a model's context window, how many turns fit before older messages are summarised, and what can go | `context` |
   | Not a chart: an answer your app's own model draws at run time, from the small JSON spec it writes | `answer` |

3. Each chart's entry in llms-full.txt also says when to pick something else. If nothing fits, say so and answer
   with a table. Do not force a chart.

## The field a person writes in

For the box where a person writes to the assistant, use `prompt-input`. Pass `onSubmit` (it gets the trimmed
text), `status` from your request (`"sending"` until the first chunk, `"streaming"` while it comes in, `"idle"` after),
and `onStop` that aborts the request. When the person picks one of your ready-made prompts, pass `prompt` (`{ title, note?, icon? }`) with `onPromptClear`
and put its text in `value`: it shows as a card in the field. To take files, pass `onFiles`: the + menu then starts with Upload files, and you show what was picked in `above`, as `attachment`'s `<Attachments files>`; wrap the field in its `<AttachmentDrop onFiles>` to take files dropped on it too. You upload them, and set each file's `status` and `progress` (0 to 1).
For more rows in the + menu, pass `menu`: rows of `{ id, label, group?, checked?,
onSelect }`, where a row with `checked` is a switch you hold the state of (web search on or off) and a row without is an
action (open your file picker). For a switch that asks the model to think first, pass `defaultReason` or `reason` with `onReasonChange`. When the
answer can take more or less work, pass `levels` (`{ id, label, note? }`, least first): a picker by Send opens a slider
through them. The two do not depend on each other, and `onSubmit` gets `{ reason, level }` as its second argument. For dictation, pass `onVoice` and `listening`, run your own speech
recognition, and write the words into `value`. Your own extra controls go in `leading` and `toolbar`. Enter sends, Shift+Enter adds a line, and Korean or Japanese input never sends mid-word, so do not
add your own key handler.

## The next questions

For follow-ups under an answer, use `suggestions` with `items` (`{ label, description?, chart?, icon? }`) and
`onSelect`, which gets the label: send it, or put it in the prompt input's `value` to edit first. When a follow-up
will be answered with one of these charts, set `chart` to its kind (`bar`, `stacked-bar`, `column`, `line`, `donut`,
`scatter`, `sankey` or `box-plot`) so the reader sees which chart they will get. `layout` is `chips` under an answer,
`cards` in an empty chat, `list` in a side panel. Three or four items read best; more than six, ask instead.

## An answer the model draws at run time

When the app's own model answers with numbers and the chart cannot be known ahead, use `answer`. On the server, give
the model `answerPrompt(forms)` as its system prompt, or `answerTool` as a tool; `forms` names the charts you installed
(`bar`, `column`, `stacked-bar`, `line`, `sparkline`, `donut`, `sankey`, `funnel`, `scatter`, `box-plot`,
`grouped-box-plot`). In a client file, render `<Answer spec={reply} charts={{ bar: BarChart, line: LineChart }} />`:
`spec` takes the object, a JSON string, or the reply's text; pass `status="streaming"` while the reply arrives, so
nothing is drawn until the spec reads. It marks what the spec's `asked` names and
draws its `limit`. A form with no chart handed in, or a spec that does not read, is drawn as a table, then as its
sentence. When the app has the numbers, pass them as `data` and the model can leave `data` out of the spec.

## Installing

- `npx shadcn@latest add @garage/<name>` writes one file, `components/<name>.tsx`, and adds no packages. `@garage` is in
  the shadcn registry index, so it needs no setup; `https://ui.bryangarage.dev/r/<name>.json` in its place works too.
- If the project has no `components.json`, the CLI offers to run `shadcn init`, which installs packages and rewrites
  the global CSS. Add this file at the project root first, and `add` writes only the component:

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
  `limits`, pass the threshold and the part past it turns red. The bar and column chart also take
  `onLimitChange`, so the reader can drag the limit to try another threshold. The bar and column chart also take `onHighlightChange`, so the reader can click a bar or a column to ask about it. The exact shape of each prop is in llms-full.txt.
  Do not recolour by hand.
- The bar, column, line and stacked bar chart take `visual`: `"solid"` (the default), `"dither"` or `"glow"`; the Sankey and the funnel take
  all three, and the donut `"solid"` or `"dither"` (glow draws as solid there). Keep solid unless the user asks for a
  different look; the words, tooltip and keys are the same in every look.
- While the tool call is still running, render the chart with `status="loading"` (the bar, column and line chart, the funnel and
  both box plots take it), then pass `"ready"` with the data: the chart shows empty tracks while it waits and plays
  its entrance when the values arrive. Screen readers hear that it is loading.
- In a chat UI, put the chart inside the answer: `<Message role="assistant" text={intro}>` with the chart as a child,
  then `<MessageText text={closing} />` for words after it. Pass `status="streaming"` while the text arrives.
- Once the answer is done, put `<Feedback text={plainAnswer} onRate={...} onReport={...} onRetry={...} />` last inside
  the `<Message>`. Save the rating with the message and pass it back as `defaultRating` when the chat loads again.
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
