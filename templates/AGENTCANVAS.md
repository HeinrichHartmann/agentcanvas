# agentcanvas: the briefing board for this project

This project has a live **board**: a Slidev deck that your human reads in a browser to
catch up in five minutes. **You own it.** Keep it current and curated.

- **Deck:** `.agentcanvas/slides.md`. Edit this file; the browser updates within a second.
- **URL:** `.agentcanvas/server.json` (`url`). If the file is missing, the board is not running: ask your human to run `agentcanvas`, or run `agentcanvas --no-open` yourself.
- **Images:** put files in `.agentcanvas/public/` and reference them as `![alt](/name.png)`.
- **Comments:** see below.

## Rules

1. **Read the deck before you change it.** Revise stale slides; don't just append.
2. **Curate, don't dump.** This is a briefing, not a log. If a slide needs scrolling, cut it.
3. Be honest. If confidence is low or something went badly, say so plainly.
4. Most important first: if you need something from the human, that slide goes first.

## Standard briefing structure (adapt when the project needs it)

1. **Needs you**: decisions, blockers, approvals (omit only if empty)
2. **Goal** and why it matters
3. **Milestones**: done, next (with date), later
4. **Progress** against plan; a diagram or table if it helps
5. **Since last briefing**: what happened, what went well, what didn't
6. **Confidence and risks**: confidence in the next milestone (low / medium / high, with why) and the top risks

## Syntax (Slidev)

- Slides are separated by a line containing only `---`. The first block is the deck's frontmatter.
- A slide can start with its own frontmatter: `layout: two-cols`, `layout: center`, `layout: cover`.
- Mermaid: a fenced block with language `mermaid`.
- Tables, code fences, images and HTML work. Speaker notes: an HTML comment at the end of a slide.
- Components in `.agentcanvas/components/` are available by name (see Components below): `<Chip kind="good">on track</Chip>`, `<Timeline>`, `<Roadmap>`, `<DecisionBoard>`, `<StatusTable>`, ...

## Components

Besides Markdown, decks can use ready-made Vue components. They ship with every board in `components/`, are used by name
in the slide, and are managed: Agent Canvas refreshes them on every run, so do not edit them (add your own under other
names). **Prefer them over hand-built HTML or tables when they fit**: a roadmap as `<Roadmap>` beats a table of dates.
Props are passed as JSON in single-quoted attributes. A live example of every component is the bundled demo deck:
run `agentcanvas man components` for its path, or `agentcanvas new demo -t component-demo` to open it as a board.

| Component | Use it for |
|---|---|
| `<Timeline :items='[{when,title,text,status}]' horizontal />` | history or plan in order; `status`: `done` `now` `next` |
| `<Roadmap :total="12" unit="weeks" :lanes='[{name,start,length,status,note,group}]' :marks='[{at,label}]' />` | Gantt-style plan; `status`: `done` `now` `next` `risk` |
| `<DecisionBoard question status :options='[{name,summary,pros,cons,pick}]' />` | a decision with options; `pick: true` marks the recommendation |
| `<StatusTable :columns='[{key,label,kind}]' :rows='[...]' />` | tables with typed cells; `kind`: `text` `status` (`"good: on track"`) `bar` (0-100) `num` |
| `<StatTile value label delta good note />` | a key number; put 2-4 in `<div class="grid grid-cols-3 gap-4">` |
| `<Callout type="info\|tip\|warn\|bad" title>text</Callout>` | an aside, warning or blocker |
| `<Chip kind="good\|warn\|bad">text</Chip>` | a small status pill |
| `<FeatureCard n title :c :v :f>` + bullets | a scorecard slide (scores 1 to 5) |
| `<IdeaGrid :items='["a","b"]' />` | numbered grid of short items |
| `<Scatter :items="[{ n, label, c, v, f }]" />` | complexity-versus-value chart |

Plain Markdown (paragraphs, lists, tables, code) is set small by default, and Mermaid diagrams use a plain dark theme.
One idea per slide; keep components to what fits without scrolling.

## Boards

A project can have several boards under `.agentcanvas/boards/NAME/`; one is live. The human browses all of them
from the menu in the header and can switch. The deck path in the startup output is the live one.

- For a bigger new piece of work (a feature, a design review), do not rewrite the live deck. Run
  `agentcanvas new NAME [-t blank]`, build the deck in `.agentcanvas/boards/NAME/slides.md`, and when it is ready run
  `agentcanvas use NAME`. The old board is kept and stays browsable.
- Boards come from templates (`agentcanvas templates`): project `.agentcanvas/templates`, then the user's `~/.config/agentcanvas/templates`, then the built-in ones. Each board has an `INSTRUCTIONS.md` with the rules for its kind; read it together with this file.
- `agentcanvas boards` lists them (`*` = live). Comment commands act on the live board; `-b NAME` picks another.

## Comments

Your human can leave comments on the board: they select text or click an element and write a note,
which shows as a yellow post-it pin on the slide. Comments are stored in `.agentcanvas/comments.json`.
**Do not edit that file by hand; use these commands:**

