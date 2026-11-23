---
description: Inventory of direct type-algebra clients, raw reads, and the boundaries they require. Read before tightening dependency and consumer checks.
owner: compiler
status: active
applies_to: checker, lowering, definition, editor
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [type-algebra, consumers, boundaries]
---

# Who reads the algebra

At `ce74b76a`, 51 production files outside the algebra directory import directly from it. Forty-nine are in the checker and two in lowering. A second route is an injected `TypeRules` or `Fitting` object, often behind a field/lookup query. A third is direct pattern matching on the type model. A guard restricted to engine imports misses both.

## Ownership of raw reads

Paths beginning with `types/`, `rules/`, `surface/`, `wiring/`, `constructs/` or `resolution/` are relative to the checker.

| Readers | Decision and treatment |
|---|---|
| `types/algebra/{index,inclusion,descriptors,emptiness,components,samples,questions,constructors-of,layout,recursion,keys,measures,algebra-rules,basic-sets}` | Set construction and normalization, set questions, descriptor/search budgets, samples and uniform type projections belong here. Identity and the type model are lower layers. An algebra function must still receive its program-dependent rules. |
| `types/type/{index,type-children,computed-types,value-guarantees}`, `types/identity/type-keys`, `types/text/type-text` | These own the union variants, decomposition, as-written rebuilding, canonical keys or display. A representation switch is intrinsic. Keep canonical and written child order, alias identity, recursive back-references and precedence. |
| `types/inference/{through-parts,relate}`, `types/fitting/fit/index`, `types/parts/{literal-types,widening,type-parts}` | The duplications are positive descent and recognition of deferred forms. Found rigid meets try a part, differences expose a positive side, and an expected difference can supply a literal hint. Reading the *excluded* literal under tupling is different from reading a positive guarantee. Retain polarity, trial/commit, literal preservation, and what gets widened. |
| `types/traits/{fields/field-types,fields/field-reads,fields/writes,known-requirements,known-constraints,sendability}`, `types/properties/{finiteness,value-walk}` | Field availability, legal writes, guaranteed constraints, sendability and finiteness have different combination rules. Read structure from a shared decomposition. Keep exact vs bounded layout, exclusions and diagnostic refusal reasons. The words `meet` and `difference` in write refusals describe a result, not a fresh kind check. |
| `resolution/choosing/choice`, `surface/witness-closing`, `resolution/conformance/shortfalls/index` | Label a meet-provided requirement where it originates. Ranking and closing need its semantic origin. Shortfalls already consume a bounded layout and must retain its parts for explanatory diagnostics. The captured field named `meet` there is legitimate. |
| `types/written/pattern-types`, `constructs/patterns/{walk,exhaustiveness}` | Positive and excluded case spaces come from the algebra. Move the judgement in `coverJudged`. In `outside-values:outsideShape`, the exclusion list can select the difference path while preserving the current order with recursive unfolding and cycle checks. Keep the row matrix, guards, array lengths and witness rendering in patterns. `remainingOf` also asks the matrix about a whole member that algebra alone cannot decide. |
| `resolution/type-matches/{type-match-patterns,type-matches}` | A structural match and its refinement fallback are ordered. Retry on a *definite no* only. The refined view is the literal base or a difference’s positive side. A meet has no single replacement of this sort. Preserve the first matching case, member bindings and unreduced uses. |
| `wiring/program/program-type-rules`, `wiring/body/facts/instantiation`, `src/compiler/lowering/{declared-types,functions/fits,flow/operations,tables/type-table}` | Wiring supplies queries, declarations, checker entries and actual substitutions. Concrete layout is derived after instantiation. A cautious `mayHold(…, 'holds')` keeps an optional flow branch. Type-table rejection of an unresolved form is a stage invariant. Results of validation, CFG edges and Definition indices are distinct obligations. |
| `rules/boundary/json-forms`, `surface/json-form`, `src/compiler/lowering/synthesized/boundary/{decoder,encoder}` | A boundary JSON form has its **own** difference variant. A decoder must validate exclusions even where runtime representation erases them. An encoder/decoder variant is not a checker `Type.kind` leak. Preserve the serialized form and acceptance of JSON values. |
| Parser and syntax type forms, formatter, `src/definition/extern-key`, lowering’s `tables/extern-keys`, diagnostics, language-service lookup/completion | Source spelling, precedence, literal text, diagnostics and external keys have their own contracts. The editor normally consumes checker lookup. A textual search for these words also finds AST nodes, field names and diagnostic tags. A lexical ban would incorrectly recruit them into the engine. |

