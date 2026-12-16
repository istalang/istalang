---
description: raw research (P2) — how the checker closes a function reference with explicit type arguments, and what checking a --start name in a module's scope needs; read before changing start-name resolution
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [research, starts, checker, generics]
---

I traced the whole path. The design rests on two things the code doesn't do. The value path never settles a mark parameter on its own, and none of these functions can run on a node parsed from separate text without new seams. Evidence follows.

## Answer up front

1. **The value path can't settle a mark on its own.** Without an expected function type, `ownChoice` refuses any type parameter that has no written argument and no default (named-functions.ts:284-305). So bare `tick`, or `draw<Approval>` on `<V, K in Persistence>`, gets 5503 ("…use it where a function type is expected") or 5020. It never reaches `headKindSettledAt`, the only code that settles a mark to the calling code's kind.
2. **"Settle as a call from live code" exists only in `instantiate(site, application)` with a `UseSite` whose `codeKind` is `Live`.** The value path does reach `instantiate`, but through `bodySite(context)`. That takes `codeKind` from the body. A constant's value body is always simple code (`Never`), and no `BodyKind` lets you ask for live.
3. **A standalone node fails at name binding.** Binding is keyed by node identity, so a parsed-from-text node resolves to nothing. Body checking must also run inside a checker entry, because a note made outside every entry throws. The only existing way around binding is the desugaring seam `bound()`.
4. **The design's reference to `constantReadingOf` is wrong.** It only reads a constant already declared and checked in the tree (compile.ts:261-284). It has no resolver.

## 1. The path for `f<Int>` used as a value

**Entry point**
- `expressionHandlers.TypeApplication: checkAppliedFunction` (constructs/expressions/expressions.ts:73).
- `checkAppliedFunction(context: BodyContext, node: TypeApplication, expected: Type | undefined): Type` (access/function-values/function-values.ts:101). It calls `namedFunctions(context, node)` and then `checkFunctionValue`.
- Bare names take the same route:
  - `Identifier`: `entityValueType` (access/names.ts:~112).
  - `MemberAccess`: member-access.ts:71.
  - Variants: structs/variants.ts:121.

**Resolving the written type arguments**
- `namedFunctions` (access/function-values/naming.ts:48) does `node.typeArguments.map((argument) => context.resolveType(argument))`.
- `BodyContext.resolveType` → `CheckerContext.resolveType(module: ModuleId, node: TypeNode): Type`.
- That is `ProgramChecker.resolveType` → `#resolvedTypes.get(node, module)` (program-checker.ts:317), an entry table `'resolved types'` → `resolveTypeNode(checker, module, node)` (types/written/resolve-type.ts:143).
- Names go through `namedPathOf(checker.bindings, module, path)` → `bindings.entityOf(module, part)` (names/named-paths.ts:35-38).
- It needs only `CheckerContext` and a `ModuleId`, no body. It must still run inside an entry.

**Choosing a candidate**
- `chosenValue(context, named, shape)` (named-functions.ts:103) tries `chosenFor` first; that needs an expected function shape.
- Without a shape it falls to `loneFunction` → `ownChoice` (:284):
  - `typeArgumentsInapplicability` checks the count. The minimum is every parameter without a default, so marks count (choosing/binding/applicability.ts:200-219).
  - Then `isOpen = given === undefined || (!given.has(p) && p.defaultType === undefined)`. If any parameter is open, it returns `{kind:'none', reasons: []}`.
  - Otherwise it calls `chooseAsValue(checker, [candidate], args, { written })` (choosing/choice.ts:251).
- Written arguments seed the inference as fixed: `new Inference(takes.typeParameters, fitting, writtenFor(takes, written), …)` (applicability.ts:114).

**Instantiating**
- `checkFunctionValue` → `bodySite(context, site)` → `instantiatedValue` → `madeValue` → `instantiate(site, application)` (resolution/conformance/conformance.ts:118).
- From there: `instantiateAt` → `settlingAt` → `headKindSettledAt(site, signature, settlingOf(...))`, then `instantiated(...)` (conformance/settling/instantiated.ts).
- **Defaults:** `settlingOf(...).defaultOf` → `writtenDefaultArgument` → `substitute(checker.defaultTypeOf(parameter), earlier)` (types/inference/complete.ts:35-53, types/written/type-arguments.ts:87-107). This is settle.ts rule 5, applied after the bounds-based rules.
- **Marks:** `headKindSettledAt` (conformance/settling/kind-settling.ts) wraps `defaultOf`: `settling.defaultOf(key, found) ?? (key === head.declaration ? codeKind : undefined)`. It applies only when the head's kind is one of the function's own type parameters standing for one kind (`isOneKind`) and `site.codeKind !== undefined`.
  - The kind comes from the **caller's code kind** (`UseSite.codeKind`), not from the expected type.
  - An expected type bounds the mark earlier, through `inference.expect(gives, result)`.
  - The written default comes before the code kind.
