---
description: raw scout report for proposal 20 planning — parser, syntax contract, formatter, editor and grammar touch points of deferred calls and trailing lambdas; read when implementing the syntax side
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, parser, formatter, editor]
probed_commit: a233f1502
---

# Brief

Read docs/proposals/done/20-trailing-lambdas.md. WHY: plan phase boundaries and touch points for the
syntax side (parser, `compiler/syntax/`, formatter, editor, VS Code grammar): reuse vs rewrite,
hidden coupling on today's deferred-call node, duplication, parse ambiguities. Asked: how `g f(args)`
parses (starts, wording table, 5640); `{` after a name and heads' missing `:`; `name:` + indented
block; lambda literal parsing and attaching `fn` after a call; every consumer of the deferred-call
node; the one-line `;` rule; quality flags.

# Report

Probed by parsing snippets in memory with `parseAs` (`src/compiler/parser/parse.test-kit.ts`).

**Headline: there is no "block after a name" today — `{` after any name/path is a `StructLiteral`
regardless of casing, so the proposal's "Today" column is wrong in several rows.**

## 1. `g f(args)` today
- Parser: `src/compiler/parser/grammar/expressions/deferred-calls.ts` (39 lines), `deferredCallParselet`, registered as `identifier: deferredCallParselet` in the infix table (`expression.ts:158`) at level `operatorLevels.deferredCall = 'prefix'` (`syntax/expressions/operators.ts:171`), `onOperandLine: true`. Call side = `parser.expression(operatorLevels.deferredCall)` — anything.
- Starts: `startsDeferredCall` = `isTakerShaped(taker)` (`readings.ts`: path, or non-optional call of one) && `onOperandLine(parser,'identifier')` (`layout/item-breaks.ts:114`) && not `clauseWordsAfterOperand` (`['by']`, `grammar-words.ts:132`).
- Node: `DeferredCall { taker; call }` (`syntax/expressions/calls.ts`), `CallingNode = Call | DeferredCall`. `Call.given?` filled by checker only.
- Errors all in the checker (`checker/desugaring/deferred-calls.ts`, 275 lines; `checker/diagnostics/concurrency.ts`): 5640 `deferredNeedsCall`, 5641 `takesNoCall`, 5642 `missingComma`, 5643 `deferredReference`. The "wording" table is `deferredCalls.wording` keyed by diagnostic code (rewrites `notFunction` into 5642 when role is `'taker'`).
- Today: `[a b]` → `(DeferredCall a b)` → checker 5640, not a plain missing comma. `[a 1]` → parser 2001 "Expected ',', a line break or ']'". `retry load(id).process()` parses fine.
- Moving the one-call check / `[a b]` missing comma to the parser means 5640/5642 leave the checker.

## 2. `{` after a name; heads' `:`
- `structLiteralParselet` (`postfix.ts:327`) accepts any `qualifiedPath(left)` — no casing check; `appliedName` (`postfix.ts:99`) same after type args. `canFollowRegex` (`expression.ts:228`) references both parselets by identity.
  - `retry { save(order) }` → `StructLiteral`, no parser diag; checker: 5012 "'retry' is not a struct."
  - `xs.map { it * 2 }`, `g<T> { a() }`, `if xs.any {⏎it > 0⏎}: go()` → all parse cleanly as StructLiteral.
  - `retry(times: 5) { save() }` → stops at `{` (left is Call; parselet declines), 5 tokens unparsed.
- Casing helper: `casedAsType` in `foundation/language/naming.ts:51` (already imported in postfix.ts).
- `{` has one infix slot, so trailing lambda vs struct literal share it, split by casing; its level is postfix, not prefix like the deferred call.
- Heads: `if`/`elif` → `parseBranch` (`branches.ts:45`) → `parseHeaderBody` (`parts/blocks.ts`) → `parser.expect(':')`. `match`: `parser.expect(':')` directly (`branches.ts:62`). `for`/`while`: `loops.ts` `parseForAfter`/`parseWhileAfter` → `parseHeaderBody`. Message: generic 2001 "Expected ':', found …" then 2010. No targeted `if x {` message (not found). `parseHeaderBody` doesn't receive the condition; the targeted message needs a variant given it.

