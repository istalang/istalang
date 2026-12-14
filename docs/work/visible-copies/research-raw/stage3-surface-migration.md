---
description: raw scout report for proposal 25B stage 3 (visible copies) — the end-to-end path `&T` parameters and `inert fn` take today (syntax, parser, binder, checker types, fitting, wrapper, overloads, formatter, VS Code grammar, LSP) as the pattern `mut`/`esc`/`confined` follow; how std annotations (`@Keeps`, `@Holds`) are declared and read; what `clone`, `drop`, §7.1's warning, quick fixes and `mock` are today; the migration's measured scale; false proposal assumptions; and a suggested split. Read before planning or implementing stage 3.
owner: tech-lead
status: active
applies_to: istalang
last_updated: 2026-12-12
tags: [research, visible-copies, 25b, stage-3, parameters, mut, esc, confined, clone, migration, lsp]
probed_commit: 2721e5e7e
---

# Stage 3 (visible copies: surface, demands, migration): research

## Brief

Research scout for planning proposal 25B. Read-only on code; you write exactly one file.

Repo worktree: /Users/arash/Projects/istalang/.work/visible-copies (commit 2721e5e7e). Read docs/proposals/25b-visible-copies.md fully first (focus: rule 4 parameter words, rule 2's demands, rule 8, "Worked example", "Stress examples", Implementation notes Stage 3 and Migration). Read AGENTS.md, src/compiler/AGENTS.md, and docs/reuse/ files matching what you inspect.

WHY: I'm the tech-lead writing the implementation plan. Stage 3 adds contextual parameter words `mut`/`esc` and function-level `confined` (syntax, binder, function types `fn(mut A, esc T)` with fitting plain ≤ esc ≤ mut esc via §6.4's wrapper, lambda params inheriting words, destructured params, captured `mut` param as a cell, unused-word warnings, `drop` on such params), the `clone` demands with quick fixes and language-server marks, native claims (`@UnboundedSize`, `@Takes`, `confined`, words on externs), `mock`'s fit check, and a large migration (std `.ista`, examples, corpus). I must decide how to split this (syntax/types surface as its own early structural phase that could even land before stages 1–2? checker demands; LSP; migration as parallel partitions by folder?), what's parallelizable, and the size. Findings that would change the plan: proposal assumptions that are false about today's code, existing parallels to follow (how `&T` params, `Fn`'s `Args`, existing contextual keywords, existing annotations like `@Keeps`, `inert fn`, are implemented end to end, so the new words follow one pattern), and the migration's real scale.

Investigate, with file paths and symbols:
1. End-to-end path of `&T` parameters and `inert fn`: scanner/parser/syntax node, binder, checker types (`Fn`, `Args`), fitting and §6.4 wrapper, overloads, formatter, VS Code grammar + `test/vscode-grammar.test.ts`, LSP features.
2. How annotations on externs/natives (`@Keeps`, others) are declared, parsed, and read (stdlib `natives.ts`, `.ista` declarations).
3. What `clone` is today (deep copy? native? where), and `drop`.
4. Existing warnings like §7.1 "let never changed": where, how quick fixes are offered (LSP code actions), diagnostic catalog conventions.
5. `mock` in the testing std module and `FakeQueue`-like fakes.
6. Migration scale: count .ista files and functions in src/stdlib, examples/, the corpus (find it — test/ or similar), that (a) change a by-value parameter's own value, (b) store a parameter into a handle/collection/cell (keep it), (c) obvious second holders that a write then opens (e.g. `let ys = xs; ys.push`). Give counts with method; sample evidence. Also count `.test.ista` cases and goldens that would change.
7. Suggested split with owned files and sizes, what can run in parallel, and what could land before stages 1–2 without changing meaning.

Report evidence (paths, symbols, short quotes, explicit "not found"), plus judgment where asked. Write the FULL report to /Users/arash/Projects/istalang/.work/visible-copies/docs/work/visible-copies/research-raw/stage3-surface-migration.md with front-matter (description: what it covers and when to read it; status: active; last_updated: 2026-12-12; tags; probed_commit: 2721e5e7e), a "## Brief" section with this brief verbatim, then "## Report". Return to me a digest of at most 50 lines: key facts, false proposal assumptions, risks, suggested split with sizes.

## Report

Paths are relative to the worktree root. "Not found" means searched and absent.

### 0. Headline findings

1. **`clone` does not exist today** (no `.ista` declaration, no native, no spec mention outside the
   proposal: `grep -w clone` over `src/stdlib`, `docs/spec`, `src/compiler`, `src/runtime` finds only
   the TS method `ReachState.clone()` in `checker/rules/lifetimes/analysis/state/`). It is a new
   prelude function. Under today's copy-on-write it can be `fn clone<T>(value: T) -> T: value` with no
   change of meaning, so it can land at any time. No `.ista` source uses `clone` as a name.
2. **The `&` passing mode is a TypeNode in syntax and a boolean in the type model.** `&T` is
   `ReferenceType` (`syntax/types/index.ts`), standing on a parameter's type or a tuple item; the
   checker records it as `ParameterSlot.reference: boolean` (`checker/types/type/index.ts:215`), and
   `SignatureParameter.reference: boolean` (`checker/check.ts:319`). Words are positioned differently
   (before the parameter's *name*, `mut esc o: T`, but before a function type's *item*, `fn(mut A)`),
   so they need two syntax homes, and the type model's boolean should become one union
   (`passing: {kind:'reference'} | {kind:'value', mut, esc}`), per AGENTS.md "no punning". About 64
   non-test files under `src/compiler`, `src/editor`, `src/formatter` read `.reference` (some are the
   Definition's unrelated `reference`); `writtenByReference` has 10 non-test callers.
3. **Function-type passing is "same or unrelated" today, never ordered.** `sameArity`
   (`checker/types/type/form-variance.ts`) requires each parameter to be "by reference or by value
   alike"; it is read by fitting (`fitting/fit/paired-parts.ts`) and the algebra
   (`algebra/emptiness/components.ts`). The proposal's plain ≤ `esc` ≤ `mut esc` (and plain ≤ `mut` ≤
   `mut esc`) is a 2×2 boolean product lattice: a *new* ordered position kind, which the algebra
   (meets, joins, emptiness of function types, proposal 21) must also learn. Not a one-line change.
