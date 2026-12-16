---
description: plan of blocks-in-brackets (proposal 28 item 4) — one phase: a body after a header's `:` inside brackets opens an indented block when its next line stands deeper
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [plan, parser, layout]
---

# blocks-in-brackets

## Process

One phase, forked, in the task's worktree: the change is one layout rule in the parser's layout layer and the
cursor, too coupled to split, but parser layout can sprawl into debugging, so it is forked rather than built here.
A cold reviewer and QA examine it (a language rule with conformance surface, and the layout layer is
high-fan-in). The merge review is skipped: the single phase review sees the whole merged diff (the task
branch adds only these docs). Target state: [design.md](design.md). Research: [research/p28-syntax.md](research/p28-syntax.md)
(Item 4 sections; repros in research/repros/).

## P1 · Indented bodies inside brackets

Build design.md. Update spec §2.1 (Continuation) and any §10.1/§11.1 sentence that the rule changes, and mark
proposal 28 item 4 as built.

Criteria:
- The proposal's `match` (research/repros/item4.ista) checks clean as an array item, as a call argument
  (item4b) and as a struct-literal field (item4q), each as a conformance test under §2.1.
- A multi-case `select` and an `if` whose branch holds two statements (item4l) check clean inside brackets.
- After the block's dedent the list goes on: a further item or a `,` on the dedented line, or the closer on the
  last case's line or its own. A `,` on the last case's line is an error (it is inside the block).
- A case body that is itself an indented block works inside brackets (item4n).
- Lines that do not stand deeper keep today's reading: one-line bodies, and the multi-line `if`/`else` of item4c/item4m.
- The formatter round-trips a multi-case `match` in brackets; the formatter, incremental-reuse and completion
  sweeps stay green.
