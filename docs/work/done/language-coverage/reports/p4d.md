---
status: done
---
PHASE p4d — done

SHIPPED: every slow-tier failure listed for P4d now passes in its own slice, each run alone under
the heavy-test lock on the branch with P4c merged:
- lookup 931, resolved-call 283, revisions 1–4 265, parser reuse 540, corpus-isolation 1384,
  fmt-corpus 5, sweep ch13 suite rows 2, `visibility.test.ts` 36.
- Quick suite: 11344 passed.

Toolchain bugs fixed:
- parser, a label ending the text: it now dangles like one ending its line (2130 2010 instead of
  2130 2001), so incremental parses match fresh ones.
- parser, a body's span: it runs to the last token its parse read, so reuse can't keep a body when
  recovery took a stray `,` after its last statement.
- checker, spelled type keys (expert): they grew exponentially through nested aliases (RangeError,
  and the editor sweeps' 4 GB OOM). Each distinct part is now spelled once through `SpelledParts` /
  `spelledWhole`, with the same equality, no digest and no global table.
- checker, `Box<_> | Int` (expert): a bare union whose members hold only `_` matched nothing; it now
  reads as an `or` (proposal 22, Rule 2).
- checker, fitting a value into a difference over an error type (expert): it tupled the value
  without end, until the stack overflowed. A one-element tuple now converts only at a fit's top.
- checker, a bound whose variables nothing can bind after an error took their place (expert): it
  crashed with `Unreachable: A bound names no variable`. They now stand for the error, in one place
  (`ownConditionsJudged`).
- checker, the canonical form of a condition: it kept `and`/`or` only for conditions that are an
  `infer` variable's. It now keeps them too where an alternative holds an `infer`, so `ista fmt`
  doesn't change what a type `match` case means.
- formatter, a blank line inside braces: it no longer pins a struct value's form, since braces
  print none (a seed-dependent `whitespace.test.ts` failure in quick).
- checker, a getter requirement written twice: it is 5810 in every spelling (two fields were 4005).

Test-harness fixes:
- sweeps: the lookup and resolved-call sweeps read names through `entityInBody` and refuse a
  program only on errors.
- corpus/runner: a suite reports exactly what it marks, as a checked module does, from the batch it
  runs in; a test module stays a suite unless a marker names an error.
- loader: in-memory imports find `./x.test` with `.ista` implied, so the ch13 suite compiles under
  `ista test`.
- fmt-corpus: it compares problems by path, severity and code, sorted (`problemsFormattingKeeps`),
  and runs under the long limit.
- timing: futures-live's racing waits stand 10 ms apart.

DEVIATED:
- A suite reports exactly what it marks. design §2's row now reads so, and docs/reuse/testing.md
  says the same. Approved by the lead (#101181).
- Editor work split off to P4e: the 59 editor corpus sweep failures, the `rename.sweep` stale
  `/computed/` filter, the `references.test.ts` misses and the `literal-field.test.ts` draw. Approved
  by the lead (#101673, #101712, #102215).

PLAN IMPACT:
- Suites may now carry warning markers. The ~300 whole-program files that exist only to carry a
  warning could become suites again (the "Format gap" debt, P5).
- A body's span now runs to its parse's last token, past a separator recovery took. Editor features
  reading block spans (folding, selection) see that. Their slow tests pass, and P4e owns the editor
  sweeps.

DEFERRED: none.

DEBT FILED:
- `references.test.ts` misses 36 uses (P4e; log at research/references-test-failure.log).
- reviewer: in-memory module ids keep `.ista` for test modules, so normalize at construction (P5).
- reviewer: the "Format gap" line is half paid (P5).
- QA: a checker throw during a chapter's batch fails the whole slice, not one file (P5,
  harness/batch.ts).
- reviewer: `case Box<infer V> and Box<Int>` refuses `Box<Int>` (pre-existing; lead to triage).
- Paid: visibility, fmt-corpus long limit, futures-live, and P4c's lines for the lookup,
  resolved-call, revisions, reuse, corpus-isolation, fmt-corpus and ch13 failures.

SPEC QUESTIONS: Qp4d-1: can a top-level union case holding `infer` beside fixed members ever match?
Recommended: (a) keep, and warn that it never runs.

QA: r51 movafo, first round, verbatim:
"VERDICT: fail
VIOLATIONS
1. plan §P4d 'each listed failure passes in its own slice' — `revisions-3.sweep.test.ts` still
   fails. Its `08-generics-and-traits/05-type-conditions/exactly-unions.ista` case throws
   `Unreachable: A bound names no variable.` (`parameter-bounds.ts:83`). The cause is a checker
   crash on a bound whose head names nothing and whose arguments hold an `or`. […] minimal source:
   `fn g<S: Nope<Int or None>>(s: S) -> Int: 0` / `fn f(t: Int) -> Int: g(t)` […] expected: 4000 on
   `Nope`, then the call checks with no further diagnostic and no crash. The crash also happens at
   the base commit, so P4d left it unfixed.
2. plan §P4d 'each toolchain bug fixed has a conformance file that failed before its fix' — a
   thrown checker error fails the whole chapter slice (`0 test`), not just the one file. […] I
   filed this in `debts.md`; it is not P4d's scope.
Other sweep results […]: `lookup`, `resolved-call`, `revisions-1/2/4`, `corpus-isolation` and
`reuse` pass. `fmt-corpus` timed out at 22 s (limit 20 s) beside eight other sweep files. […]
`visibility.test.ts` and the ch13 suite pass.
E2E TESTS ADDED: `test/conformance/08-generics-and-traits/05-type-conditions/invalid-bound-naming-nothing-beside-or.ista` […]
ROOT CAUSES: The error type is only partly treated as 'meets anything, binds what it skips' […]
Batch registration has no isolation against thrown checker errors."
Resolved: ce11d1673 (violation 1, closing the class in `ownConditionsJudged`); 6beaa2365 (the
fmt-corpus limit); violation 2 is filed for P5.
Recheck, verbatim: "VERDICT: pass. I recorded `herd verdict p4d approve`.
- Crash fixed: commit ce11d1673 fixes the `Unreachable: A bound names no variable.` crash. My
  `invalid-bound-naming-nothing-beside-or.ista` now passes and the ch08 slice runs again.
- Sweeps: after the merge with p4c, `revisions-3`, `reuse`, `fmt-corpus`, `corpus-isolation`,
  `lookup` and `resolved-call` pass. So do `revisions-1/2/4`, run before the merge, and the ch04,
  ch08 and ch13 conformance slices plus `visibility.test.ts`, run in the quick project.
- Debts: the `fmt-corpus` timeout is fixed (6beaa2365) and the batch-crash debt is now owned by P5.
- Left open: the ambiguity about trait `size: Int` written twice (4005 vs 5810) is not resolved.
  It stays a spec question, not a violation.
- Not checked: I never confirmed that `bare-unions-with-wildcards.ista` and
  `getter-requirements.ista` failed before their fixes."
Both were red first: getter-requirements' marker changed to 5810 before the fix and failed (the
fork's run), and bare-unions-with-wildcards gave six extra 5001s before 7f678be27 (the expert's).

REVIEW: r50 levopa.
First round, verbatim (abridged): "VERDICT: changes required. Must fix:
1. `readTo` in reuse.ts rescans the text backwards over `\s` and comments […] A node must span what
   its parse consumed; give the recovery node the skipped token's extent […]
2. `SpelledParts` leaves the root implicit […] give the unit one entry for a single root that always
   includes the root's ref (e.g. `spelledWhole(spell, root)`) […]
3. visibility.test.ts drops every module with any parse diagnostic […] Narrow the predicate to that
   shape."
All fixed: 19515871e (the block span, `readTo` deleted), 71de66c64 (`spelledWhole`), 3eafbb5f4.
Recheck 2: "approve. ce11d1673 is better than bindToError: one place (ownConditionsJudged) instead of
three error sites […] Nits: `decided` is a positional boolean […] Pre-existing […] `case Box<infer V>
and Box<Int>` […] gives […] a 5001."
Recheck 3: "approve. The merge resolution is right […] futures-live widening to 10 ms is fine.
Ledger nit, no block: […] relabel 38–40 as P4e and drop the duplicate." Done.

RISK:
- The revisions (2 runs per file) and reuse (5) properties draw fresh seeds each run. Over the
  grown tree they kept surfacing new crashes, so a later verify may find more.
- The `decided` positional boolean in meets/index.ts was left as a nit, since changing it would
  reopen both approvals.
