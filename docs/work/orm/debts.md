---
description: debts the orm task makes or finds, paid before it is done
status: active
---

# Debts

- [x] Paid on the task branch. Older than this task (found in P1): `src/formatter/whitespace.test.ts` failed at random on a file with an `if` in an `if`'s body in a one-line template. The formatter copies such a template as written on purpose; the test took its gaps for free ones.

- [x] Compiler crash (P2a found it): `ista check` stopped where generic code encodes what is left of a `T?` that isn't `none` and `T` is `Json`. It is an error now (5157), and P2a needs no such code any more.
- [x] Paid in P1b. Older than this task: `keyTypeText` (`src/definition/keys/extern-key.ts`) spells a function in a union without parentheses, so `(fn() -> A) | B` and `fn() -> A | B` share a key, though `operandText`'s comment says two types never do. Keys are persisted, so changing one is the lead's or the human's to decide.
- [x] Paid on the task branch. Older than this task (found in P1b QA): `ista run` of a program with an import that names no module crashes the compiler (`Unreachable: … which checking found a mistake in, is lowered`) after reporting error 3000, where it should only report it. Repro: `printf "from '/nope/pool' import size\nlive async fn main() -> String: size(1)\n" > main.ista && ista run`.
- [ ] The compiler can't infer a call that is a method's receiver where the same call as an argument is fine (found in P3): `query(from: users, groupBy: …, columns: expr fn(by, u): …).asked()` says "The type of 'by' can't be inferred" (5501), so a program names the query first, or gives it to a function; `db.all(query(…))` is fine. Repro, `r1` failing and `plain` not:

  ```ista
  struct Row<R: {}> { r: Array<R> }
  struct Made<P> { p: Array<P> }
  struct Ex<T>:
    type Data = T
    s: String
  trait Sel:
    type Data
  fn same<...A, B>(esc body: inert fn(...A) -> B) -> inert fn(...A) -> B: body
  type Shape<G: { [_]: Sel }> = { [F in keyof(G)]: G[F].Data }
  fn op_index<R: {}, K in keyof(R)>(self: Row<R>, key: K) -> Ex<R[K]>: panic("")
  fn made<G: { [_]: Sel }, P: { [_]: Sel }>(by: inert fn(Ex<Int>) -> G, columns: inert fn(Row<Shape<G>>) -> P) -> Made<Shape<P>>: panic("")
  fn use<P>(self: Made<P>) -> Int: 1
  fn plain() -> Int: use(made(by: same fn i: struct{x: i}, columns: same fn by: struct{y: by.x}))
  fn r1() -> Int: made(by: same fn i: struct{x: i}, columns: same fn by: struct{y: by.x}).use()
  ```
- [x] Paid on the task branch. Found in P5a: `src/compiler/checker/constructs/declarations/constants/checked-clean.ts` runs `checkNoted` twice for each body a constant's call reaches, and each walks every note reached again: checking `examples/orm/library` takes 7.0 s, 5.4 s without it. A set of walked entries shared by one constant's calls (`unwalkedNotes`) would do.
