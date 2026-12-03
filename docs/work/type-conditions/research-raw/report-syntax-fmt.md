---
description: evidence for sizing proposal 22's syntax and formatter work — formatter printer tables, comment placement and test style; the checker→formatter facts seam (formattingOf, formatCheckedModule); condition printing in messages and hover; how braces, `struct`, contextual words and declarations parse; editor/LSP and VS Code grammar dependents; how spec examples are tested
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, research, parser, formatter, editor, lsp, spec-examples]
---

# Parser, formatter and printer seams for proposal 22 — evidence

Branch `type-conditions` at `752c358ad`. Lines = `wc -l`. Reference counts from `tsm refs` (tests included unless "non-test"). "Observed" = run through `parse` in a scratch script. Parser sites already in `report-code.md` §1.2 are not repeated. No design advice.

## 1. Formatter

### 1.1 Entry and seam
- `src/formatter/format.ts` (294): `formatTree(tree, anyGroupings = new Map())` :210; `formatModule(tree, anyGroupings)` :249 → `formatCheckedModule(tree, () => ({ anyGroupings }))`; `formatCheckedModule(tree, checked: () => FormattingFacts)` :257 (disabled banner → text as is; syntax diagnostics → `undefined`; else `formattedWithin(tree, 100, checked())`); `formatSource`, `formatText`, `formatTextWithin(text, width)` :290 (hover; empty groupings).
- One exhaustive `printers: Printers<SyntaxNode>` :64 spread from 9 family tables + `Identifier` (prints `facts.replacements.get(node) ?? node.text`), `Missing`/`Invalid` unreachable. `Printers<N> = Handlers<Printer, N, [], Doc>` (`printer.ts` :68): a new node kind fails to compile until printed.
- `Printer` (`printer.ts` (68) :32-63): `tree`, `width`, `facts`, `print`, `withComments`, `leadingOf`, `trailingOf`, `dangling`, `danglingAbove`, `hasDangling`, `commentsIn`, `extentOf`, `inBrackets`. A printer sees only its node; parent context only via `printer.tree` (`parentOf`), unused by type/declaration printers today.
- `FormattingFacts` (`printer.ts` :22-27): `anyGroupings` (required), `replacements?: ReadonlyMap<Identifier, string>`, `module?: string`.

### 1.2 Printers of condition-bearing nodes
| Node | Printer | File :line | Prints |
|---|---|---|---|
| `TypeParameter` | declarationPrinters | `declarations.ts` (223) :211 | variance, `...`, name, ` in U`, `constraintsAfterIs`, ` = D` |
| `RequiredAssociatedType` | declarationPrinters | `declarations.ts` :178 | `type K`, ` in U`, `constraintsAfterIs` |
| after `is` | `constraintsAfterIs` | `types.ts` (154) :141 | `' is ' + join(' & ')`; 4 refs / 2 files |
| `StructConstraint` | typePrinters | `types.ts` :89 | `struct` if `fieldList` is `{}`, else `struct { … }` |
| `FieldTypeEntry`/`FieldConstraintEntry`/`OtherFields` | typePrinters | `types.ts` :93-98 | `f: T` / `f` + `constraintsAfterIs` / `[_]` |
| `StructType` | typePrinters | `types.ts` :57 | braces only (banner: "braces are the one spelling"); indented field block prints as braces |
| `MappedField` | typePrinters | `types.ts` :82 | `[F in U]: T` via `TypeParameter` printer |
| `InferType` | typePrinters | `types.ts` :76 | `'infer ' + print(parameter)` |
| `TypeMatch`/`TypeCase` | typePrinters | `types.ts` :77-81 | `match S:` + indented cases |
| `AnyType` | `anyDoc`/`takenTraitsOf` | `types.ts` :110-126 | call-like; bare split by `facts.anyGroupings`, else as written |
| trait members | `TraitDeclaration` → `members(...)` | `declarations.ts` :190, :76 | by member kind: `FunctionDeclaration`, `RequiredAssociatedType`, `FieldDeclaration` |
| `FieldDeclaration` | typePrinters | `types.ts` :58 | `name: type`; one kind for anonymous-struct fields and trait fields, so trait field → getter can't dispatch by kind |