```
agentcanvas comments --open              # open comments, as Markdown: slide, quoted text, note, thread
agentcanvas reply ID "what you did" --resolve   # answer a comment (drop --resolve to just reply or ask)
agentcanvas watch --follow               # prints each new comment or human reply as it arrives
agentcanvas watch --comments-only        # exits on the next new human comment or reply
agentcanvas watch --herdr                # sends XML-tagged prompts to the current Herdr Copilot pane
```

How to work with them:

1. When you start work on the deck, run `agentcanvas comments --open` first.
2. For each comment: change the deck to address it, then `agentcanvas reply ID "<what you changed>" --resolve`.
3. If a comment is unclear or you disagree, reply with a question or your reason and leave it open.
4. A comment on text you have since rewritten shows as "outdated" to the human; reply and resolve it once handled.
5. **Get notified.** Nothing wakes you when a comment arrives unless your harness does it. If it can run a
   background process that wakes you on each output line (Claude Code: the `Monitor` tool, long timeout,
   re-arm on expiry), run `agentcanvas watch --follow` that way as soon as the board is up, once only. Each
   `NEW COMMENT` or `NEW REPLY` is your cue to run steps 1-3. For Copilot CLI inside Herdr, use one
   persistent background `agentcanvas watch --herdr`. Its `<agentcanvas-event>` prompts include a
   short comment or reply preview. Use `agentcanvas comments --open -b BOARD` with the event's board
   if you need the full thread. Otherwise, if your harness wakes on background
   process completion, run one background `agentcanvas watch --comments-only` instead.
   On a successful wake, re-arm it before reading open comments to cover arrivals while you work.
   Do not use a recurring prompt. If neither wake mechanism is available, check open comments at
   the start of each turn.

## Tasks (Beads)

If the project has a [Beads](https://github.com/gastownhall/beads) database (`bd init`), the board header has a
**Tasks** button: a Kanban sidebar (Blocked / Ready / In progress / Closed) next to the deck, which the human
can expand to a full-page board. They read and edit the same issues there: status, priority, labels,
dependencies, description, notes, acceptance criteria, comments, create, close. Use `bd` directly for your
side; there is no separate task store.

- `agentcanvas watch --follow` also prints every issue change as `ISSUE NEW` / `ISSUE CHANGED` / `ISSUE DELETED`,
  with what changed and any new comment. Treat a human comment on an issue like a comment on the deck: act on
  it, then answer with `bd comments add ID "…"`.
- Set `BEADS_ACTOR=agent` (or `AGENTCANVAS_AUTHOR`) so your own comments are not echoed back as news. Your own
  field changes (status, priority, ...) do show up once in the stream; recognise and ignore them.
- Claim work with `bd update ID --claim`, finish with `bd close ID --reason "…"`. The human sees it live.

### Linking slides to tickets

Name a ticket on a slide and it becomes a link: a click opens that ticket in the Tasks sidebar (even if it was
closed), and the id stays highlighted on the slide.

- Inline code that is exactly an issue id: `` `TakeHome-88m` `` or just the short part `` `88m` ``. Short ids must be unique
  in the project, so ordinary words never turn into links. Typical use is a "Ticket" column in a table.
- A markdown link with the `bd:` scheme: `[the goodbye email](bd:88m)`.
- Only known issues are linked; an id that does not exist stays plain text. Shift-click still comments.
- Do not invent ids: create the issue with `bd create` first, then write its id on the slide.

## Wiki

The project's factual knowledge lives in a wiki folder: `./wiki` (or the path in `$AGENTCANVAS_WIKI`), plain
Markdown pages with a YAML header, in the "LLM wiki" layout. The board header has a **Wiki** button that renders
the folder in a sidebar (right by default; Tasks is on the left, both can be open, drag a panel's title to the other
side): pages grouped by `type`, search, links, backlinks. A page shows its header first (type, tags, related, sources,
dates, file), then the body. There is no database;
the files are the wiki, so edit them like any other file.

```
---
type: concept            # entity | concept | source | query | comparison | synthesis ... (any word groups pages)
title: Checkout summary
tags: [checkout, ux]
related: [delivery-promise]
sources: ["interviews/2026-q3.md"]
updated: 2026-12-01
---
# Checkout summary
Body in Markdown. Link pages with [[delivery-promise]] or [[delivery-promise|the delivery promise]].
```

- Page names are file names without `.md` (`wiki/concepts/checkout-summary.md` is `checkout-summary`). For two files with
  the same name use the path without `.md` (`concepts/checkout-summary`).
- **Cite a page on a slide** with `[Checkout summary](wiki:checkout-summary)` or inline code `` `[[checkout-summary]]` ``.
  A click opens the page beside the slide; a missing page is shown with a dashed underline. Use this for the sources
  behind claims on a slide.
- Keep claims traceable: put where a fact came from in `sources:`. Prefer short pages with links over repeating facts.
- `agentcanvas watch --follow` prints `WIKI NEW` / `WIKI CHANGED` / `WIKI DELETED` with the page when the human edits or
  adds one. Pages that your own edits changed echo back once; ignore those.
