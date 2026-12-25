---
description: debts the orm task makes or finds, paid before it is done
status: active
---

# Debts

- [x] Paid on the task branch. Older than this task (found in P1): `src/formatter/whitespace.test.ts` failed at random on a file with an `if` in an `if`'s body in a one-line template. The formatter copies such a template as written on purpose; the test took its gaps for free ones.

- [x] Compiler crash (P2a found it): `ista check` stopped where generic code encodes what is left of a `T?` that isn't `none` and `T` is `Json`. It is an error now (5157), and P2a needs no such code any more.
- [x] Paid in P1b. Older than this task: `keyTypeText` (`src/definition/keys/extern-key.ts`) spells a function in a union without parentheses, so `(fn() -> A) | B` and `fn() -> A | B` share a key, though `operandText`'s comment says two types never do. Keys are persisted, so changing one is the lead's or the human's to decide.
- [x] Paid on the task branch. Older than this task (found in P1b QA): `ista run` of a program with an import that names no module crashes the compiler (`Unreachable: … which checking found a mistake in, is lowered`) after reporting error 3000, where it should only report it. Repro: `printf "from '/nope/pool' import size\nlive async fn main() -> String: size(1)\n" > main.ista && ista run`.
- [x] Paid on the task branch. Found in P3: the compiler couldn't infer a call that is a method's receiver, `query(…, groupBy: …, columns: expr fn(by, u): …).asked()` (5501), where the same call as an argument was fine.
- [x] Paid in P4b. Found in its review: the shop's test made its tables by a program of its own. It makes them by `ista run migrate -- apply`, as the README tells a user to.
- [x] Paid in P4b, whose review found it: a host value a live run accepted but hadn't taken yet had no owner, so nobody released it where the run panicked or let go of its future first. The host now hears it through `onCancel`, and `connect` lets the connection go.
- [x] Paid on the task branch. Found in P5a: `src/compiler/checker/constructs/declarations/constants/checked-clean.ts` runs `checkNoted` twice for each body a constant's call reaches, and each walks every note reached again: checking `examples/orm/library` takes 7.0 s, 5.4 s without it. A set of walked entries shared by one constant's calls (`unwalkedNotes`) would do.
- [ ] For Arash to decide (decisions.md); on main too. Older than this task (found reopening P1): a lambda passed through a generic function that returns it can't give a function: "Expected sendable fn(Int) -> Never, found sendable fn(Int) -> Int" (5001). It isn't about receivers: naming the result first fails too. Repro:

  ```ista
  fn same<...A, B>(esc body: fn(...A) -> B) -> fn(...A) -> B: body
  fn one<A, C>(value: A, last: fn(A) -> C) -> C: last(value)
  fn failing() -> Int:
    const f = one(1, same fn(b): fn(n: Int): b * n)
    f(2)
  fn fine() -> Int: one(1, fn(b): fn(n: Int): b * n)(2)
  ```
- [ ] For Arash to decide (decisions.md); on main too, as slow. Found by P1's reviewer: an array literal of many lambdas checks slowly, 50 in about 2 s and 200 in about 60 s. Repro: `const xs = [`, 200 lines `fn(x: Int): x + <i>`, `]`, then `xs.length()`.
- [ ] Made in P5b, waiting for P3, which has the file: `_spelled` (`examples/orm/library/schema/columns.ista`) and `spelledType` (`migrations/differences.ista`) each name a column type as a field writes it. Keep one, in `schema/shapes.ista`, the article with whoever needs it.
