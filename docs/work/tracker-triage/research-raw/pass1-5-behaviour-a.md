---
description: pass-1 triage of tracker rows B5–B122 (Behaviour and correctness, first half), checked against main 2026-11-30
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Pass 1 — Behaviour and correctness, B5–B122

Repros live in `/tmp/p1b/` (and `/tmp/p1b/proj/`), run with `node dist/cli/main.js run|check|test`.

| id | bucket | importance | loc | confidence | evidence (paths, symbols, repro result, commits) | fix or reason (one line) |
| --- | --- | --- | --- | --- | --- | --- |
| B5 | GROWS | low | +150 | high | Repro `json.parse<Map<String,Int>>("{\"a\":1,\"a\":2}")` → `Err "Not JSON: Duplicate key 'a' encountered at position 10"`. `definition/formats/codec.ts` `decodeJson` = lossless-json `parse`, which has no duplicate option. | Needs an own JSON reader (exact ints + last-wins); or cancel by deciding refusing duplicates is fine (RFC 8259 leaves it open). |
| B7 | EASY | low | +5 | mid | `package.json` exports only `./runtime`, `./stdlib`, `./formatter`, `./live`; `memoryStore` still in `runtime/store.ts`, `directoryStore` in `cli/directory-store.ts`; no `istalang/compiler`. `istalang/live` now covers the built-program path. | Add a `./runtime/store` subpath export; the compiler half stays on its own dependency. |
| B10 | MEDIUM | low | +80 | high | No such warning: no diagnostic about non-witness functions in `checker/diagnostics/`; coherence rule documented in `resolution/choosing/candidates.ts` header. | New warning: a function matching a visible trait requirement whose type and trait the module owns neither of. |
| B13 | STALE | low | 0 | mid | `f52eb91d8 feat(checker): compute enum variants in constants and annotations`; spec 5.1 (`docs/spec/05-declarations/01-top-level-declarations.md`, updated 2026-11-23) now allows enum variants and says "Expected types guide construction, including union members (§4.2)"; 5026's message lists enum variants. | Wording landed; variants no longer refused. |
| B14 | MEDIUM | low | 0 | high | `checker/check.test.ts` `uncheckedExamples` now has 23 entries (was 28), almost all 4000 (undeclared names); 6.4 #2 still 5105; guide 2.9 now 5022/5103; §15.1/§16 5100s gone. | Doc edits only (declare the missing names / mark elisions), needs human approval of spec text. |
| B19 | EASY | mid | +30 | high | `editor/language-service/navigation/rename.ts` refusal list has no `extern` and no derived-codec field case (`rg extern\|wire\|host` → nothing). File is 394 lines, so the fix forces a split. | Refuse renaming an extern declaration and a field of a struct with no hand-written codec. |
| B20 | EASY | low | +2 | high | `editor/language-service/inlay-hints.ts` still filters `type.kind !== 'error'`; `mentionsError` exists at `checker/types/parts/type-parts.ts:102` and the editor already imports checker type modules directly. | Use `!mentionsError(type)`. |
| B23 | EASY | low | +25 | high | No `textEdit` produced anywhere in `src/editor` (only read in a test-kit); `completion/cursor.ts` `Cursor.name` already has the token being written. | Give items the cursor name's span as replace range and map it to LSP `textEdit`. |
| B26 | EASY | low | +5 | high | `semantic-tokens/name-types.ts` `NamePattern`: a one-part path with no type arguments returns `[]` → variable. Module is syntax-only by design. | Classify a bare capitalized pattern name as `type` (case decides binding vs type, §4.1/§11.3). |
| B27 | EASY | low | +20 | mid | `resolution/choosing/candidates.ts` `visibleTraits` takes every trait exported by every module in `modulesSeenFrom`, not only traits imported by name or via a namespace; spec 8.2: "declared there, imported, or the prelude's". | Restrict to traits the module's imports bind (named or through its namespaces). |
| B30 | MEDIUM | mid | +120 | high | Only `checker/revisions.sweep.ts` (+4 slices) guards incremental; no verify/recompute mode in `foundation/structures/memo/` (`rg "verif.*mode\|recompute"` → nothing). | Add a RevisionMemo verify mode recomputing taken-over entries, run in CI over corpus + std. |
| B53 | EASY | high | +10 | high | Repro `fn f(a: &Int = 3) -> Int: a + 1`, `f()` from main: checks clean, then crashes at run: `TypeError: Cannot read properties of undefined (reading 'cell')` in `runtime/run/compiled/places.js` `deref`. | Checker refuses a default on a `&` parameter. |
| B71 | MEDIUM | low | -20 | low | Cited code all still exists (`rules/kinds/data-kinds.ts`, `types/properties/value-kinds.ts`, `checkDeclaredKinds`, `handledBy` in `resolution/applying/call-kinds.ts`); numbers are against `698d8bdd`, many perf changes since. | Re-profile before acting; likely cancel if the gap is gone. |
| B77 | STALE | mid | 0 | high | `stdlib/runtime/runtime.ista` `call` panics on a key holding `/` ("only spawned instances' names do"); test `runtime/host/contexts.test.ts:255` "can't name an instance a context spawned". `Contexts`/`contexts.ts` no longer exist. | Fixed: keys and spawned names are disjoint. |
| B80 | EASY | high | +15 | mid | `runtime/host/durable-world.ts` `invokeIn` takes `this.residents.get(key) ?? this.load(key)` and feeds the call with no check that the context's program is the caller's (`#live.of(caller).program`). `Contexts.#invoke` gone, logic moved here. | Compare the loaded context's program hash with the caller's; answer an `Err` ending when they differ. |
| B82 | STALE | mid | 0 | high | Repro `/tmp/p1b/b82.ista` (`spawn make()` and `spawn(make)`): both instances log `defer` then `disposed out`. The it.fails test and `scheduler/segment/returns.ts` were deleted by `81fe5cb94` (runtime rewrite). | Fixed by the compiled-code runtime. |
| B83 | MEDIUM | low | +40 | low | `runtime/run/run.ts` `finish` still `stopAll()`s executions before `contextConstants.release`. The row's program is now refused statically (5722 on `spawn _reads()`), and the it.fails test was deleted in `81fe5cb94`, so reachability is unproven. | Pass 2: find a program static lifetimes accepts that still shows it; else cancel. |
| B84 | STALE | low | 0 | high | Repro `/tmp/p1b/proj/b84.test.ista` (mock `dispose` of a shared struct, `drop`, `await time.delay(1s)`, `calls(m).length() == 1`) → `✓ 1 passed`. Old `scheduler/testing/mocks.ts` deleted in `81fe5cb94`. | Fixed by the runtime rewrite. |
| B86 | MEDIUM | high | +60 | high | `npx vitest run src/compiler/proposal-13-transients-refusals.test.ts -t "recursion closes behind"` → 1 expected fail (still `it.fails`, line 159). | Make a recursive group's requirement conservative ("x may not reach s or what is behind s"), per the conservative-lifetimes rule. |
| B87 | MEDIUM | high | +60 | high | Repro `/tmp/p1b/proj/b87.ista`: generic `settle<T is Homed>` writing `n` into `t.homeOf()->node` checks clean, while the concrete `concrete(Door, n)` reports 5721. `rules/lifetimes/analysis/operations.ts:138` still treats the requirement call as `unknownCall`. | Represent a requirement call's result in the summary, or conservatively treat it as reaching anything. |
| B90 | STALE | low | 0 | mid | `examples/FormBuilder` `ista check` is clean (no 5009). Reduction `/tmp/p1b/proj/b90.ista` (`let` array pushed in a one-line `if` inside a `for`) gives no warning. | Not reproducible on main. |
| B99 | GROWS | low | +200 | high | Repro `struct A: x = 1; f = fn(a: A) -> Int: a.x` → 5112 "A default of 'A' depends on 'A' itself". Writing `x: Int` removes it (workaround). | Needs one checked entry per default (`defaultsOf`) and every consumer moved to it. |
| B100 | MEDIUM | low | +50 | high | Repro shared struct `S: x: Int = 1; g = fn(a: S) -> Int: a->x` → 5112 even with `x` typed. | Type the value behind `->` field by field (as `fieldNamed`). |
| B101 | MEDIUM | low | +50 | high | Repro `struct P: x: Int = 1; h = fn(a: P) -> Bool: a is P{x}` → 5112 even with `x` typed. | Struct-pattern items take names from the declaration and type only the fields they name. |
| B102 | MEDIUM | high | +120 | high | Repro `/tmp/p1b/proj/b102.ista` (requirement `step<X>` called on a struct-constraint field, witness calling back with `(x,)`): `ista check` itself crashes with `RangeError: Maximum call stack size exceeded` in `checker/types/parts/substitution.js` — worse than the row's "checks clean, overflows lowering". Rule now at `constructs/declarations/expansion/functions.ts`. | Propagate reached requirements per declaration (as `ReductionRequirements`) with conformance edges where a call makes the type known. |
| B103 | MEDIUM | mid | +40 | low | Same propagation gap as B102; `surface/reach.ts` is now `checker/rules/reach.ts`. Not repro'd. | Fix together with B102. |
| B106 | EASY | low | +5 | mid | Repro `/tmp/p1b/proj/b106b.ista`: `id(b + b)` with `op_add<R>(…) -> R?` → 5100, `id(op_add(b, b))` checks. But `fn quad<T is Monoid>(x: T) -> T: op_add(twice(x), x)` now checks clean (no 5380), so the stated blocker is gone. `scope-protocol.ts` still says operators stay `boundary` for that reason. | Make operators stand as `opens` like calls and drop the stale comment. |
| B107 | EASY | low | +5 | high | Repro `/tmp/p1b/proj/b107.ista` (`Bx<T>{a: Ax<(T,)>?}`, `Ax<U>{b: Bx<U>?}`, `json.stringify(Bx<Int>{a: none})`) → 5125 plus 5101 "needs its field 'a' to be Encodable". | Let an error-typed field satisfy any trait (silence the follow-on). |
| B110 | MEDIUM | low | +40 | high | Repro `/tmp/p1b/proj/b110.ista`: `Holder2["a"].Inner.Scope` checks, `fn f<K in keyof(Holder2)>(…) -> Holder2[K].Inner.Scope?` → 5132. | Let a known struct's fields answer associated-type questions under an open key (`entryRules`, `associatedDeclarationsOn`). |
| B111 | STALE | mid | 0 | mid | Repros `/tmp/p1b/proj/b111.ista` (`text(emptyScope())`, `N is Node = Field<Int>`, `-> N.Scope`) and `b111b.ista` (`id(emptyPair())` expected `(Field<String>?, String)`) both check clean. Likely `4bba84f13 fix(checker): infer through computed call results…`. | Fixed. |
| B112 | EASY | low | +20 | low | Still filed: `test/regressions/select-late-loser.ista`, `cancel-order.ista` sit outside `test/corpus` (`504dbb074`); flow sweep reads only `runPrograms` + spec examples. No later commit mentions it. Typing not re-checked (needs a test edit). | Pass 2: move the two programs into the corpus and run the flow sweep; fix select-case typing if it still reports. |
| B113 | EASY | low | +10 | mid | `compiler/compile.ts` `diagnoseModule`: `...(isStd ? [] : checkProgram(program).diagnosticsOf(id))`, so std checker errors never reach `ista test` before `compileTests` lowers. | Report std modules' checker errors (at least errors) before lowering, or stop lowering when there are any. |
| B114 | EASY | low | +10 | high | `ista check src/stdlib/json/json.ista` → 9 × 5101 on `extern fn` signatures (now the boundary-codec check, not 5913); `decimal.ista` checks clean. Std file loaded as a project file, not `isStd`. | Load a file under the std root as its std module when checked directly. |
| B119 | EASY | mid | +10 | high | `definition/formats/codec.ts` `decodeNumber` gives a number for a safe integer; `externPayload` is `z.unknown()` (`definition/values/on-disk.ts`), which promises "every integer a bigint"; `equality.ts` `samePayload` comment says outright that a round trip "decodes a safe bigint as a number". | Normalize integers to bigints when decoding `externPayload` (one zod transform). |
| B120 | EASY | mid | +3 | high | `runtime/host/index.ts` `deploy`: `bound(encoded)` runs `binding.store.writeDefinition` before `recordExternSignatures`. | Check extern signatures before writing the Definition. |
| B122 | MEDIUM | high | +60 | high | Repro `/tmp/p1b/proj/b122.ista`: `any(Debug)` from a `Counter` passed as `any(Show) \| any(Debug)`; `match v: case Counter` → `"other"` (wrong result). `checker.holdingMember` (`resolution/conformance/trait-objects.ts:87`) returns one member; `lowering/values/members/holdings.ts:62`. | Make the test plural over every member that may hold M (`branchOnHeld`), and switch the read on the union variant. |

