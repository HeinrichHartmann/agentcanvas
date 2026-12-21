# Agent Canvas

A live briefing deck per project. The agent that owns the project curates it as Markdown slides; you read it in the browser, leave post-it comments on any text or spot, and the agent picks the comments up and revises.

```
npx github:HeinrichHartmann/agentcanvas --template briefing
```

It starts a local [Slidev](https://sli.dev) server in the background (loopback only), opens the browser, and prints a prompt for the agent on stdout. Run it from your shell or from an agent harness.

- **The file is the API.** Agents edit `.agentcanvas/slides.md`. No MCP, no socket.
- **Comments.** Select text or click anywhere to comment. Agents use `agentcanvas comments --open`, `agentcanvas reply ID "…" --resolve` and `agentcanvas watch --follow` (run it under your harness's monitor feature, for example Claude Code's Monitor tool, to be woken on each new comment).
- **Ports.** Any free port by default; `-p 2000-3000` picks the first free one in a range; `-a HOST:PORT` binds an address.
- **Commands.** `agentcanvas`, `agentcanvas stop`, `agentcanvas status`, `agentcanvas templates`.

Design notes are in [`docs/`](docs/). Requires Node 22.12 or newer. MIT licensed.
