---
description: research for context parameters (proposal 24, keeping `transient`) — the syntax side, how function declarations, function types and lambdas parse and print, every consumer of their parameter lists, the clause precedents, and the duplication a `using(...)` clause would hit; read before planning the parser, syntax, binder and formatter work
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [research, context-params, parser, syntax, formatter]
---

# Context parameters: syntax research

All paths are under `src/` unless stated. "Probe" means a scratch script that ran `scan`/`parse`
(`compiler/parser/parse.ts`) on the text shown.

## 1. Parsing today

### Function declaration
`compiler/parser/grammar/declarations/functions.ts`, `parseFunction`:

```ts
const hasParameters = cursor.at('(');
const parameters = hasParameters ? parseParameters(parser) : missingParameters(parser);
const callerAt = hasParameters ? callerPlace(parser, { isExtern, isLocal }) : undefined;
const returnType = cursor.eat('->') === undefined ? undefined : parser.type();
const { value: body, doc, headerEnd } = parseFunctionBody(parser, form, start);
```

- **Slot:** between `callerAt` and `returnType`. `callerPlace` must keep running *before* the
  clause: it places the empty `__caller` node at the end of the written parameters
  (`implicit-callers.ts` banner: "Its nodes are empty, at the end of the written parameters").
- A header may stand alone (trait requirement, extern, alias), so a next-line `using(v) { … }`
  statement must not be read as the clause. Probe: `fn main():\n  fn f()\n  using(v) { 1 }` parses
  today as a header then a call; the clause must be gated on the head's line (`continues`, below).

### Lambda
`compiler/parser/grammar/expressions/lambdas.ts`, `parseLambda`:

```ts
const parameters = parseLambdaParameters(parser);
const returnType = cursor.eat('->') === undefined ? undefined : parser.type();
parser.expect(':');
```

- `parseLambdaParameters`: `(` → shared `parseParameters`; a bare name → a hand-built `Parameter`
  literal (`fn x: x > 0`); else `reportExpected("'(' or a parameter name")`.
- **Slot:** between `parseLambdaParameters` and `->`. Decide whether the bare form takes a clause
  (`fn x using(V): …`); simplest is no, then the formatter's bare check needs `using === undefined`.

### Function type
`compiler/parser/grammar/types.ts`, `parseFunctionType` (dispatched from the `fn`/`async` start
parselets and `parseModifiedFunctionType` for `sendable|inert|live|ista fn`):

```ts
const qualifiers = qualifiersOf(parseHead(parser, headForms.functionType));
const parameters = parseParameterTypes(parser);
const returnType = cursor.eat('->') === undefined ? undefined : parser.type();
```

- `parseParameterTypes`: `parseDelimited(parser, '(', …)` of `parser.parameterType()` or
  `parseRestType` (`...A`). Marks (`inert fn`) are the head's, read by the shared
  `parts/heads.ts` `parseHead`, so a clause doesn't touch them.
- **Slot:** between `parseParameterTypes` and `->`. The return type is a whole type
  (`fn() -> A | B`), so the clause must precede `->`, as the proposal has it.

### Trailing lambdas (§6.5)
`compiler/parser/grammar/expressions/trailing-lambdas.ts`: `braceParselet` (`g { … }`),
`shortFormParselet` (`g f(x)`), `parseDeclaredTrailing` (`g fn(x): …`).

- **The provider needs no parser change.** Probe: `const k = using(v) { work() }` and
  `using(v) work()` parse with no diagnostic today (`using` is a camelCase head, `canTakeTrailing`).
- `parseDeclaredTrailing` reports `trailingFnWithoutParameters` for a declared trailing lambda with
  zero parameters ("a lambda taking none has the one spelling `{ … }`"). `g fn() using(v: V): …`
  would hit it; decide whether a clause counts (keeping the rule is zero code).
- A block lambda (`BlockLambda`, `blockLambda()` in `syntax/expressions/closures/lambdas.ts`)
  writes no parameters and would write no clause either: it gets its context from the expected
  type, which is the checker's job (`checker/constructs/closures/lambdas.ts`).

### One parameter-list parser or three?
Two list parsers and one hand-built literal:
- `parseParameters` (`parser/grammar/parts/functions.ts`), shared by declarations and lambdas:
  words, patterns, defaults, rest, `&T`.
- `parseParameterTypes` (`parser/grammar/types.ts`), function types only: types, `&T`, `...A`.
- `parseLambdaParameters`'s bare-name branch builds a `Parameter` object by hand.

