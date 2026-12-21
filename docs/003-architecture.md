# 003 — Architecture and technology choices

Status: draft · Last updated: 2026-12-21

## Overview

```
 human ──browser──▶  Slidev dev server (127.0.0.1:47xx)  ◀── Vite file watcher ── .agentcanvas/slides.md ◀── agent
                          │  ▲                                                                           ▲
                          │  └── comments overlay + endpoint ──▶ .agentcanvas/comments.json ◀────────────────┘
                          │
 agentcanvas CLI ── spawns detached ──┘     discovery: .agentcanvas/server.json, .agentcanvas/AGENTCANVAS.md
```

Three parts: a **CLI** (Node), a **renderer** (Slidev), and a **file contract** (Markdown plus JSON in `.agentcanvas/`). The file contract is the real interface; the CLI and renderer are replaceable around it.

## Decisions

### 1. The file is the API (no MCP, no socket)

Agents already read and edit files with their normal tools, and every harness supports that. A Markdown file also gives agents the current state to revise, versioning in git for free, and nothing to authenticate.

Considered and rejected for now:

- **MCP server:** requires registration per agent harness, and still needs a state store. Reconsider if we need push notifications into agents.
- **Unix socket / HTTP write API:** invites append-only "submit information" behavior, which is the opposite of curation. It also needs a client in every pane.
- **Polling:** unnecessary; filesystem events and Vite's watcher cover it.

### 2. Slidev as the renderer (not reveal.js, not Marp)

| | reveal.js | Slidev | Marp |
|---|---|---|---|
| Themes | few, dated | npm theme ecosystem, per-slide layouts | CSS themes |
| Hot reload | hand-built (prototype) | built in (Vite) | watch mode |
| Diagrams | hand-wired Mermaid | Mermaid built in | extra work |
| Standard tiles | HTML/CSS | **Vue components** | HTML/CSS |
| Export | not built | PDF/PNG/PPTX | PDF/PPTX/PNG (strongest) |
| Weight | tiny | heavy (Vite, Vue) | medium |

Reasons: the whole goal is standardized, good-looking tiles that every project's agent reuses, and Vue components plus layouts and themes are the best fit. Built-in hot reload and Mermaid remove code we would otherwise own. Cost: a heavy install, slower first start, Node ≥ 22.22, and Playwright for exports.

The first prototype used reveal.js plus a small hand-written server. It proved the loop (file edit to browser reload, Mermaid, cards, chips) and was replaced.

### 3. Node.js, packaged as an npm CLI

Slidev and Vite are Node already, agents have Node in nearly every environment, and `npx` gives zero-install usage. Distribution: `npx github:HeinrichHartmann/agentcanvas` first; publish to npm later (deliberate step, requires the maintainer's npm login).

### 4. Daemonization

`agentcanvas` spawns the server as a detached child so the command returns at once:

- `child_process.spawn(node, [slidev, ...], { detached: true, stdio: ['ignore', logFd, logFd] })`, then `child.unref()`.
- `detached: true` starts a new session (setsid), so closing the terminal or a SIGHUP to the parent's process group does not kill it. If the parent exits, launchd/init adopts the child.
- stdio goes to `.agentcanvas/server.log`, never to the parent's pipes. This matters inside an agent harness, which waits for the command's stdout pipe to close; a child holding it open would hang the harness.
- The CLI waits (bounded) for the port to answer, then writes `.agentcanvas/server.json` with `{ url, pid }`.
- Liveness check = pid alive **and** port answers. A stale `server.json` is removed and the server restarted.
- `agentcanvas stop` sends SIGTERM to the recorded pid and removes the file.

### 5. Security: loopback only

Verified during the prototype: Slidev's dev server **listens on all interfaces** (`*:4790`) even with `--remote false`, and its banner lists LAN addresses. It also exposes an `/__mcp` endpoint and remote-control routes. On a shared network this exposes the deck contents and a control surface.

Resolution: the launcher always passes `--bind <host>` (default `127.0.0.1`) and never `--remote`. Verified with `lsof`: the socket is `127.0.0.1:<port>` and the machine's LAN address does not answer. (Passing `--remote false` is wrong: the flag takes a string, so `false` enabled remote mode.) A non-loopback bind happens only when the human passes `-a`.

Also: Slidev's default theme loads fonts from Google Fonts at runtime. Offline use needs bundled fonts; track as a known gap.

### 6. Comments (planned)

Comments are stored in `.agentcanvas/comments.json` and shown by an overlay injected into Slidev (global overlay component plus a small Vite plugin for the write endpoint). Anchors are quoted text plus slide heading, with position as a fallback, because the deck is rewritten constantly. Orphaned comments are marked outdated, not deleted. This is the largest remaining piece of work and depends on the exact Slidev hooks; spike it before committing to details.

### 7. Herdr integration (later)

Out of scope for v1. Likely shape: an optional step that, when a comment is added, runs `herdr agent prompt <name> "..."` for the project's pane; and a plugin or mod that opens the board on workspace focus. Herdr's panes are terminals only (the desktop app's mods are native, no web view), so the board stays in the browser.

## Repository layout

```
bin/agentcanvas.mjs          CLI entry (launcher, daemonizer, scaffolder)
templates/<name>/       slides.md, components/, AGENTCANVAS section
templates/AGENTCANVAS.md     agent instructions, copied to .agentcanvas/AGENTCANVAS.md on every run
docs/                   these documents
```

## Status

| Piece | State |
|---|---|
| reveal.js prototype (serve, SSE reload, Mermaid, cards) | built, superseded |
| Slidev runs from a bare folder with no local `node_modules` | verified |
| Loopback-only binding (`--bind 127.0.0.1`, no `--remote`) | verified: listens on `127.0.0.1` only, LAN address unreachable |
| Daemonizing launcher, `server.json`, agent prompt, port ranges, stop/status | built and tested (returns in under 1 s; re-run reuses the server) |
| Templates (`briefing`, `blank`), `Chip` component | built; renders |
| `npx github:` install | planned next |
| Comments overlay + API + agent CLI (`comments`, `reply`, `watch`) | built and tested (see 004) |
| Contember `agent-canvas` trial | not started |
| npm publish | not done; requires an explicit decision |

## Risks

- **Slidev weight and churn:** frequent releases, large dependency tree. Mitigation: pin the version; keep the file contract engine-independent so the renderer can change.
- **Slide-only layout** may feel too rigid for free-form brainstorming. Mitigation: custom layouts and components; revisit if it chafes.
- **Agents appending instead of curating.** Mitigated by instructions in `AGENTCANVAS.md`, not by tooling; watch in practice.
