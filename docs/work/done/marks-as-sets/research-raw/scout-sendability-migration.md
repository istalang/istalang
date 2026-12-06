---
description: proposal 23 planning scout — sendability derivation and its Send bridge, the one Fn constructor where Send normalises, shared vs sendability-only order machinery, the rewrite tool and spelling migration counts, diagnostics and the type printer; read before implementing sendability or the spelling migration
owner: tech-lead
status: active
applies_to: src/compiler/checker, scripts/rewrite
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [proposal-23, sendability, migration, research]
---

## Brief

Repo: /Users/arash/Projects/istalang/.claude/worktrees/marks-as-sets (TypeScript compiler for the Istalang language). Read-only research.

WHY: Proposal 23 (`docs/proposals/done/23-marks-as-sets.md`, read it fully first, especially Rules 5, 6 and "Implementation notes"; evidence `docs/work/done/marks-as-sets/research-raw/report-post-p22.md` §4, §6) turns sendability (`type Sendability = "sendable" | "inert" | "plain"`, ordered by a private order) into sets of prelude unit types `Confined`/`Disposing` (`Captures = Confined | Disposing`; sendable = `Never`, inert = `Confined`, plain = `Captures`, a `Send` holding `Disposing` normalised to `Captures` at construction), and renames ~400 mark spellings (`"ista"`→`Ista`, `"live"`→`Live`, `"simple"`→`Never`, `in Mark`→`: Persistence`, `DataKind<…>` forms). I'm planning the implementation and need the code's real structure so the plan draws clean seams. Code quality (DRY, one representation per concept, cohesion, normalise at construction in one place) is the top priority, so report the quality state too.

Answer with evidence (paths, symbols, signatures, short quotes, counts; "not found" explicitly), not opinions dressed as facts. Use `tsm` CLI (`tsm --help`) or rg.

A. Sendability:
1. How a closure's / function value's sendability is derived (`types/traits/derived/sendability.ts` etc.): its representation (literal Types? TS strings? levels?), the "join gap" fallback, and who consumes the result.
2. The `Sendable`/`Inert` trait ↔ `Send` bridge (`traits/trait-implication.ts`) and `Sendable ⇒ DataKind<"simple">`.
3. Widening of sendable/inert function types to plain (`types/parts/widening.ts`), and any other reader of sendability's order.
4. Where a `Fn` type's `Send` argument is built or substituted (all paths: written type, sugar `sendable fn`/`inert fn`, substitution, deserialization, closure inference) — is there one constructor where normalisation can live? If not, list the paths.
5. What is shared with marks' order machinery (`mark-orders.ts`, `qualifiers.ts`, the 'ordered' variance), and what is sendability-only.
6. Other sendability-level readers outside the checker (e.g. "relevance is the one sendability level's" in a type-reach/extern area, lowering, runtime spawn checks).

B. Migration tooling and footprint:
1. `scripts/rewrite/` (npm run rewrite): how a pass is written (pass.ts, passes.ts, an existing pass as template), whether it rewrites Istalang embedded in .ts tests and in markdown (embedding.ts), and whether it is syntax-aware (tree) or textual.
2. Counts by area of each spelling to migrate: in .ista files, in Istalang embedded in .ts test sources, in docs/spec and other docs, and in TS code that spells mark/sendability literals as TS strings in type-building helpers. Note sites a mechanical rewrite can't do (where `"simple"`/`"live"` is a real string, not a mark, etc.).
3. Diagnostics whose text names `Mark`, `Sendability`, `"simple"`, `M in Mark` (diagnostics catalogs), and the type printer's handling of `Fn` sugar and mark literals.

Keep the report under ~250 lines, structured by these headings.

## Report

I traced every sendability and mark path in the worktree at `7f70cde28`. The main finding: `functionType` is the only place a function type is built, so `Send` normalisation can live in that one function. Line numbers are as of this commit. "Lines" in the counts means lines matched by `rg -c`, not individual occurrences.

## A. Sendability

### A1. How a closure's sendability is derived