## Answer reads and the consumer guard

- `types/written/pattern-types.ts:245–261` explicitly detects budget on emptiness **or** whole inclusion before reporting 5381. Its owner becomes the algebra judgement. A pending meet must still be carried to instantiation.
- `resolution/type-matches/type-match-patterns.ts:122` tests exact rejection before refinement. `resolution/type-matches/type-matches.ts:313–316,354` propagates a budget-only unreduced use or a still-open result. Provide named narrowing operations for these questions, including the branch whose input also contains reduced/unmatched variants.
- `types/algebra/emptiness.ts` inspects a negative answer to keep a result pending if it depends on open atoms. `types/type/answers.ts` owns precedence, negation, folds and the final decision at each explicit budget reading. Other matches on the strings “pending” or “budget” include unrelated diagnostics, compiler entries and type-match stop reasons.
- `test/type-consumers.test.ts` guards only five enumerated locations and searches raw text, including comments. Its reach excludes most of the readers above and all Answer-kind tests. Widen it to executable, typed checker `Type` and `Answer` discriminants, identity checks and exhaustive table entries in affected layers. Use the repository’s TS parser/checker or an equivalent typed inspection. Require every exception to identify the operation that owns the semantics. Negative controls should reject a new raw read in an ordinary consumer and accept an AST type printer, JSON-form visitor, result tag and a comment. Preserve the existing field-query checks.

A boundary is useful when it answers the caller’s actual question. Adding an `isMeet` wrapper to every current branch would satisfy a text scan while leaving the algebra distributed in exactly the same places.

## Direct import inventory

Each entry below is a production `.ts` module from the review tree. The module suffix is omitted. The scan resolves relative static `from` imports, including type-only imports. It lists engine imports and four commonly used adjacent contracts. Labels are the actual imported module within `types/algebra/`, or `TypeRules`, `Answer`, `guarantees`, and `Fitting` for the adjacent contracts. This is a reproducible floor on callers. Semantic readers in higher-level completion, check, lowering and code generation are accounted for above and in the end-to-end checks.

Outside the engine, 118 modules import at least one listed surface. The counts overlap across surfaces.

| Imported surface | Files |
|---|---:|
| `Fitting` | 46 |
| `TypeRules` | 45 |
| `index` | 36 |
| `Answer` | 22 |
| `questions` | 12 |
| `algebra-rules` | 8 |
| `guarantees` | 8 |
| `constructors-of` | 4 |
| `recursion` | 3 |
| `layout` | 3 |
| `measures` | 1 |

### `src/compiler/checker/`

- `check` — `Fitting`, `TypeRules`

### `src/compiler/checker/constructs/`

- `closures/returns` — `Fitting`
- `declarations/aliases/recursive-bodies` — `recursion`
- `declarations/functions/clashes` — `Answer`, `questions`
- `declarations/layout/index` — `TypeRules`
- `expressions/access/indexing` — `TypeRules`
- `expressions/access/optionals` — `index`
- `expressions/collections/collections` — `Fitting`
- `expressions/collections/literals` — `Fitting`
- `expressions/structs/literal-fields/index` — `Fitting`
- `expressions/structs/struct-comprehensions` — `index`
- `loops/field-passes` — `TypeRules`, `index`
- `patterns/exhaustiveness/outside-values` — `constructors-of`
- `patterns/exhaustiveness/remaining` — `Answer`, `index`, `questions`
- `patterns/exhaustiveness/shapes` — `TypeRules`, `constructors-of`, `index`
- `patterns/walk/covers` — `constructors-of`
- `patterns/walk/kinds/alternatives` — `algebra-rules`, `index`
- `patterns/walk/kinds/comparisons` — `Fitting`
- `patterns/walk/kinds/references` — `Fitting`
- `patterns/walk/kinds/struct-fields` — `TypeRules`
- `patterns/walk/members` — `index`
- `patterns/walk/parts` — `algebra-rules`, `index`
- `patterns/walk/selections` — `algebra-rules`
- `patterns/walk/takes` — `algebra-rules`, `constructors-of`, `index`
- `statements/assignments` — `Fitting`

