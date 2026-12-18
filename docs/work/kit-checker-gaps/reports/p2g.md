---
status: done
---
PHASE p2g — done
SHIPPED:      design/p2g-crash-mode.md R1–R3 and the p2g debts, each lost state and its carrier:
              - R1 B301: an end watch a discarded segment asked was handed on by id to later runs
                of the instance, where the segment run again had given the id to a `Cell`.
                Carrier: arrivals. A replaced run hands on only turns on objects its successor
                read back; a run read back in the same world takes over its predecessor's asks,
                one read back fresh asks again (`EndWatches.askAgain`).
              - R2 B805: a call from another instance ran in the holder's run, outside its inputs,
                so the holder's segment run again lost it; a within-instance follow was a bare
                listener no snapshot kept. Carrier: inputs and invocations. A held call is an input
                of the holder's segment (`World.callIn`); a future answer is an invocation of the
                holder, which a read-back keeps by id and tells where it runs now
                (`Invocation.readBack`); the caller's follower is taken over by a read-back caller
                (`HeldCalls.succeededBy`). Code in `run/instances/held-calls/`: within one instance
                (within.ts) and across two (across.ts), apart.
              - p1e debt: across instances a take is served only while the caller's code waits on
                the follower (prelude `_taken`, given to the run by a new `_cameToWait`), read by the
                caller's run as it has run what it had ready and sent, as it changes or the caller
                lets go, as holder inputs leaving at the caller's commit (`World.whenCommitted`).
                Case `mocked-takes.test.ista` (red on the base: the test never ends).
              - R3 B803: a read-back run's fresh `Instance` had no end. Carrier: the resident's
                committed status (`#committedRun` ends the instance as it says; recovery sets the
                status active first).
              - `testing.handle` drew from a world-level counter, so a holder's segment run again
                made another handle than its caller got; it is now named by its instance and that
                instance's next draw (§19.2, the sequence effect keys use).
              - debt jsonOut/outcomeJson: one `outcomeJson` with its unfit policy passed in
                (`panicking` for an instance, a refusal for a start; why only an instance checks
                depth is in its doc).
              - `Run.watchEnd` moved into `EndWatches.ended` (run.ts was over 400 lines).
DEVIATED:     a segment run again calls a mock again, as a host's extern (§14, §18; lead's
              decision (a), 2026-12-18). So `context-after-panic.ista` drops its opt-out,
              `functions.test.ista` and `re-runs.test.ista` drop theirs with their one counting case
              moved to `started-mocked.test.ista` and `disposed-at-await.test.ista` (opted out),
              `mocks-across-instances` and `spawn-options` keep theirs, reason §14. B301/B805 repros'
              crashing runs expect each such call twice. design/p2g amended; plan.md § P2g
              acceptance is the lead's to amend.
PLAN IMPACT:  P2h (async traces): a held call's answer is an invocation of the holder now, and a
              within-instance follow is one too (`WithinFollow`).
DEFERRED:     none
DEBT FILED:   none (p1e remote follower and jsonOut/outcomeJson paid, ticked)
HERD:         two herd issues filed in dotfiles/docs/work: review launch timeout orphans (appended),
              qa refused after report done (report held back for qa as workaround).
QA:           guva (r66): "VERDICT: pass … VIOLATIONS none. Checked against P2g's acceptance:
              B301 and B805 repros pass plain and crashing (each mocked call twice, as the design
              says); the three opt-outs R3 names are gone, the counting cases moved to
              started-mocked/disposed-at-await; mocks-across-instances and spawn-options keep theirs
              (§14 reason); mocked-takes consumes nothing; chapters 06, 14, 15, 17, 18 and all six
              sweep slices pass (5856 passed, 343 skipped). Could not settle: plan.md § P2g
              acceptance still says every opt-out is gone (plan/design mismatch). E2E added (commit
              16851d8d2): mocked-takes.test.ista extended (two receivers on one queue, select losing
              on a posted queue, rest left for the next receive, plain and crashing);
              mocked-async-crashing.test.ista new. ROOT CAUSES none."
REVIEW:       dabe (r63): first "changes required" (HeldCall braiding within/across; holder-side
              #waitedHere outside arrivals; tracker rows; report; plan acceptance; within leak),
              then recheck feacadc65 "approve. All six addressed", residual on a read-back holder's
              #waitedHere closed at cd9c626dd ("approve … #waitedAtCommit via Invocation.committed
              closes the residual"), and approve again on QA's tests (16851d8d2). Full text:
              reviews/p2g.md.
RISK:         a held call's waits and releases are applied to the holder synchronously at the
              caller's commit (as spawns are), not in arrival order. Recovery (retry/terminate)
              reads back fresh, so held calls followed by the failed run are not taken over.