**How it is stored.** A level is a checker `Type`, a string literal type, built from a TS string union:
- `src/foundation/language/well-known/marks.ts:26` has `sendabilities = ['sendable','inert','plain'] as const` and `type Sendability`.
- `mark-orders.ts:126` has `sendType(s) = literalType(s)`.
- `function-qualifiers.ts:16-20` has the three constants `plainSend`, `inertSend`, `sendableSend`.
- `FunctionType.send: Type` (`type/index.ts:242`) holds one of those literals, or a variable or parameter.

**The derivation** is in `src/compiler/checker/types/traits/derived/sendability.ts`:
- `sendabilityOfValues(checker, type, takenAsNothing?) : ValueSendability` (98) is one `foldValue` over `heldView`:
  - `own` uses `ownSendability` (180), a handler table (154-177): `function: part.send`; parameter/variable/associated/field/any use `unlessDisposable(constrainedSendability)`, i.e. `impliedSendability(knownTraitsOf)`; `nominal` gives `isConfined(decl) ? inertSend : sendableSend`, or plain if disposable; everything else is `sendableSend`.
  - `join` uses `joinedLevel` (126).
  - `meet` uses `qualifierMeet(sendabilityOrder, …)` (114).
  - `settled` is "relevance yes && level plain".
- `ValueSendability = { level: Type; relevance: 'no'|'depends'|'yes' }` (`contexts/context.ts:304-312`). One fold computes both values. Relevance is partly read from the level: `ownRelevance` (131) returns `'no'` when `sendabilityOrder.below(own, inertSend)`, else `'depends'` for an opaque, non-disposable part, else `'yes'`.

**The join-gap fallback.** `joinedLevel` (126-128) is `sendabilityOrder.join(levels, sameNormalForm) ?? plainSend`. Inside the order (`mark-orders.ts:108-111`), more than one distinct non-bottom level joins to `plain`, so a variable `S` next to `"inert"` becomes `plain`. Two copies of the fallback exist: `?? plainSend` in sendability.ts, and `return … ? plain` inside the order itself.

**Caching.** `programSendability` (`derived/sendability-entries.ts:14`) keeps one entry per type key, exposed as `CheckerContext.sendabilityOf` (`context.ts:285`).

**Exports and their consumers:**

| Export | Consumers |
|---|---|
| `isSendable` (47) | `rules/boundary/host-boundary.ts:43` |
| `isCapturableBy` (54) | `resolution/applying/captured-sends.ts` (diagnostics 5644/5647) |
| `letsCapture` (59) | `resolution/conformance/derived/derived-traits.ts:54,59` (`unsendable`/`uninert` lacks, via `sendabilityAt`, which calls `sendabilityOfValues` with `takenAsNothing` at use sites) |
| `capturedSend` (64) | `constructs/closures/nested-types.ts:132`, the closure's `Send` |
| `relevanceOf`, `lessRelevant`, `moreRelevant` | `rules/lifetimes/{facts,lifetimes,summaries/escaping,analysis/body,analysis/state/nodes,analysis/cycles/cycles}.ts` |
| `ownRelevance` | `rules/lifetimes/type-facts/type-reach.ts:202,216` |

### A2. The Sendable/Inert ↔ `Send` bridge (`types/traits/trait-implication.ts`)

- `traitBoundsImply` (31-48): if the needed bound is Sendable or Inert (`markedSendability`, 104-109, gives `sendableSend`/`inertSend`), it returns `sendabilityOrder.below(impliedSendability(given), marked)`.
- `impliedSendability` (95-100): `sendableTraits` (Sendable, Encodable, Decodable; 160-164) gives `sendableSend`; `wellKnown.inert` gives `inertSend`; anything else gives `plainSend`.
- **Sendable ⇒ `DataKind<"simple">`** (42-47): `marksOf(needed)` must include `simpleMark` and `given` must meet a sendable trait. `marksAllowedBy` (122-134) also adds `[[simpleMark]]` when the type is sendable.
- `marksOf` (148-153) reads `DataKind`'s argument through `membersOf`. That is set-like already, but it runs over literals.

### A3. Widening, and other readers of the order