Probe, current errors:
- `fn f(x: Int) using(v: View?) -> Int: x` → "Expected ';', a line break or the end, found name 'using'."
- `type E = fn() using(View?) -> Int` → same.
- `const g = fn() using(v: View?): 1` → "Expected ':', found name 'using'."

### Is `using` reserved or used?
Not found anywhere as a word of the language:
- Not in `keywords` or `contextualWords` (`compiler/syntax/tokens/words/keywords.ts`).
- No `.ista` under `src/`, `test/`, `examples/` uses `using` (grep `-w using`: only English prose in
  TS comments, test names and `docs/spec` prose).
- Not in `.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`, not in
  `test/vscode-grammar.test.ts`.

To read it as a clause word, add it to `contextualWords`: `Parser.atWord(word: ContextualWord)`
(`parser/parser.ts:320`) is typed by that list. Side effects of the list:
- `editor/language-service/semantic-tokens/semantic-tokens.ts:79`: an identifier the binder didn't
  name is coloured `keyword` if contextual; a resolved `using(...)` call keeps its function colour.
- `compiler/scanner/regex.ts:24-27`: a `/` after a contextual word is read as `'context'`, not
  `'regex'`; check `using / 2` or `using /re/` still scan as before (a name `using` is rare).
- VS Code grammar: contextual words aren't derived, each has a hand rule plus a test (see
  `implements`: grammar line 87-93, test "highlights `implements` on a struct's or an enum's
  head…"). `using` needs a rule like `\)\s*(using)\s*\(` and one test.

## 2. Syntax nodes and consumers

### Nodes (`compiler/syntax/`)
- `declarations/functions.ts` `FunctionDeclaration`: `isConfined, isExtern, isGetter, qualifiers,
  mark, owner, name, typeParameters, parameters: (Parameter|Invalid)[], caller: Parameter|undefined,
  returnType`, plus `Annotatable`, `Documented`.
- `expressions/closures/lambdas.ts` `DeclaredLambda` (`form: 'declared'`): `qualifiers, name,
  parameters: (Parameter|Invalid)[], returnType, body: Expression`; `BlockLambda`
  (`'braces'|'short'`): `parameters: readonly []`, `returnType: undefined`, `body: Block`;
  built only by `blockLambda()`.
- `types/index.ts` `FunctionType`: `qualifiers, parameters: (TypeNode|RestType)[], returnType`.
- `expressions/closures/parameters.ts` `Parameter`: `words, isRest, type, defaultValue` and a
  binding `{name, pattern}`; helpers `parameterNames`, `defaultValuesOf`, `writtenByReference`…

### Flag on `Parameter` vs a separate list
A separate field, not a flag. Evidence:
- **Precedent:** `FunctionDeclaration.caller` is an implicit parameter kept in its own field
  "so what reads a head as written, or asks for its last parameter (a rest, a trailing lambda),
  never meets it" (`syntax/declarations/functions.ts:41-45`, `implicit-callers.ts` banner). Context
  parameters have the same need: `callbackLast`, rest-last, trailing-lambda-last, named-argument
  completion (`editor/language-service/completion/places/call-argument.ts:97-103`) and signature-help
  slots (`signatures/call-at.ts:93`) all index `parameters` positionally.
- A flag would make every positional reader filter it out (punning one list for two meanings).
- `FunctionType.parameters` are `TypeNode`s, not `Parameter`s, so a flag couldn't reach them anyway.

**Recommended shape (least code):** one node kind for all three holders, e.g.
`UsingClause extends NodeOf<'UsingClause'> { entries: (ContextParameter | Invalid)[] }` with
`ContextParameter extends NodeOf<'ContextParameter'> { name: Identifier | undefined; type: TypeNode }`,
held as `using: UsingClause | undefined` on `FunctionDeclaration`, `DeclaredLambda` and
`FunctionType` (`BlockLambda.using: undefined`, set in `blockLambda()`).
- One entry grammar for all three (`name: Type` or `Type`; `identifier ':'` lookahead decides), one
  parser, one printer, one binder case. A function type reports a name; a declaration requiring a
  name is a checker/parser rule of one line.
- Not reusing `Parameter`: it carries words, patterns, defaults and rest, each needing a "not here"
  diagnostic in the clause.
- A node of its own (not a bare list field) gives the clause a span for diagnostics (proposal rule:
  two of one type "are a compile error") and a home for dangling comments in `using()`:
  `formatter/layout/lists.ts` `bracketed` uses `printer.dangling(owner)`, which can't tell two empty
  bracket lists on one owner apart.
