---
description: brief for sizing option B of the 5721 over-rejection — judging a lambda passed at a call by its body instead of as an unknown call — its compiler and language cost
owner: tech-lead
status: active
applies_to: src/compiler/checker/rules (lifetimes), docs/spec/16-lifetimes-and-disposal, docs/work/done/static-lifetimes
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [exit-outcomes, lifetimes, cycles, research]
---

# Brief: two closures sharing a disposable (5721), option B

**Why this research exists.** std `try { work } catch fn(e): handler` (docs/work/exit-outcomes/) is
meant to replace `worker.disposing()` for graceful cleanup. Its canonical shape is refused:

    ista async fn worker(log: Inbox<String>, jobs: Inbox<Int>):
      await try { while true: log.send("job " + String(await jobs.receive())) } catch fn e: log.send("flushed")
    # 5721: 'op_call' writes one of what it is given here into another that may already reach it…

The general case: `fn two(a: fn() -> Int, b: fn() -> Int): a() + b()` called with two closures
capturing one Inbox is refused. Cause (implementer's reading): static lifetimes design §5.5 — calling
a function parameter is an unknown call, assumed to write what it reaches into every other input, so
the caller gets a `share` requirement between the called function and every other input, and two
inputs reaching one disposable could close a cycle (§16 "Cycles").

Option B: at the caller, judge a lambda written at the call (its body is visible) by what it does —
one that writes none of what it reaches into anything else discharges that requirement. The human
wants to know how much complication B brings to the compiler and the language before deciding.

**Answer, with evidence (spec §, design §, file:line, probe output):**
1. Confirm or correct the cause: the exact rule, where it lives (`docs/work/done/static-lifetimes/
   design.md`, `findings.md`, the checker's lifetimes rules), why it exists — what real cycle it
   prevents, with a program that would leak or misdispose without it.
2. What B would be precisely: which closures qualify (written at the call? any local closure whose
   body is known? one bound to a `const`?), what "writes nothing" means in the summary terms the
   checker already computes (effects/leaks/unseen…), whether summaries of lambdas exist today or
   must be built, interaction with generic callees, overloads, postponed lambda arguments, trailing
   lambdas, async calls and futures holding transients, `any`, function values stored in fields.
3. Soundness: a program B would accept that closes a cycle through a disposable, if any; how to
   prevent it.
4. Cost: files, lines, new concepts in the checker; incremental/recorded inputs; spec sentences
   changed in §16 (and elsewhere); diagnostics changed; corpus rows flipping.
5. Alternatives that reach the same programs more simply (e.g. a declared summary on parameters:
   "calls this, keeps nothing"; a different default for unknown calls; making function parameters
   carry a write summary in their type), each with cost and what it gives users.
6. Recommendation and risks.

Probe with `node dist/cli/main.js check test/zz-*.ista` from `/Users/arash/Projects/istalang/.claude/worktrees/eo-p2` (exit-outcomes head, `dist` already built — never rebuild it, another researcher shares it); every probe includes
a case that must fail, so empty output proves something; delete scratch files. Read-only otherwise.
`docs/reuse/` first. Write a concise markdown report with front-matter (description/owner/status/
applies_to/last_verified/last_updated/tags) for an expert engineer to /tmp/eo-research/report-shared-closures.md.