- `types/parts/widening.ts:55-57`: when `held.kind === 'function' && origin !== 'inferred'`, it calls `functionType({ ...held, send: plainSend })`. The send is replaced wholesale, without reading the order.
- There is no explicit `'ordered'` arm in this file. `widensAt` (102-111) returns `false` by default, so mark and send slots never widen as children.
- **Other readers of `sendabilityOrder`:**
  - `sendability.ts:60,114,127,132`
  - `trait-implication.ts:41`
  - `form-variance.ts:54` (`send: {kind:'ordered', order: sendabilityOrder}`)
  - `qualifiers.ts:41`
  - `kind-settling.ts:40-41`: a non-mark qualifier settles to `order.bottom`, i.e. `"sendable"`
  - `settle.ts:205,286,300-305,322` (`settlesLeast:false` for sendability)
- `fitting/as-is.ts:90-91` skips the `mark`/`send` roles in layout identity.
- The `fitting/join.ts` banner says "Ordered positions … join by their order".

### A4. Where a `Fn` type's `Send` is built

`functionType` (`type/functions/function-types.ts:48`) is the only constructor. Its banner says so, and the code agrees:
- `rg "kind: 'function'"` under `checker/types` finds only line 49, plus test kits.
- No `{...fnType, send:}` spread escapes it.

Every path into it:

| Path | Site | `Send` given |
|---|---|---|
| Written head / sugar `sendable fn`, `inert fn` | `written/resolve-type.ts:211` | `sendOf(node.qualifiers)` (`function-qualifiers.ts:23`: `qualifiers.send ?? plain`, via `sendType`) |
| Written `Fn<…>` | `written/names/entity-types.ts:105` → `fnType(args)` (`function-types.ts:73`) | the 4th argument (prelude default `"plain"`) |
| Substitution / any child rebuild | `type/type-children.ts:95` (`partsTaken.function`), used by `withTypeChildren`, `withChildrenAsWritten`, `parts/substitution.ts`, algebra | `child()` |
| Closure inference | `closures/nested-types.ts:132` → `nestedTypeOf` (78) | `capturedSend(...)` |
| Local `fn` pre-declared | `closures/nested-functions.ts:95` | `plainSend` |
| Lambda's written inputs | `closures/lambdas.ts:120` | `sendableSend` |
| Named function as value | `access/function-values/named-functions.ts:303` | `sendableSend` |
| Requirement type | `traits/trait-bounds/index.ts:128` | `plainSend` |
| Widening | `parts/widening.ts:56` | `plainSend` |
| Capture explanation | `applying/captured-sends.ts:66` | `expected.send` |
| Made-async, requirement receiver | `fit/conversions/made-async.ts:38`, `program-type-rules.ts:358` | spread kept |
| Editor | `completion/presentation/accepted-text.ts:85` | `sendableSend` |
| Test kit | `algebra/recursion/closing.test-kit.ts:282` | `plainSend` |

Deserialization: not found. Type keys are one-way (`identity/type-keys.ts:344`: ``fn<${key(mark)},${key(send)}>``). Extern keys drop sendability (`lowering/tables/keys/extern-keys.ts`; `definition/keys/native-keys.ts:29` says "a key doesn't tell sendable apart"). So normalisation inside `functionType` covers all paths, including a variable substituted with `Disposing` later, because that substitution goes through `type-children.ts:95`.

### A5. Shared with the mark order machinery vs sendability-only

**Shared** (generic over `QualifierOrder`/`QualifierParameter`, `mark-orders.ts:33-55`):
- The `'ordered'` `FormVariance` (`form-variance.ts:35,53-54`) and its arms:
  - `fit/parts.ts:86-90` (`relation.ordered`)
  - `fit/index.ts:198` (default `order.below`)
  - `variance/usage-walk.ts:143`
  - `algebra/index.ts:219` (`qualifierMeet`)
  - `algebra/emptiness/components.ts:242`
- `qualifierMeet`, `aboveBottom`.
- `properties/qualifiers.ts` `qualifierParameterOf`, which sniffs strings for both: `marks` list at :22 (a duplicate of `well-known/marks.ts:18`) and the `sendabilities` check at :40.
- `properties/kind-entries.ts:74`.
- Inference: `relate.ts:168-186` (`orderedAsIs`, `mayBeBottom`), `system/rules.ts:97,112`, `bounding/binding.ts:141`, `bounds/index.ts:73`, `system-reading.ts:104`, `settle.ts:205,286,300,322`.
- `kind-settling.ts:28-58`: the sendability branch is `qualifier.order !== markOrder → bottom`.