- **Spec simplification to surface:** proposal 24 names entries in declarations and lambdas and
  forbids names in types. Allowing an unnamed entry in a declaration too (`fn read() using(View?)`,
  passing it on without reading it; Kotlin's `_`) makes the three clauses one grammar with no
  per-holder rule.

### Traversal
No change: `compiler/syntax/tree/traversal.ts` `fieldChildrenOf` reflects over a node's fields
("Adding a node kind therefore needs no traversal change"). Header reuse
(`parser/incremental/reuse.ts:139-146`) needs none either; it special-cases only the parser-added
`caller`.

### Consumers to touch
Readers of the three nodes' `parameters`/`returnType` (tsm refs, tests excluded). **Must handle**
a new field:

| File | Why |
|---|---|
| `compiler/parser/grammar/declarations/functions.ts` | parse the clause |
| `compiler/parser/grammar/expressions/lambdas.ts` | parse the clause |
| `compiler/parser/grammar/types.ts` | parse the clause |
| `compiler/parser/grammar/expressions/trailing-lambdas.ts` | only if a clause should satisfy `trailingFnWithoutParameters` |
| `compiler/syntax/declarations/functions.ts`, `syntax/expressions/closures/lambdas.ts`, `syntax/types/index.ts` | the field; `blockLambda()` sets `undefined` |
| `compiler/syntax/tokens/words/keywords.ts` | `using` in `contextualWords` |
| `compiler/binder/constructs/declarations.ts` `bindFunction`/`bindParameters` | declare named entries in the function's inner scope, bind entry types |
| `compiler/binder/constructs/types.ts` `FunctionType` handler (l.54-62) | bind the clause's types |
| `compiler/checker/types/written/resolve-type.ts` `writtenFunctionType` (l.205) | resolve the clause into the checker's function `Type` |
| `compiler/checker/constructs/declarations/functions/signatures.ts` | signature's context list (beside `takenParametersOf`, l.400) |
| `compiler/checker/constructs/closures/lambdas.ts` | a lambda's clause from its expected type; its written one |
| `compiler/checker/constructs/declarations/bodies/body-standings.ts` `functionTypeParts` (l.105) | the clause's types are written positions too |
| `compiler/syntax/types/conditions.ts` `holdsPosition` (l.330) | `FunctionType` children at a nested position |
| `formatter/declarations.ts` `functionDoc`, `formatter/expressions/index.ts` `declaredLambdaDoc` (+ `lambdaParameters` bare check), `formatter/types.ts` `FunctionType` printer | print the clause |
| `formatter/expressions/index.ts` (expression printer table) or `formatter/types.ts` | a printer for the new node kind(s) (the tables are `Printers<Kind>`, exhaustive) |
| `formatter/layout/brackets.ts` `standings` | `UsingClause: () => 'brackets'` (one line), since its own parens enclose its entries |
| `.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`, `test/vscode-grammar.test.ts` | highlight rule + test |

**Display, not syntax, but on the same path:** `compiler/checker/types/text/type-text.ts`
`functionPartsIn` (`) -> ${…}` tail) and `editor/language-service/signatures/signatures.ts` (l.122,
`) -> …`), which hover, signature help, completion and the implements-stub fix all print through.

**Exhaustive kind tables that fail to compile until the new kind is listed** (whichever of them
key by syntax node kind; confirm with `tsc` once the kind exists): `syntax/types/readings.ts`
(l.52, a `Record` of type kinds, only if the clause node joins `TypeNode`/`TypePart`),
`checker/types/written/patterns/pattern-forms.ts` (same condition), formatter printer tables.

**Unaffected** (read `parameters` positionally; a separate field keeps them as is):
`syntax/declarations/function-roles.ts`, `syntax/declarations/field-defaults.ts`,
`checker/constructs/declarations/functions/parameters.ts`, `checker/rules/**` readers
(`kinds/data-kinds.ts`, `kinds/signature-kinds.ts`, `boundary/host-boundary.ts`, `reach/index.ts`,
`lends/call-lends.ts`, `lifetimes/call-graph/groups.ts`, `callers/caller-keys.ts`,
`flow/function-code.ts`, `testing/index.ts`), `checker/types/marks/function-marks.ts`,
`lowering/synthesized/boundary/**`, `alias-rewrites/index.ts`,
`editor/language-service/{inlay-hints.ts, completion/places/*, signatures/call-at.ts}`,
`editor` outline/semantic tokens (names come from the binder). These matter later only where
context arguments must be appended (lowering, call checking), which is not syntax.

## 3. Formatter printers

- Declaration: `formatter/declarations.ts` `functionDoc` (l.107-128): header is
  `[words, owner., name<T>, bracketed(printer, node, ['(', ')'], node.parameters), returnType ? [' -> ', print(returnType)] : '']`.
- Lambda: `formatter/expressions/index.ts` `declaredLambdaDoc` (l.59-69) and `lambdaParameters`
  (l.42-56, the bare `fn x:` form); block forms in `formatter/expressions/trailing-lambdas.ts`.
- Function type: `formatter/types.ts` `typePrinters.FunctionType` (l.71-76); `readsOn` (l.199)
  treats a function type with a result as reading on into what follows (unchanged by a clause
  before `->`).
- List layout: `formatter/layout/lists.ts` `bracketed`/`commaList`; where line breaks may stand:
  `formatter/layout/brackets.ts` `standings` (`FunctionDeclaration`/`FunctionType`:
  `listedIn(parent.parameters, child)`, `Lambda`: `lambdaStanding`).

## 4. Similar optional clauses

- **`where` (proposal 30): not implemented.** Status "draft with open questions"; no `'where'`
  word or node in `src/` (grep: only English "Where" in comments). It targets the `implements`
  clause, not parameter lists; nothing to share.
- **`implements` / `extends` head clauses (proposal 29), implemented:**
  `parser/grammar/declarations/type-declarations.ts` `parseHeadClause`:
  ```ts
  if (!(parser.atWord(word) && continues(parser))) { return undefined; }
  parser.cursor.advance();
  return parseCondition(parser);
  ```
  Stored as a bare `ConditionNode | undefined` field (`implements`, `extends`), the word not kept;
  `syntax/declarations/type-declarations.ts` `headClauseOf` reads either. **Copy the guard**
  (contextual word + `continues`, `parser/grammar/layout/item-breaks.ts:98`) plus
  `cursor.kindAt(1) === '('`; don't copy the bare-field storage (no span or dangling-comment home).
- **`__caller`** (`implicit-callers.ts`): the precedent for parameters kept apart from the written
  list and appended where a call fills them (`takenParametersOf`), see §2.
- **`get`** before a function's name (`parseGetterWord`): a contextual word gated by lookahead.

## 5. Duplication a clause would multiply

1. **Signature tail parsed three times.** `cursor.eat('->') === undefined ? undefined : parser.type()`
   at `declarations/functions.ts:75`, `expressions/lambdas.ts:29`, `grammar/types.ts:325`. A
   clause added the same way is a fourth thrice-repeated line. Fold into one
   `parseSignatureTail(parser) → { using, returnType }` called after each holder's own list.
2. **Signature tail printed three times.** `node.returnType === undefined ? '' : [' -> ', printer.print(node.returnType)]`
   at `formatter/declarations.ts:122`, `formatter/types.ts:75`, `formatter/expressions/index.ts:65`.
   One `signatureTailDoc(printer, node)` (clause + `->`) for all three.
3. **Missing `(` reported three ways:** `missingParameters` (`reportExpected("'('")`, declarations),
   `parseParameterTypes` (same text, inline), lambda (`"'(' or a parameter name"`).
4. **Hand-built `Parameter` literal** in `parseLambdaParameters` (bare name) duplicates
   `parseParameter`'s construction (`parts/functions.ts`); a field added to `Parameter` would need
   both. A separate clause node avoids touching it.
5. **Rest unwrapping repeated:** `parameter.kind === 'RestType' ? parameter.type : parameter` at
   `binder/constructs/types.ts:58` and `checker/.../bodies/body-standings.ts:108`. A syntax helper
   "the types a function type writes" (`functionTypeParts` in body-standings is already that,
   result included) in `syntax/types/readings.ts` would let the clause's types be added once.
6. **`takenParametersOf` duplicated inline** at `checker/.../functions/signatures.ts:88`
   (`declaration.caller === undefined ? parameters : [...parameters, declaration.caller]`) next to
   its own helper at l.400. Context parameters appended "after the explicit ones" would otherwise
   be added in both.
7. **`bracketed` standings** list `FunctionDeclaration` and `FunctionType` separately with the same
   `listedIn(parent.parameters, child)`; a clause node of its own avoids widening both.

No duplication between the parameter-list parsers themselves beyond the above: declarations and
lambdas already share `parseParameters`; function types legitimately parse types, not parameters.