4. **Packs do not carry `&` today**, contrary to the proposal's "a pack … carries their words, as
   `Args` does". `functionType` flattens a tuple bound to a pack into parameters with
   `reference: false` (`checker/types/type/functions/function-types.ts`, `packed`); only a *written*
   `Fn<(&A,), …>` tuple records `&`, decoded from syntax by `referenceItems`
   (`checker/types/written/resolve-type.ts:425`). Checker tuples have no per-item passing. Words
   through packs (`mock`'s `Fn<A, R, M>`, `logged`, `answer(...arguments: A)`) need a type-model
   addition: a pack binding that keeps per-item passing. This is the riskiest surface item.
5. **Words reach lowering, not only the checker.** Every parameter is a *borrowed* register today
   (`lowering/functions/frame-variables.ts`: "Parameters and captures are borrowed (§6.1 …)";
   `definition/tables/functions.ts` `borrowed: z.boolean()`). A `mut` parameter is reassignable and
   opened in place, so it must be an owned register. Precedent exists: "A parameter a call may leave
   out is the callee's own (the prologue): its variable owns a copy". Callee-side ownership (prologue
   hold) needs no wrapper when fitting; the proposal's last-use hand-over (rule 3's table: a `mut`
   argument at its last use released at the callee's end) needs caller-side transfer, and only then
   does fitting plain where `mut` is expected need §6.4's wrapper (`lowering/functions/fits/index.ts`,
   which already wraps functions "converted part by part"). The Definition's function type
   (`definition/tables/types.ts` `functionType.parameters: typeReference[]`, `&` as a `reference`
   typeReference) has no words; caller-side transfer through an indirect call would need them there
   (a format version bump).
6. **Quick fixes have no general mechanism.** The only code action is
   `editor/lsp/providers/edits/alias-fixes.ts` (from `language-service/alias-spellings.ts`, not from
   diagnostics). Diagnostics keep their arguments for exactly this (`foundation/diagnostics/diagnostic.ts`:
   "a tool acting on one (a rewrite, a quick fix) reads them typed through the factory … `argumentsOf`"),
   but no provider maps a diagnostic to an edit yet. §7.1's `letNeverReassigned` (5009) offers no
   quick fix. Stage 3's "quick fix inserts `clone`" and "fix writes `esc x`" need a new
   diagnostic-driven code-action provider: new infrastructure, small but its own unit.
7. **The migration is small in `.ista`, larger in TypeScript test literals.** Parameters can't be
   changed today (§6.1), so `mut` sites are opportunistic, not forced. Measured by heuristic scan:
   ~15 std and ~6 FormBuilder value/type-parameter *keeps* (`esc`), ~25 function parameters kept or
   captured by an outliving closure (`esc f`, a few are false positives), ~10 copy-semantics corpus
   files, ~10 std natives needing claims. The repo's Istalang text is ~465 `.ista` files (~26k lines)
   plus **~40k Istalang literals in 697 TS test files (~65k lines; 5.9k containing `fn`, 196 with an
   opening write)**. `scripts/rewrite/` already rewrites all three kinds of source (see §6.6).

### 1. End-to-end path of `&T` parameters and `inert fn`

#### 1.1 Words and the scanner

- Contextual words are scanned as names; the lists live in `syntax/tokens/words/keywords.ts`
  (`keywords`, `contextualWords`: `export type from sendable inert shared live ista gives takes new
  transient get by any infer extends within exactly shape`). `mut`, `esc`, `confined`: not present.
- Head modifiers are one table, `modifierGroups` (`syntax/tokens/words/modifiers.ts`): groups `extern`,
  `handle`, `shared`, `send` (`sendable`, `inert`), `kind` (`live`, `ista`), `async`; `strongerOf`
  (implication `sendable ⇒ inert`), `modifiersText`, `modifiersAroundMark` print them in group order.
  "Parsing, completion and every printer read these tables, so a modifier is added here alone."
- Head forms (`syntax/tokens/words/head-forms.ts` `headForms`): `function` takes
  `['extern','kind','async']`, `requirement` `['kind','async']`, `lambda` `['kind','async']`,
  `functionType` `['send','kind','async']`. `inert` is a `send` word, so it is a *function type's*
  modifier only (its type keeps it, `qualifiersOf` in `qualifiers.ts`).
- **`confined` fits this table as a new group** taken by `function` and `requirement` (declaration-level,
  like `extern`: not in `FunctionQualifiers`, since 25B leaves `confined` on function types for later).
  The proposal writes `confined extern fn push…` (Worked example); `groupOrder` prints `extern` first,
  so either the group goes before `extern` in `modifierGroups` or the example's order changes.
  `docs/reuse/syntax-and-trees.md` "Add a word a grammar position starts with" is the recipe.
- **`mut` / `esc` are not head modifiers**: no table exists for "words before a parameter". New list
  in `syntax/tokens/words/` (e.g. `parameterWords`), with `grammar-words.ts`-style typing so the parser
  and completion agree.
