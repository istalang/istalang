---
description: debts kit-checker-gaps makes or finds, each paid or decided by the human before the task is done
status: active
last_updated: 2026-12-17
---
# Debts

- [ ] (p1b, found on main) The call rule judges every witness a generic call carries as called (`callsMadeWith`), so `fn loaderOf<P: Loads>() -> live async fn(Int) -> P: P.load` called as `loaderOf<Home>()` from unmarked code reports 5606 "calls live 'Home.load'", though `loaderOf` only names the witness as a value. Constructors are exempt since p1b (their defaults' calls are judged at the declaration); a general fix needs per-callee "calls vs names" data. Repro: p1b report.
- [ ] (p1b) `x[k] = v` on a container its uses still decide (`let b = Bag{items: []}` with open type arguments) types the element by its `op_index` (`indexing.ts` `checkWrittenElement`), since `op_setIndex` is chosen only once the local settles (`writeElement`): for a user container with a marked `op_index`, the data rule still judges it there. Std `Array`/`Map` locals are unaffected (their accessors are unmarked).