**Sendability-only:**
- `sendabilityOrder`, `sendType`, the `*Send` constants, `sendOf`, `isSendableFunction`, `modifiersOf().send`.
- `derived/sendability.ts`, `sendability-entries.ts`, `trait-implication.ts` (`impliedSendability`, `markedSendability`).
- `widening.ts:56`, `captured-sends.ts`, `derived-traits.ts:52-70`.

**Mark-only:** `markOrder`, `simpleMark`, `markType`, `persistenceOf`, `marks/marks.ts`, `value-kinds.ts`, `kind-bounds.ts`, `data-kind.ts`, `call-kinds.ts:125`.

### A6. Sendability-level readers outside the checker core

- **Lifetimes.** `type-reach.ts:1-6` banner: "Whether they reach a disposable at all, relevance, is the one level Sendable and Inert read". It uses `ownRelevance` (202, 216) and treats a function whose relevance is not `'no'` as `closures: true`. Relevance has a third value, `'depends'` (opaque parts), which a `Send` set alone does not express.
- **Host boundary.** `host-boundary.ts:43` calls `isSendable`.
- **Lowering.**
  - `synthesized/boundary/starts.ts:114` uses `isSendableFunction(type)`: a top-level constant must hold a sendable lambda. It reads `sendabilityOf(send) === 'sendable'` by literal value.
  - Same file :125: `persistenceOf(signature.mark) === 'ista'`.
- **Lowering, marks:**
  - `functions/modes.ts:16-21` `codeModeOf`: `persistenceOf(kind) ?? 'live'`.
  - `tables/instances/index.ts:80-90`: `simpleMark` as the unwritten default.
  - `functions/frames.ts:171`: `markType('ista')`.
  - `keys/extern-keys.ts:150`: `persistenceOf(type.mark)`.
- **Runtime:** no level reader. `run/instances/remote-calls.ts:134` is only message text. `'simple'` in lowering and runtime is `CodeMode` (`definition/tables/functions.ts`, `foundation/language/call-rule.ts:11`), not a mark type, and should stay.

### Quality state (evidence)

1. **Seven separate literal readers:**
   - `mark-orders.ts:63` `isLiteral`
   - `:116` `persistenceOf`
   - `function-qualifiers.ts:28` `sendabilityOf`
   - `text/function-spellings.ts:12-27` `spelledAsFn` (`mark.kind !== 'literal'`) and `isDefaultSlot`
   - `marks/marks.ts:17` `isSimpleMark`
   - `call-kinds.ts:216` `kindText`
   - `qualifiers.ts:46` `literalsOf`
2. **Defaults are spelled in five places:**
   - `prelude.ista:557` (`= "simple"`, `= "plain"`)
   - `function-spellings.ts:19` (`'simple'` / `'plain'` hard-coded)
   - `sendOf` (`?? plainSend`)
   - `resolve-type.ts:208` (`?? simpleMark`)
   - `lambdas.ts:122` (`?? simpleMark`)
3. **One name, two meanings.** `sendabilityOf` is a private function in `function-qualifiers.ts:28` (Send slot → TS `Sendability`) and also `CheckerContext.sendabilityOf` (type → `ValueSendability`).
4. **Fallback written twice:** `?? plainSend` in `sendability.ts:127`, and the join returns `plain` at `mark-orders.ts:110`.
5. **Banners will go stale:** `form-variance.ts:12-13`, `function-types.ts:8`, `join.ts:12`, `as-is.ts:11`, `kind-settling.ts:1-16`, `sendability.ts:13,19-21`.

## B. Migration tooling and footprint

### B1. `scripts/rewrite/` (`npm run rewrite -- <pass> [--check]`)

