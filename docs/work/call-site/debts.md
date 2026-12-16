---
description: debts the call-site reviews filed, each with the phase that pays it before the task merges — read before reopening P1 or merging call-site
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [debt, call-site, caller]
---

# call-site — debts

- [x] **→ p1** P1 review: `test/golden/emitted/callers.txt` prints function numbers and entry
  order, which follow the program's sorted function keys, so any std function added or removed
  rewrites hundreds of its lines (a1eb13dad: 428 lines, only reordering and renumbering). The
  fixture exists to prove "calls that pass nothing emit exactly what they emit today", and a
  renumbering diff that size buries a real change. Make the fixture order- and number-insensitive
  (e.g. the golden test normalizes `f<n>`/`x<n>`/instance ids and sorts functions by a stable
  label), or pin a std-free program. Paid: the golden holds the program's own functions only,
  sorted, every function, start target and constant spelled by its name or value, an instance by
  `I[…]` (`test/golden/emitted.test.ts`).
- [x] **→ p1** P1 review: whether a function is local is known to the parser (`isLocal` in
  `parser/grammar/declarations/functions.ts`) and thrown away; `rules/callers/caller-keys.ts`
  derives it again with linear scans over `tree.root.items` (`isDeclaredAtTop`). One home for
  "local function" (a predicate in `syntax/declarations/functions.ts`, which the parser and the
  checker both read), not two derivations of one fact. Paid: caller-keys.ts scans no item list;
  a function is nested where the caller holding it (`holdersOf`) is a function
  (`nestsFunction`). The parser decides from where it stands while no tree exists yet, so there is
  no tree predicate it could share.
- [x] **→ follow-up task (human, 2026-12-17)** P1 QA: overloaded statics aren't told apart, a bug older than call-site (same on
  `8491610fc`). With `struct Box { n: Int }`, `fn Box.build(n: Int) -> String: "one"` and
  `fn Box.build() -> String: "zero"`, `Box.build()` runs the first, and with
  `fn Box.build(n: String)` as the second, `Box.build("s")` runs `build(n: Int)`, both with no
  diagnostic; the same overloads as plain functions resolve right.
