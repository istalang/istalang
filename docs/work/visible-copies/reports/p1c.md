---
status: done
---
PHASE p1c — done

SHIPPED:
- **One counted class.** `lifetimeOf` answers `counted` or `plain`; `inPlace` and the sticky shared mark are gone.
- **Exact counts.**
  - A node's holder count is a private field. Every constructor in `definition/values/builders.ts` reserves it, `map` included, through `mapValue` and the `ValueSemantics` `newMap` seam.
  - Codegen holds a new value and lets go of every heap register.
  - Losing the last holder releases a node's parts with an untyped walk that skips primitives.
  - A run object knows when it is made whether it is counted (`RunObject.counted`).
- **Pins.** Constants are pinned whole, and so are the instances' closures and the JSON a run wrote. S21 is `test/corpus/holders/pinned-constant.ista`.
- **Native-result contract.** `adopt` holds a fresh node once and its parts in turn, and holds anything already held once more. What a native removes through `changes` is handed to its call. A popped disposable is disposed once: `popped-disposable.ista`, and QA's `removed-disposables.ista`.
- **Values crossing in are adopted.** This covers context or remote call arguments, invocations, host start arguments, and values a future settles with that nothing holds yet.
- **Snapshots keep sharing** (format v7). A node the snapshot reaches twice is written once as a `node` object, found by a tally pass. `holdings.ts` is the one statement of what holds what, used by restore and by the audit.
- **Test modes** on `HostBinding.writes`:
  - copy on every write;
  - be told of each copy;
  - audit every count at each commit (`count-audit.ts`): a node's count may not be below its visible holders, and a counted object's must be exact.
- **Coverage.**
  - The aliasing generator now covers branches, loops, commits, constants, natives returning parts (`rows[i]`, `pop`, a range slice) and `json.encode`. It runs three ways: counted with audits, copying every write, and crashing at every await with audits.
  - The sweep has a `copyEveryWrite` row, and its `crashEveryAwait` row audits counts.
- **Structure.** `holders/lifetimes/` is a folder, and the runtime `Step` is a kind union (`partsAlong`).
- **Docs and spec.** runtime.md, codegen.md, definition.md, architecture.md, reuse, spec §14 and §16.

DEVIATED, each accepted by the tech-lead:
- The plan asked for a sample of in-place `owned()` calls audited against a referrer walk. That became a full count audit at every commit, because mid-segment a walk can't see running frames.
- `@Takes` isn't read: the runtime watches what a native removes through `changes`.
- The release walk is untyped, filtering children by shape rather than reading the type table.
- Not every creation path builds through the constructors: decoded values and codegen's constant literals get the count field lazily.
- There is no "lazy count" (no count meaning one holder). The count is exact, and a fresh node counts 0.
- Literals reaching an `Array` or `Map` were already built fresh by `array` and `map` instructions; only module constants are pooled, and pinned.

PLAN IMPACT:
- P2b's `@Takes` is the checker's alone (contracts.md K5 should say so).
- `Lifetimes` no longer takes the type table: `new Lifetimes(dispose, values, writes)`.
- `adopt(value, handedOver?)` is untyped.
- `Cell` takes `{valueCounted, counted}`. A shared struct's handle may be plain while its state is counted.
- The snapshot format is v7, and the runtime `Step` is `{kind: 'tuple' | 'field', index}`; P3a adds element steps there.
- The state of a plain handle's shared struct is never let go, so the nodes it held stay over-counted after the handle dies. That costs a copy, never a value, and the audit allows over-counts for that reason.

DEFERRED: none

DEBT FILED: docs/work/visible-copies/debts.md, three open rows:
- `Writes` carries the audit flag.
- Three spellings of "a value crossing in is held".
- `handedOver.indexOf` is O(n·m).

QA: "VERDICT: pass (recorded with `herd verdict p1c approve`). I checked e313d5cd9 and found no violations." Its first run, at 9333f26ac, was "VERDICT: fail": the sampled in-place audit was missing, and the tech-lead resolved that as the commit audit.

REVIEW: "P1c re-review of e313d5cd9: APPROVE (recorded). Must-fix 1 and 2 are done well … Must-fix 3: I accept your reason. A held outcome would keep its disposables alive past finish, so the copy is load-bearing." I took the optional nit: `keptOutcome` is now the one home of the outcome copy. The first review, at 9333f26ac, was "changes required": run objects' counted class, one adoption walk, the outcome holder, and the release of an unheld node.

BENCHMARKS (base fd19fb8b6 vs branch, quiet machine, two runs each, mean ms or p50):
- Release churn, 20k composites and 20k ints per round: base 177 and 186 ms, branch 169 and 150 ms. Faster.
- Int loop: 757 and 741 hz on base, 745 and 754 hz on the branch. Even.
- Supplier form change: p50 0.795 and 0.774 ms on base, 1.003 and 1.011 ms on the branch, so about 27% slower. Mean 1.18 and 1.21 ms on base, 1.07 and 1.08 ms on the branch. p99 9.1 and 8.9 ms on base, 2.1 ms on the branch.
- Release module: 595 KB raw and 68 KB brotli, against a 545 KB / 58 KB budget. The budget in `release-size.test.ts` is raised, with the reason.

RISK:
- The form's p50 cost is from holding and letting go of every heap register. P2a's moves at last use should remove most of it, so watch the p50 there.
- The snapshot writer walks values twice (tally, then write), and three times when auditing. Commits aren't benchmarked.
