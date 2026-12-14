---
status: done
---
PHASE p4c — done

SHIPPED:
- **Disposal openings from the grain:** the `nodes` grain notes a disposal's opening (`by: 'disposal'`)
  at each release, replacing write and reassignment of a value that may reach a disposable, and at each
  returning exit (`CopyOpening.at` is an operation or an exit), its holders by reach. A write replacing
  what a value of the flow still holds notes none.
- **Where one runs** (`copies/holders/disposals.ts`): a release of a lingering variable, or of a
  temporary holding its own value no other holder took (copied, or kept: keeps.ts); a replacing write; a
  reassignment of a lingering variable; an exit some lingering variable outlives (the result, and the
  variable it is read from at its name, aside). None where what the value was read out of still holds it
  (an item and its cursor, an element, a part, a `clone`'s argument, a temporary's handle state). A cursor reaches what it iterates; a closure, collection or tuple
  made here, what its parts reach.
- **Let go together:** what one release or exit lets go of loses its holds at once before any disposal
  runs (runtime `Lifetimes.letGo`, the return's `releasing`), so none of it holds as one runs, nor keeps
  another from being disposed.
- **Transients:** a transient's cell is state held for the whole run, and one holder of what it made; a
  call whose summary writes a global opens it (call-items.ts), a cell opening as its variable's value.
- **Parameters owned:** `ownsParameter` moved to `checker/surface/declared/owned-parameters.ts`; copies
  and lowering read the one rule (paid the review's debt row).
- Related note per copier (`Where a disposal may run, which may copy it`); `holders/state-reads.ts`,
  `copies.test-kit.ts`; spec §7.2, architecture.md, reuse index.

DEVIATED: none.

MERGE (task branch with p2a, p2c reopens): p2a's held reads linger until their construct releases
them, and release ops name them (`namedReads`); disposals count them as let go there, and a held read
another holder took (the `if` merge in `deref`) as no last hold.

PLAN IMPACT: P4e moves holder provenance into the `nodes` grain: disposal openings already arrive by
reach there; `disposals.ts`'s "read out of" narrowing is the part provenance would carry.

DEFERRED: none.

DEBT FILED: debts.md → p4e (review): two tests of "does a live holder still hold what is let go" —
the grain's `replacedStillHeld` for writes, `disposals.ts heldByWhatItWasReadOutOf` for releases and exits.

CLONE VERDICTS (each re-added only where the rule still fires after reverting all):
- std `take`, `_servedOnce` (`value = clone(slot->contents[0])`, `waiting = clone(slot->waiting)`):
  genuine-conservative. The write `contents = []`/`waiting = …` replaces the array the read came from;
  the read's own variable then holds the last hold of a node whose other items may be disposed, and
  the slot's length is unknown statically.
- std `_caseTaken` (`clone(taken[0])`): genuine-conservative. `taken` is the replaced array's last holder
  and lets go at the exit while the result, an element of it, holds on.
- std inbox `pending`, testing `_deadlineAt`, `_passDue`, `_queueOf`, `_disposeReceipt`: genuine-
  conservative. Each reads state into a value that a later write's replacement leaves as the last holder
  (`clock->deadlines = …`, `entries->held = remaining`), or iterates it while the loop's items let go.
- suites `aliasing` (6, the deferred P4a panics), `callbacks`, `functions` (3), `waits`: genuine. A
  read of state returned or kept while a variable that may reach a disposable (a future, a function value,
  a resource) lets go at the end; `aliasing`'s are the test-build panics P4a deferred.
- lifetimes `commute.test.ts` (`const v = clone(b->value)`): genuine-conservative for generic `T?`: `v`
  lingers to its block's end while `a->value = v` disposes the old value.
- Narrowed instead of cloned (spurious): reads with no later write, read-then-reset, a fresh disposable a
  call keeps, items of a held collection, temporaries' handle reads, clones of state, cursors over ranges,
  capture-less lambdas and literals of them, a transient's own cell.

QA: (second round) VERDICT: pass — HEAD 02947feab; `closures/transients.ista` checks clean again;
copies, quick-fix and corpus-isolation tests (452), typecheck, build, test:std (279), test/suites (88),
FormBuilder examples (7) pass; the dependency-cruiser error in quick-fixes/clones.ts predates p4c.
UNCOVERED: none. ROOT CAUSES: none outstanding.
(first round) VERDICT: fail — `test/corpus/closures/transients.ista` reported 5231 (a generic value
pushed into a transient, then passed to the recursive call). Fixed: a transient is one holder of what it
made (`only-holder.ts`); QA's regression test passes; the corpus isolation sweep passes (368).

REVIEW: (third round) APPROVE with debt — "let go together" matches runtime `Lifetimes.letGo`; removes the
ValueId ordering (debt paid) and the two-reads over-rejection; restore the `rs.push(new Res{…})` and
read-then-reset regression tests (restored); remaining debt (two tests of "still held") → p4e.
(second round) APPROVE with debt — openings from the grain only, exit positions, keeps for hand-over,
`ownsParameter` shared, std clones 17 → 9 judged; debt: two "still held" tests (→ p4e), release order
read off ValueIds (paid in the third round). Nit: a block-end release's note points at the release op's
site (the variable's declaration).
(first round) changes required — two producers of openings (`disposalOpening` fabricating
holders from every value), a second path-insensitive hand-over test (`takers`), unjudged std clones;
probes: a read with no write rejected, holders ordered wrong, `rs.push(new Res{…})` a disposal,
read-then-reset demanded twice, the disposal's note said "The write copying it". All fixed as above.
`mut` at exit (question): kept as the proposal says; a caller handing it over leaves the callee the last
holder. Debt row (isHeldThroughout beside ownsParameter): paid.

RISK:
- Conservative demands remain where a read of state becomes a replaced array's last holder, and for
  generic `T` values that linger past a write replacing another (commute test).
- A `mut` parameter reaching a disposable lingers to the callee's exit, as the proposal says.

REOPEN (full verify of the task branch with p4c merged failed 6 files):
- `let-narrowing.test.ts` RangeError: `originOf` (flow-values.ts) followed copies going round through
  places given by `&` (`t = a; a = b; b = t`) forever; it stops where they come back. Fix.
- `test/unions/several-any-members.test.ts` 5230: spurious. p4c mapped every cell to its variable, so a
  narrowed `any` passed by `&` (`v.bump()`) opened as the union; only a transient's cell, the global every
  execution shares, now opens as its variable (copy-openings.ts `transientOf`).
- `runtime/testing/mocks.test.ts`, `proposal-13-transients.test.ts`: genuine. A mock handle, a future let
  go of at the end, whose disposal runs code, while the result is a read of state: `clone(log->value)`,
  the reason in the test.
- `test/regressions/live-disposal-wins.ista` (sweep slice 4): spurious (review). The demand depended on
  statement position: a block's tail released its temporaries after the block's variables, any other
  statement before them. The flow builder (flow/build/index.ts `block`) now releases the tail's
  temporaries, but the block's value, in the block, as any statement's; lowering reads the same order.
  The regression is unchanged; releases.test.ts and disposals.test.ts state the order.
- Typecheck (QA): `originOf`'s operation typed in its loop.
- Debt (review, → p4e): `originOf` flow-insensitive for entry-valued variables.
- Merges in: p4b (12f5ddb7f), p4d (ed0cd16e8), each rechecked on its touched files.

REOPEN QA: VERDICT: pass — full suite on 1d43140ab: 657 of 658 files pass (25,208 tests); the one failure,
`src/live/browser-bundle.test.ts`, fails the same way on feat/visible-copies (filed in debts.md). On
ed0cd16e8 (p4d merged): typecheck clean, 12 touched files (485 tests) pass.
REOPEN REVIEW: APPROVE with debt — block-tail fix at the root (flow builder); position probes clean;
debt: `originOf` for entry-valued variables (→ p4e). On ed0cd16e8: p4c code intact, 134/134.
