---
description: debts the orm task makes or finds, paid before it is done
status: active
---

# Debts

- [x] Paid on the task branch. Older than this task (found in P1): `src/formatter/whitespace.test.ts` failed at random on a file with an `if` in an `if`'s body in a one-line template. The formatter copies such a template as written on purpose; the test took its gaps for free ones.

- [x] Compiler crash (P2a found it): `ista check` stopped where generic code encodes what is left of a `T?` that isn't `none` and `T` is `Json`. It is an error now (5157), and P2a needs no such code any more.
- [x] Paid in P1b. Older than this task: `keyTypeText` (`src/definition/keys/extern-key.ts`) spells a function in a union without parentheses, so `(fn() -> A) | B` and `fn() -> A | B` share a key, though `operandText`'s comment says two types never do. Keys are persisted, so changing one is the lead's or the human's to decide.
- [x] Paid on the task branch. Older than this task (found in P1b QA): `ista run` of a program with an import that names no module crashes the compiler (`Unreachable: … which checking found a mistake in, is lowered`) after reporting error 3000, where it should only report it. Repro: `printf "from '/nope/pool' import size\nlive async fn main() -> String: size(1)\n" > main.ista && ista run`.
- [x] Paid in P4b. Found in its review: the shop's test made its tables by a program of its own. It makes them by `ista run migrate -- apply`, as the README tells a user to.
- [x] Paid in P4b, whose review found it: a host value a live run accepted but hadn't taken yet had no owner, so nobody released it where the run panicked or let go of its future first. The host now hears it through `onCancel`, and `connect` lets the connection go.
- [x] Paid on the task branch. Found in P5a: `src/compiler/checker/constructs/declarations/constants/checked-clean.ts` runs `checkNoted` twice for each body a constant's call reaches, and each walks every note reached again: checking `examples/orm/library` takes 7.0 s, 5.4 s without it. A set of walked entries shared by one constant's calls (`unwalkedNotes`) would do.