### `src/compiler/checker/contexts/`

- `body-context` — `Fitting`
- `context` — `Fitting`
- `pass-views` — `TypeRules`
- `passes` — `TypeRules`

### `src/compiler/checker/lookup/`

- `lookup` — `guarantees`

### `src/compiler/checker/resolution/`

- `applying/argument-fit` — `TypeRules`
- `calls/equality` — `Answer`, `Fitting`, `TypeRules`, `questions`
- `calls/resolve/explanations` — `Fitting`
- `choosing/applicability` — `Fitting`
- `choosing/choice` — `Fitting`, `TypeRules`, `measures`
- `choosing/named-functions` — `TypeRules`
- `choosing/specificity` — `Fitting`
- `conformance/declared-witness` — `Answer`, `questions`
- `conformance/met-instantiations/index` — `Fitting`
- `conformance/never-traits` — `Answer`, `questions`
- `conformance/shortfalls/index` — `TypeRules`, `guarantees`
- `conformance/trait-objects` — `Answer`, `questions`
- `conformance/union-traits` — `Answer`, `TypeRules`, `index`, `questions`
- `type-matches/type-match-patterns` — `Answer`, `index`
- `type-matches/type-matches` — `Answer`, `index`, `recursion`

### `src/compiler/checker/rules/`

- `agreement` — `Fitting`, `index`
- `computation/forms` — `Fitting`
- `flow/build/flow-builder` — `Fitting`
- `lifetimes/dispatch` — `Fitting`
- `parametricity/flow-uses` — `Fitting`

### `src/compiler/checker/surface/`

- `checked-body` — `Fitting`, `TypeRules`

### `src/compiler/checker/types/fitting/`

- `as-is` — `Answer`, `TypeRules`, `layout`, `questions`
- `fit/any-entry` — `Fitting`
- `fit/index` — `Answer`, `TypeRules`, `questions`
- `fit/literal-advice` — `algebra-rules`, `index`
- `fit/parts` — `Fitting`
- `fit/reshaping` — `Fitting`
- `join` — `Fitting`, `TypeRules`, `index`
- `member-arguments` — `TypeRules`
- `part-pairs` — `TypeRules`
- `unwrapped` — `Answer`, `TypeRules`, `index`

### `src/compiler/checker/types/identity/`

- `recursive-types` — `TypeRules`

### `src/compiler/checker/types/inference/`

- `binding` — `Fitting`
- `equal` — `Answer`, `index`
- `fillings` — `Fitting`, `TypeRules`
- `infer` — `Fitting`
- `notes` — `Answer`
- `relate` — `Answer`, `Fitting`, `index`
- `settle` — `TypeRules`
- `settled-bounds` — `TypeRules`
- `system/index` — `Answer`, `Fitting`
- `system/rules` — `Answer`, `Fitting`, `index`
- `system-reading` — `Fitting`
- `through-parts` — `Answer`
- `variables` — `Fitting`

### `src/compiler/checker/types/marks/`

- `function-kinds` — `TypeRules`

### `src/compiler/checker/types/parts/`

- `literal-types` — `TypeRules`, `algebra-rules`, `index`
- `struct-constraint` — `TypeRules`
- `substitution` — `TypeRules`, `index`
- `type-parts` — `TypeRules`, `index`, `recursion`
- `widening` — `TypeRules`, `index`

### `src/compiler/checker/types/properties/`

- `value-walk` — `guarantees`

### `src/compiler/checker/types/traits/`

- `any-types` — `index`
- `constraint-implication` — `Answer`, `questions`
- `data-kind` — `index`
- `disposable` — `guarantees`
- `fields/field-reads` — `algebra-rules`, `guarantees`, `index`
- `fields/field-types` — `guarantees`, `index`
- `fields/writes` — `guarantees`
- `known-constraints` — `TypeRules`, `guarantees`, `index`
- `member-bounds` — `index`
- `struct-keys` — `index`