- **Unsettled parameter:** `completeInference` returns `open`, and `instantiated` reports `cannotInfer` (5100).

**Bounds and their diagnostics**
- `instantiated` → `witnessesOf` → `argumentWitnesses(argument, parameterBounds(...), goals)` (conformance/parameter-bounds.ts).
- Goals are `rootGoalsAt(site)` (witnesses/root-goals.ts:68). Reports go to the site:
  - holds both kinds;
  - not one member (`reportNotOneMember`, types/fitting/member-arguments.ts);
  - traits: 5101 `notConforming`, or 5134 `unmetCondition`.
- Choosing failures:
  - `reportUnchosen` → `explain` (5020 `typeArgumentCount`, among others);
  - 5503 `functionValueUnchosen`;
  - 5507 `functionValueMisfit`;
  - 5508 `typeArgumentsOnValue` (diagnostics/closures.ts, calls.ts, index.ts:124).
- Kind conflicts: `markMaking` (resolution/applying/call-kinds.ts:112).
- Key arguments: `checkKeyArguments` in `recordedValue`.
- Bounds on types nested inside a written argument (`wrap<Box<Socket>>`) are **only noted** (`noteConstraints` → `checker.noteCheck`). They run later, in the module check's `NotedChecks.checkNoted(module)`, which walks `entries.notesReached()` (constructs/declarations/noted-checks/index.ts).

**Recording the result**
- `recordedValue` → `context.calls.recordValue(site, callMade(application, instantiation))` puts it in `CheckedBody.functionValues` (surface/body/checked-body.ts:125).
- `callMade` (resolution/choosing/calls-made.ts) is what builds `{kind:'function', function, typeArguments, witnesses, binding, origins}`.

**Closing witnesses (constants)**
- `Computation.#namedFunction` (rules/computation/index.ts:161-176):
  ```ts
  const { typeArguments, witnesses } = closedFunctionCall(named, closingIn(enclosing), checker);
  computed({ kind: 'function', code: { kind: 'named', call: { ...named, typeArguments, witnesses } } })
  ```
- `closedFunctionCall(call, within: Closing, program: Closer)` (surface/calls/witness-closing/index.ts:113). At top level `closingIn(undefined)` substitutes nothing; it only resolves computed or keyed requirements through `closedInside`.

## 2. What it needs, and whether it works on standalone nodes

**Context it needs**
- The value path needs a full `BodyContext`: `report`, `calls.recordValue`, `entityOf`, `resolveType`, `codeKind`, and `locals.settledNow`, which `bodySite` uses.
- A body comes only from `ProgramChecker.#checked(module, kind, …)` (private). It is reached through:
  - `#checkValue(module, value, declared?, within?)` (program-checker.ts:275);
  - `ConstantChecks`' `checkValue` seam. Its only public use is `CheckerContext.namedValueType(module, name: Identifier): Type`, which is keyed by `Identifier` only and returns only the type. It is not on the `Checker` surface (check.ts).
- `BodyKind 'value'` code kind comes from `ownScopeOf` (wiring/body/body-kinds.ts):
  - no `within` → `simpleKind` (`Never`);
  - a context constant → ista;
  - `within` a function → that function's kind.
  
  **There is no option for "live code".**
- `instantiate` itself needs only a `UseSite` (`checker`, `report`, `instantiates`, `seeksWitness`, `codeKind?`, `settled?`), built with `useSite(checker, module, at)` plus a `codeKind`.
- `callWithTypes(checker, candidates, typeArguments: Type[], site?)` (resolution/applying/silent-choice.ts:46) already does choose-with-given-types + `instantiate` + `callMade` with no body. It uses call semantics (`choose`, undecided arguments, per arity).

**Problems with nodes parsed from separate text**
- **Binding.** `Linker.boundNameOf` reads `links.resolved.get(name)` / `links.local.entities.get(name)`, keyed by node (binder/link/index.ts:127). A fresh `Identifier` gets `undefined`.
  - Workaround seam: `bound(name, entity)` plus `withSynthesizedNames` (checker/contexts/synthesized.ts), used by desugarings (desugaring/ranges.ts:61).
  - String lookups exist to fill it: `bindings.topLevelNamed(module, name)`, `namespaceMember`, `functionsNamed`.
  - `visibleFunctions` already uses `topLevelNamed(module, callee.text)` (named-candidates.ts:19).
