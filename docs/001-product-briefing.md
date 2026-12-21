# 001 — Product briefing

Status: draft · Owner: Heinrich · Last updated: 2026-12-21

## One line

**agentcanvas** is a shared, live briefing surface between a human and the coding agents that own their projects. The agent curates a deck; the human reads it, annotates it, and the agent revises it.

## The problem

I run roughly 15 projects and ideas in parallel, each with its own agent workspace (Herdr spaces). I want to delegate more heavily and stop being the router between all of them. Today, when I return to a project I have to reconstruct where we stand from terminal scrollback, git logs and my memory. The review and handover of progress is the bottleneck on delegation.

What I want, per project: walk up to the agent's desk and get a **five-minute briefing**. Where do we stand against the goal, what happened, what is at risk, and what do you need from me.

Existing tools don't cover this:

| Category | Examples | Why it doesn't solve this |
|---|---|---|
| Task boards | Linear, Jira, Vibe-kanban | Already plentiful. They answer "what is open", not "where do we stand". |
| Agent observability dashboards | claude-mission-control, hydra | Show what agents are doing now, not a curated account of progress. |
| Orchestrators | oh-my-claudecode, Paradev | Run work. They don't brief the human. |
| Review UIs | herdr-reviewr, diff viewers | Review code, not project state. |
| Annotatable agent documents | Contember `agent-canvas` | Closest prior art. Evaluate before building more (see open questions). |

## Core activity

**Asynchronous review of an agent-curated artifact.**

1. The agent curates a view of where things stand and writes it to the deck.
2. The human reads it in a browser and reacts: comments, pins, "talk about this".
3. The agent reads the reactions, revises the deck, and replies in the thread.

The agent holds the pen; the human holds the sticky notes. That asymmetry is the product. It is not a whiteboard (both sides drawing freely), not a log, and not a task board.

The briefing is **curated, not gathered**. If the briefing is poor, that is itself a signal that the project is not in good shape.

## Standard briefing (the default template)

The `briefing` template follows a product-review format:

1. Needs the human (decisions, blockers, approvals) — first when non-empty
2. Goal and why it matters
3. Milestones: done, next, later
4. Progress against plan (diagram or table when it helps)
5. Since last briefing: what happened, went well, went badly
6. Confidence in the next milestone, and the top risks

Beyond this default, the surface stays free-form: unstructured slides, diagrams, screenshots and tables. Further templates cover other recurring activities (e.g. brainstorm, design review, incident readout).

## Principles

- **The agent is an owner**, not a reporter. It maintains the deck as a deliberate act.
- **Human attention is the scarce resource.** A slide that needs scrolling gets cut.
- **Honest status.** Low confidence and things that went badly are stated plainly.
- **Zero ceremony.** One command in the project folder; agents discover it from a file.
- **Local-first.** Everything lives in the project folder and on localhost.

## Non-goals

- Task or sprint management. Link to Linear or Jira instead.
- Real-time multi-user collaboration. One human, one or a few agents.
- A general whiteboard or diagramming tool.
- Replacing the agent harness UI (Herdr, Claude Code).

## Success criteria

- I can return to any of the 15 projects and be oriented in about five minutes without reading the terminal.
- Agents update the deck without being reminded, and revise it from my comments.
- I can leave a comment on a specific element and see it resolved in the next revision.

## Open questions

- Does Contember's `agent-canvas` already cover the annotation loop well enough to adopt or borrow from? Needs a hands-on trial in a scratch folder.
- How does a comment reach the agent: it polls a file, or agentcanvas pushes a prompt into the project's Herdr pane?
- A cross-project overview ("all 15 at a glance"): a separate view, or an index deck?
- Deck history: should agentcanvas keep revisions so "since last briefing" can be a real diff?