### `src/compiler/checker/types/type/`

- `computed-reduction` — `TypeRules`
- `form-variance` — `TypeRules`
- `type-rules` — `Answer`

### `src/compiler/checker/types/written/`

- `key-types` — `TypeRules`
- `pattern-forms` — `index`
- `pattern-types` — `Answer`, `algebra-rules`, `index`, `questions`
- `resolve-type` — `index`
- `type-match` — `TypeRules`

### `src/compiler/checker/wiring/`

- `body/body-checker` — `Fitting`
- `body/conflicting-uses` — `Fitting`, `TypeRules`
- `body/facts/instantiated-fits` — `Fitting`
- `body/facts/instantiation` — `TypeRules`, `layout`
- `body/facts/joined-body` — `TypeRules`
- `body/facts/pass-joins` — `TypeRules`, `index`
- `body/open-locals` — `Fitting`
- `body/reported-fits` — `Fitting`, `TypeRules`
- `program/program-checker` — `Fitting`, `TypeRules`
- `program/program-kinds` — `TypeRules`
- `program/program-type-rules` — `Fitting`, `TypeRules`, `index`, `questions`

### `src/compiler/lowering/`

- `context` — `Fitting`
- `declared-types` — `layout`
- `flow/operations` — `Answer`, `Fitting`, `index`
- `flow/places` — `TypeRules`
- `functions/fits/index` — `Fitting`
- `functions/fits/parts` — `Fitting`
- `functions/index` — `Fitting`

## Indirect reads of checker rules

An additional 63 production modules without any listed direct import access a property named `typeRules` or `fitting`, or destructure one of those names. These sites pass the checker’s rules along, use higher-level operations or inspect their result. The inventory uses executable text with comments removed. The name `fitting` alone cannot prove a type, so this is a list to inspect when changing a contract. Ordinary indirect clients should keep using their higher-level operation.

| Directory under `src/` | Additional modules |
|---|---|
| `compiler/checker/constructs` | `closures/lambdas`, `closures/nested-types`, `closures/value-calls`, `declarations/functions/functions`, `declarations/variance-markers`, `expressions/access/names`, `expressions/collections/empty-collections`, `expressions/collections/joining-literals`, `expressions/control/control`, `expressions/expressions`, `expressions/literals/tuples`, `expressions/method-receivers`, `expressions/operators/operators`, `expressions/postponed`, `expressions/structs/literal-types`, `expressions/structs/structs`, `patterns/walk/index`, `patterns/walk/kinds/arrays`, `statements/variables` |
| `compiler/checker/contexts` | `holding-body` |
| `compiler/checker/desugaring` | `deferred-calls` |
| `compiler/checker/lookup` | `key-denotations`, `members` |
| `compiler/checker/resolution` | `applying/applied-call`, `applying/call-kinds`, `calls/collection-functions`, `calls/places`, `calls/resolve/index`, `calls/resolve/written-expectations`, `choosing/keyed-indexes`, `conformance/admits`, `conformance/conformance`, `conformance/kind-settling`, `conformance/met-instantiations/witness-bindings`, `conformance/parameter-bounds`, `conformance/shortfalls/associated-types`, `conformance/trait-calls`, `type-matches/implied-constraints`, `type-matches/reduction-requirements` |
| `compiler/checker/rules` | `computation/index`, `disposal/disposal`, `flow/build/implicit-calls`, `flow/build/parts`, `lifetimes/externs`, `lifetimes/lifetimes`, `open-agreement`, `placeholders`, `testing` |
| `compiler/checker/surface` | `reach`, `wait-calls`, `witness-closing` |
| `compiler/checker/types` | `inference/complete`, `inference/system/fixing`, `properties/value-kinds`, `traits/associated-types`, `traits/common-entry-rules`, `traits/constraints`, `traits/object-safety`, `written/entity-types`, `written/named-types`, `written/type-arguments` |
| `editor/language-service/completion` | `places/patterns/pattern` |
| `editor/language-service/signatures` | `signature-help` |
