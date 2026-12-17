---
status: done
---
PHASE p1b — done
SHIPPED:      C4 one home for a constant walk's closing (`#closing`). C1 a field default naming a requirement
              on a type parameter (`P.load`) closes to the instance's witness in a constant: `--const app`
              writes `load: Home.load(Int)` and lists it as a start; §5.1 reworded (decided). C2 a variant's
              call chooses only its constructor for the call rule (`callsChosenBy`), its defaults judged at
              the declaration: no false 5606 for `E.A()` with `= P.load`/`= loaded<P>`; `= P.make()` with a
              live witness still 5606 at the declaration, struct and variant alike. C3 a plain witness of an
              async requirement in a default is computed converted (`{converted, from, to, named}`), its key
              a start (`async: false`); `functionValueType` (resolution/choosing/function-values.ts) is the
              one home of a named function's value type. B99 a parameter its default types is typed alone
              (`Parameters.#defaulted`, one entry per parameter; `#together` gone; `CheckerContext.
              defaultedTypeOf`; entries' `reportMember(key, context)`). B650 `x[k] = v` is typed by the
              `op_setIndex` its container and key choose (`writtenWhole`, `checkWrittenElement`, silent probe
              `writtenElementType`): no `op_index` needed or judged. A place whose mistake was reported still
              counts as a change (`noteMeantChange`): no cascading 5009 after a failed element or field write
              (also on main for `p.b = 2`). `writesType` deleted (orphaned). Tracker rows B99, B650 deleted.
DEVIATED:     C3 (approved, option a): no `closedInside` result variant; the walk computes the dispatch on a
              known type as lowering runs it (`dispatchedWitnesses`); design.md C3 updated by the lead.
PLAN IMPACT:  wave 2 owns B100 + B101 (lead's decision); the per-field read seam is described in
              research/b100-b101-field-reads.md. `debts.md` is created on this branch (add/add with others).
DEFERRED:     B100, B101 → wave 2 (lead, 2026-12-17), analysis in research/b100-b101-field-reads.md.
DEBT FILED:   - [ ] the call rule judges every witness a generic call carries as called (`loaderOf<Home>()`
                naming `P.load` gets 5606); constructors exempt since p1b; needs calls-vs-names data.
              - [ ] `x[k] = v` on a container its uses still decide types the element by `op_index`; a user
                container with open type arguments and a marked `op_index` is still judged there.
QA:           r18 zalusa, round 1: "VERDICT: fail — plan § P1b scope and acceptance 4 — B100 and B101 repros
              must 'give their stated outcome'. Both still report 5112, and the plan doesn't name them as
              deferred … debts.md doesn't record them". Checked and passing: acceptance 1–3 (B2 repro checks,
              runs `{"n":3}`, builds; `--const app` holds `load: Home.load`; nested default and annotation
              check; no 5606 for `E.A()`; `= P.make()` 5606 at the declaration; sync `live fn` witness checks,
              runs, listed), B99 and B650. E2E added: requirement-defaults-sync-witness.ista. Uncovered: "A
              requirement on an `any` type stays 5026: I couldn't reach a 5026 for it"; "two conversions of
              one function compare unequal (`app.load == built().load` false), also with no constant: §6.4
              doesn't say". Rounds 2–3: approve.
REVIEW:       r17 lavuha, round 1: changes — "1. C3 differs from design.md § C3 … punned members dispatch";
              "2. B650's rule lives in two places … checkIndex walks tree ancestors"; "3. writtenElementType
              probes … reports on failure"; "4. ComputationScope.checker went … to the whole CheckerContext";
              correctness "a failed element write now also warns 5009 … fix the cause"; "B100/B101 deferral
              recorded nowhere"; "held-open fallback: can a user type reach it?"; nits. Round 2 (b79b4a48e):
              "Fixed, all accepted … C3 is accepted on its reasoning … Still open, finding 2"; then "verdict
              changed to APPROVE after your reasons … Finding 2: I accept it … Nit: one sentence in the
              indexing.ts banner naming that rejected route". Round 3 (10bf2f86d): "APPROVE. The rejected route
              is now named in the banner." Round 4 (d4bb78293): "APPROVE. The banner is reflowed."
RISK:         B650 changes how every `x[k] = v` target is typed (now `op_setIndex`'s value parameter); the
              quick suite passed except environment-only failures (`covertable` missing from main's
              node_modules: combinations/*, recorded.test.ts; FormBuilder generate.test.ts fails on the base
              too). `noteMeantChange` removes 5009 after any reported place mistake.

REOPEN 1 (revisions.slow "checks only the body edited in std time/time.test.ista", x2, red since ee05e0330):
              root cause: B650's `checkIndex` decided `writtenWhole` from `inputs.treeOf(module)`, an input
              no edit keeps equal, so every body holding an index (`arithmetic()`) failed takeover. It now
              reads `inputs.holdersOf(module, node)`; `writtenWhole(holders, place)`. Fixed in 8fd511187;
              revisions.slow.test.ts 26/26, conformance 07/10 + checker expressions 248 pass, tsc/biome clean.