## 3. `name:` + indented block
Block labels still exist (`outer: for …`). `atLabel`/`parseLabelled` in `loops.ts:29-56`, called from `statement.ts:83`. `retry:⏎ block` → **2130 "A label stands only before 'for' or 'while' (§11.1)."** via the `labelled === 'lineBreak'` branch — the natural place for the new suggestion. VS Code grammar has a label rule (`ista.tmLanguage.json:158`).

## 4. Lambda literals
`lambdas.ts` (55 lines), `parseLambda`; node `Lambda { qualifiers, name, parameters, returnType, body: Expression }`; multi-line body is a `BlockExpression`. `fn` is only in the prefix table: `xs.reduce(0) fn(acc, x): …` and `retry fn(): x` stop early with tokens unparsed. Attaching is small: an infix `fn` parselet calling `parseLambda`; `InfixWord` (`grammar-words.ts:123`) gains `fn`; `lineStartRole` already returns `'always'` for `fn`.

## 5. Consumers of `DeferredCall` / `CallingNode` (non-test)
| file | lines | refs |
|---|---|---|
| syntax/expressions/readings.ts (`takerCallOf`, `calledName`, `callOfCallee`, `makerOf`, `deferredOf`) | 166 | 15 |
| checker/lookup/denotations/index.ts | – | 10 |
| checker/desugaring/deferred-calls.ts | 275 | 10 |
| editor/.../signatures/call-at.ts | 189 | 5 |
| editor/.../completion/places/grammar/position.ts | 334 | 4 |
| syntax/expressions/chains.ts (`callStepOf`) | 96 | 3 |
| checker/surface/checked-body.ts | 458 | 3 |
| editor/.../completion/places/member.ts | 243 | 2 |
| checker/rules/disposal/disposal.ts | 281 | 2 |
| formatter/expressions/index.ts:318 | 369 | 1 |
| editor/.../semantic-tokens/name-types.ts:109 | 147 | 1 |
| editor/.../hover.ts:197 | 340 | 1 |
| binder/constructs/expressions.ts:96 | 209 | 1 |
| checker/surface/resolved-call.ts | 342 | 1 |
| alias-rewrites/index.ts:101 | 165 | 1 |
| checker/desugaring/index.ts:54 | 152 | 1 |

16 non-test files. Tests: parser `deferred-calls.test.ts` (87 lines, 2 `it`); checker `desugaring/deferred-calls.test.ts` (324, 10), `deferred-call-cores.test.ts` (135, 5); 7 editor test files mention deferred; runtime tests heavy in `spawn` (`run-tests.test.ts` 11, `instance-ends.test.ts` 11). No formatter tests. `.ista` files: 83 deferred-call lines. VS Code grammar: no deferred-call or struct-literal rule.

## 6. One-line `;` rule
Only in `parseBlockExpression` (`branches.ts:131-140`), **2012** `blockWithoutSemicolon`. It fires in lambdas too: `fn(): { a() }` → 2012. So the proposal's rationale ("as `fn(): …`'s body is, §10.1 doesn't apply") contradicts today; a trailing block needs `parseBlockBraces` without that check.

Formatter: the `BlockExpression` printer (`formatter/expressions/branches.ts:60`) always breaks a one-statement block (`statements.length === 1 → hardline`): reusing it would print `xs.map { it * 2 }` on three lines; the trailing block needs its own printer.

## 7. Quality flags
- Two functions named `startsDeferredCall`: parser (`deferred-calls.ts`) and editor (`position.ts:131`, re-reads the tree).
- `onOperandLine` (deferred) vs `atPostfix` (struct literal): two "after a name" line rules.
- Over 400 lines: `syntax/expressions/index.ts` 420 (node union — must edit), `parser.ts` 462, `cursor/index.ts` 445, `patterns.ts` 446, `types.ts` 406, `editor/.../completion/placeholder.ts` 412. Near: `navigation/rename.ts` 400, `postfix.ts` 335 (gains casing split), `postfix.test.ts` 397, `formatter/expressions/index.ts` 369.
- Doc comments on `Call.given` and `DeferredCall` describe "computed now" — the proposal overturns them.
- Labels still exist (not removed by proposal 6).
