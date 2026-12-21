# 004: Comments design

Status: v1 built and tested · Last updated: 2026-12-21

Goal: the human leaves notes on specific things on the board (a word, a tile, a position), like comments in Google Docs. The agent reads them, changes the deck, replies, and resolves.

## Ideas taken from Contember's `agent-canvas` (read, not used)

We read the MIT-licensed source of `agent-canvas` and its `@fabrika/annotations` package (about 3,000 lines, React/Bun). We take ideas only: no code, no dependency.

1. **An annotation is quote + note + context.** A comment stores the quoted text, the note, about 60 characters of text before and after (to disambiguate repeated text), and a *hierarchy*: the heading path it sits under. For us the hierarchy is the slide title.
2. **Anchoring strategies behind one interface** ("targets"): selected text, a whole block, a picture region. Each knows how to `parse` its own anchor, `find` the element again, `restore` its decoration after a re-render, and `describe` itself in words for the agent. New anchor kinds don't change the rest.
3. **One selector for minting and finding.** If the rule for "where can a comment be placed" differs from the rule for "where do we look it up", some comments can never be found again. Both must come from one table.
4. **Never guess a match from page text.** A comment whose anchor has disappeared stays a visible miss (shown as outdated) instead of attaching to whatever happens to read the same today.
5. **Idempotent restore after every render**, because the page re-renders constantly (for us: on every deck edit).
6. **Feedback reaches the agent as plain Markdown**: a quoted block, then the note, then any screenshot. Readable by any agent without a schema.
7. **Threads.** The agent replies to a specific comment and can resolve it; the human can answer back. A reply the agent has not read is not overwritten.
8. **A blocking watch command** (`watch --follow`) prints one block per new event, so a harness (e.g. Claude Code's Monitor) can turn each line into an agent wake-up. This is the push channel, with no MCP.
9. **A widget injected into any running page, inside a shadow root**, so its styles never leak into the page, and hot reload passes through. For us: inject into Slidev's page.
10. **Tolerant parsing.** One damaged comment must not discard the others.
11. **Security posture.** Loopback only, origin checks on state-changing requests. We already bind loopback; we add an origin check on the write endpoint.

Not taken: the JSX canvas compiler, revision store, secret handoff, React/Preact, Bun, the daemon.

## Data model: `.agentcanvas/comments.json`

```json
{
  "version": 1,
  "comments": [
    {
      "id": "c_8f3a",
      "status": "open",
      "author": "human",
      "createdAt": "2026-12-21T16:40:00Z",
      "slide": 4,
      "slideTitle": "Milestones",
      "anchor": {
        "kind": "text",
        "quote": "Comments / post-its on elements",
        "before": "Templates: ceo-briefing, blank Done Dec 21 |",
        "after": "next not scheduled",
        "pos": { "x": 0.42, "y": 0.61 }
      },
      "note": "Why not scheduled? I want this first.",
      "replies": [
        { "author": "agent", "at": "2026-12-21T16:45:00Z", "text": "Scheduled it now, see slide 4." }
      ]
    }
  ]
}
```

Anchor kinds:

- `text`: a selected run of text. Primary.
- `block`: a clicked element, identified by its visible text (first 80 characters) and tag.
- `point`: nothing found, only a relative position on the slide. Fallback for "put a post-it here".

`slideTitle` is stored because slide numbers shift when the agent reorders slides. Resolution order: slide by title, then by number.

## Human side (browser)

- A small floating button, plus a keyboard shortcut, toggles **comment mode**. In comment mode a click anywhere on a slide opens a note box anchored there; selecting text and releasing the mouse opens it for that text.
- Comments show as colored post-it pins on the slide at their anchor, with an open/resolved state and a side panel listing the threads on the current slide.
- The widget lives in a shadow root and is injected through Slidev's global overlay layer.
- A small Vite plugin in `.agentcanvas/` serves `GET/POST/PATCH /__agentcanvas/comments`, writes `comments.json` atomically, and pushes a change event over Vite's websocket when the file changes, so agent replies appear live.

## Agent side (CLI, no MCP)

```
agentcanvas comments [--open] [--json]    print comments as Markdown (quote, context, note, thread)
agentcanvas reply <id> "text" [--resolve] reply in the thread, optionally resolve
agentcanvas watch [--follow]              print each new human comment as it arrives
```

`AGENTCANVAS.md` tells the agent: run `agentcanvas comments --open` when you start; for each comment change the deck, then `agentcanvas reply <id> "what you changed" --resolve`; if unclear, reply with a question and leave it open. `watch --follow` is the optional push channel.

## Open questions

- Pins on moving content: a pin positioned from the matched element's box is fine while the layout is static; check how it behaves in animated or two-column layouts.
- Screenshot attachments (as `agent-canvas` does): useful for "this looks off", not v1.
- Several agents on one board: replies carry an author name; no locking in v1 (last write wins, atomic file replace).

## Implementation status (v1)

Built and tested end to end in headless Chrome (driven over the DevTools protocol) plus `curl` and the CLI:

| Piece | Where | State |
|---|---|---|
| Comments API (GET/POST/PATCH/DELETE), same-origin check on writes, atomic file replace, tolerant read | `widget/vite.config.ts` | works; writes without a same-origin `Origin` header get 403 |
| Overlay: comment mode (button or Alt+C), text selection and element click anchors, pins, highlight of the anchored text, composer, thread with reply / resolve / reopen / delete, "show resolved" | `widget/global-top.vue` | works |
| Live update when the file changes (e.g. an agent replies from a terminal) | Vite websocket event | works; browser updated without reload |
| `agentcanvas comments`, `agentcanvas reply`, `agentcanvas watch` | `bin/agentcanvas.mjs` | works |
| Widget files synced into `.agentcanvas/` on every start (managed, overwritten) | `bin/agentcanvas.mjs` | works; a `vite.config.ts` change needs a server restart (`agentcanvas stop`, `agentcanvas`) |

Bugs found by testing, worth remembering:

- Slidev keeps all slides in `#slide-content` (inactive ones `display:none`); the lookup must be scoped to `.slidev-page-active`.
- The overlay must be teleported to `<body>`: inside the scaled slide container, `position: fixed` is relative to the transformed ancestor.
- Vue templates cannot see window globals such as `innerWidth`.
- A range end that falls on a text-node boundary must belong to the node it ends in, or the range gets a stray rect in the next element and pins land in the wrong place.

Not done yet: screenshots attached to a comment, a side panel listing all threads, keyboard navigation between comments, Herdr push (`herdr agent prompt`), comments on the presenter view, a test suite (all verification so far was by hand).