- **How a pass is written.** `pass.ts` defines `Pass = (source: IstaSource) => Rewrite[]`, where `IstaSource = {source, tokens, tree}`, `readIsta` scans and parses, and `Rewrite = {rule, edits}` applies all-or-nothing. A new pass is one entry in `passes.ts`, which currently lists `kinds`, `kind-marks`, `contexts`, `host-futures`, `import-paths`.
- **Syntax-aware.** Passes read the tree, the tokens, or both. `kinds/index.ts` and `host-futures/index.ts` are tree templates for type nodes (`FunctionType`, `NamedType`, via `nodesUnder`/`spanIn`). `kind-marks` re-checks the program through diagnostics.
- **Useful syntax nodes.** Literal types are `LiteralType` nodes (`syntax/types/index.ts:73`). Conditions carry `relation: 'in'|'within'` (`syntax/types/conditions.ts:296`).
- **Idempotence.** `engine.ts` re-reads each rewritten source and throws if the pass would change it again.
- **Scope** (`repository.ts`):
  - `.ista` files under `{src,test,examples}`, excluding `*.gen.ista`.
  - Markdown: only fenced examples of `docs/spec/**/*.md` and `docs/guide.md` (`test/corpus/spec-examples.ts:44-50` `documentPaths`), plus `examples/FormBuilder/*.md`.
  - TS: every string/template literal (or line group) of `{src,test}/**/*.{test,test-kit,bench}.ts`, `scripts/profile/inputs.ts`, `test/cyclic-programs/*.ts`. Template `${…}` pieces are opaque, so an edit that touches one is refused (`embedding.ts:89-96`).
  - Prose in the spec, other docs, and non-test TS is out of scope.
- **Stale old passes.** `kinds` writes `, "ista"` (`passes/kinds/index.ts:113`) and `kind-marks` filters kinds by `persistences` strings (`kind-marks/index.ts:48`). Both emit or expect old spellings.

### B2. Counts (lines)

**Splits:**
- `.ista` files: 238 lines in 55 files. `src/stdlib` 89 (prelude 43, runtime 10, testing 8, `_attempts` 8, lifetimes 6), `test/suites` 61, `test/corpus` 62, `test/regressions` 22, `test/golden` 4, `examples` 0.
- TS tests: 266 lines in 63 files. Top files: `fn-orders.test.ts` 34, `data-kind-bounds.test.ts` 22, `struct-constraint-kinds.test.ts` 20, `fn-spellings.test.ts` 13, `qualifiers.test.ts` 12.
- Spec: 15 lines inside fences (the rewrite reaches them) and 30 in prose (manual). Prose hits elsewhere: `guide.md` 3, `docs/arch` 7, `docs/reuse` 3, and audit/review notes, which are historical.

| Spelling | .ista (files) | .ts tests (files) | spec | other docs* |
|---|---|---|---|---|
| `"ista"` | 166 (44) | 98 (35) | 28 | 7 |
| `"live"` | 34 (9) | 74 (23) | 9 | 5 |
| `"simple"` | 6 (3) | 76 (19) | 11 | 13 |
| `in Mark` | 35 (4) | 38 (12) | 7 | 4 |
| `within Mark` | 0 | 1 | 1 | 0 |
| `in Sendability` | 1 (prelude:557) | 15 (3) | 2 | 1 |
| `"sendable"` / `"inert"` / `"plain"` | 2 / 1 / 3 | 5 / 0 / 12 | 4 / 3 / 5 | 6 / 0 / 5 |
| `DataKind<` | 1 (`DataKind<K: Mark>`) | 42 (7) | 5 | 10 |

*Other docs excludes `docs/spec`, `docs/work` and `docs/proposals`.

**`DataKind` forms in TS tests:** `<"live" | "simple">` 16, `<"live">` 17, `<"simple">` 12, plus templated `DataKind<${marks}>` (`data-kind-bounds.test.ts:162`, `struct-constraint-kinds.test.ts:69`).

**`.ista` notes:**
- `"simple"` occurs at `prelude.ista:42,557`, `testing.ista:99,117` (`M in Mark = "simple"`) and `holders.test.ista:59,82`.
- `"plain"` at `test/corpus/text/templates.ista:1` is a real string (an outcome comment), not a mark.
- `type Mode = "ista"` (the Awaitable associated type, `prelude.ista:49,56`, `type Mode in Persistence`) appears in about 10 corpus/regression files. It is a type position, so a tree pass can rewrite it.
- Name collisions with `Live`/`Ista`/`Confined`/`Disposing`/`Captures`: none in `.ista`, `.ts` or spec, apart from comment prose "Disposing a bus/an inbox".