## Notes

- **The runtime rewrite closed several rows.** `81fe5cb94`, the compiled-code runtime, deleted the
  `it.fails` tests of B82, B83 and B84 along with the code they cite. Today's repros pass for B82
  and B84, so those two are STALE. B83's scenario is now refused statically (5722), so only pass 2
  can confirm it is gone.
- **Shared root causes:**
  - B99, B100 and B101 all come from a default-typed field's type being checked as one entry over
    the whole struct. A fix to B99 alone doesn't close B100 or B101, which reproduce even with the
    read field typed.
  - B102 and B103 need the same propagation; do them as one item. B102 is now a checker crash
    (stack overflow), so it moves up to high importance.
- **Lifetimes soundness holes (B86, B87):** both accept programs that make cycles. The project's
  "conservative and simple" lifetimes rule suggests closing both by over-rejecting rather than
  building precise summaries.
- **B106's blocker is gone:** the 5380 case it cites now checks clean, so making operators `opens`
  is likely small. Verify that against the scope-protocol tests.
- **Tracker text has moved on:**
  - B114 is now 5101, not 5913.
  - B80's `Contexts.#invoke` is now `DurableWorld.invokeIn`.
  - B103's `surface/reach.ts` is now `rules/reach.ts`.
  - B102's rule is now at `constructs/declarations/expansion/`.
- **Same std-diagnostics gap:** B113 and B114 both come from std modules not being checked like
  project files. One fix may serve both.
- **Two rows are decisions, not code:** B5 (duplicate JSON keys) and B71 (performance, numbers
  against an old base).
