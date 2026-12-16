---
description: raw research — why overloaded statics collapse to one function (lowering entry keys), what a fix touches; read before fixing static overloads
status: active
applies_to: compiler/lowering/tables, compiler/checker
last_updated: 2026-12-17
tags: [overloads, statics, research]
---
# Static overloads collapse (raw scout findings, opus Explore, 6c4390457)

Root cause: lowering. `declarationKey` (`src/compiler/lowering/tables/instances/entry-keys.ts`) groups
overloads by `checker.topLevelFunctions(module, declaredFunctionName(declaration))`, which calls
`bindings.functionsNamed`; the binder leaves statics out of function sets on purpose (`functionSets`,
`binder/module/module-scope.ts`: "static functions belong to their type instead"), so the list is
empty and the `overloads.length === 0 ? name` branch gives every static overload the same key.
`Tables.#keyOf`/`index` (`tables.ts` ~285-297) treat equal keys as one entry; the Definition only
refuses two keys sharing a number, so identical strings pass silently.

Repro (dist CLI, scratch files): `Box.build(n: Int)` + `Box.build()` → `Box.build()` runs the first
declared; Int/String overloads → String call runs Int body (`"s100"` typed as String); static as
value `fn(String) -> String = Box.build` runs the Int body. Checker picks right (5001 when result
type mismatched). Plain top-level overloads correct. Generic + non-generic static overloads correct
only because instance keys append type arguments. Starts `/pkg/b.Box.build(Int)` and
`(String)` both point at the same function.

Checker fine: `staticCandidates`/`staticCandidatesIn` (`checker/resolution/choosing/candidates.ts`),
`StaticFunctions.#index` (`checker/constructs/declarations/functions/statics.ts`) one entry per overload.

Everything spelled via `keys.declaration` collapses: `instanceKey` (`instance-keys.ts`, so instances,
leave-out entries, nested lambdas' bodyKey), `instanceBody.key` (`entry-kinds.ts`, closure `==`),
`start.identity`.

Methods (`fn m(self: Box, …)`) unaffected: top-level functions.

Fix touches: `declarationKey` — a static's discriminator is its position among its module's statics
of the same owner and name. Groupings available: declared spelling over `declaredFunctions(module)`,
or `StaticOwner` (as `StaticFunctions`, clash groups). `Checker` interface (`checker/check.ts:185`)
exposes `topLevelFunctions` only; `staticFunctionsIn` only on `CheckerContext` (`contexts/context.ts:303`).
Seam: one query "the overloads `declaration` is among in its module", for entry keys and clashes.
Guard in `Tables.index`/`#keyOf`: one key from two declarations fails. The `length === 0` fallback
should be a hard invariant. Docs: entry-keys.ts banner, docs/arch/definition.md:177, `topLevelFunctions`
TSDoc, docs/reuse lines on keys.

Tests: `test/conformance/06-functions/04-function-types-and-closures/functions.ista` declares
`Op.scale(Int)`/`Op.scale(String)` but uses only Int (passes by declaration order). No static overload
run test in `test/conformance/06-functions/03-overloading/`. No unit test of entry-keys.ts.

Double standards: three groupings of "statics of one name" (`StaticFunctions.#index`,
`clash-groups.ts` `declaredGroups`, entry keys via binder sets); three overload discriminators (entry
keys by position, caller keys by qualified name + parameter types, start keys by signature
`start-names.ts`). `topLevelFunctions` doc says "declares at its top level" but `functionsNamed`
joins the prelude's overloads (`scopeFunctions`, `binder/link/top-level/index.ts`), so a lone module
function sharing a prelude name gets a `/0` key depending on the prelude.
