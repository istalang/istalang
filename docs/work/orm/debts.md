---
description: debts the orm task makes or finds, paid before it is done
status: active
---

# Debts
- [ ] The formatter keeps extra spaces before the `else` after a nested one-line `if` in a template: `${if f: if o: "x" else: "q"  else: "z"}` stays as it is written. Older than this task; `src/formatter/whitespace.test.ts` finds it at random where a corpus file has that shape. (found in p1)
# Debts

- [x] Compiler crash (P2a found it): `ista check` stopped where generic code encodes what is left of a `T?` that isn't `none` and `T` is `Json`. It is an error now (5157), and P2a needs no such code any more.
- [x] Paid in P1b. Older than this task: `keyTypeText` (`src/definition/keys/extern-key.ts`) spells a function in a union without parentheses, so `(fn() -> A) | B` and `fn() -> A | B` share a key, though `operandText`'s comment says two types never do. Keys are persisted, so changing one is the lead's or the human's to decide.
- [x] Paid on the task branch. Older than this task (found in P1b QA): `ista run` of a program with an import that names no module crashes the compiler (`Unreachable: … which checking found a mistake in, is lowered`) after reporting error 3000, where it should only report it. Repro: `printf "from '/nope/pool' import size\nlive async fn main() -> String: size(1)\n" > main.ista && ista run`.