- **Entries.** A note outside every entry throws: `#current() ?? unreachable('A note was made or read outside every entry.')` (foundation/structures/memo/entries/index.ts). `#checked` uses `entries.tentatively`. So the new check must be its own entry table, like `#namedValues` in constants.ts.
- **Spans.** `spanIn` throws `'A span was read through a tree that does not hold its segment.'` (syntax/tree/positions.ts). The standalone entry's diagnostics must be converted with the snippet parser's `SegmentBases` (`parser.segments`). They must never reach `ModuleChecks.diagnosticsOf`. They should also be filtered: `notesFrom(key)` collects notes from every entry read, transitively.
- **Noted checks.** `'meets'`/`'instantiates'`/`'witness'` notes for module M run only inside M's module check (`checkNoted`, private `#notedChecks`). A standalone entry would silently skip nested-type bounds and type-match reductions.
- **Tree walks degrade safely.** `holdersOf` gives `[]` and `parentOf` gives `undefined` (resolve-type.ts:401 `passedItem`, `nestedConditionAt`, conditions.ts `atNestedPosition`). `resolveType` entries keyed by fresh nodes work but are never taken over by later revisions.

## 3. Existing checks outside a module's tree
- **Desugarings:** checker-built nodes (`synthesized`, `bound`). They borrow written spans and are checked inside a body.
- **Editor completion:** `placeholderChecker` (editor/language-service/completion/placeholder/check.ts). It re-parses the whole module text with a placeholder and builds `checkProgram(withTree(program, module, tree), { previous, tentative: true })`. The snippet becomes part of a replaced module tree; no out-of-tree node is checked.
- **No-body calls with resolved `Type`s:** `callWithTypes` / `silentCall`, used by json-forms.ts:182/387 and structs/literal-fields/items.ts:251.
- **Name checked as a value of its own:** `namedValueType`, for `typeof`, on in-tree identifiers.
- **Name-by-string helpers:** `constantReadingOf` / constant checks, `topLevelConstant`, `namesDeclaration` (lowering/tables/keys/names.ts:66), `Checker.topLevelFunctions(module, name)`, `standardNames`.
- **Nothing else:** no REPL, and no test-runner or annotation path that checks text from outside a tree.

## 4. Bare `tick` for `K async fn tick<K in Persistence>()`
- **No expected type, live code or constant:** `ownChoice` sees K as open → `none` → 5503. The code kind is never consulted.
- **Expected function type:** `chosenFor` → `instantiatedValue` expects the result type (`Future<Int, Live>`), which fixes K. Conformance shows this: `takesLive(two)` works in ista code (09-marks/.../invalid-function-values.ista).
- **Expected type that leaves K unbound:**
  - In live code K settles to `Live` via `headKindSettledAt`.
  - In a constant the value body's code kind is `simpleKind = neverType` (code-kinds.ts:25). K becomes `Never`, which the member check refuses (member-arguments.ts).
- **Calls:** `tick()` settles by the caller's code kind, as `twice(summed)` does in mark-generic-entries.ista.

## 5. Parsing a snippet
- The only production entry parses whole modules: `parse(source, scanned, previous?)` with `scan(source)` (parser/parse.ts).
- For a snippet, the pieces exist but are exposed only in a test kit (`parseAs`, parser/parse.test-kit.ts:54):
  - `createParser(source: SourceText, scanned, reading?)` (parser/grammar/index.ts:49);
  - `parser.expression(minLevel = 'coalesce')`, `parser.type()`, `parser.typeArguments()` (which starts at `<`) (parser.ts:211-245).
- What it needs:
  - `createSourceText(path, text)`;
  - `scan(source)`, which uses slash-goal resolution;
  - trailing junk detected as `scanned.tokens.length - 1 - parser.cursor.index`;
  - diagnostics from `scanned.diagnostics` and `parser.diagnostics`.
- Spans are anchored to a fresh `{kind:'module'}` segment at base 0. Its bases are in `parser.segments`.
- `wrap<Int>` parses as a `TypeApplication` only if every name in the brackets is cased as a type and `endsTypeArguments` holds (grammar/expressions/postfix.ts:52).
- **Qualified spellings don't parse as expressions or types:** `/pkg/views.Approval.render`, or a key like `/pkg/m.wrap</pkg/m.Approval>`.

## Duplication and missing seams
- **Three "choose + instantiate with given type arguments" paths:** the value path (`ownChoice`/`chooseAsValue`), `callWithTypes` (call semantics), and witness choosing. Only the value path reads `TypeNode`s and reports through a body.
- **No way to check a value body as live code**, and no public "check this expression in module M and give me its `CheckedBody`".
- **The count rule requires marks to be written:** `draw<Approval>` → 5020. P1's implicit binder will be counted too unless P1 excludes it in `typeArgumentsInapplicability` / `writtenFor`.
- **Name semantics differ:** `namesDeclaration` matches any of the program's own modules by string or qualified name. A reference in the entry module's scope sees only what that module can see.
- **No host crossing at value sites:** `bodySite` is not `hostSite`, so Encodable/Decodable imply Sendable there (contexts/use-site.ts:31-37, 137).