- Identifier collision: `test/corpus/closures/nested.ista:23` declares `fn mut() -> Int` (legal under
  contextual rules; a good regression case). No other `.ista`/spec use of `mut`/`esc`/`confined`.

#### 1.2 Parser and syntax nodes

- Parameter node: `syntax/expressions/closures/parameters.ts` (`Parameter = ParameterParts &
  ParameterBinding`; fields `isRest`, `name`, `pattern`, `type`, `defaultValue`). Readings:
  `writtenByReference(node)` ("Whether `node` is written as taking a reference, `&T`"),
  `parameterSite`, `parameterNames`, `typingPattern`. Words belong here as a field (one set for the
  whole parameter, destructured included: `mut esc Point{x, y}`).
- Parsed by `parser/grammar/parts/functions.ts` `parseParameter` (declarations, externs, local fns) and
  separately in `parser/grammar/expressions/lambdas.ts` (both build `kind: 'Parameter'`). Words parse
  before `...`/pattern/name, declining where the next token is `:`/`,`/`)` (a parameter named `mut`).
- `&T`: `parseParameterType` (`parser/grammar/types.ts:174`) is "the one place where `&T` is allowed",
  used for parameter types and tuple items; `parseTupleType` reports `misplacedReference` for `(&T)`;
  `parseFunctionType` reads `qualifiersOf(parseHead(parser, headForms.functionType))` then
  `parseParameterTypes`. Function-type items are `TypeNode | RestType` (`syntax/types/index.ts`
  `FunctionType.parameters`).
