---
description: bugs found while examining the todo-backlog phases that sit outside the phase that found them — read before closing the task or planning its follow-up
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, debts]
---

# todo-backlog: debts

## Found in P9 (QA)

- [ ] **A kept closure reading a parameter inside a string template raises no 5180.** `fn(): order.id`
  pushed into a `&` parameter's array reports 5180 on `order`; `fn(): "id ${order.id}"` kept the
  same way checks clean, and so does `"n ${order.lines.length()}"`. Not re-run on the phase's base;
  the phase changed only 5180's message.

  ```
  struct Order { id: String, total: Int, lines: Array<String> }
  struct Box { fns: Array<fn() -> String> }
  fn kept(order: Order, box: &Box):
    box.fns.push(fn(): "id ${order.id}")   # clean; `fn(): order.id` is 5180
  ```

- [ ] **5180's offer can name a constant that already exists.** With a parameter `id` beside `order`,
  the message offers `const id = order.id`, which redeclares `id`.

- [x] **A lambda's one-line body is not a statement for §11.1.** `fn trim(…): if full: items.pop()` and
  `{ if it: items.pop() }` compile; `fn(c: Bool): if c: items.pop()` is 5006, with or without
  `-> Unit`. §6.4 calls that body an expression, §11.1's list of value positions doesn't name it:
  the spec should say which it is.
  Paid in P9: it is the lambda's one statement, as a declared function's one-line body is; §11.1 says so.

## Found in P12

- [ ] **Lowering has no guard against an endless instantiation.** The expansion graph is the only
  thing stopping one, so any way a witness is chosen that the graph has no edge for is a stack
  overflow after 12-16 s, in a build and, through a constant's call, in `check` (P2's and P12's QA,
  both). P12 kept the fix in the graph (expansion/functions.ts, "Rejected"): a check lowers nothing.
  A limit in lowering reporting an internal error instead of overflowing is a separate net; the
  lead decides whether this task builds it.
- [ ] **A keyed write's conversions are derived twice.** `KeyedFieldFit.fields` (read by `madeFits`)
  and the `isKeyedFit` branch of `conversionsOf` (types/fitting/any-conversions.ts, read by the
  lifetimes' copies), which relates the value to each member of the place again. `conversionsOf`
  could read `fit.fields` and drop the branch, once the two are shown to agree (P12 review, nit).
- [ ] **`writtenFits` repeats one filter** (`step === 'misfit' || isExact(step.fit) ? [] : [step]`)
  on its two branches (constructs/statements/assignments.ts): one local helper (P12 review, nit).
- [ ] **`expansion/` and `used-code/` import each other's folder** (`run-code.ts` reads
  `used-code/names-read.ts`, `used-code/index.ts` reads `expansion/run-code.ts`): no file cycle;
  `names-read.ts` would sit better beneath both (P12 review, nit).
- [ ] **`isTopConstant` sits in `rules/flow/function-code.ts`, its type in `syntax/items.ts`.** The
  cohesion check refuses the guard in `syntax/` while every user is in the checker; a user outside
  it (lowering's `globalOf`, the editor's `entity-items.ts`) would let it move (P12 review, nit).