**What a mechanical rewrite can't do:**
- Fragments that are not Istalang types:
  - `needs('"simple"')` (`data-kind-bounds.test.ts:173,182`)
  - `meets(entry, '"simple"' | '"live"')` (`struct-constraint-kinds.test.ts:81-82`)
  - `${marks}` substitutions
- Assertions on printed text, 8 lines: `toEqual(['"live"'])` (`value-walk.test.ts:83`, `meet-guarantees.test.ts:84-86`) and `toContain('DataKind<"simple">')` (`data-kind-bounds.test.ts:44,45,61,177`). Message expectations generally need a re-run, not a rewrite.
- TS-built mark/send types, 32 lines in 8 test files: `mark-orders.test.ts`, `closing.test-kit.ts`, `type/index.test.ts`, `identity.test.ts`, `binding.test.ts`, `externs.test.ts`, `fit.test.ts`, `widening.test.ts`. Plus `naive.test-kit.ts:297-338`, which hand-codes both orders, and `universe.test-kit.ts:44,111`.
- Non-test TS type-building helpers spelling marks as TS strings:
  - `mark-orders.ts:58,60-61,92,107,121,126`
  - `function-qualifiers.ts:16-24`
  - `qualifiers.ts:22,38,41`
  - `marks/marks.ts:18`
  - `marks/function-kinds.ts:53` (`markType(qualifiers.kind)`)
  - `value-kinds.ts:238`
  - `rules/kinds/data-kinds.ts:175`
  - `rules/kinds/signature-kinds.ts:103,106`
  - `rules/testing.ts:199`
  - `wiring/body/body-kinds.ts:43`
  - `access/names.ts:147`
  - `declarations/conditions/index.ts:100` (`'simple'`)
  - `text/function-spellings.ts:19`
  - `lowering/functions/frames.ts:171`
  - `lowering/tables/instances/index.ts:90`
- Unrelated `'simple'`/`'live'`/`'ista'` strings: `CodeMode`, keywords (`syntax/tokens/words/{keywords,modifiers,followers}.ts`) and `kind-bounds.ts:144,152` (`kinds: 'implied'|'simple'`, an internal tag). These are not mark types.
- Spec prose (30 lines) and comments: 40 non-test TS lines in 15 files name `Mark`/`Sendability`; 51 lines in 24 files quote `"simple"`/`"live"`/`"ista"`, all but one in comments.

### B3. Diagnostics and the type printer

**Diagnostics naming marks or sendability:**
- 5692 `unknownMark` (`diagnostics/concurrency.ts:131-135`): "a head names a type parameter 'M in Mark' or 'K in Persistence'".
- 5644 `captureBeyondSendability` and 5647 `sharedLetSent` (`concurrency.ts:43-61`) take `sendability: string`, a TS word from `modifiersOf(expected).send` (`captured-sends.ts:31`).
- `resolution/conformance/shortfalls/wording.ts:103` hard-codes `'DataKind<"live" | "simple">'`.
- 5131 `notMemberArgument` (`calls.ts:209`) prints "stands for one member of ${union}", which gives "…of Mark" for `Fn`'s `Kind`.
- Kind-naming messages 5606/5607/5608/5609/5610/5611/5616 receive `kindText(kind)` (`call-kinds.ts:216`). That prints a literal's bare value (`live`) and anything else through `typeText`, so unit types would print as `Live`.
- `concurrency.ts:91,106` say "simple code" in prose. That stays, per Rule 1.
- No catalog text spells `Sendability` or `in Sendability`. The `"sendable"` spelling appears only in comments.

**Type printer** (`types/text/type-text.ts:239-270`):
- `spelledAsFn` (`function-spellings.ts:12`) picks `Fn<…>` when `mark.kind !== 'literal' || send.kind !== 'literal'`. Unit-type atoms are nominal, and `Never` is not a literal, so this test needs replacing.
- Otherwise the head is `modifiersText(modifiersOf(type))` (`syntax/tokens/words/modifiers.ts:65`). `modifiersOf` (`function-qualifiers.ts:42-48`) maps the send literal to `'sendable'|'inert'` and the mark to `persistenceOf`.
- `fnParts` trims trailing default slots via `writtenFnSlots` (`function-spellings.ts:17-27`, defaults hard-coded `'simple'`/`'plain'`).
- Literal marks print through `literalText` (`type-text.ts:180`) as `"ista"`.
