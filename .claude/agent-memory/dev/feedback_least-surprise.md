---
name: least-surprise
description: spec design rule — top priority is least surprise for most people; prefer the common choice of comparable languages
metadata:
  type: feedback
---

Top priority in spec design is the least surprise for the most people: choose what comparable languages (TypeScript, Scala, Kotlin, Swift, C#) commonly do, unless soundness forbids it.

**Why:** the human, 2026-11-22, reversing a §4.2 rule (no inference through a meet) and a declaration-time overload clash after a cross-language comparison showed both were outliers.

**How to apply:** when a spec question or a "follow the spec" call comes up, compare with peer languages first and say how surprising each option is; flag spec sentences that are outliers instead of implementing them silently.

A hybrid that matches no language is not intuitive, however reasonable it sounds: pick one real
language's behaviour and name it (2026-11-26, P19 `let y = x`: "widen up to source type" rejected
for C#'s `var` + `let` narrowing). Before proposing, check that the language you cite really does it.
