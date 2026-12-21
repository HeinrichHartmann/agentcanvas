---
theme: default
title: Feature exploration
colorSchema: dark
transition: fade
---

# Feature exploration

<Chip kind="warn">draft</Chip>

First the ideas, then each one scored, then a map to choose from. Updated _today_.

---

# Needs you

- _Decisions: which to build, any scope calls._

---

# Product vision (reminder)

_The agent's understanding; the human corrects it._

**Users:** _who they are; what the agent and the human each do_

**Problem:** _the main problem we solve, one sentence_

| **In scope** | **Out of scope** |
|---|---|
| _..._ | _..._ |

**Principles:** _what we value, in a line_

---

# The ten ideas

Just the list. We go through them one by one, then map them and choose.

<IdeaGrid :items='["Idea one", "Idea two", "Idea three", "Idea four", "Idea five", "Idea six", "Idea seven", "Idea eight", "Idea nine", "Idea ten"]' />

---

<FeatureCard n="1" title="Idea one" :c="2" :v="4" :f="5">

- _What it is, in a few bullets._
- _What it fixes._

</FeatureCard>

---

_Repeat one FeatureCard slide per idea (n, title, c = complexity, v = value, f = vision fit, each 1 to 5). Fit of 2 or less shows as out of scope._

---

# Map: complexity versus value

<Scatter :items="[{ n: 1, label: 'Idea one', c: 2, v: 4, f: 5 }]" />

_Yellow: fits the vision. Red outline: fit of 2 or less, out of scope._

---

# What to build

1. _What to do first and why._
2. _What to park._

**Which do we build?** Tell me in a comment.
