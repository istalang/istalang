---
description: debts kit-checker-gaps made or found, each paid before the task is done — read before closing the task or picking up a phase
status: active
last_updated: 2026-12-17
---
# Debts

- [ ] (p1c, pre-existing) A function with a defaulted parameter named where a call is still finding its parameters gets 5100: `fn conv(p: Params, extra: Int = 0) -> Int` with `fn mk<P>(run: fn(P) -> Int)`, `mk(conv)` says "Can't infer 'P'", though §6.4 says a function with defaults fits a type leaving them out. Same on main for a lone `conv`; p1c's overload narrowing now behaves alike.
- [ ] (p1c, pre-existing) A `struct{…}` built as a declared struct reports an unknown field as `struct has no field 'nmae'`, naming no struct (also for `fn d() -> Params: struct{nmae: "x"}`); naming `Params` would say what it was built as.
