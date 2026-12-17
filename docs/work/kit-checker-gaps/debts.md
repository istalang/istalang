---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing the task or picking up a phase
status: active
last_updated: 2026-12-17
---
# Debts

- [ ] (p1c, pre-existing) A function with a defaulted parameter named where a call is still finding its parameters gets 5100: `fn conv(p: Params, extra: Int = 0) -> Int` with `fn mk<P>(run: fn(P) -> Int)`, `mk(conv)` says "Can't infer 'P'", though §6.4 says a function with defaults fits a type leaving them out. Same on main for a lone `conv`; p1c's overload narrowing now behaves alike.
- [ ] (p1c, pre-existing) A `struct{…}` built as a declared struct reports an unknown field as `struct has no field 'nmae'`, naming no struct (also for `fn d() -> Params: struct{nmae: "x"}`); naming `Params` would say what it was built as.
- [ ] (p1c review, pre-existing, route to p2b) A lambda placeholder's `Never` result leaks into a settled type parameter: `fn lam<T>(a: T, b: T) -> T` with `lam(fn(x: Int): 1, fn x: "s")(1)` gives two 5001 "Expected fn(Int) -> Never"; with `-> Int` and no call it checks clean. Same on 23b29263d.
- [ ] (p1b, found on main) The call rule judges every witness a generic call carries as called (`callsMadeWith`), so `fn loaderOf<P: Loads>() -> live async fn(Int) -> P: P.load` called as `loaderOf<Home>()` from unmarked code reports 5606 "calls live 'Home.load'", though `loaderOf` only names the witness as a value. Constructors are exempt since p1b (their defaults' calls are judged at the declaration); a general fix needs per-callee "calls vs names" data. Repro: p1b report.
- [ ] (p1b) `x[k] = v` on a container its uses still decide (`let b = Bag{items: []}` with open type arguments) types the element by its `op_index` (`indexing.ts` `checkWrittenElement`), since `op_setIndex` is chosen only once the local settles (`writeElement`): for a user container with a marked `op_index`, the data rule still judges it there. Std `Array`/`Map` locals are unaffected (their accessors are unmarked).
