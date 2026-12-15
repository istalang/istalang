---
status: done
---
PHASE p3e — done

SHIPPED:
- Moved every language-level case of the 12 owned TS files into the tree, grouped by rule:
  09-marks (all three sections), 15-concurrency/02 (awaitables), and new files in
  07/04 (`invalid-send-sets.ista`), 08/01 (`invalid-never-lower-bound.ista`), 12/00 (catch handler
  kinds, run and reject). Deleted: data-kinds, struct-constraint-kinds, marks, witness-kinds,
  await, fn-orders, kinds, declared-kinds, data-kind-bounds, proposal-23-behaviour. Stay (not
  language-level): data-rule.test.ts (the property), proposal-8-behaviour.test.ts (Definition
  modes, store commits, delegated host externs). Message-wording asserts were dropped (reuse
  rule: tests never assert wording); their code asserts are markers.
- New ch09 coverage: mark heads (5692, 5693, a mark parameter read as a value), implicit calls
  (operators, `in`, templates, loops and cursors, `op_index`, `op_call`, `T.from`), one
  mark-generic program used at all three marks across a commit, settling by later uses and by an
  expected type, `Array<Socket>` in live code, requirement marks at run.
- New ch15 coverage: `select` evaluation with an `await` in a case, winner/loser holdings, one
  future in two cases, a callback-composed awaitable losing to a later case, `break` from a case,
  `select` in generic code, with `?`/`try`, a losing case's `try` disposed (handler after
  cleanups), panics in a case expression and in a `Resolver.of` callback; inbox watchers, holder
  death signal, `send` never waiting; slots not sendable. Go ports: `nonblock.go`, `sieve1.go`,
  `doubleselect.go`.
- Ratchets: ch09 sections and codes 5606–5617, 5611, 5692, 5693 off the lists; 5011, 5023, 5144,
  5380 and section 07/04 deleted where p3e's files cover them (lead's rule, msg #93827).

DEVIATED: none

PLAN IMPACT:
- 5641, 5645, 5646, 5648, 5649 (§6.5), 5690, 5691 (§6.4) and 5810 (§8.2) stay listed under the
  09/15 groups, reasons naming p3b/p3d, whose file moves cover them; whichever merges second
  deletes them.
- Qp3e-1 decides whether a `take`/`receive` found ready that loses a `select` consumes; B651's
  `failing` test expects no message lost under either reading.

DEFERRED: none

UNTESTABLE ROWS (coverage-ch14-19.md), each with its reason:
- 15.1.6 (runtime wakes a persisted, suspended instance's waiters) and 15.3.11 / 15.3.17
  (`Revertible.holding` over a host's send; host-provided queues): host-level, reachable only
  through the host API from TS (runtime/host tests), not from `.ista` text.
- 15.1.7, 15.2.13 (slot and resolver state across a discarded segment): no separate test; the
  slow sweep's crash-and-resume mode runs every ch15 run file with every segment re-run.
- 15.2.15 ("resolving a future costs what waits on it"): a cost claim, no observable value.
- 15.3.14's race (a receiver racing `receive()` against `disposed()` of the same inbox): a
  receiver holding the inbox to receive keeps it alive, so the race needs a weak-only receive the
  language doesn't have; the order half is QA's disposal-order.test.ista.
- Release order of losers when a case expression panics: a panic ends the instance, and nothing
  after it can observe the order; the panic itself is case-expression-panic.ista.

DEBT FILED: (by the reviewer, debts.md)
- `note`/`newLog` event-log helper copied into 25+ conformance programs.
- proposal-8-behaviour.test.ts repeats the live-main/ista-_main string four times.

BUGS FILED: B650 (data rule judges `op_index` at `x[k] = v`), B651 (a losing ready receive
discards its message). SPEC QUESTIONS: Qp3e-1.

QA: (verbatim below)

REVIEW: (verbatim below)

RISK: many-receivers.test.ista expects an exact 10/10/10 split, which "longest waiter first"
gives for three receivers all waiting; once B651 is fixed, check it fails or passes for that
reason, not another.
