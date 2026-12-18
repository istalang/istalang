---
description: kit-checker-gaps design, Callee closure (P2k, `checker/rules/reach`, `noted-checks`, `rules/lifetimes`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Callee closure (P2k, `checker/rules/reach`, `noted-checks`, `rules/lifetimes`)

- **E0 (refactor).** `calleeClosure` (`rules/reach/callee-closure.ts`) is generalized over keys and
  edges; reduction requirements (`noted-checks/reduction-requirements.ts`) build on it, dropping
  their own `cyclic: { standIn: () => [] }`. Its other users (reach, expansion, any-entries) move
  onto the generalized form unchanged in behaviour. If it leaves `rules/reach/`, it gets a
  neutral home and a `docs/reuse/structures-and-invariants.md` line.
- **E1 · B259.** Reduction requirements on E0's closure: `rec(1, 0)`, `g(1, 0)`, `h(1, 0)`
  give 5106 as `direct(1)` does.
- **E2 · Qp3c-3 (D24), after E0.** A future holds the transients of every call its execution may
  be nested in (§7.1 keeps the cells of every active enclosing call) and of every call it may make,
  read off one reach per function over the call graph (`call-graph.ts`, its one home, which also
  says where the graph is incomplete); code whose callees aren't all seen (a function value, a
  requirement with no witness yet, a nested function, a constant) holds every transient. §16 states
  the rule. Built because a repro changed verdict (`research/repros/qp3c3`).
