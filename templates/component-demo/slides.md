---
theme: default
title: Component library demo
colorSchema: dark
transition: fade
---

# Component library

Every building block an agent can use on a board.

<Chip kind="good">Timeline</Chip> <Chip kind="good">Roadmap</Chip> <Chip kind="good">DecisionBoard</Chip> <Chip kind="good">StatusTable</Chip> <Chip kind="good">StatTile</Chip> <Chip kind="good">Callout</Chip> 

---

# Timeline

<Timeline :items='[
  { when: "Oct", title: "Prototype", text: "reveal.js loop proved the idea", status: "done" },
  { when: "Nov", title: "Slidev renderer", text: "Comments and Tasks sidebar", status: "done" },
  { when: "Dec", title: "Component library", text: "This deck", status: "now" },
  { when: "Jan", title: "PDF export", text: "Without comments", status: "next" },
]' />

---

# Timeline (horizontal)

<Timeline horizontal :items='[
  { when: "Q1", title: "Discover", status: "done" },
  { when: "Q2", title: "Build", text: "MVP in beta", status: "now" },
  { when: "Q3", title: "Launch" },
  { when: "Q4", title: "Scale" },
]' />

---

# Roadmap

<Roadmap :total="12" unit="weeks"
  :lanes='[
    { name: "Design", group: "Product", start: 0, length: 3, status: "done", note: "specs" },
    { name: "Backend", group: "Eng", start: 2, length: 5, status: "now", note: "API + storage" },
    { name: "Frontend", group: "Eng", start: 4, length: 5, status: "risk", note: "depends on API" },
    { name: "Pilot", group: "Ops", start: 8, length: 3, status: "next" },
  ]'
  :marks='[{ at: 11, label: "Launch" }]' />

---

# Decision board

<DecisionBoard question="Where do we host the board server?" :options='[
  { name: "Local only", summary: "Loopback, as today", pros: ["No auth", "Zero setup"], cons: ["Not shareable"], pick: true },
  { name: "Shared host", summary: "Team server", pros: ["Everyone sees it"], cons: ["Needs auth", "Ops burden"] },
  { name: "Static export", summary: "PDF or HTML snapshot", pros: ["Easy to mail"], cons: ["No comments", "Stale"] },
]' />

---

# Status table

<StatusTable
  :columns='[{ key: "item", label: "Workstream" }, { key: "state", label: "State", kind: "status" }, { key: "done", label: "Progress", kind: "bar" }, { key: "owner", label: "Owner" }, { key: "open", label: "Open issues", kind: "num" }]'
  :rows='[
    { item: "Components", state: "good: on track", done: 70, owner: "Agent", open: 4 },
    { item: "PDF export", state: "warn: at risk", done: 25, owner: "Agent", open: 7 },
    { item: "Shared hosting", state: "bad: blocked", done: 5, owner: "Human", open: 2 },
    { item: "Docs", state: "info: not started", done: 0, owner: "-", open: 0 },
  ]' />

---

# Stat tiles

<div class="grid grid-cols-3 gap-4 mt-6">
  <StatTile value="42" label="Open issues" delta="-6" good note="vs last week" />
  <StatTile value="87%" label="Test coverage" delta="+2" good />
  <StatTile value="3" label="Blockers" delta="+1" bad note="see Needs you" />
</div>

---

# Callouts and chips

<div class="flex flex-col gap-3">
  <Callout type="info" title="Info">Neutral background for context.</Callout>
  <Callout type="tip" title="Tip">Something that works well.</Callout>
  <Callout type="warn" title="Watch out">A risk worth naming before it bites.</Callout>
  <Callout type="bad" title="Blocked">Needs a human decision to move on.</Callout>
</div>

<p class="mt-4"><Chip>neutral</Chip> <Chip kind="good">good</Chip> <Chip kind="warn">warn</Chip> <Chip kind="bad">bad</Chip></p>

---

# Existing components

<IdeaGrid :items='["Timeline", "Roadmap", "Decision board", "Status table", "Stat tile", "Callout"]' />

---
layout: two-cols
layoutClass: gap-8
---

# Plain Slidev still works

| Feature | Example |
|---|---|
| Diagram | Mermaid, right |
| Code | Shiki, below |

```ts
const board = await open('main')
board.on('comment', (c) => reply(c.id, 'done'))
```

::right::

```mermaid
flowchart LR
  Agent -->|edits| S[slides.md]
  S -->|renders| Browser
  Browser -->|comments| Agent
```
