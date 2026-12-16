# tree-inference: proposal 28 items 1 + 2

Process: two independent phases in parallel, each in its own worktree, each with a reviewer and QA; a merge review over both, then `herd task done` to main. Why: the two causes live in disjoint parts of the checker (inference relating vs callee/receiver reading) and neither needs the other.

Design: `design.md`. Research: `research/p28-inference.md`.

## P1 · Witnesses that meet every instantiation

Scope: design.md § Every-instantiation proposals and § The misfit diagnostic; spec §8.1 clause.

Criteria:
- Proposal 28 §1 and §2 examples, verbatim, check clean, and §1 plus a `main` runs.
- `[Stat{…}, Respond{…}]` where `any(Component<E>)` is expected, with E open, infers E from the other items; the reversed order and `take(Stat{}, Did.Done)` check too.
- A type that meets no instantiation of the trait still gets an error naming the expected item type, at the item; no 5301 "expected <first item>" for a misfit against a field or parameter.
- §2's `items(Stat{…}, Respond{…})` gives no 5380.

## P2 · Callee and receiver literals join the call's inference

Scope: design.md § Literal callees and receivers.

Criteria:
- `Panel<E>{…}(xs)` and `Panel<E>{…}.add(xs)` check exactly as `op_call(Panel{…}, xs)` and `add(Panel{…}, xs)` do (no 5100), with E inferred from the arguments and the expected type.
- A non-generic callee or receiver behaves as before.
