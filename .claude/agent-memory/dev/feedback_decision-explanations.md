---
name: decision-explanations
description: before writing a proposal, explain design decisions in chat with examples, consequences, pros/cons and reasoned recommendations; no reviewers until the human asks
metadata:
  type: feedback
---

For language/design proposals: after research, explain the design in chat first. Every decision point gets explanation, examples, consequences, pros/cons, and a recommendation with its reasoning; end with a numbered list of choices and a `defaults` fast path. Spawn no reviewer agent until the human asks.

**Why:** the human (2026-12-02, proposal 22) wants to decide each point himself before anything is written or reviewed, and pushed back on specific syntax (e.g. chose `:`/`:=` for struct-constraint entries) during that chat.

**How to apply:** research → chat walkthrough → his answers → write proposal → wait for his review request. Related: [[brief-review-first]], [[plan-review-after-approval]], [[self-contained-docs]].
