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

## Found in P6 (review)

- [x] **A function value loses its instance when translated into a build that makes none of its
  function.** P6 gives a dictionary to each instance code makes a function value of
  (`lowering/tables/folding/function-values.ts`). A snapshot's closure of instance K, read by a build
  where K's class is shared and nothing makes a value of it, becomes a closure of the shared entry
  with no dictionary, and is saved so; a third build that dropped another member of that class then
  refuses it (`translation/plan.ts`, "An instance by its key"), which is S2 again, two upgrades
  apart. Not reproduced. A dictionary for every class of several members closes it and deletes
  `sharing`, `membersOf`'s several members, `valuedEntries` and the all-or-nothing rule, at 1.07%
  more of the release module and one Definition format move: the human's call.

## Found in P8 (review)

Each is known to P8 (`research/test-tiers.md`) or made reachable by it, and has no tracker row yet.

- [ ] **A reporter given on the command line silences the run's guards.** `vitest run --reporter=json`
  replaces the config's reporters, `LimitReporter` and `UnfinishedReporter` with them (finding 7),
  so a dead worker's files go unnamed again. Hold the guards where a flag can't drop them (a plugin,
  as `runLimitsPlugin` is), or add them to whatever reporters the run was given.
  Probed in P8: at `configureVitest` the run's reporters aren't set yet, and vitest 5.0.5 offers a
  plugin no later hook; pushing onto `vitest.reporters` from a timer works but races the run's start.
- [ ] **`test/documents.test.ts` is 110 s of the quick tier's 246 s wall.** Slicing it (`test/slices.ts`)
  cuts the tier by about a third.
- [ ] **The quick tier's workers still grow with the files they run** (2.9 GB of a 6 GB limit): the
  cause that killed slow workers is bounded there, not removed.
- [x] **The package's exports are stated twice by hand.** `tsdown.config.ts`'s `entry` lists the source
  of every module package.json's `exports` names; `packageSources` (`test/package-sources.ts`) now
  derives those sources. The entries should be that derivation plus the executable.
