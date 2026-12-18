---
status: done
---
PHASE p2l — done
SHIPPED:
- I1 (5607 from a bound alone): already fixed on the base by p2b 7c4d6e34a. A witness of a requirement
  with a fixed kind is judged in the callee's body (`judgedWitnesses`, `met-requirements.ts`), not
  where the function is named. Found by building the tree at the p1d, p2k and p2b merges: i1 and its
  `runtime.delegate` variant give 5607 up to the p2k merge, and the bisect of p2b's commits points to
  its first commit. Pinned by `09-marks/03-requirement-marks/bound-witness-as-a-value.ista`: `open<Home>`
  named as an `ista fn` value checks clean, a body reaching `P.fetch` only through
  `runtime.delegate` checks clean, and a direct `await P.load(..)` keeps 5607 (with 5608 and 5610).
  The main checkout's `dist` (2026-12-17) still shows the old 5607.
- I2 (job serving crash), 2de7a5d67: a call reaching an instance that had already finished was
  answered with the instance's own end (`Run.#invoked`). `instanceEnding` read that as
  `Ok(outcome)`, where the outcome was undefined, so `_serveInstance` read a null `_Work?`. Now one
  rule says how a call is told its instance ended (`Instance.endTold`, `toldOf`: finished means
  unanswered), read both by the calls waiting as the instance ends and by those arriving after it.
  `InvocationEnd` no longer holds `finished`, so a call can't be answered with an instance's
  outcome. The test is in `activation.test.ts` ("answers a call that ends a spawned instance whose
  code may run a job"); it failed with the `TypeError` first. i2's host script answers, with and
  without the job.
- I3 (a lambda in an exported constant), 45524581b, 1b3a7dccd, e8785acb3: a lambda anywhere in a
  top-level constant's value is a start of its own, keyed by the constant's key with its place
  spelled as source reads it. Examples: `/pkg/main.page.open(Int)`, `routes[0]`, `byName["home"]`;
  its whole value is keyed by the name alone, as before. The start target is `HeldLambda` (a
  constant, a `HoldingPath`, the function form and the type at that place), replacing the
  constant-as-target. Both walks step through one module, `constant-places.ts` (`placesOf`): the
  build's starts (`heldStartsOf`) and the interface export. At each function they ask one rule,
  `startTargetAt`. A lambda needs a place a key can name; a map's String or Int key is one, as the
  export writes them. A named function starts wherever it stands, struct-keyed maps included.
  `runtime.keyOf` finds the start through its function entry. A key a build lists names its start
  as written under `--start`, before any parsing. §17.3, `runtime.keyOf`'s doc and the reuse index
  are updated. Tests: `key-of-starts.test.ista` (field, item and map places; a Bool-keyed lambda gets
  no key; a named function in a struct-keyed map keeps its key), `program-interface.test.ts` (an
  exported constant's lambda keyed and listed; the refusal case is now a lambda taking a function),
  and `added-starts.test.ts` (`--start` by the key `byName["f<("](Int)`).
- 039a397db: the host's start files moved into `synthesized/boundary/starts/` (no behaviour change).
DEVIATED: none. One decision taken and told to the lead (hcom, unanswered): the key spelling of a
  lambda's place, above.
PLAN IMPACT: `StartTarget` is `InstanceEntry | HeldLambda`. `tsm.json` lets `entries.ts` export 12
  names (reason written there). `functionsIn` and `startTargetOf` are gone.
DEFERRED: none
DEBT FILED (debts.md, found on the merged base, not p2l's):
- knip: `optionalOperand` (`access/optionals.ts`) has been an unused export since p2j.
- cohesion: `checker/rules/lifetimes` is crowded (11), and two `tsm.json` entries decide nothing
  (`syntax/tree/node.ts`, `lowering/tables/instances/index.ts`).
QA (ribeva, r54): approve. Recheck (668235344..HEAD): "VERDICT: pass … `1b3a7dccd`: `--start` now
  takes a key the build lists exactly as written … I built `byKey["a\"b"]` and `--start
  '/pkg/main.box.byKey["a\"b"](Int)'` builds. `e8785acb3`: the build's starts and the interface
  export now use one walk of a constant's places … Repros: `i1` and its delegate variant check clean,
  and `i2`'s `node run.mjs job` still answers and finishes. `i5` builds with `--const page`, and the
  earlier nested-place cases (variant field, array, tuple, `Int` and escaped `String` keys) give the
  same keys as before. `i5c` has `Float` and `Bool` map keys: the plain build now succeeds and lists
  only `main()`, where my first run had refused it. Checks: typecheck is clean … lint … clean. The
  quick tests over `src/cli`, `test/conformance`, `src/compiler/lowering` and `src/runtime/host`
  pass, 4319 tests. No violations and no new gaps."
REVIEW (vufa, r55), first: "VERDICT: changes required. I1 … and I2 … are clean, root-caused fixes.
  … All findings below are on I3. QUALITY — must fix 1. clean-dev:dry …: `heldFunctionsOf` … is a
  second walk over a constant's places … The export `Walk` … already does this … The two walks
  already disagree on what a place is … The export then joins its walk to the start walk through an
  object-identity `Map<FunctionForm, StartTarget>` … Direction: add one one-level
  `placesOf(form, type) -> {form, type, step}[]` … 2. clean-dev:no-double-standards …: the
  held-lambda type is spelled three ways … Export `HeldLambda` from entries.ts, define
  `FunctionForm` in constant-form.ts … 3. clean-dev:dry (small): two places build a held lambda's
  name … CORRECTNESS 1. held-functions.ts, map arm: a map whose key isn't a primitive yields `[]` for
  every value, named functions included … 2. (PLAUSIBLE, question) starts.ts `calledTarget`: … lays
  out `target.type`, the written place type … Is `tables.declared.concrete(target.type)` needed
  here? 3. start-name-text.ts banner and `readStartName` rest on 'a function's name holds neither
  `<` nor `(`'. A held lambda's key name can now hold both … Also, start keys spell `Bool`, `Float`
  and `none` map keys … while the export refuses those maps … 4. Stale doc …: entries.ts
  `StartTarget` TSDoc … ROOT CAUSES The I3 fix was framed as 'find the functions a constant holds,
  with paths' instead of 'what is a place in a constant's value'."
  Recheck (e8785acb3): "p2l re-review: APPROVE. Every finding is resolved. (1) constant-places.ts
  `placesOf` is now the one place rule: both walks read it, the export keys entries the same way the
  build does, and the identity map and the private keyText/tupleElement helpers are gone. (2)
  `HeldLambda` is exported from entries.ts and `FunctionForm` lives in constant-form.ts. (3)
  `heldName` is the one home for a held lambda name. Correctness: a named function in a struct-keyed
  map starts again (conformance case added); the place type is now laid out through `concrete`; a
  key a build lists is matched as written before parsing (`f<(` test added); `Bool`/`Float` map keys
  now give no place, consistent with the export; the StartTarget doc is fixed."
RISK:
- The key spelling of a lambda's place is a new public contract (§17.3). A host keeping one has it
  for good.
- A constant's lambda is now laid out by its concrete place type. A whole constant behaves as
  before (`concrete` of the declared type).
- Under load, `herd review` launches time out at 15s and leave an unbriefed examiner behind. Filed
  in dotfiles/docs/work/herd-examiner-launch-timeout.md.

REOPEN (release verify: key-of.test.ts, key-of-wiring.test.ts):
- Cause: a lambda's key came from the constant naming it, not the one writing it. In
  `const wired = Wire{also: top}`, `keyOf(top)` gave `/pkg/main.wired.also(Int)`.
- Fix, 81f53d3af: a lambda keeps the key of the place its constant writes it at (`code.owner`).
  The build lists it while walking that constant alone; `startTargetAt` resolves a lambda another
  constant writes to the start that constant holds. Both tests went from red to green, and the
  affected quick suites pass (41 files, 501 tests).
- Debt paid at the lead's request, f150213d1 (structure): `ConstantDeclaration` dropped its phantom
  `hold: undefined`. `isConstantDeclaration` stays, since its `isMutable: false` and
  `isTransient: false` still narrow it.
- Review recheck (vufa): "APPROVE. The fix is at the root: a lambda is identified by the constant
  that writes it (code.owner) plus its place there … Not blocking: (1) QUESTION, writer outside the
  walked modules … If a user constant holds a lambda that a std constant writes, the export keys it
  under the std constant while a whole build lists no start … (2) nit, efficiency: every foreign
  lambda the export meets re-walks its writer's whole value with no cache."
  (1) taken: a lambda a std constant writes has no start, as a build lists no std start. (2) not
  taken: only the export meets a foreign lambda, once per naming place, and a cache would need a
  key per build's lowering on top of the writer.
- Review recheck (vufa, 97f76bd2b): "APPROVE … Your reason for not caching (2) holds. Nit, not
  blocking: 'std has no starts' now lives in two places, `ownItemsIn` (module.isStd) and
  `startTargetAt` (checker.isStd). One shared predicate both read would keep them from drifting."
  Taken: both now read `holdsStarts`. QA recheck (ribeva, 97f76bd2b, then 5ca83768c): approve. Review
  recheck (vufa, 5ca83768c): "APPROVE. `holdsStarts` is now the single rule … Nothing else to raise."
