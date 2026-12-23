# Agent Canvas

**A high-fidelity collaboration canvas for humans and agents.** The agent writes a board as Markdown slides; you read it in the browser, comment on anything, and work the project's tickets next to it. The agent hears about every comment and every ticket change. Use it for planning, product management, design, review and status briefings.

[![A slide with a ticket open in the Tasks sidebar](docs/gallery/4b-tickets-on-slides/02-click-opens-the-ticket-beside-the-slide.png)](https://heinrichhartmann.github.io/agentcanvas/)

**[Website](https://heinrichhartmann.github.io/agentcanvas/) · [Gallery of user journeys](https://heinrichhartmann.github.io/agentcanvas/gallery/)**

- **Slides as the canvas.** A Slidev deck per board, edited by the agent, live in the browser. Several boards per project.
- **Comments.** Shift-click any text or spot and leave a post-it. The agent answers in the thread (`agentcanvas comments --open`, `agentcanvas reply`, `agentcanvas watch --follow`).
- **Tasks (Beads).** A Kanban sidebar next to the deck for the project's [Beads](https://github.com/gastownhall/beads) issues: read-write, with comments, dependencies and priorities. Ticket ids named on a slide link to the sidebar. `watch --follow` tells the agent about ticket changes too.
- **Wiki.** A `./wiki` folder of Markdown pages (YAML frontmatter, `[[wikilinks]]`, the LLM-wiki layout) rendered beside the deck. Slides cite pages as sources with `[text](wiki:page)`; a click opens the page next to the slide.
- **Component library.** Ready-made slide components (Timeline, Roadmap, DecisionBoard, StatusTable, StatTile, Callout, ...) ship with every board, and a demo deck shows each one: `agentcanvas new demo -t component-demo`. `agentcanvas man components` lists props.
- **Manual for agents.** `agentcanvas man` prints further instructions by topic (`man tasks`, `man comments`, ...).

## Quick start

In your project directory (Node 22.12+):

```
npx -y github:HeinrichHartmann/agentcanvas
```

It starts a local [Slidev](https://sli.dev) server in the background (loopback only), opens the browser, and prints a prompt for the agent on stdout. Run it from your shell or from an agent harness.

## Details

- **The file is the API.** Agents edit `.agentcanvas/boards/NAME/slides.md`. No MCP, no socket. Run `agentcanvas watch --follow` under your harness's monitor feature (for example Claude Code's Monitor tool) to be woken on each new comment or ticket change.
- **Copilot CLI in Herdr.** Run `agentcanvas watch --herdr` from the Copilot pane as one persistent background process. It uses `HC_TERMINAL_ID` to send short `<agentcanvas-event>` previews of new human comments and replies directly to that pane, even while Copilot is working. For more context, run `agentcanvas comments --open -b BOARD` using the event's board. Stop the watcher to disable delivery.
- **Copilot CLI without Herdr.** `agentcanvas watch --comments-only` exits on the next new human comment or reply for harnesses that wake on process completion.
- **Tasks.** Needs `bd` on the PATH and a `bd init` in the project. The header's **☑ Tasks** button opens the sidebar; `agentcanvas man tasks` explains the rest.
- **Ports.** Any free port by default; `-p 2000-3000` picks the first free one in a range; `-a HOST:PORT` binds an address.
- **Commands.** `agentcanvas`, `agentcanvas stop`, `agentcanvas status`, `agentcanvas templates`.

Design notes are in [`docs/`](docs/). Requires Node 22.12 or newer. MIT licensed.
