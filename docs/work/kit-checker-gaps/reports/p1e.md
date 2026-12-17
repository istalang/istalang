---
status: done
---
PHASE p1e — done
SHIPPED:      D1/B651: a take is served only while a waiter may still take its value (`_taken`), so a
              losing `select` case's receive/take consumes nothing, whatever serves the slot meanwhile
              (a later case's put, a non-blocking select); an empty slot serves past waiting
              reads/takes to its first put, a full one past puts to its first takeable take.
              D2/B900: what a case gives an async call (declared async, through a trait, or a
              function value that may be async) is the call's, released with its statement, not the
              block. B550: a dropped resolver's panic names its `onAwait` (`…onAwait(Forgets)`).
              B800: a finished instance's encoded outcome is kept as plain JSON (snapshot format
              v11), so a 256-level outcome persists. §15.1/§15.4 reworded; tracker rows B651, B900,
              B550, B800 and spec questions Qp3e-1, Qp4a-1 deleted.
DEVIATED:     Futures gain an `awaited` hook in the run's `Waiting` (prelude `_wait`, snapshot
              format), which remote-calls.ts runs as it follows a replacement's future, so mocked
              receives (spec §20.1's suite) are served; `_followed` native (the run itself waits on a
              future). `isAsyncCall` widened to every call kind (value calls record `async` at
              construction): holder-ends, blame and lifetimes read it; no test outcome changed.
              `select`/`await` flow moved to expressions/waits.ts (control.ts was at 407 lines);
              tsm.json allows closed-calls.ts 11 exports (`calledDeclaration` added).
PLAN IMPACT:  Every await site passes a name string to `_caseResolver` (goldens updated); snapshot
              format is v11. Later phases reading `isAsyncCall` get the wider answer.
DEFERRED:     none
DEBT FILED:   - (p1e) a mocked receive losing a `select` still consumes: a remote follower counts as a
                taker from follow time, not from the caller awaiting it (needs the cross-instance
                follower protocol to carry the caller's interest).
              - (p1e review) `handedTo` is a diagnostic string in runtime state; keep, or name the
                site through a lowering-written table.
              - (p1e, old) flow-builder.ts over the 400-line cap (429 on main → 434).
QA:           vonora (r16): "recorded approve on p1e" (d576dbe21, again at 19ec5217e and 87b3e7423).
REVIEW:       mumove (r15), recheck 2 at 87b3e7423: "VERDICT: approve with debt … Resolved: One
              `isAsyncCall` for every call kind. A value call now records `async` when it is built
              (normalized at construction), so no second predicate is left. holder-ends and blame
              take the wider answer. I ran the checker rule tests and conformance chapters 06, 15 and
              16: all 1046 pass. The control.ts banner is restored. `_followed`'s doc now says what it
              reads. Debt (filed in debts.md, for the lead): flow-builder.ts is over the 400-line cap
              and p1e grew it to 434 … Also still open: the remote-follower take and the `handedTo`
              question. Nit: commit 87b3e7423 is labeled `refactor`, but it changes what holder-ends
              and blame conclude for value calls, which is a behavior change." (First round asked
              for changes: take serving by timing, B900 only for direct calls, spec "awaited"
              undefined, plus three small; all resolved at 19ec5217e/87b3e7423.)
RISK:         The `Slot` serving change touches every slot user (inbox, rpc, fanout, runtime jobs);
              quick suite green (10862), slow tier not run here. Lint has two pre-existing errors:
              FormBuilder's unbuilt `build/*.live.js` imports, and task.yaml not biome-formatted.
