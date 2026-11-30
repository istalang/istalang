---
description: P19 follow-ups Q150–Q152 — while true as Never, the `e as T` upcast, the loop fixpoint for assigned lets; read before working on them
owner: compiler
status: done             # approved 2026-11-27, completed 2026-11-27
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [proposal-19, narrowing, planning]
---

# Narrowing follow-ups

Decisions (human, 2026-11-27): Q150 yes, Q151 option A, Q152 now.

**Process.** Two partitions in parallel, each in its own worktree on top of `main`: they share no
construct check (loops vs. a new expression). Each runs a cold review and QA (language changes);
the tech-lead runs `npm run verify` per partition and a merge review of both at the end.

| Partition | Scope | Acceptance |
| --- | --- | --- |
| L (loops) | Q150: a `while true` with no `break` that leaves it completes never (`Never`). Q152: a loop joins its entry facts with its body's assignments at its head, checking the body to a fixpoint, instead of forgetting every `let` it assigns. | `fn f() -> Int: while true: return 1` compiles; a labelled outer `break` still makes it complete. `let x: Int? = 0; for i in [1, 2]: x += i` compiles; `x = none` in the body still un-narrows; `while`, `for`, nested loops and `continue` agree; the fixpoint terminates on unions and generic types. Spec §4.1, §10.1, §11.1 and §11.3 updated. |
| U (upcast) | Q151: an expression `e as T` that keeps `e` at the wider type `T`; an error when `e`'s type doesn't fit `T` (no downcast). Parse, format, check, lower, hover. | `let x: Int? = 5; (x as Int?)` reads `Int?`; `5 as Text` is an error; no ambiguity with a pattern's `as` binding; precedence pinned by format round-trips. Tests stop laundering through `held<T>`. Spec and cheat sheet updated. |