- **Words in function types need a node**: `fn(mut A, esc T)` and `Fn<(mut A, esc T), …>` (tuple
  items, since `Fn`'s `Args` is a tuple). The `ReferenceType` parallel is a TypeNode wrapper
  (`{ kind: 'ReferenceType', referent }`); a `WordedType { words, inner }` item would follow it, legal
  exactly where `&T` is (function type items and tuple items read as `Args`).
- Files near the 400-line limit: `parser/grammar/types.ts` (401), `checker/types/written/resolve-type.ts`
  (458), `checker/types/text/type-text.ts` (449), `checker/types/identity/type-keys.ts` (474). Adding
  code there forces folder-izing or `tsm.json` exceptions.

#### 1.3 Binder

- `binder/constructs/types.ts:51` `ReferenceType: (binder, node, scope) => bindType(binder,
  node.referent, scope)`: the binder only walks. No binder logic reads passing. A new type node adds
  one handler; a `Parameter.words` field needs none. (Exhaustive `Handlers` tables over TypeNode kinds:
  binder `types.ts`, `formatter/types.ts`, `checker/types/written/resolve-type.ts`,
  `checker/types/written/patterns/pattern-forms.ts`, `syntax/types/readings.ts`,
  `syntax/types/conditions.ts`, `checker/constructs/declarations/bodies/body-standings.ts`,
  `checker/lookup/lookup.test-kit.ts`: 24 non-test `ReferenceType` mentions in 13 files.)

#### 1.4 Checker types: `Fn`, `Args`, slots

- `FunctionType` (`checker/types/type/index.ts`): `mark`, `send`, `parameters: ParameterSlot[]`,
  `pack?`, `result`; built only by `functionType` (`functions/function-types.ts`), "the only way a
  function type is built, written, inferred or substituted alike". `fnType(args, byReference)` decodes
  `Fn<Args, Result, Kind, Send>`; `byReference` comes from `referenceItems(node)` (written tuple
  syntax) through `typeOfEntity` / `declaredType` (`checker/types/written/names/entity-types.ts`).
- Written function types: `writtenFunctionType` (`resolve-type.ts:195`) sets `reference:
  unparenthesizedType(parameter).kind === 'ReferenceType'`; `referent` (`resolve-type.ts:438`) refuses
  `&` on a tuple that isn't `Fn`'s first argument.
- Declarations: `checker/constructs/declarations/functions/signatures.ts` (`byReference =
  writtenByReference(node)`, `checkPatternParameter(site, node, byReference)` refusing `&` on a
  pattern, `checkGiven` refusing a default on `&`), `parameters.ts` `defaultsBody` (`reference:
  writtenByReference(node)`).
- Lambdas inherit passing from the expected slot already: `constructs/closures/nested-functions.ts:140`
  ("…or else the slot of the expected function type at its position, a reference if the slot …"),
  `lambdas.ts:91,124,165`, `nested-types.ts:75`. **Words inherit through the same slot**: the parallel
  is exact. Inlay hints (`editor/language-service/inlay-hints.ts`) already show lambda parameter types;
  an inherited word could be shown the same way.
- Variance: `form-variance.ts` `formVariance` has roles `parameter` (contravariant), `reference`
  (`same`), `pack`, `result`, `mark`, `send` (covariant). `function-slots.ts` maps
  `slot.reference ? 'reference' : 'parameter'`.
- Printing and keys: `type-text.ts:281` `` `${reference ? '&' : ''}${textIn(printing, type)}` ``;
  `type-keys.ts:339` `` `${parameter.reference ? '&' : ''}${key(parameter.type)}` ``. Words must enter
  both: `fn(T)` and `fn(esc T)` are different types (different fitting), so their keys differ, and
  lowering's instance keys follow type keys (more conversion entries where only words differ).

#### 1.5 Fitting and §6.4's wrapper

- Checker fitting part by part: `checker/types/fitting/fit/parts.ts`, `paired-parts.ts`
  (`matchFunctionParts`, uses `sameArity`). Lowering: `lowering/functions/fits/index.ts` ("A function
  made async where an async function is expected (§6.4) is wrapped as any function converted part by
  part is: a closure of the `wrapping` entry of its pair of types"), `fits/parts.ts`
  (`changesLayout`, `rebuilt`). This is the wrapper the proposal means; it exists. Whether words ever
  need it depends on §0.5's convention decision.
- Spec §6.4 (`docs/spec/06-functions/04-function-types-and-closures.md`): `fn(x: &A)` is
  `Fn<(&A,), Unit>`; "an item written `&T` is a parameter taken by reference, which only an `Fn`'s
  tuple may hold". Nothing about words today.

#### 1.6 Overloads, witnesses, applicability

- `constructs/declarations/functions/clashes.ts:318` `return slot.reference ? 'reference' : 'value'`;
  §6.3 (`03-overloading.md:34–36`): clash "both by value or both by `&`"; `g(x: S)` / `g(x: &S)`
  coexist. Words must map to `'value'` here ("None tells overloads apart").
- `resolution/choosing/binding/applicability.ts:292` refuses a call whose `&` doesn't match the slot;
  words add nothing at the call site (no call-site syntax).
- Witnesses: `resolution/conformance/witnesses/declared-witness.ts:145,188` compare receivers'
  `reference`. "A witness may do less than its requirement" = the same ordered fit as §1.5.
- Extern keys: `lowering/tables/keys/extern-keys.ts` `passingOf` → `'value' | 'reference' | 'rest'`;
  golden `test/golden/extern-keys.txt` (e.g. `/std/prelude.push(&/std/prelude.Array<T>, T)`). Words
  must stay out of extern keys, or the golden (and, after 1.0, stores) change;
  `test/golden/extern-keys.test.ts` guards it.

#### 1.7 Formatter

- `formatter/expressions/index.ts:314` `Parameter` printer (rest, pattern, name, `: type`, default):
  words print first. `formatter/types.ts:101` `ReferenceType: ['&', referent]`; `FunctionType` prints
  `modifiersText(node.qualifiers)`. `formatter/declarations.ts:95–100` prints heads via
  `modifiersAroundMark` (so `confined` prints for free once in `modifierGroups`).
- `test/fmt-corpus.sweep.test.ts` and `providers/edits/formatting.sweep.test.ts` re-format the corpus:
  they cover the new printers once sources use the words.

#### 1.8 VS Code grammar

- `.vscode/extensions/ista/syntaxes/ista.tmLanguage.json` `repository.modifier.match`:
  `\b(shared|sendable|inert|live|ista)\b(?=…(?:fn|struct|const)\b)`; `test/vscode-grammar.test.ts`
  derives heads from `headForms`/`modifierGroups` and checks every contextual modifier highlights in
  any order and stays a name elsewhere. `confined` in a group is then *forced* by that test. Parameter
  words need a new rule (before a parameter's name or a function-type item) and a test of their own;
  the test only knows `keywords`, `modifierGroups`, `headForms`, `conditionRelations`.

#### 1.9 LSP features touching passing

- Completion: `language-service/completion/places/grammar/position.ts` (`inert: (tree, word) =>
  readAsType(tree, word)`, `referenced` position for `&` arguments);
  `completion/presentation/accepted-text.ts:38,90,106` fills `&` from `parametersOf(...).reference`
  when accepting a call. Words add no call-site text.
- Signatures/hover: `language-service/signatures/signatures.ts` prints heads with `modifiersText`;
  hover shows `typeText` (words come for free once type-text prints them).
- Semantic tokens (`semantic-tokens/`), inlay hints: see §1.4.

#### 1.10 `inert fn` end to end (the type-level modifier parallel)

`modifierGroups.send` → `parseHead`/`qualifiersOf` → `FunctionQualifiers.send` → `sendSlotOf` /
`checker/types/type/functions/function-qualifiers.ts` (`Send` slot: `Never` sendable, `Tethered` inert,
`Captures` plain; "recognized by their names, so the printer … reads them too") → covariant `send`
role in `form-variance.ts` → `modifiersOf` for printing. Readers of `inert` elsewhere:
`traits/derived/sendability.ts`, `resolution/applying/captured-sends.ts`,
`rules/lifetimes/analysis/calls/invocation.ts`, `rules/lifetimes/type-facts/type-reach.ts`. For 25B,
rule 3 makes "may reach a disposable = not `Inert`" carried as `Send` into the Definition (stage 1).

### 2. Annotations on externs and std functions

- Declared as plain structs in the `lifetimes` std module (`src/stdlib/lifetimes/lifetimes.ista`):
  `struct Holds<T>` (on an extern struct), `struct Keeps { into: Map<String, Array<String>> }` (on a
  function). Imported by the prelude (`import Holds, Keeps from '/std/lifetimes'`).
- Known by role/name: `foundation/language/well-known/index.ts:138–139` (`holds: { role: 'lifetimes',
  name: 'Holds' }`, `keeps: …`).
- Placement: `checker/rules/annotations/placements.ts` `placements` table (`holds`: extern struct of
  the std only → `holdsOutsideStd`; `keeps`: function of the std only → `keepsOutsideStd`). Checked as
  values in `rules/annotations/index.ts` (banner lists every known annotation).
- Read: `checker/rules/lifetimes/type-facts/externs.ts` (`externHeldOf` reads `@Holds` via
  `checker.annotations.namedOn(declaration, wellKnown.holds)`; `@Keeps` "read by parameter and type
  position, never by name"). Summary side: `rules/lifetimes/summaries/summary.ts` banner: "A native's
  `@Keeps` supplies writes and requirements."
- `@Keeps` already stands on `.ista` functions *with bodies* (`prelude.ista:63` `onAwait`, `:75`,
  `:145`, `:154`, `:159`, `:298`, `:304`, `:383`, `put` at `:603`; `testing.ista:98` `mock`), "on one
  with a body, it stands for the body". 14 uses total. So `@Takes` on `Slot.take` follows an existing
  pattern exactly.
- **Recipe for `@UnboundedSize`, `@Takes`**: struct in `lifetimes.ista`, entry in `wellKnown`, row in
  `placements` (`unboundedSize`: extern struct of the std; `takes`: function of the std), reader beside
  `externHeldOf` in `type-facts/externs.ts`. `Definition`'s `lifetimeOf`
  (`definition/tables/type-facts.ts`, `Lifetime = 'counted' | 'inPlace' | 'plain'`) is stage 1's
  consumer of `@UnboundedSize`.
- `src/stdlib/*/natives.ts` hold implementations keyed by extern key, no claims; claims live on the
  `.ista` declarations.
- Natives needing claims (prelude `extern fn` list, `prelude.ista:533–1029`): `push` (`esc item`),
  `op_setIndex` ×3 (`esc value`; Map's `esc key`), `delete`, `_popLast` (`@Takes`), `slice`
  (`@UnboundedSize` result, already the "fresh top node" claim), `Array.default`/`Map.default`,
  `WeakRef.from` (weak, keeps no strong holder: no `esc`, check), testing's `_bind(target, bound)`
  (`esc bound`), json's memo natives (`_written`, `_remember`), and `confined` on the pure ones. 129
  extern fns across the std (prelude 32, math 30, strings 18, time 11, json 9, regex 7, testing 5,
  crypto 5, runtime 3, random 2, decimal 2, log 1); most take primitives and need only `confined`.
  `@UnboundedSize`: `Array`, `Map` (2 extern structs).

### 3. `clone` and `drop` today

- `clone`: not found (see §0.1). New: a prelude `fn clone<T>(value: T) -> T`, identity in `.ista` today;
  stage 1 makes it install a count. "Of a handle is a warning" needs the type, so it is a checker
  rule, not a declaration property.
- `drop`: keyword (`keywords.ts`), node `Drop` (`syntax/statements`), checked by `checkDrop`
  (`checker/rules/disposal/must-use.ts:101`), uses-after-drop by `checkDropped`
  (`rules/disposal/dropped.ts`). `undroppable` refuses local functions, top-level names, captures,
  **reference parameters** ("it is a reference parameter, whose value is its caller's") and
  transients; **plain by-value parameters are droppable today** when their type may reach a
  disposable. Lowering lets go of none of a borrowed register (`lowering/functions/code-writer.ts:189–197`
  "Lets go of what `registers` own; borrowed ones … own nothing"), so today's drop of a plain
  parameter is accepted and releases nothing. 25B's "drop applies to `mut` and `esc` parameters" is
  therefore a narrowing for plain ones. Measured impact: one drop of a parameter in all `.ista`
  (`test/corpus/holders/invalid-drop.ista:43`, a `&` parameter, already an error).

### 4. §7.1's warning, quick fixes, catalogs

- `letNeverReassigned` (code 5009, severity `warning`) in `checker/diagnostics/index.ts:69`; reported
  by `warnUnchanged` (`checker/constructs/statements/variables.ts:~195`) from `#changed`, filled by
  `noteChanged`; places count a change against the root (`resolution/calls/places.ts` banner: "A change
  counts as the root `let` being changed, so it isn't warned about as never reassigned"). A `mut`
  parameter "never changed" is this rule widened, plus "nor handed over to a holder that changes it",
  which needs the flow/summary (stage 2).
- Parameter immutability: `places.ts` (`immutableKind(owner)`: `'a parameter' | 'a const'`), errors
  5008 `constReassigned` and 5207 `constantChanged` ("'x' is a parameter, so no part of it can
  change."). `mut` makes the parameter a changeable root here; the error should offer `mut` (3 corpus
  files expect 5207: e.g. `test/corpus/values/invalid-parameters.ista`).
- Catalogs: one per phase via `defineDiagnostics` (`foundation/diagnostics/catalog.ts`), blocks in
  `code-blocks.ts` (checker 5000–5999), split by topic files in `checker/diagnostics/` (lifetimes.ts
  has 20 codes). Severity `hint` exists (proposal 22; `conditions.ts:101,124`) — an editor shows it,
  the CLI leaves it out: a candidate for "marks" on a `clone` and its paying write.
- Quick fixes: only `providers/edits/alias-fixes.ts` (`CodeActionKind.QuickFix`, edits from
  `aliasFixesIn`). No diagnostic carries a fix; `argumentsOf` is designed for it but used only by a test
  kit (`check.test-kit.ts:50`). New provider needed (e.g. `providers/edits/diagnostic-fixes.ts` over a
  language-service `fixesFor(diagnostic)` table keyed by code).
- Related: `related` locations (`Diagnostic.related`) can carry "the callee's line" for errors naming
  a callee's opening/keep (rule 5: "A caller's error names the opening, keep or write in the callee").

### 5. `mock` and the fakes

- `src/stdlib/testing/testing.ista:82–131`: `shared struct Mock<F> { _binding, _offer }`, `extern fn
  _bind<F>(target: F, bound: F) -> Int`, `@Keeps{[:]} fn mock<...A, R, M>(target: Fn<A, R, M>,
  replacement: Fn<A, R, M>) -> Mock<Fn<A, R, M>>` whose local `answer(...arguments: A)` does
  `recorded->value.push(arguments)` then `replacement(...arguments)`. `calls` reads them back.
- Fakes: `FakeClock` (`_Clock` shared struct, `:254–310`), `FakeQueue<Q, T, K>` (`:322`), with fields
  of function type whose default lambdas keep values: `send: ista fn(Q, T) -> Unit = fn(queue: Q,
  message: T): _inboxOf(…).send(message)` — a lambda keeping its plain `message` where `fn(Q, T)` is
  expected: rule 4 says it writes `clone(message)` (or the field type becomes `fn(Q, esc T)`).
  `FakeReceipts`, `_Inboxes`, `_Opened` are the private handle types the fit check must allow.
- Not found: any checker special-casing of `mock` (no `wellKnown.mock`). The fit check needs `mock`
  in `wellKnown` (role `testing`) and a call rule comparing the target's and replacement's summaries
  over argument-relative items — and words through the pack `A` (see §0.4).

### 6. Migration scale

#### 6.1 Method

A text scanner (`scan.py`, kept out of the repo) parses every declared `fn` head (multi-line
parameter lists), takes the body by indentation, and classifies each parameter by its written type:
primitive, handle (every `shared`/`sendable`/`live` struct name in all sources plus `Future Inbox Slot
WeakRef Resolver Shared Mock Deferred Holder …`), `&`, function type, type parameter, or value type.
It flags, per value/type-parameter: (a) assigned/opened (`p.x =`, `p.push(`, `&p`); (b) kept (stored
through `->`, into `new Shared{…}`-style handle literals, `send`/`put`/`resolve` arguments, a `&`
parameter's place); (c) `let v = p…` then opened, and locals `let v = src` then opened while `src` is
used after. Separate passes: function parameters referenced inside a nested `fn` (captured, possibly
outliving), `for … in …->…` loops containing a wait, drops of parameters. TS literals were counted with
the repository's own embedder (`scripts/rewrite/sources/typescript/index.ts` `embedTypeScript`).
Heuristic: under-counts keeps through helper calls and over-counts bounded types (see 6.4).

#### 6.2 Inventory

| Where | `.ista` files | lines | `.test.ista` |
|---|---|---|---|
| `src/stdlib` | 41 | 6,811 | 20 |
| `examples/FormBuilder` | 21 | 4,075 | 4 |
| `test/corpus` | 364 | 12,478 | 3 |
| `test/suites` | 9 | 1,717 | 8 |
| `test/regressions` | 10 | 300 | 0 |
| `test/golden` | 18 | 312 | 0 |
| `test/spec-suites` | 1 | 161 | 1 |
| spec fences (`docs/spec`) | 100 fences | — | — |
| TS test literals | 697 files, ~40k literals | ~65k | 5,902 with `fn`, 196 with an opening write |

Functions parsed: 3,191 (200 externs). Parameters: 853 primitive, 529 handle, 92 `&`, 133 function
type, 281 type parameter, 779 value type. `.test.ista` test entries: ~404 `test(` calls in 36 files.
Corpus expectations: 632 `# error:` lines, 228 `# outcome:`, 14 `# panic:` headers in 349 files.

#### 6.3 Counts

| Category | Count | Where | Evidence |
|---|---|---|---|
| (a) a by-value parameter changed or passed by `&` | 0 real (2 are expected-error corpus cases; 13 matches are handle `.set` false positives) | — | §6.1 forbids it today: `test/corpus/values/invalid-parameters.ista:15` `p.x = 2` expects 5207 |
| (a') parameter copied into a local then opened (today's workaround; becomes `clone` or `mut`) | 4 | corpus | `test/corpus/values/semantics.ista:16` `let own = p; own.x = 100`; `copies.ista:30`; `concurrency/spawn-isolation.ista:11` `let mine = cart`; `computed/invalid-computed.ista:56` |
| (b) value/type parameter kept in handle state or a fresh handle | std 9, FormBuilder 4, tests 4 | | `prelude.ista:608` `self->contents = [value]` (`put`), `:431` `into->value = [value]` (resolver `decide` lambda), `:612` `new _Offer<T>{value}`, `inbox.ista:41,91`, `collections.ista:45` `store->entries[reference] = _Entry{value, watch}`, `fanout.ista:48`, `testing.ista:373`; FormBuilder `computed.ista:43,70`, `forms/model.ista:93,280,372` |
| (b) kept through `send`/`put`/`resolve` | std 7 (testing 4), tests 5 | | `testing.ista:350` `….send(message)`, `:354`, `:399`; `fanout.ista:48` |
| (b) kept in a `&` parameter's place | 1 std | | `prelude.ista:880` `self[k] = v` |
| (b) function parameter stored or captured by an outliving closure (`esc f`) | ~25 candidates (std ~10, FormBuilder ~12, tests 3) | | `lifetimes.ista:38` `new Deferred<M>{_run: f}`; `_attempts.ista:42,45`; `prelude.ista:156,161,355`; `prelude.ista:1015` `_cursor(…, item: fn(Int) -> T)` captured by the returned `next`; `testing.ista:106` `replacement` captured by `answer` and bound; FormBuilder `forms/checks.ista` (~10 check factories returning lambdas capturing `on`, `n`, `p`) |
| (c) local `let v = src` opened while `src` is used after | 6 corpus, 1 suite | | `values/semantics.ista:35` `let b = a`, `:45`, `copies.ista:44,51`, `nested-copies.ista:26`, `collections/constants.ista:20` `let copy = primes`; `suites/aliasing.test.ista:30` |
| (c) in TS literals | 17 | | `test/unions/fields-and-keys-through-parts.test.ts` `let y = s`, `narrowing/let-narrowing.test.ts`, `field-privacy.test.ts`, … (mostly bounded struct fields or generic `S`) |
| `->` read bound to a local | std 15, corpus 6, suites 3 | | mostly read-then-reassign *moves* the proposal handles: `prelude.ista:387` `const callbacks = resolution->cancels; resolution->cancels = []`, `:481`, `inbox.ista:110`; and `:105` `const resolvers = waiters->resolvers; _emptied(waiters)` (move through a callee) |
| `for … in …->…` with a wait in the body | 0 | | 7 such loops, none awaits; `prelude.ista:203` `for awaited in waiters->awaited: awaited()` calls stored (unseen) code — a likely demand |
| Iterable `iterate` lambdas | 7 definitions | prelude 3, strings 1, corpus 2, trait 1 | `prelude.ista:993` `_cursor(self.length(), fn position: self[position])` → `clone(self[position])`; Map's `_entryAt`; Range/String: primitives, no clone |
| Parameters dropped | 1 (already invalid) | | §3 |
| TS literal snippets storing through `->` beside a value-typed parameter | 58 | `test/cyclic-programs/index.ts`, `test/lifetimes-soups.sweep.test.ts` | `'ista fn putNext(xs: &Array<Items>, item: Items): xs.push(item)'`, `'ista fn setNext(self: &Node, y: Node): self->next = y'` → `esc item`, `esc y`; the soups *generate* programs, so the generator needs the words |
| Spec fences | 2 | | `07-variables…/01-variables` `verdicts.send(v)`; `06-functions/02-methods…` `self.items.push(item)` |

#### 6.4 Judgment on scale

- The value-type keep count must be filtered by type: only *value types* take words (rule 4); a
  `Point { x: Int, y: Int }` `let own = p; own.x = 100` opens no unbounded node, so it is no copy
  event (rule 1) and asks nothing. Most (a')/(c) hits are such bounded structs: real `clone` demands
  in `.ista` are likely under 10, concentrated in the copy-semantics corpus
  (`test/corpus/values/{semantics,copies,nested-copies,context-call-copies,map-key-copies,part-writes}.ista`,
  `collections/constants.ista`, `suites/aliasing.test.ista`), which test copy-on-write itself and
  must be rewritten to state the new demands, not just patched.
- Generic code is where demands concentrate: "a type parameter counts as containing an unbounded
  node", so the std's generic plumbing (prelude futures/resolvers/slots, inbox, fanout, collections,
  testing) carries most `esc`/`clone`; FormBuilder's generic `computed.ista`/`model.ista` too.
- Goldens: outcomes don't change (clone is O(1) and same-valued; stage 3 changes only what compiles),
  so `test/golden/*.json` should hold; `extern-keys.txt` holds if words stay out of keys. Test-build
  token assertions (stage 1) are what prove it.
- The real cost is iteration: the compiler, not a regex, finds the sites. Planning the migration as
  "turn the demands on behind a flag, run the corpus, fix by partition" beats pre-counting.

#### 6.5 Corpus expectations that change

- 5207/5008 on parameters (3 corpus files) gain a "write `mut`" fix and keep their codes.
- The copy-semantics files above gain `# error:` lines or `clone` calls.
- Lifetimes corpus and soups: `esc` on kept parameters (§6.3 last rows) or new errors.
- `src/compiler/proposal-*-behaviour.test.ts` and checker unit tests embed programs; their count of
  affected literals is bounded by the 196 opening writes + 58 keep snippets above.

#### 6.6 Tooling for the migration exists

`scripts/rewrite/` (`docs/reuse/syntax-and-trees.md` "Migrate a spelling across every source"): a
`Pass` per migration in `scripts/rewrite/passes/<name>/`, run by `npm run rewrite -- <name> --check`,
rewriting every `.ista` module, every spec fenced example the tests read, FormBuilder guides, and every
Istalang literal in TS tests (`scripts/rewrite/repository.ts`; `.gen.ista` regenerated by its
generator). Existing passes: `contexts`, `import-paths`, `marks-as-sets`. A diagnostic-driven pass
(compile, take each demand's quick-fix edit, apply) would reuse the same quick-fix table the LSP
uses: one home for "the fix of demand X", and the migration becomes mechanical.

### 7. False or imprecise proposal assumptions

1. "`clone` … §19: stated up front as an O(1) share" reads as a restatement; `clone` doesn't exist
   (§0.1).
2. "A pack … carries their words, as `Args` does" — packs carry no `&` today; only a written `Fn`
   tuple does (§0.4).
3. "Function types record both words before each item, as `Fn`'s `Args` records `&T`" — true in
   syntax; in the type model `&` is a per-slot boolean with "same or unrelated" variance, so the
   ordered fit is new algebra (§0.3).
4. "through §6.4's wrapper" — needed only if `mut`/`esc` ownership is caller-side; the wrapper exists
   (`lowering/functions/fits/`), but whether it is used is a convention decision (§0.5).
5. "the quick fix inserts `clone` there" — no diagnostic quick-fix infrastructure exists (§0.6).
6. "`drop` (§16) applies to `mut` and `esc` parameters" — plain parameters are droppable today (a
   no-op release); the rule narrows (§3), impact ~0.
7. "§7.1's warning for a `let` never changed covers a `mut` parameter never changed nor handed over to
   a holder that changes it, and one for an `esc` parameter never kept" — the first half is local
   (`warnUnchanged`), the "handed over"/"never kept" halves need stage 2's summaries.
8. Stage 1 (rule 3) cites "a `mut` or `esc` parameter … lets go at its block's end" and the hand-over
   table cites `mut` arguments: stage 1 references words introduced in stage 3. Either the surface
   lands before stage 1, or stage 1 treats every parameter as borrowed and stage 3 adds owned
   parameters.
9. `mut` as "migration": no code changes a parameter today (§6.1 forbids it), so `mut` sites are
   optional rewrites of `let own = p` workarounds; the forced migration is `esc` and `clone`.
10. Ambiguity to settle: whether a type parameter's *own* node counts as unbounded (opened by a field
    write `y.x = 1` on `y: S`) or only "contains" one; 17 TS literal hits (`let y = s; y.x = …` on a
    generic `S`) depend on it.

### 8. Suggested split

Sizes are new/changed production LOC plus tests, rough.

**P3.0 Surface (structural; can land before stages 1–2, no change of meaning)** — ~2.0–2.5k LOC.
Parallelizable internally into three forks after a shared contract commit:
- *P3.0a contract*: `syntax/tokens/words/` (`parameterWords`, `confined` group in `modifierGroups`,
  `headForms`), `Parameter.words`, new `WordedType` item node, checker `ParameterSlot.passing` union
  replacing `reference: boolean` (and `SignatureParameter.reference`). Mechanical refactor across
  ~40 readers; ~600 LOC diff. Must land first (high fan-in).
- *P3.0b syntax*: parser (`parts/functions.ts`, `expressions/lambdas.ts`, `types.ts`), binder
  handler, formatter (`expressions/index.ts`, `types.ts`), VS Code grammar + test, completion words,
  signatures/hover/inlay text. ~500 LOC + tests.
- *P3.0c types*: `resolve-type.ts` (written function types, `Fn` tuple words), `function-types.ts`,
  `form-variance.ts` ordered word position, fitting (`paired-parts.ts`), algebra (`emptiness/`,
  meets/joins of function types), lambda inheritance (`nested-functions.ts`), destructured parameters
  (`signatures.ts` `checkPatternParameter`), type-text/type-keys, overload clashes and extern keys
  ignoring words, witnesses doing less. Packs carrying words (§0.4) is the hard part: ~300 LOC alone.
  ~900 LOC + tests.
- *P3.0d local checks* (no summaries needed): `mut` makes a parameter a changeable root in `places.ts`
  (5008/5207 offer `mut`), `mut` never-changed warning (local half), `drop` on `mut`/`esc` only,
  captured `mut` parameter as a cell (`variables.ts` `noteInCell` path), `confined` placement.
  Lowering: a `mut` parameter is an owned register (the defaults' prologue precedent). ~400 LOC.
- `clone` in the prelude (identity) and `@UnboundedSize`/`@Takes` declared + placed (no readers):
  ~100 LOC, can ride with P3.0d.

**P3.1 Demands (after stage 2's widened Summary)** — ~2–3k LOC: holder invariant over the held-read
predicate, `clone` demand + "unneeded clone" warning, `esc` checked against bodies (keeps from the
summary's effects), `mut` caller cost with lambda substitution, `confined` checked, `esc f` "only
called" syntactic rule, function value leaving a flow, rule 8 claims read, `mock` fit check (needs
`wellKnown.mock`), the native result-freshness claim. Split by rule into 2–3 forks sharing the
diagnostics catalog file split.

**P3.2 Editor (parallel with P3.1 once diagnostic codes are fixed)** — ~500 LOC: a quick-fix table
keyed by diagnostic code over `argumentsOf` (one home, also used by the rewrite pass), a code-action
provider (`providers/edits/`), marks for a `clone` and its paying write (hint-severity diagnostics or
semantic-token modifiers, related locations naming the callee), inlay hints for inherited words.

**P3.3 Migration (after P3.1 compiles the demands, behind a flag; partitions in parallel)**:
- *std natives' claims* (`prelude`, `json`, `testing` externs): ~40 lines, can land with P3.0
  (claims are syntax until P3.1 reads them).
- *std `.ista`*: prelude (futures/resolvers/slots, `iterate` + `_cursor`), inbox, fanout,
  collections, lifetimes, `_attempts`, runtime, testing (fakes keep `clone`s, `mock` records
  `clone(arguments)`, `esc replacement`): ~30–50 edited lines, but the riskiest since every program
  imports it — one fork, first.
- *examples/FormBuilder*: ~20 sites (`esc` on check factories' function parameters, computed/model
  keeps). One fork.
- *corpus + suites + regressions + spec fences*: rewrite the copy-semantics files to the new rules
  (~10 files), `esc` in lifetimes corpus. One fork.
- *TS test literals*: through a `scripts/rewrite` pass driven by the quick-fix table; generators
  (`test/cyclic-programs/index.ts`, `test/lifetimes-soups.sweep.test.ts`) edited by hand. One fork.
Partitions are independent once the std partition has landed (others import the std).

**What can land before stages 1–2 without changing meaning**: all of P3.0 (syntax, types, fitting,
lambda inheritance, `mut` as an owned, changeable parameter that copies on write as any `let` does
under today's sticky mark, `confined` syntax, `clone` as identity, annotation declarations, native
claims as written syntax). Not before stage 2: anything reading summaries (`esc` checked, `mut`
caller cost, `confined` checked, demands, unused-`esc` warning, mock fit). Landing P3.0 early also
resolves §7.8 (stage 1 can then key owned-vs-borrowed parameters on words).

### 9. Risks

- Packs with words (§0.4): touches inference, flattening (`packed`), `Fn` decoding, lowering packs
  (`lowering/calls/packs.ts`). Underestimated by the proposal's "as `Args` does".
- Algebra over ordered words: function-type meets/joins/emptiness are proposal 21 machinery; an
  ordered position is new there (`algebra/emptiness/components.ts` uses `sameArity`).
- Type-key churn: words in `type-keys.ts` split instances that differ only in words; lowering may
  emit more conversion entries (watch compile time and the sweeps).
- 400-line files on the path (§1.2): plan the folder-izing moves into P3.0a.
- Checker time: P3.1 makes nearly every summary non-empty (proposal notes it); the sweeps
  (`*.sweep.test.ts`, completion corpus sweeps) are where it shows.
- Calling convention for `mut`/`esc` (§0.5) must be decided before stage 1's holders land, or
  stage 1 builds a convention stage 3 changes.
