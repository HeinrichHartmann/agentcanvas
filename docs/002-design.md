# 002 — CLI design

Status: draft · Last updated: 2026-12-21

## Goals

- One command, run inside the project folder, usually from the agent harness (`! agentcanvas`).
- Returns control to the shell immediately; the server keeps running in the background.
- Agents learn how to use it from output and from a file in the project, with no extra setup.
- Idempotent: running it twice is safe.

## Usage

```
agentcanvas [options]                  start (or reuse) the board for the current directory
agentcanvas --template <name>          scaffold a deck from a template, then start
agentcanvas stop                       stop this directory's board
agentcanvas status                     print URL, pid and state
agentcanvas comments [--open|--json]   print comments (planned)
agentcanvas templates                  list available templates
```

Options:

| Option | Meaning |
|---|---|
| `--template <name>` | Template to scaffold on first run. Never overwrites an existing deck. |
| `--no-open` | Don't open a browser. Still prints the agent prompt. |
| `-p, --port <N\|A-B>` | Exact port, or the **first free port in a range** (e.g. `-p 2000-3000`), reported on stdout. Default: any free port. Env `AGENTCANVAS_PORTS` sets the default, so a forwarded range is configured once. |
| `-a, --addr <HOST:PORT>` | Bind address, e.g. `0.0.0.0:23123` or `<tailscale-ip>:2000-3000`. Default `127.0.0.1`. |
| `--foreground` | Run in the foreground instead of daemonizing (debugging). |
| `-d, --dir <path>` | Project directory (default: current directory). |

## The flow

Typed by the human inside the agent harness:

```
! agentcanvas --template briefing
```

1. **Scaffold** (first run only): create `.agentcanvas/slides.md` from the template, plus `.agentcanvas/AGENTCANVAS.md`. Deck files are never overwritten; `AGENTCANVAS.md`, `vite.config.ts` and `global-top.vue` are managed and refreshed on every run.
2. **Find or start the server.** If `.agentcanvas/server.json` exists and its pid is alive, reuse it. Otherwise spawn the server detached (see architecture), wait until it answers, and record URL and pid.
3. **Open the browser** at the board URL, unless `--no-open`.
4. **Print the agent prompt** to stdout and exit 0. Because the harness captures stdout, this text lands in the agent's context and tells it what just happened.

Printed prompt (draft):

```
Your human just opened a agentcanvas for this project.
  Board:  http://127.0.0.1:4747
  Deck:   .agentcanvas/slides.md
Read .agentcanvas/AGENTCANVAS.md now: it explains the deck format, the standard
briefing structure, and how comments from the human reach you. Start by reading
the current deck, then update it deliberately.
```

If a board is already running, the same command prints the same prompt with the existing URL and focuses the browser (or not, with `--no-open`). That makes `! agentcanvas` safe to re-run after a context reset, which is the main way an agent re-discovers the board.

## Files

In the project directory:

| Path | Purpose | Owner |
|---|---|---|
| `AGENTCANVAS.md` | Instructions for agents: where the deck is, rules, structure, syntax, comment workflow. | managed: agentcanvas refreshes it on every run |
| `.agentcanvas/slides.md` | The deck (Slidev Markdown). **This is the agent-facing API.** | the agent |
| `.agentcanvas/comments.json` | Human and agent comments, anchored to slides (planned). | agentcanvas UI + agent |
| `.agentcanvas/public/` | Images and screenshots referenced by the deck (served at `/`). | the agent |
| `.agentcanvas/server.json` | `{ url, pid, started }` for discovery. Removed on clean stop. | agentcanvas |
| `.agentcanvas/server.log` | Daemon output. | agentcanvas |

`.agentcanvas/` should be gitignored by default (agentcanvas appends to `.gitignore` only if the user asks via a flag). `AGENTCANVAS.md` lives inside `.agentcanvas/`, so the project root stays clean.

## `AGENTCANVAS.md` contents

1. What the board is and who reads it (a human catching up in five minutes).
2. File locations and the URL discovery file.
3. Rules: read before writing; curate rather than append; be honest about confidence and failures; keep slides short.
4. The standard briefing structure.
5. Syntax: slide separators, Mermaid, tables, images, the shipped components (`<Status>`, `<Needs>`, …).
6. **Comment workflow** (see below).

