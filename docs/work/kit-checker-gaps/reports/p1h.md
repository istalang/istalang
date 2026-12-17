---
status: done
---
PHASE p1h — done
SHIPPED:      Every items.md p1h line is stated in the spec with a case; its questions are deleted from
              done/language-coverage/spec-questions.md (Qp3i-14 keeps only its dropped-parameters part, p2i's).
              - §4.4 a recursive lambda calls itself by its own name (Qp3a-1): annotations.test.ista.
              - §5.2 already stated Qp3d-1; conversion.ista adds the return-type form.
              - §9.1 inbox, WeakMap, rpc and fanout are ista code, live calls 5607 (Qp3i-20):
                invalid-live-calls-slot-modules.ista.
              - §10.2 `at` is Array's safe read, no `get` (Qp2-1): array-methods.test.ista,
                invalid-array-methods.ista.
              - §11.3 `case Never` is ruled out, 5422, not paired with 5416 (Qp3f-1): ruled-out-cases.test.ista.
              - §19.1 primitives are Stringable and Parsable, never Disposable (Qp3i-4):
                invalid-primitives-not-disposable.ista. The fragment shows signatures as prelude.ista
                writes them, spawn/clone/panic included (Qp3i-21); prelude-fragment.test.ts parses both
                and fails on a drifted signature (its drift case proves it).
              - §19.2 decimal literals beside `==` (Qp3i-8), zone ids and links (Qp3i-10), crypto hex and
                padding (Qp3i-12), trim's code points and format's `{}` counter (Qp3i-14), futures' edges
                (Qp3i-16), rpc handler panic, taken-then-let-go and no-server waits (Qp3i-17, D3), live
                log and random (Qp3i-18, 22), JSON number range and zero sign (Qp3i-19): one suite each in
                19-standard-library/02-standard-modules/, plus live-random-and-log.ista.
              - §19.3 array equality, call order and stops, sort's order (Qp3i-1, 2, 3), NaN map keys
                (Qp3i-5), open-start membership against the step (Qp3i-6): array-methods,
                map-nan-keys, open-start-membership suites.
              - JSON's refusal now says "A JSON number is beyond a Float's range." (NaN keeps its own).
DEVIATED:     Qp3i-3's "a panicking comparator leaves the array unchanged" is not stated: a panic ends
              the instance, and expectPanic/isolate run on a copy, so no program can observe the array;
              the reviewer agreed the sentence would be vacuous.
PLAN IMPACT:  none
DEFERRED:     Qp4d-2 stays with p1d (items.md).
DEBT FILED:   none
QA:           skipped (plan: p1h is review only; its conformance cases are its check)
REVIEW:       lohu (r29), round 1: "VERDICT: changes required (small; two spec/case fixes) … §19.2
              `time`, the Zone sentence: it still says a Zone 'holds the zone's canonical id', now
              beside 'links stay distinct, never resolved' … contradict … New normative statements
              with no case: §19.2 `rpc` … taken … waits …; §19.3 'an `order` that panics leaves the
              array unchanged' … array-methods.test.ista's banner says 'an array has no `get`'.
              Nothing asserts that … nits: §19.1 panic, spawn and clone … named again in the prose;
              commit type … `fix(json)`; the golden for dropped-resolver moved from line 16 to 14 …
              p1e went to main with a stale golden … Tell the lead." Round 2 (2b12150c3): "approve.
              All findings resolved. Dropping the panicking-order clause is right (unobservable, so
              stating it was vacuous). Nit only: invalid-array-methods.ista line 1 comment now runs
              past 100 chars, rewrap when next touched."
RISK:         test/golden/conformance.json: dropped-resolver.ista's frame was stale since p1e
              (d576dbe21, line 16 → 14), so the corpus sweep fails on the task branch and main until
              this phase merges; re-recorded here. Main's node_modules lacks `covertable`, so the
              sweeps can't load there (this worktree's clone had it added).
