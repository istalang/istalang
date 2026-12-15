---
status: done
---
PHASE p3c — done
SHIPPED:      Chapters 07 and 16 covered in `test/conformance/`, one file per rule. All 19 owned TS
              files' language-level cases moved (15 files deleted; `separation`, `commute`,
              `values`, `open-locals` keep only message, related-span and property tests).
              §7.4 gained its folder (`invalid-derived-sendability.ista`). New: scopes and one
              namespace, widening, fresh loop variables, references outliving their block,
              visible copies (5230–5233), lent roots (5314), dispose getter (5712), instance cycles
              (5724), discards of optional futures, payloads and `..._`, `dispose` calls (5110),
              `onExit` callbacks, generic `try`, holds and releases at run time, cleanups (Go
              `defer` port). Std-only lifetime annotations moved to `05-annotations`.
DEVIATED:     Moved programs respelled where the TS asserted nothing about their syntax: the
              lifetimes tests' `fn: e` lambdas (unparsed, so those TS cases checked broken
              programs), a `{ x = … }` lambda block, warnings the TS ignored (`next!` on a narrowed
              optional, a live call from ista). The `SelfLinker` instantiation case is written
              without `esc` words, so it states nothing on Qp3c-1.
PLAN IMPACT:  Uncovered-codes lines my files cover were deleted wherever filed (lead's rule):
              2001, 4001, 4013, 4021, 5027, 5029, 5030, 5311–5316, 5606 from other groups.
              5223–5226 and 5711 stay misfiled under p3c's groups for the lead. 5752 stays listed:
              reported in std modules only, which no conformance file is.
DEFERRED:     §7.1's `S["price"]` shape entry decided by use: its tests are in
              `bound-reads.test.ts`, which p3d moves.
DEBT FILED:   - [ ] Conformance batches are one program, so a program-wide rule leaks between their
              cases (§16 transients × async futures); batch.ts, P5.
QA:           r27 laruva, first round "VERDICT: fail. design §3 golden mode — a whole-program panic file's frame is a recorded golden, and the golden check fails for `dropped-resolver.ista`. No golden was recorded for the new file. Minor, not blocking: `invalid-dispose.ista` uncommitted re-wrap; 5223–5226 still listed under ch07 as 'not covered yet (p3c)', probably p3b's group; the `corpus-isolation` hook took 67s against its 20s limit (whole-tree cost). UNCOVERED: only part of the thin/missing rows of coverage-ch02-08.md and coverage-ch14-19.md were sampled; `references-outlive-blocks.test.ista`'s first test asserts only that the run completes." Recheck (6d4c35ab9): "VERDICT: pass. The dropped-resolver golden frame is now recorded (`6d4c35ab9`, in `test/golden/conformance.json`), and `npx vitest run test/sweep -t "dropped-resolver"` passes. The `invalid-dispose.ista` comment re-wrap that was uncommitted is committed in the same commit. The ratchet-list note (5223–5226 still tagged p3c) and the slow `corpus-isolation` hook are unchanged. Neither blocks."
REVIEW:       r26 mevuno, first round "VERDICT: changes required" (one file per rule, not per old TS file; 5183 marker on an unsettled question; `transients.ista` duplicate; misfiled codes; missing report with row accounting; `invalid-scopes` mixing widening). Recheck (24aec908e): "APPROVE. Every must-fix is resolved. Nit: the banner of invalid-dispose.ista has one over-long line." Recheck (6d4c35ab9): "APPROVE. The banner nit is fixed, and the golden frame for dropped-resolver.ista matches the file. No new findings."
RISK:         Program-wide rules in batches (debt above); Qp3c-2 and Qp3c-3 decide whether a
              call can be tested releasing its own future.

## Bugs

- B550: a resolver let go of unresolved panics without naming who dropped it (§16);
  `dropped-resolver.ista`.

## Spec questions

Qp3c-1 (§6.1, a requirement's `esc` parameter as a keep), Qp3c-2 (§16, a frame's hold through
`WeakRef.deref()`), Qp3c-3 (§16/§18, `/std/testing`'s transient) in `spec-questions.md`.

## Coverage rows (research/coverage-ch02-08.md §7, coverage-ch14-19.md §16), thin or missing

| Row | Now |
|---|---|
| 7.1 #2 `let` widening | `widening.ista` |
| 7.1 #3 shape entry decided by use | deferred to p3d (above) |
| 7.1 #8 mark settled by uses | `invalid-type-arguments-decided-by-use.ista` |
| 7.1 #9 scopes, duplicates | `invalid-scopes.ista` |
| 7.1 #10 one namespace | `invalid-scopes.ista` |
| 7.1 #13 transient placement | `invalid-transients.ista` |
| 7.2 #8 5234/5235 | untestable here: hints, which markers never name (design §1); copies tests keep them |
| 7.3 #7 lent element, run time | `lent-calls.test.ts` stays (copy guarantee, not a run value) |
| 7.3 #8 5314 | `invalid-lends.ista` |
| 7.3 #13 storage outlives its block | `references-outlive-blocks.test.ista` |
| 7.4 #2 recursive sendable | `invalid-derived-sendability.ista` |
| 16.2 async/getter `dispose` | `invalid-dispose.ista` |
| 16.4 `self` escaping `dispose` | `invalid-dispose.ista` |
| 16.5 code calling or naming `dispose` | `invalid-dispose.ista` |
| 16.8 JSON an instance wrote held for good | untestable here: shows only as which writes copy, an implementation guarantee |
| 16.12 move at last use | untestable here: observable only through copy counts (lowering tests stay) |
| 16.14 pending take holds its slot | `holds-and-releases.test.ista` |
| 16.15 call releasing its own future | not covered: every construction found is a cycle the checker refuses (Qp3c-2) |
| 16.16 transient cells, futures | `invalid-transients.ista`, `transient-variables.test.ista` |
| 16.18 cold awaitable mapping a self-started future | thin, left: `12-errors-and-panics/…/dropped-after-decision.ista` is the closest |
| 16.22 optional future, variant payload | `invalid-held.ista` |
| 16.23 shape-named field | `invalid-held.ista` |
| 16.24 `..._`, parameter and loop patterns | `invalid-held.ista` |
| 16.25 opaque discards release | `holds-and-releases.test.ista` |
| 16.30 crash-discarded disposal cancels nothing | run modes: every run file under crash-at-every-await (design §3); a host-visible `onCancel` is host-test territory |
| 16.34/16.35 5722–5725 | `invalid-cycles-*.ista` |
| 16.39 timer cancellation | thin, left: a timer's cancellation shows only through `select` losers |
| 16.43 `disposed()` after each kind | Deferred in `holds-and-releases.test.ista`; timer, job and live future left thin |
| 16.45 dropped resolver names who | `dropped-resolver.ista`, known bug B550 |
| 16.46 WeakRef `==` after disposal | `holds-and-releases.test.ista` |
| 16.54 generic `try` fits no row | `invalid-cleanups.ista` |
| 16.58 `onExit` gives Unit, can't await | `invalid-cleanups.ista` |
| 16.59 panic skips cleanup | untestable here: the run ends at the panic, so nothing in the language observes the skip |

Combinations (coverage-ch14-19.md, ch16): generic container of disposables, map overwrite,
`drop` × loop × `await` in `holds-and-releases.test.ista`; transients × async calls in
`transient-variables.test.ista`; disposal × snapshot through the crash-at-every-await run mode.
Not written: a panic inside `dispose` (the spec says nothing of it).