## Comment workflow (planned)

Modeled on comments in Google Docs.

- The human clicks an element or selects text and writes a note. It appears as a pinned post-it on the slide and in a side panel.
- A comment stores: slide id, an anchor (quoted text, heading, fallback position), body, author, status (`open` / `resolved`), replies, timestamps.
- Quoted text is the primary anchor because the deck is rewritten often. If the quote disappears, the comment stays and is marked **outdated** instead of being dropped.
- The agent reads open comments (`agentcanvas comments --open` or the JSON file), edits the deck, replies in the thread, and resolves it.
- Delivery to the agent: pull by default (the agent checks comments when it works on the deck). Optional push: a "send to agent" action that runs `herdr agent prompt <name> "..."` for the project's pane.

## Templates

Shipped in `templates/<name>/`. Each template contains a `slides.md`, optional Vue components, and a short section appended to `AGENTCANVAS.md` describing its structure.

| Template | Use |
|---|---|
| `briefing` | Status briefing: needs-you, goal, milestones, since-last, confidence and risks. Default. |
| `design-review` | Persona and goal, user journeys, wireframes, what was built, commentary. |
| `architecture-review` | Context, design, alternatives, risks, open questions. |
| `research-review` | Question, what was researched, sources, learnings, confidence. |
| `product-review`, `business-review` | Stubs until there is data to review. |
| `planning` | Goal, milestones, deliverables, how we validate. |
| `weekly-digest` | One board that grows: a new week is appended each time. |
| `feature-exploration` | Ten candidate directions scored on complexity, value and vision fit, with a product-line discussion. |
| `blank` | Title slide only. |

Templates are looked up in `.agentcanvas/templates` (project), then `~/.config/agentcanvas/templates` (global), then the built-in set. Each carries an `INSTRUCTIONS.md` that ends up in the board and is named in the agent prompt.

`agentcanvas templates` lists them. Unknown template names fail with the list.

## Behavior details

- **Idempotent:** `agentcanvas` never replaces an existing deck; `--template` only applies when no deck exists (otherwise it prints a note and continues).
- **One board per project directory.** Each gets its own port: the first free one in the configured range (or any free port).
- **Exit codes:** 0 started or reused; 1 error (message on stderr); 2 usage error.
- **Quiet by default:** stdout carries only the agent prompt, so it is clean in a harness.
- **Safe defaults:** binds to loopback only (see architecture).

## Remote sessions (SSH)

Agents often run on a remote machine (Herdr remote spaces), while the browser is local. The board listens on the machine where the agent runs, so the port has to be reachable from the human's machine. Supported approaches, in order of preference:

1. **Forwarded port range.** The human already forwards a range (e.g. 2000-3000) in their SSH config. They set `AGENTCANVAS_PORTS=2000-3000` on the remote machine; agentcanvas takes the first free port in it and prints the URL. Nothing else to do; open `http://127.0.0.1:<port>` locally.
2. **Bind to a private-network address** (e.g. Tailscale): `agentcanvas -a <tailscale-ip>:2000-3000`. No forwarding needed. This exposes the board to everything on that network, so only use a network you trust.
3. **Manual tunnel.** When `SSH_CONNECTION` is set, agentcanvas prints a ready-made `ssh -L` hint on stderr.

When `SSH_CONNECTION` is set agentcanvas does not try to open a browser, because that would open it on the remote machine's screen.

A terminal-native mode (render slides in the terminal over SSH, as `presenterm` does) would need no forwarding but cannot do click-to-comment, Vue components or the full theme. Not planned for v1; the web board is primary.

## Open design questions

- Resolved: `AGENTCANVAS.md` lives in `.agentcanvas/` and is managed, so upgrades reach existing projects. The startup prompt points the agent at it.
- Should `agentcanvas` print the agent prompt on every run, or only when it starts or restarts the server?
- A global index across projects (`agentcanvas --all`): reads a registry of running boards from `~/.agentcanvas/`.
