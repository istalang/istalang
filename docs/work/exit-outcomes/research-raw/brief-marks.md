---
description: brief for the research on how Istalang represents code/data marks (simple/live/ista), sendability and persistence as string-literal unions with special-cased rules, and what a declared, inheritance-like system for them would look like
owner: tech-lead
status: active
applies_to: docs/spec/06-functions, docs/spec/08-generics-and-traits, docs/spec/09-*, src/compiler/checker
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [exit-outcomes, marks, variance, research]
---

# Brief: marks as a declared ordered system

**Why this research exists.** Building std `try`/`catch` (docs/work/exit-outcomes/), a plain work
couldn't take an `ista` handler: `Tried<W, M in Mark, R>` is invariant in `M`, since §8.1 makes every
member parameter invariant, while `Fn`'s own `Kind` is "ordered" by a hard-coded rule. A proposed
fix (make member parameters of `Mark`/`Sendability` derive an ordered variance) is one more special
case. The human doubts the whole representation: `Mark = "simple" | "live" | "ista"`,
`Sendability`, `Persistence` are plain string-literal unions, and the language hard-codes rules
making them exceptions (ordered variance, member parameters, mark settling, the data rule…). He asks
for "a system for declaring such types/values that act like inheritance" — so the ordering lives in a
declaration, and the language's rules follow from it generically. He'll decide from your report;
it must teach him the trade-offs, with examples.

**Answer, with evidence (spec §, file:line, probe output):**
1. Inventory: every place the spec and the checker treat `Mark`, `Sendability`, `Persistence` (and
   any other literal union with an order) specially — the rule, where it lives, why it exists. Count
   them. Note which are consequences of one underlying idea (an order on values) and which are
   genuinely different.
2. The concrete problems this causes today, each with a minimal program (probe with
   `node dist/cli/main.js check test/zz-*.ista` from `/Users/arash/Projects/istalang/.claude/worktrees/eo-p2` (exit-outcomes head, `dist` already built — never rebuild it, another researcher shares it); every probe includes a case
   that must fail, so empty output proves something; delete scratch files). Start with: a
   `Box<M in Mark>` holding `Fn<(), Int, M>` — `Box<"simple">` isn't a `Box<"ista">`, while a plain
   `fn` is an `ista fn`.
3. Peers: how other languages declare ordered/hierarchical "kinds" of code or data and get
   subtyping/variance from the declaration — e.g. Scala/Kotlin sealed hierarchies of marker types,
   OCaml polymorphic variants, Pony reference capabilities, Koka/Effekt effect rows, Swift
   Sendable/actor isolation and `@MainActor` inference, Rust auto traits / marker traits, C++/Rust
   const-ness, Unison abilities, TypeScript branded/literal subtyping. What each declares, what the
   compiler derives, what it costs.
4. Two or three designs for Istalang: how a declaration would say "simple is below live and ista,
   which are apart" (e.g. marker structs with declared supertypes, an ordered enum, traits as marks,
   effect sets), what of §6.4/§8.1/§9 becomes a derived consequence instead of a rule, what code it
   deletes or adds in the checker, what user programs it changes, and migration size. Prefer
   reducing to existing constructs (structs, traits, `any`, unions) over new machinery.
5. Your recommendation, with its risks.

Read docs/spec first (§6.4, §8.1, §9, §15/§16 for sendability/persistence), then the checker. Follow
`docs/reuse/` before re-deriving. Read-only on the repo except scratch `test/zz-*.ista`.

Write your report as concise markdown with front-matter (description/owner/status/applies_to/
last_verified/last_updated/tags), aimed at an expert engineer, to /tmp/eo-research/report-marks.md.
