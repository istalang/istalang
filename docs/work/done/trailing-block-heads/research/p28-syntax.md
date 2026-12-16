# P28 items 3 and 4: syntax research (raw)

Repro files: /private/tmp/claude-501/s/476483303154/scratchpad/research/p28/*.ista (`ista` = main's build on PATH).

## Item 3: trailing block after a struct literal

### 1. Repro (`ista check`)

| input | result |
|---|---|
| item3.ista: proposal example, generic `op_call<E>(self: Panel, children: fn() -> Array<any(Component<E>)>) -> Card<E>`, `const c: Card<Int> = Panel{title: "Leave"} {[ Stat{label: "Days"} ]}` | 2001 "Expected ';', a line break or the end, found '{'" at the `{`; plus 5001 "Expected Card<Int>, found Panel." (the statement ends after the literal) |
| item3e.ista: same with `Panel{title: "Leave"}() {[ … ]}` | clean (generic op_call inferred from expected type works) |
| item3b: non-generic `fn op_call(self: Box, f: fn() -> Int) -> Int`, `Box{n: 1} { 2 }` | 2001 found '{' |
| `Box{n: 1}() { 2 }` | clean |
| `const k = Box{n: 1}; k { 2 }` | clean (camelCase head) |
| `(Box{n: 1}) { 2 }` | 2001 found '{' |
| `xs[0] { 2 }` (array of Box) | 2001 found '{' |
| `Box{n: 1} fn(): 2` | 2001 found 'fn' |
| `mk() { 2 }` (mk returns a fn) | 5641 'mk' takes no trailing lambda (block goes to mk's own call, per spec) |
| `if a == Box{n: 1}: …` | parses fine |

### 2. Where the parser attaches a trailing lambda

- One predicate: `canTakeTrailing(node) = node.kind === 'Call' || isCamelHead(node)` in
  src/compiler/syntax/expressions/calls/readings.ts:92. `isCamelHead`: camelCase Identifier,
  MemberAccess whose member is camel, TypeApplication of a camel target.
- All three forms consult it, in src/compiler/parser/grammar/expressions/trailing-lambdas.ts:
  - `braceParselet` (postfix level, `{`): `canTakeTrailing(left)` → block lambda via `withTrailing`;
    else, if `qualifiedPath(left)` ends PascalCase (or cut short) → `parseStructLiteralBody`; else
    `undefined` → the Pratt loop ends, the statement expects `;`/line break → 2001.
  - `shortFormParselet` (`g f(args)`), `parseDeclaredTrailing` (`g fn(x): …`, called from `extend`
    in grammar/expressions/expression.ts:212).
- `withTrailing`: if `left` is a Call with no trailing, the lambda becomes that call's own
  (`{...left, trailing}`); otherwise a new `Call{callee: left, arguments: [], trailing}`.
- So bare names DO take one (`f { … }`, `k { … }`), not only `f(…)`. Spec §6.5 Parsing:
  "A `{` opens a trailing lambda on its line right after a camelCase name or member, its type
  arguments, or a call; after a PascalCase name it builds a struct".
- Why struct literals are excluded: not a deliberate exclusion. Proposal 20 decision 2
  (docs/proposals/done/20-trailing-lambdas.md:248): "`{` opens the block, after a camelCase name
  only, struct literals keeping PascalCase; no `()` is required before it." The rule was framed as
  "the last segment's case decides name-after-`{`"; a struct literal *result* as a head was never
  considered. `StructLiteral` simply isn't in `canTakeTrailing`, and braceParselet's fallback is
  only for a path.
- Key fact: `Box{n:1}() { 2 }` already parses to `Call{callee: StructLiteral, arguments: [], trailing}`.
  Adding StructLiteral to `canTakeTrailing` makes `Box{n:1} { 2 }` produce the identical tree via
  `withTrailing` → checker/lowering need no change (callable struct via a Call on a struct value
  already works, item3e/item3c).

### 3. Ambiguities if any operand followed by `{` on its line took a trailing block

Textually, after a complete operand on the same line a `{` has no other meaning today except the
struct literal after a PascalCase name/path (§3.3: "any other `{…}` in an expression is a block",
but a block expression can't follow an operand on its line). Case by case:
- Struct literal braces `Name {…}` with a space: still a struct literal (braceParselet's path
  branch runs only when `canTakeTrailing(left)` is false; Identifier PascalCase isn't camel). No change.
  `Panel{…} {…}`: the second `{` follows a StructLiteral, not a path → unambiguous.
- Conditions: `if x == Foo{a: 1}: …` unchanged (`:` follows). `if x == Foo{a: 1} {` today gives
  2001 "Expected ':'"; with the change the `{` opens a lambda and `expectConditionEnd`
  (grammar/parts/bodies/conditions.ts, `trailingAtEnd` walks Binary.right → Call.trailing) reports
  `conditionEndsInLambda` — the nicer "a condition ends with `:`" message. Same for `if (a) {`,
  `for x in [1, 2] {` under the general rule.
- Shape/record literals: types are parsed by the type grammar; `struct{a: 1}` is a StructLiteral
  with `type: undefined` → would take one too; checker rejects (no op_call findable unless in scope).
  Patterns (`x is Foo{a}`, `case Foo{a}:`) are pattern nodes, not StructLiteral → unaffected.
- Lambdas: `fn x: Foo{a: 1} { … }` — the body is an expression, so the block binds inside the body.
  Same as `fn x: g { … }` today.
- Annotations: values before a declaration on its line — no declaration starts with `{` → safe.
- Regex/slash goals: `canFollowRegex` (expression.ts:240) assumes "A trailing lambda and a struct
  literal both require a name-shaped left operand", so after a regex literal a `{` can't follow.
  A struct literal is never a regex → struct-literal-only keeps it valid. A rule "any operand"
  must still exclude regex (and literals) or rework canFollowRegex.
- Short form after a struct literal (if added via canTakeTrailing): `[Stat{…} draw(x)]` (missing
  comma) becomes a short form; checker's `notFunctionReport` (checker/constructs/expressions/calls/
  value-calls.ts:293) gives `missingComma` only when `calleeText` (a qualified path) exists → for a
  struct-literal callee it would degrade to notFunction "found Stat". `[Stat{…} Respond{…}]` is not
  a short form (needs a camel call), unaffected.
- `new Inbox<T>{…}` is `NewStructLiteral` (callable per §6.2 "struct or shared struct value") —
  include it if struct literals are included.

Most general unambiguous rule: "a `{` (or `fn`) on its line after any postfix operand opens a
trailing lambda, except after a PascalCase name/path (or its type arguments), where it builds a
struct" — postfix operand = Call, camel name/member/type application, StructLiteral,
NewStructLiteral, Index, Parenthesized, Unwrap, TupleElement. Excluded: literals, regex, lambdas,
operator nodes. It's unambiguous; costs are diagnostics (missing-comma heuristics, regex goal
assumption) and spec wording.

## Item 4: multi-line `match` inside brackets

### 4. Repro (`ista check`)

| input | result |
|---|---|
| item4: proposal example, `[ "Leave" \n match status: \n case Waiting: … \n case Done: … ]` | 5400 "This 'match' doesn't handle Done" at the match; 2001 "Expected ',', a line break or ']', found 'case'" at the 2nd case |
| item4b: as an argument `f("Leave", match status: …)` | same pair, `')'` |
| item4q: as a struct-literal field `P{ a: match n: … , b: 2 }` | same pair, `'}'` |
| item4i: one line `[match s: case A: "w" case B: "d"]` | same (expected: cases stand one per line) |
| item4n: first case with an indented body, `case Waiting:\n "waiting"\n case _: …` | 2001 "Expected an expression, found 'case'", 2009 "indentation matches no enclosing block", 5001 |
| item4o: single case then `"after"` item | clean |
| item4c: multi-line `if/else` in brackets, one expression per branch | clean |
| item4m: same in a call argument | clean |
| item4l: `if` whose body has 2 statements in brackets | 5001 Unit, 4003 's' in ended block, 2001 found 'else' |
| item4e/4h: `fn x:` then indented statements, in brackets | 2001 "Expected an expression, found 'const'" (lambda body is one expression everywhere, §6.4; `fn x: { … }` works, item4g) |
| item4f/4k/4p: `xs.map { … }`, `{ … }` block, `match` inside a trailing block | clean |

Why: the cursor ignores line breaks in a list region. `Cursor#breaksLine` (parser/cursor/index.ts)
returns true only for `lineBreaks === 'end' | 'separate'`; a list region is `'betweenItems'`
(cursor/regions.ts `listRegion`). So `cursor.lineStart` is `undefined` inside brackets, and
`parseBodyOf` (grammar/layout/bodies.ts) never takes the indented-block branch: it takes the
one-line branch `cursor.onOneLine(() => parseAnnotatedItems(...))`. The line break after `:` is a
§2.1 continuation ("after ... `:`"), so the one-line body reads exactly ONE case
(`case Waiting: "waiting"`); back in the list, the next line's `case` is not an item opener → 2001,
and the match has one case → 5400.

How newlines/indentation work inside brackets:
- §2.1 Continuation: "Inside a bracketed list a line break separates two items ... where the item
  before it could end there and the next line's first token can start an item; anywhere else in
  brackets it is ignored". "Outside brackets the one expression that continues past a line break is
  an indented value (§3.2)". §3.2: "Inside `(…)`, `[…]` or braces no indented value opens".
  §6.4: lambda "body after `:` is an expression, which ends at the next `,` or `)`".
- Single home for list breaks: `breakSeparatesItems`/`atPostfix`/`onOperandLine`
  (grammar/layout/item-breaks.ts), via `cursor.startsLineInList`.
- Blocks exist inside brackets only through braces: `parseBlockBraces` → `cursor.withinBlockBraces`
  (a `'separate'` region at the first token's column) — why `{ … }` and trailing blocks work.
- Inside a one-line region (`oneLineRegion`, lineBreaks 'end') `lineStart` works again, so a CASE's
  body can become an indented block even though the match's case list can't (item4n: mixed state).

### 5. Other block-taking expressions in brackets

- `if … :` multi-line works only by accident: each branch is a one-line body whose single
  expression crosses the line break via continuation, and `else`/`elif` are "what continues the
  item" (§2.1) and `moveToContinuation` accepts them because `cursor.at('else')` is true when breaks
  are ignored. Two statements in a branch fail (item4l).
- `select`: same `parseBody` path as match (`parseSelectFrom`) → same failure (by code; not repro'd).
- Block lambdas `fn x:` + indented body: not a thing anywhere (body is an expression; several
  statements take `fn(x): { … }`). Out of scope; already works with braces.
- One general rule covers all: every body after a header's `:` goes through `parseBody` →
  `parseBlockBelow` → `parseBodyOf`. Fix there once: "inside brackets, a body whose next line stands
  deeper than the header's line is an indented block, as outside; it ends at the first line not
  deeper than its block's column (or at a closer), and the list goes on". That fixes match, select,
  multi-statement if/elif/else and case bodies together; not match-only.
- Needed mechanics (analysis, not run):
  1. `parseBodyOf`: `next = cursor.lineStart ?? (cursor.startsLineInList() ? cursor.token : undefined)`
     (or a cursor getter that answers "next token starts a line" for 'end'/'separate'/'betweenItems'
     regions). Keep the one-line fallback when the next line is NOT deeper (today's continuation
     reading). Then `cursor.inBlock(column, …)` already makes a `'separate'` region with the list's
     closer, so `]`/`)` on the last case's line or its own line ends it (`closesAny`, `placeOfNextLine`).
  2. `Cursor.enclosingBlockColumn` must stop at a list/bracket region: today it `findLast`s any
     region with a column, i.e. the function body (col 2). A list item at col 4 after cases at col 6
     would be `'strayDedent'` (2009, reported and kept in the block) instead of `'outside'`. A block
     inside a list must end at any shallower line. Side effect: a misindented line inside `{…}`
     braces inside brackets becomes 'outside' (then "expected }") instead of strayDedent — malformed
     code only.
  3. Spec: §2.1 Continuation (+ the "Outside brackets the one expression…" sentence), §10.1/§11.1
     one line each; §3.2's "no indented value opens" stays (indented values are a separate rule;
     opening them in brackets would clash with struct-literal field entries).
- Formatter already prints `Match` with `indentedBody` always (src/formatter/expressions/branches.ts:100)
  and prints a long `if` in brackets as an indented block (checked: fmt-long.ista). So today the
  formatter can emit a multi-case match in brackets that doesn't reparse (only unreachable because
  the parser can't produce one). After the fix, round-trip holds with no formatter change expected;
  verify with the formatter idempotence tests.
- Risks: incremental reuse (parser/incremental/reuse.ts, held-bodies.ts) compares body spans;
  completion places (editor/language-service/completion/places/grammar/position.ts) — run their
  sweeps.

### 6. One task or two?

Independent. Item 3 = postfix parselet head predicate (`canTakeTrailing`, readings.ts) + formatter
`leavesOutParentheses` + checker missing-comma message + spec §6.5/§3.3. Item 4 = layout
(`parseBodyOf`, `Cursor.enclosingBlockColumn`/regions) + spec §2.1. No shared function. They only
compose in use (a match inside the array of a struct literal's trailing block), which item 3's
block braces already support (item4p works). Two tasks, parallelizable; item 3 is small.

### 7. Quality notes

- Formatter mirrors the parser's head rule: `leavesOutParentheses` (src/formatter/expressions/
  trailing-lambdas.ts:27) re-derives `isCamelHead(callee) || (callee.kind === 'Call' &&
  callee.trailing !== undefined)` instead of `canTakeTrailing(callee) && !(Call without trailing)`;
  the second half also duplicates `endsInTrailingLambda` (readings.ts:66). Item 3 must update two
  places unless this is unified (do it in the task).
- `canFollowRegex` (expression.ts:240) hard-codes "a trailing lambda and a struct literal both
  require a name-shaped left operand" — knowledge copied from braceParselet; stale if heads
  generalize.
- Double standard in layout: a body after `:` is an indented block outside brackets but a one-line
  body stretched by list continuation inside them; multi-line `if` in brackets works only because
  `else` is a continuation word, multi-statement bodies fail; case bodies can be blocks (one-line
  region) while case lists can't (item4n).
- `moveToContinuation` in brackets accepts `else` at any column (cursor.at) — lenient vs §10.1
  "stand at the column where the if's line starts"; pre-existing, becomes visible once blocks open.
- `notFunctionReport` missing-comma only for path callees (`calleeText` via `qualifiedPath`).

### 8. Candidate designs

Item 3:
- A. Struct literals only: add `StructLiteral` (+ `NewStructLiteral`) to `canTakeTrailing`.
  All three forms follow (one predicate). Formatter: unify `leavesOutParentheses` onto
  `canTakeTrailing` so `Panel{…} {…}` is canonical. Spec §6.5 Parsing + §3.3 + §6.2 one clause.
  Checker: missingComma for a struct-literal callee (or accept notFunction). Tiny, zero risk.
- B. Any postfix operand (A + Index, Parenthesized, Unwrap, TupleElement), excluding literals,
  regex, lambdas, operators. Spec reads "after an operand, except a PascalCase name or path".
  Gains `handlers[0] { … }`, `(make()) { … }`; costs: canFollowRegex review, missing-comma
  message by source text, more conformance cases. Still one predicate.
- C. Block form only (braceParselet special-case for StructLiteral). Rejected: two rules for one
  concept (block vs declared/short forms disagree on heads).
- Pick: B if the lead wants the generic rule (it is unambiguous and is still a one-predicate change
  plus formatter/diagnostic tidy-up); otherwise A. I lean B: "a callable value written as a postfix
  chain takes a trailing lambda" matches §6.2 "Calling a struct ... value" with no casing
  exception beyond the existing one.

Item 4:
- A. General: inside a list, a body after `:` whose next line is deeper than its header's line
  opens an indented block (parseBodyOf + enclosingBlockColumn stops at list regions). Covers match,
  select, if/elif/else, case bodies. Spec §2.1. Pick this.
- B. Match/select only: parse the case list in brackets by a special loop. Rejected: second layout
  path, leaves multi-statement `if` broken.
- C. Require braces (`match x: { … }`) in brackets. Rejected: new spelling, formatter already
  prints the indented form.
