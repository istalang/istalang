---
status: done
---
PHASE P9a — done
SHIPPED:
- A host's call read back through one rule (`host-answers.ts` `readBackCalls`): as this world answered it at
  the last commit (`Resident.callsAtCommit`), else a host's from what its snapshot keeps, else no one; and in
  a snapshot whose status is `panicked`, no one, since the panic answered every caller hearing it. One
  builder per invocation kind (`instances/answering.ts`: `invocationOf`, `unheardInvocation`,
  `rootInvocation`), one `hostInvocation`, the host hearing panics stated once. Every read-back runs through
  `DurableWorld.#committedRun` (load, rerun, retry, terminate).
- A Definition deployed after its built module is stored, once per runtime; a runtime without the module reads
  its snapshots (test).
- `HostEntry {externs?, budget?}` (`host/binding.ts`), which start, activate, retry and terminate options and
  runtime/program.ts `Start` extend; budgets laid over the runtime's field by field and each field checked as a
  non-negative safe integer (`Refusal 'unfitBudget'`) in `Hosting`; reports folded into the world's binding;
  `retry` takes a budget; `LiveStart.budget` is `Pick<Budget, 'fuel'>`.
- Natives' costs: `elementsIn` refuses what has no elements; `NativeCost.spentBy: 'native' | 'context'`,
  `byContext` marking every native spending through `changes` or `values`; `log.write` spends by its message
  (declared) and its fields as it walks them (a shared-node DAG can't hang it).
- `WorldProgram` in `host/program.ts`; `storedSnapshot` one read of a stored snapshot; `restore.ts` 342 lines;
  citations and reuse lines made true.
- Debts paid: snapshot bytes counted without encoding (`utf8Length`, foundation/text); one fuel spender shape
  (`Fuel['spend']`); `includes`/`indexOf` are .ista over `_find`.
DEVIATED (the code disproved two premises of the merge review's direction; design §4 now says both, plan
§P9a line 131 needs the lead's amendment):
- Correctness 1 was not a bug. A context's panic answers every host call running in it (§17.3, §17.1 "a retry
  after the panic changes nothing for a wait already resolved"), so after a retry or terminate there is
  nothing to answer, and `unanswered` on terminate would be a second answer. Tests assert one answer only.
- `Resident.answers` is not gone: renamed `callsAtCommit`, it holds the in-world callers' invocations (live
  runs' and job loops' calls) that a crash-at-every-await rerun must answer; deleting it hung
  `stdlib/runtime/delegate.test.ts`. It is read in one place (`readBackCalls`).
- retry/terminate return `Advanced` without answers, as before: they can't produce any.
PLAN IMPACT: none for P9b/P9c. Host entries take `HostEntry`; a `Budget` field that isn't a non-negative safe
integer is refused.
DEFERRED: none
DEBT FILED: none
QA: VERDICT: pass (re-examined 76479fcd2 and cc8854233). First pass: VERDICT: pass, VIOLATIONS none; E2E
  added `budgets.test.ts` "is refused on a start, a retry and a termination too, leaving the panicked instance
  as it was". UNCOVERED: terminate answering `unanswered` (the panic already answered every host call; read as
  "no second answer", tested).
REVIEW: first pass CHANGES REQUIRED (reviews/p9a.md): log.write's DAG walk could hang (reproduced, fixed:
  spends as it walks); readBackCalls read panicked from mutable status (now the snapshot's); _popLast not
  byContext (fixed); deviations unrecorded (design §4 amended); `stored` Set comment (rewritten). Re-review of
  76479fcd2: "APPROVE. … Keeping the stored Set is fine now that its comment gives the reason. One item still
  open, and it is docs only: … plan §P9a line 131 still says "(unanswered on terminate)" and "Resident.answers
  is gone", and design §4 says nothing about either deviation." Design §4 done; plan is the lead's.
RISK: load on the machine makes 20s-limit host tests time out under parallel phases; they pass alone.