- Struct/shared/extern struct/enum/trait printers (`declarations.ts` :129-197) repeat `spacedDeclaration(annotated([word, named(...), members(...)]))`.
- Hand-listed kind sets a new declaration kind must join (silent on miss): `comment-placement.ts` :196 `itemLists`, `layout/item-lines.ts` :36 `spacedKinds`. Bracket standing: `layout/brackets.ts` :44-45 (`StructType`, `StructConstraint` → braces), :77 (`MappedField`).

### 1.3 Comments
- `comments/comment-placement.ts` (318): Prettier-style by enclosing node and neighbouring children; no per-kind rule for type parameters, constraints, entries, cases. Per-kind inputs: `itemLists` :196 (incl. `TraitDeclaration`), `itemSeparators` :208, `brackets.ts` standings.
- Every placed comment must print: `formattedWithin` throws `unreachable` on the first unprinted (`format.ts` :230-233). A rewrite dropping a node (`T: _`, `case _ extends C:`'s `_`) must print its comments; precedent: imports merging (`leadingOf`/`trailingOf`/`danglingAbove`, `imports.ts`). A binder's `:` is a token, not a node.

### 1.4 Tests
- Acceptance (`docs/work/done/m6-m7/formatter.md` :57-67): idempotent; tree kept (`dump(parse(format(x))) == dump(parse(x))`); comments kept; width; whitespace-insensitive. `architecture.md` :566 "idempotent and preserves the tree"; format row :469 lists exceptions (imports, struct value braced/indented, bare `any`/`keyof`).
- `format.test-kit.ts` (163): `formattableInputs` = corpus + clean spec examples; `roundTripOf` compares `dumpAsFormatted` trees, sorted comments, `formattedAgain`. `dumpAsFormatted` normalizes exceptions by viewing nodes (`asFormatted`: `Parenthesized` → inner, `IndentedValue` → literal). `formatTree` gets no facts, so the sweep never exercises a fact-driven rewrite.
- `format.test.ts` (393) :13 acceptance `it.each`; fast-check over generated inputs (:29 braced blocks; :71 `typeTree` from `parser/grammar/type-precedence.test-kit.ts` (166)). Others: `formatText(x) == x` + `roundTripOf`. No snapshots in formatter or parser grammar tests.
- Facts built by hand in tests: `type-operators.test.ts` :47 `formattedTaking`; `imports.test.ts` :47. Producer side tested in checker (`checker/types/written/type-operators.test.ts` :143). `cli/commands/fmt.test.ts` end to end.
- Formatter test lines with constraint syntax: `format.test.ts` 9, `type-operators.test.ts` 1, `item-breaks.test.ts` 1, `comments/comments-edge.test.ts` 1. Brace struct types: `compressed-forms.test.ts` :52, :56 (`data: { v: Int }` in a struct), `format.test.ts` :85, :95, :108 (mapped), `item-breaks.test.ts` :16-17, `comments/end-of-line-comments.test.ts` :41.

## 2. Checker → formatter seam
- `compile.ts` :89 `anyGroupingsOf` = `anyGroupingsIn(bindProgram(program), id, tree)`; :94 `formattingOf` → `{ anyGroupings, replacements: aliasReplacementsOf(...), module: id }`, return type inferred (compiler can't import `FormattingFacts`).
- Callers: `cli/commands/fmt.ts` :62 (whole project as one program); `editor/language-service/workspace.ts` :119 `formattedText` (loaded module → `formatCheckedModule(…formattingOf…)`, else `formatModule`), used by `lsp/providers/edits/formatting.ts`.

| Fact | Type, home | Producer | Layer | Key |
|---|---|---|---|---|
| bare-`any` grouping | `AnyGroupings = ReadonlyMap<AnyType, number>`, `syntax/types/constraints.ts` :25 | `anyGroupingsIn`/`anyGroupingOf` (`checker/types/written/any-grouping.ts` (61) :45/:20): `nodesUnder`, per name `bindings.entityOf(module, lastName(path))` + `namesTrait` | binder only | `AnyType` node |
| alias respelling | `ReadonlyMap<Identifier, string>` | `aliasReplacementsOf` (`alias-rewrites/index.ts` (162) :151) | checker | `Identifier` node |
| module | string | id | — | — |

- Keys are node identity in `programModule(program, id).tree`, the same tree that supplies comments; incremental reuse keeps nodes (architecture.md :466).
- `anyGroupingOf`'s other caller is the checker (`resolve-type.ts` :356 `writtenAny`): fmt and checker share one "which names are traits" derivation.
- No program holding the module (`formatModule`, `formatText`, `formatTextWithin`, hover): empty groupings, no replacements; written form kept.
- Operand kind per condition: `namesTrait`/`namesType` (`binder/entities/index.ts` (116) :89/:84); `TypeEntity.declaration.kind` tells trait/struct/alias/type parameter; braces vs `struct {…}` are syntax. The binder binds only a path's first name, qualifying via namespaces and enums (`local-binder.ts` :218-221, `qualifies` :70), so `K.Key`'s last name has no entity (→ keep written form). Rule 3's rewrites need either no fact (`and`/`or` → `&`/`|`, `case _ extends C`, `T: _`, `<T: in S>`, trait `x: T` → getter) or only "operand name is trait/shape/type" (`extends C` → bare, `within U` → bare, `infer V: X` → keyword form); none needs the checker's conditions record. A new fact type would sit beside `AnyGroupings` in `syntax/` and join `FormattingFacts`, `formattingOf` and `formatTree`'s parameters (today positional `anyGroupings` only).
- `architecture.md` :469 names the seam; :474 says LSP formats "by `formatTree`" (code: `formatCheckedModule`).

## 3. Type printer and condition text
- `checker/types/text/type-text.ts` (455, cohesion root `tsm.json` :92): `textsOf` :152; `anonymousText` :369 → `struct { a: T }`; `mappedText` :362 → `{ …, [F in K]: V }`; `anyText` :137; `constraintText` :286 (trait constraint, trailing own-`Self` dropped); `parameterText` :378.
- `checker/types/parts/struct-constraint.ts` (131): `structConstraintText` :113 → `struct` / `struct { a: T, b is C, [_] is D }` (`ruleText` :121); `constraintSetText` :129 → `A & struct { … }`.
- Message users: `shortfalls/index.ts` :228 (own `ruleText`), :288; `shortfalls/associated-types.ts` :94; `wiring/body/reported-fits.ts` :92-93; `surface/calls/witness-closing.ts` :225; `met-instantiations/index.ts` :117. Templates naming old spellings: `parser/diagnostics.ts` :202 (2035), :272 (2036), :279 (2058), :284 (2057), :294 (2027), :17 (2081 requirement); `checker/diagnostics/struct-keys.ts` :11, :50; `checker/diagnostics/calls.ts` :21.
- Hover `hover/index.ts` (345) :184 `shownText` = `writtenAndNamedText` + `' is ' + shownConstraintsOf(type).map(constraintText).join(' & ')`, traits only (`lookup.ts` :95): struct constraints, member unions, defaults never show. Declaration hover code goes through `formatTextWithin` (`hover-code.ts` (144)). Signature help (`signatures.ts` :49) prints type-parameter names only. Inlay hints use `typeText`.
- Extern keys spell types apart (`definition/keys/extern-key.ts` :112, already `struct { … }`).

## 4. Parser

### 4.1 Braces and `struct` (observed)
- `grammar/types.ts` (406): `typeParselets` :68 maps `'{'` and `struct` to `parseStructType` :383 → `afterStructKeyword` (`parts/types/structs.ts` (187) :46: optional `struct`, requires `{`) → `StructType`; node keeps no record of which (`syntax/types/structs.ts` banner). `x: struct { a: Int }`, `x: { a: Int }`, `Array<{a: Int}>`, `type A = struct {}`: all `StructType`, clean.
- Indented field block under a struct field → `StructType` too (`parseFieldBlock` :184; banner :6-7). Proposal 22 doesn't mention it.
- Mapped entry is a `StructType` field (`parseMappedField` :82).
- Struct constraint read only by `parseStructConstraint` (`parts/types/constraints.ts` (160) :99) at `struct`, from: after `is` (`parseConstraint` :95); a case pattern (`declarations/type-matches.ts` (77) :64: `struct` → constraint else `parser.type()`, so `case { a: Int }:` is a `StructType`, observed); a bare `any`'s first name (`types.ts` :353, reported 2036). A constraint-only entry inside a `StructType` is read and reported 2035 (`startsConstraintEntry` :131).
- `struct` consumed at: structs.ts :48 (types, literals, patterns), constraints.ts :100; lookahead types.ts :107, :352, type-matches.ts :64, heads.ts :57, declaration.ts :87, type-declarations.ts :279.
- `_` as a type parses as `NamedType` `_` (observed).
- 32 `parser.type()`/`parseType()` calls in 16 non-test files. Type arguments `parseTypeArguments → parser.type()` (types.ts :268), shared by case patterns; no "condition allowed" mode. Precedents for read-anywhere, judged-by-place: `&T` (types.ts :31-37, reported outside parameters) and `infer` (`matchPlaceOf`, `syntax/types/type-matches.ts` :30).
- Joining: `parseJoined`/`parseMeet` (constraints.ts :65, :84) read `&`; `|` read and reported once (2058/2057), placeholder stands in.
- Trait members: `parseTraitMember` (`type-declarations.ts` (289) :277): head → `parseFunction(…, 'trait')`, `type Name` → `parseRequiredAssociatedType` :144, else `parseField`. A trait getter is reported 2081 (observed; `functions.ts` :54-56, :103).

### 4.2 Contextual words
- `syntax/tokens/words/keywords.ts` (77): 32 `keywords`; 16 `contextualWords` :48 (`export type from sendable inert shared live ista gives takes new transient get by any infer`), scanned as identifiers, matched by text.
- Position lists in `grammar-words.ts` (137) (`declarationWords` :59 incl. `type`), `type-words.ts` (40) (`typeWords` :11, `varianceMarkers` :35). Parser tables typed both ways against them (`word-parselets.ts` (51): `StartParselets`, `WordParselets`, `wordParseletAt` :38); completion offers the same lists.
- Precedent for `shape`: `declaration.ts` :59 `type: (parser) => (namedNext(parser) ? parseTypeAlias(parser) : undefined)` (`namedNext` :149); in member lists `declaresType` (type-declarations.ts :113). Adding `shape` to `contextualWords` + `declarationWords` makes the typed table fail to compile until it has a parselet. `gives`/`takes` are the precedent for keyword-only-before-a-binder (`eatVariance`, `declarations/type-parameters.ts` (77) :65).
- Corpus names: `shape` 55 non-comment lines (`stdlib/time/time.ista` :237-326, `test/suites/functions.test.ista` :39); `within` `stdlib/testing/testing.ista` :128-130; `extends` 0; `exactly` comments only.

### 4.3 Declaration kinds
- `Declaration` union `syntax/declarations/index.ts` :83; `TraitDeclaration` (syntax `type-declarations.ts` :32; `TraitMember` :30). Parse: `parseTrait` :208 (member segments when a header item), `parseStruct`/`parseStructFrom` :52/:62, shared `parseMembers` :244.
- Exhaustive over `Declaration` (compile error until joined): `syntax/items.ts` `placeOf` :71; binder `declarationHandlers` (`binder/constructs/declarations.ts` :214); checker `declarationHandlers` (`checker/constructs/declarations/declarations.ts` :236); formatter `declarationPrinters`; `outline/symbols.ts` `SymbolsOf` :65; `completion/presentation/entity-items.ts` `typeKinds` :62; `entity-types.ts` `typeOfEntity` switch :46.
- Hand lists naming `TraitDeclaration`: `comment-placement.ts` :203, `item-lines.ts` :42, `fitting/member-arguments.ts` :109, `syntax/declarations/type-parameters.ts` :59, `reading/declaring-node.ts` :62, `completion/placeholder/index.ts` :397. Incremental reuse special-cases trait members (`parser/incremental/reuse.ts` :142, :167, :240). 59 non-test files mention `TraitDeclaration`.
- Tables over `TypeNode` a new type-position node must join: binder `typeHandlers` (`binder/constructs/types.ts` :30), checker `typeHandlers` (`types/written/resolve-type.ts` :100), `covers` (`written/patterns/pattern-forms.ts` :68), formatter `typePrinters`.

### 4.4 Reference counts
`TypeParameter` 241/73 files; `.memberOf` 31/22 (non-test: binder 3, checker 12, parser 4, syntax 1, formatter 1); `.constraints` 17/16 (binder 2, checker 6, parser 4, syntax 1, editor 1, formatter 1); `.defaultType` 24/19; `RequiredAssociatedType` 39/13 (`.memberOf` 9/6, `.constraints` 6/6); `ConstraintNode` 19/8; `StructConstraint` 13/7; `FieldConstraintEntry` 3/2 (`.constraints` 6/6); `FieldTypeEntry` 3/2; `AnyGroupings` 10/4.

### 4.5 Parser tests
Constraint syntax: `grammar/types.test.ts` 8 (:183-193, :315-317), `list-separators.test.ts` 4, `layout/item-breaks.test.ts` 3, `declarations.test.ts` 2, `statements.test.ts` 1. Brace struct types: `list-separators.test.ts` :91, `declarations.test.ts` :163, `literals/indented-values.test.ts` :267. Diagnostics tied to old syntax: 2027, 2035, 2036, 2057, 2058, 2081 (requirement).

## 5. Editor / LSP / VS Code
| Feature | File :line | Reads today | Changes |
|---|---|---|---|
| completion, types | `completion/places/type.ts` (79) :24-79 | `asksForTrait`: traits only under `AnyType` or in `TypeParameter`/`RequiredAssociatedType`/`FieldConstraintEntry` `.constraints`; `offeredTypeWords` drops `struct` ("written `{…}`", banner :4-6) | bare `T: ‸` takes traits, shapes, types; `extends`/`within` operands differ; offer `struct` |
| completion, declared names | `declared-name.ts` :119-150 | trait holder offers `type` + `headForms.requirement` | getter requirements, shape members |
| completion words | `grammar-words.ts`, `type-words.ts` | one list for parser + completion | new words appear once listed |
| entity kinds | `entity-items.ts` :62 | exhaustive | shape entity |
| hover | `hover/index.ts` :184 | `' is '` + traits | spelling; shapes, unions |
| hover code | `hover-code.ts` | formatter, no facts | syntax-only rewrites apply, fact ones don't |
| signature help | `signatures.ts` :49 | names only | none |
| semantic tokens | `semantic-tokens.ts` :76-80; `name-types.ts` :72-110 | contextual word without a name node → `keyword`; partial `rolesOf` | new words highlight as keywords automatically; shape needs a role; no role for `RequiredAssociatedType`, `AssociatedType`, constraint entry fields (→ `variable`) |
| outline | `outline/symbols.ts` :132 (assoc type shown as `field`), `folding.ts` :109 | exhaustive | shape declaration |
| rename | `navigation/rename.ts` :263 (constraint entry names), :277 `sharesShape` (old "shape" = `StructType`) | | shape entries, rename |
| declaring node | `reading/declaring-node.ts` :55-72, `completion/placeholder/index.ts` :386 | hand lists | shape declaration |
| LSP format | `lsp/providers/edits/formatting.ts` | `workspace.formattedText` | new facts via `formattingOf` |

- VS Code `.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`: `declaration` `\b(struct|enum|trait)\s+Name`; `contextual`: `type Name … =`, trait `type Key (is …)?$` (matches `\bis\b`), `infer`, `gives|takes`, …; `keyword` holds exactly the 32 reserved words.
- `test/vscode-grammar.test.ts` holds: reserved keywords (exact set), primitives, head modifiers, `get` head. Contextual words aren't held: `shape`/`extends`/`within`/`exactly` fail no test unless reserved.

## 6. Spec examples in tests
- `test/corpus/spec-examples.ts` (162) reads every fence in `docs/spec/**/*.md` (recursive, sorted) and `docs/guide.md`: `document`, `section` (nearest heading title), `line`, `form` (module/statements/fragment via info string), `elided`. New section files picked up with no test edit. 110 examples: 66 module, 29 statements, 15 fragment.
- Consumers: `parser/parse.test.ts` (modules parse clean; statements only top-level report; fragments well nested; fast-check broken-text totality); `formatter/format.test.ts` acceptance; `checker/check.test.ts` :289 `uncheckedExamples` 23 entries keyed `${sectionKey} #${n}` (ordinal among the section's clean module examples) with allowed codes, "only shrinks" + "only existing keys" asserted; `check-totality.test.ts`; `binder/bind.test.ts` :287; `syntax/tree/tree.test.ts`; `scanner/scan.test.ts`.
- By heading title: `specCode()` 9 calls / 5 files, all §20.1–20.3 (`cli/commands/test.test.ts` :172, `run-host.test.ts` :308-334, `bind.test.ts` :267, `test/golden/subjects.ts` :172); golden key `${document} § ${section}` (`subjects.ts` :104).
- Breakers: an example no longer parsing/checking clean; a renamed heading; an example added/removed before a listed one in its section (shifts `#n`). Inline prose isn't tested.
- Examples with the changing syntax (regex): `is` constraint 9 examples / 6 sections (Cheat sheet, 5.2, 8.2, 19.1, 20.1, guide 2.5); `is struct` 4 (Cheat sheet, 5.2, guide 2.5); `case struct` 1 (4.6); brace struct type 9 / 7 (Cheat sheet, 4.6, 5.2, 6.1, 10.5, guide 2.3, 2.5); trait declarations 9 / 8 (Cheat sheet, 2.3, 5.2, 8.2, 8.3, 16, 19.1, guide 2.5); member `in` 8 / 7 (Cheat sheet, 5.2, 8.1, 10.5, 19.1, 20.1, guide 2.6).
- `scripts/rewrite/` (`npm run rewrite -- <pass> [--check]`) rewrites `.ista`, Markdown fences (`sources/markdown.ts`) and TS test strings (`sources/typescript/`); passes: contexts, host-futures, import-paths, kind-marks, kinds.

## 7. Flags
- DRY: two `ruleText`s with different output — `checker/types/parts/struct-constraint.ts` :121, `checker/resolution/conformance/shortfalls/index.ts` :227.
- Double standard: condition text in three homes — `type-text.ts` :286, `struct-constraint.ts` :113/:129, `hover/index.ts` :187.
- Double standard: `anonymousText` `struct { … }` vs `mappedText` `{ … }` (`type-text.ts` :369/:362).
- Double standard: `formatTree(tree, anyGroupings)` vs `formatCheckedModule(tree, () => FormattingFacts)` (`format.ts` :210/:257).
- DRY: ` in U` + `constraintsAfterIs` twice (`formatter/declarations.ts` :178, :211).
- DRY: five declaration printers repeat one shape (`formatter/declarations.ts` :129-197).
- DRY: `genericKinds` Set mirrors the `GenericDeclaration` union (`syntax/declarations/type-parameters.ts` :47-62).
- DRY: two hand lists of name-declaring kinds (`reading/declaring-node.ts` :55, `completion/placeholder/index.ts` :386).
- Silent-miss sets: `comment-placement.ts` :196, `item-lines.ts` :36.
- Double standard: semantic tokens give struct-type fields `property` but constraint entry fields and associated types no role (`name-types.ts` :72-110).
- Doc drift: `docs/reuse/syntax-and-trees.md` :39 lists `parseTraitsOfAny`, which is module-private (`parts/types/constraints.ts` :47).
- Doc drift: `architecture.md` :474 "LSP formatting by `formatTree`" vs `formatCheckedModule`.
- Dead code: orphan TSDoc "A shape as written…" (`type-text.ts` :348).
- Over 400 lines: `type-text.ts` 455, `parser/grammar/types.ts` 406, `parser/grammar/patterns.ts` 445, `parser/parser.ts` 461.
- Old-sense "shape": `rename.ts` :277-282 `sharesShape`, `formatter/types.ts` banner.
- Proposal gap: indented field-block sugar (`structs.ts` :6-7, :184) has no braces; proposal 22 is silent on it.
