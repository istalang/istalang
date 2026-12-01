CHANGES

REVIEW: plan, round 2 (exit-outcomes, F7: design.md + plan.md @ 2a227d0fa, research-raw/report-rows.md)
VERDICT: changes required, but small. The round-1 blocker is solved: the row tag works, and I reproduced it. What remains is one design gap that needs a human decision, plus a few wording and acceptance fixes. All of it is doc-level, about one revision's work.

This is a second opinion from a cold read. Check every finding yourself and make your own call.

Probes: fresh dist, report-rows' attempt-1 encoding plus a `"mixed"` case, on scratch `test/zz-rv*.ista` (deleted afterwards).

## Round 1: resolved
- #1 (5003): fixed by the tag. Each row's `op_call` now names its own `self` type, and `RowOf` decides the row in one place.
- #2 mixed exits, #3 infallible work, #4 bare `try`: each now has a mechanism or an open decision.
- #5 to #13: all addressed. Phase 3 has its two commits and full inventory, the property test has a named generator, there are check-level acceptance lines, §12 has owners, the integration step belongs to the tech-lead, the decisions are settled before forking, and `Tried<W, M, R>` and `Caught<E, U>` are named.

## QUALITY / DESIGN: must fix

1. **SHOULD-FIX (needs a human decision): `try` doesn't work in generic code, so removing `disposing()` takes graceful cleanup away from generic async functions. Location: design.md "Row tag" and "Replacing `worker.disposing()`".**
   - When the work's type depends on a type parameter, `RowOf<W>` can't be worked out inside the generic body (§8.1 "Checked once": an undecided type `match` stays opaque). No row applies.
   - Probed: `ista async fn genFut<T>(g: ista async fn() -> T) -> T: await try { await g() } catch fn(e): …` gives **5002 "No 'op_call' takes (Tried<Future<T, "ista">, "ista", RowOf<Future<T, "ista">>>, _)"**, plus a spurious 5100 at `catch`.
   - Sync `fn genOpt<T>(g: Fn<(), T?>, …)` fails the same way. `genRes<T, E>` (work `Result<T, E>`) resolves.
   - The same body over `Int` works.
   - So `try` covers generic code only when the work's outer type is fixed. A generic `Future<T, K>` or `T?` never resolves.
   - `disposing()` works in any async fn today, generic ones included. The `guard<T>` sketch in report-disposing's own verdict is generic.
   - No current use is generic (checked every function that calls `disposing()`), so Phase 3's rewrites aren't affected. Users lose the capability, though.
   - Principle: B.2 (a capability removed silently) / Step back.
   - Choose and record one of:
     (a) Accept the loss, and document the fallback in §16. Generic code writes the `onExit` + flag pattern by hand; it is plain `.ista` (report-disposing "Verdict").
     (b) A rule that resolves a row from what a generic body already knows. A rigid `T` would count as the "other `T`" row, because the body can't see an `E` anyway. That is a language change and needs care: the tag computed at check time must agree with the instantiation's.
   - Either way, add a check-level acceptance row for generic work.

2. **SHOULD-FIX: the rejected work kinds use two mechanisms, and their errors expose std internals. Location: design.md "Rejected work kinds", plan Phase 2 acceptance ("each rejected at the `try`").**
   - Infallible work is rejected because no case of the type `match` applies: 5170, "No case of RowOf<Int> matches its subject".
   - Mixed work is rejected because its tag has no `op_call`: 5002 "No 'op_call' takes (Tried<…, "mixed">, _)", with a spurious 5100 'E' at `catch`.
   - That is two ways to reject one category (No double standards).
   - The 5002 spans the whole `try … catch` call, not the `try`, so the acceptance line as written fails for the mixed case.
   - Generic work (#1) lands on the same 5002 message.
   - Every message names `RowOf`, `Tried` or a tag, none of which the user wrote (B.2, from the user's seat).
   - Direction: use one mechanism for every work kind with no row. For example, `RowOf` has no case for any of them (5170 at `try`, once B233 is fixed), and the `"mixed"` tag goes.
   - Decide whether the wording stays generic or gets a message in the user's terms. If it stays generic, accept that explicitly in decision 4.
   - Make the acceptance name the code and the span for each rejected kind.

3. **SHOULD-FIX: decision 3's default uses disposal to fake must-use. Location: plan "Open decisions" #3.**
   - A no-op `dispose` on a `shared struct` exists only to trigger 5025. "Disposable" then means "must use".
   - That breaks AGENTS.md's "One representation per meaning; no punning".
   - It also costs a heap object and a disposal on every `try`. report-rows notes that 5025's hint is wrong for this case too.
   - Direction:
     - Either make "accept it as dead code" the default,
     - or add a general must-use marker (annotation-style, like `Holds`/`Keeps`) as its own change that extends §16's list.
   - Don't encode must-use through a fake disposal.

## CORRECTNESS / WORDING

4. **NIT: "mixed" is described by its cause, but it's a type rule. Location: design.md ("a body mixing optional and `Result` exits").**
   - Any work typed `Result<T, E>?` is rejected. That includes `try { cache.get(k) }` over a `Map<K, Result<…>>`, which has no `?` exit at all.
   - The rule is consistent with §12. State it by type so readers aren't surprised.
   - This item is moot if #2 removes the `"mixed"` tag.

5. **NIT: wrong decision numbers. Location: plan Phase 2 scope.**
   It says "the rejected kinds (open decisions 2–3)". The rejected kinds are decisions 3 and 4; decision 2 is A2's cost.

6. **NIT: the workarounds must not outlive the fixes. Location: plan Phase 2 acceptance.**
   - Phase 2 fixes B233 and B234 first. The final `RowOf` should then have one case per row, using `infer K`, and no `case _`, unless decision 4 keeps it.
   - Say so in the acceptance. Otherwise the doubled per-persistence cases (the B234 workaround) and the `case _` fallback (the B233 workaround) may ship as they are.

## PROCESS
- The new split stands up. report-rows shows Phase 2 needs nothing from Phase 1's ranking.
- B234's fix sits in type-`match` inference. Phase 1's G2/A1/A2 sit in `returns.ts`, agreement and `named-types.ts`. Those file sets don't overlap.
- The §12 split and the integration step are now owned.
- No findings.

## ARCHITECTURE DOC
Still accurate. Phase 3 names the docs it must update.

## ROOT CAUSES
- **The rows hang on a type-level dispatch, and generic code can't run that dispatch.**
  - `e`'s type depends on the outer type of `W`, which a generic body by definition doesn't know. #1 follows directly from that, and generic work's error in #2 is #1 surfacing.
  - The round-1 root cause, specificity deciding too early, was routed around, not fixed. That was the right call for this feature, but its limits belong in the design.
- **Rejection is a side effect of how the tag is encoded, not a stated rule.**
  - Infallible work, mixed work and generic work each fail through whichever dead end the encoding happens to reach.
  - One explicit rule, "work with no row is an error at `try`", would give them one home and one message.
