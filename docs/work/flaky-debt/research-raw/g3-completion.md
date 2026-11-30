---
description: G3 research (B165, B207, B210, B104, B169, B64) — why the editor's corpus completion properties flake or fail, every failing site found by exhaustive sweeps on e9f9bb8c7, the six mechanisms behind them, the fix at the level owning each, and whether B64's skipped test comes back in the same work; read before planning or fixing these rows, completion's grammar or literal-field places, member completion, or the corpus completion tests
owner: tech-lead
status: active
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, editor, completion, grammar, literal-field, member, expected-type, short-form, corpus-sweep]
---

# G3: editor completion over the corpus

Probes ran in a scratch worktree (`/tmp/g3-wt`, HEAD `e9f9bb8c7`) with a scratch vitest config (no
`globalSetup` build, a setup file that calls `fc.configureGlobal({ seed, path })` from env) and
scratch test files beside the real ones. The main tree was not touched.

## Verdict

| Row | State on e9f9bb8c7 | Root cause |
| --- | --- | --- |
| B165, B207, B210 | Reproduced (all 5 tracked seeds). One mechanism: **R1**. B207's "after `let sum = t.value` and a newline" is a misreading: its site is the same `TreeData` indented value (offset 801) as B210's seed 180844696. | R1 |
| B104 | **Not reproducible.** Exhaustive member sweep (2117 sites): `resolve`/`tryResolve` offered nowhere they don't resolve; the three tracked sites offer only `validate`/`scope`. Fixed by an earlier member-meaning unification. `offeredByB104` in `member.test.ts` is dead code. | — (close) |
| B169 | Reproduced as one of 3 member failures; it is a **test-oracle** defect (R5), not completion's. | R5 |
| (new) | Member completion on a receiver with no value (`maybe?.` where `maybe` is narrowed to `None`) offers every visible method. Found only by the exhaustive sweep; the member test's fixed seed never samples it. | R4 |
| B64 | Unskipped: **285 of 377 documents, 421 names** fail (tracker said 39/110: the jump is the corpus-wide `live async fn main(): await runtime.run(runtime.id()) _main()` boilerplate). **No stack overflow** any more. Pattern-position variants pass now. Four mechanisms: R2 (~290 names), R3 (~125), R6 (2), R7 (2). `std:prelude` alone takes 48 s, past the 20 s per-test limit: the skip's stated reason is real too. | R2, R3, R6, R7 |

Flakiness itself: `grammar/index.test.ts` samples 40 of a finite, enumerable site list with a fresh
random seed each run. With 8 failing operand sites of 1326, a run fails ~21% of the time
(1 − (1318/1326)^40), and the failure surfaces in whatever unrelated phase happens to draw it —
exactly the rows' history (four phases filed it). `member.test.ts` pins `seed: -418_065_609`, so
it never flakes but tests 40/2117 sites and hides R4.

## Reproduction

- Grammar, exhaustive (every statement and operand site, scratch copy of `misofferedWords`):
  statements 2859 sites, **0** failures; operands 1326 sites, **8** failures, all `for not offered`:
  `computed/comprehensions.ista@850`, `computed/form-schema.ista@2049,@2183`,
  `computed/loops-comprehensions-rest.ista@1274`, `computed/recursive-match.ista@801,@942,@1033`,
  `shapes/identity.ista@1069`. Every one is the first entry of an indented value with more entries
  below (`const tree: TreeData<Tree> =\n    ‸value: 1\n    children: …`).
- Seeds: −1733260165/33 and 180844696/32 → `recursive-match@801`; −1454797160/17, −1913212144/33,
  1603484867/1 → `form-schema@2183`; P6's 1285959661/13 is `form-schema@2049`.
- Member, exhaustive (2117 sites of run + invalid programs), 3 failures:
  `computed/keyed-members.ista@2204` `maybe?.city` (everything offered), 
  `generics/invalid-local-uses.ista@561` `xs.push(1)` (`flat`, B169),
  `values/invalid-shared-structs.ista@1171` `log?->value.push(2)` (`op_index`, `map`, `flatMap`).
- B64, unskipped, through the protocol: 421 names. `_main` 261, `Ok` 66, `Err` 23, other variants
  ~35, other short-form calls ~30 (`purchase`, `bump`, `_read`, `fetchUser`, std `_takeOver`…),
  `make` 2, `map`/`length` 1 site.

## R1 — a literal's item never offers the struct comprehension's `for` (B165, B207, B210)

**Mechanism.** At the first entry of an indented value (and at any struct literal item),
`place.ts` routes to `literalFieldPlaceAt` before the placeholder parse, and `offerLiteralFields`
offers fields, the shorthand variables, `...` where first, and positional values. The parser,
though, dispatches an item on `for` too (`structComprehensionOpener`, a struct comprehension,
§10.5, §3.2), in braces and in indented values alike. Completion never offers it.

The grammar property counts `for` as "taken" because the parser reports nothing *at the word*:
`for value: 1` reports `2001 Expected 'in'` at the `:` and `2032 structComprehensionLast` on the
*next* entry. So at these 8 sites (first entry, more below) `for` is actually invalid (§3.2: a
struct comprehension is the last entry, with no spread beside it), and the oracle's
"refusal at the word's offset" misses the parser's placement refusal.

So two defects:
1. Product: completion never offers `for` where a struct comprehension may stand (after the last
   item of a struct literal, braces or indented, with no spread among the items, not a map's
   quoted keys).
2. Oracle: `takes` ignores a placement refusal the word causes away from its offset.

**Fix.**
- Move `structComprehensionOpener` out of `parser/grammar/expressions/literals/struct-literals.ts`
  into `syntax/tokens/words/grammar-words.ts` as the literal-item word list (e.g.
  `literalItemWords = ['for']`), the parser keying its dispatch on it, as every other dispatch word
  already is. One list, two readers.
- `completion/places/literal-field.ts` `literalItems`: add `wordCandidates(literalItemWords)` where
  the item is the last (no item after the cursor's), no spread is among the others, the built
  literal is a struct (not `MapLiteral`), and completion was invoked (`cursor.trigger === undefined`,
  as for positional values, so `{`/`,` still give fields alone — the protocol test pins that).
  Also derive the `...` candidate from the same list file instead of the hard-coded `spread`.
- `grammar/index.test.ts` `takes`: a word is refused also when the parse with it reports more
  placement refusals (`structComprehensionLast`) than the parse without it, wherever they stand.
- Size: small (~40 lines + tests).
- Red-first: (a) `literal-field.test.ts`: indented value, cursor on a new line after the last
  entry → offers `for`; braces `Pair{first: 1, ‸}` invoked → offers `for`; not offered at a first
  entry with entries below, beside a spread, in a quoted-key map, or on the `{` trigger. (b) Make
  the grammar property's oracle change and pin `recursive-match@801` as a fixed example (it must
  pass for the *right* reason: `for` refused there, not offered).

## R2 — a short form's call already written isn't read as one (B64, ~290 names)

**Mechanism.** `places/grammar/position.ts` `positionAfter` → `followsTrailingHead` asks the
*cursor's* tree for a node ending at the token before the name that may take a trailing lambda.
With `head(x) name‸()` written, the original parse already attached `name()` as the head call's
short trailing form (`Call.trailing.form === 'short'`), so the head `Call`'s extent ends after
`name()`, no node ends at `)`, and the position degrades to `words(goingOn)`: only
`or, and, in, not, is, as`. Without the parentheses (`head(x) _ma‸`) it works. Probed:
`_ma‸` ✓, `_main‸` ✓, `_ma‸in()` ✗, `_main(‸)` ✓.

The module banner claims the placeholder parse "gives the name as the call it defers"; it does only
when parentheses follow (chain `… > Call > Lambda(short) > Block > ExpressionStatement > Call >
Identifier`); with none, the chain is `Block > Invalid`. Code and banner disagree, and the
question is answered from tokens on one tree and could be from the parse on the other.

**Fix.** In `followsTrailingHead`, read "the operand before the cursor may take a trailing lambda"
from the head part of a node: a node ending at `before`, *or* a call whose short trailing form
starts at the cursor's name (its non-trailing extent ends at `before`). One predicate, both cases;
correct the banner. Size: small (~15 lines). Red-first in `grammar/going-on.test.ts` (or
`index.test.ts`): `completionNamesAt(…, '  await runtime.run(runtime.id()) _ma‸in()', …)` contains
`_main`; and a non-async head (`later(log) bu‸mp(1)`).

## R3 — a written variant call has no expectation (B64, ~125 names)

**Mechanism.** Bare variants are offered only where their enum is expected (`expected.ts`
`expectedVariants`, §5.3). For a written name, `expectedOfWritten` asks the checker for the
expectation of `valueNamedBy(chain, name)`, which maps a name to the struct/variant *literal* it
names (`Ok‸{…}`, `Ok‸:`) but not to the *call* it is the callee of. `Ok(1)`'s callee has no
expectation; the call has `Result<…>`. Probed with `enum Shape`: `const s: Shape = Circle‸` ✓,
`= Circle‸(2.0)` ✗, `area(Circle‸(2.0))` ✗, `Circle‸(2.0) as Shape` ✗. Same with
`Ok<Int, String>` (a `TypeApplication` value) and, since `valueNamedBy` serves the placeholder
path too, a name typed before existing parentheses.

**Fix.** `valueNamedBy` also maps a callee to its call (`callOfCallee` from
`syntax/expressions/calls/readings.ts`, which already handles `TypeApplication`). Size: tiny
(~5 lines). Red-first in `expected.test.ts`: the four `Shape` cases above and `Ok<Int, String>`
under `fn(Int) -> Result<Int, String>`.

**Risk.** `expectedTypeAt` also ranks candidates (`presentation/`). A function callee will now rank
against the call's expected type instead of none; check the ranking tests and whether ranking
compares a function's result (it should, as `plainResultExpected` does for variants).

## R4 — a receiver with no value lists every method (new; found by the exhaustive member sweep)

**Mechanism.** The checker has one rule for operations on an operand that stops them:
`constructs/expressions/stopped-operations.ts` `stops(type)` — the error type or `Never` —
checked no further, reporting nothing, denoting nothing. Completion's
`checker/lookup/members.ts` `accessibleMembersOf` returns no members for `type.kind === 'error'`
only; on `Never` (the inside of a `?.` on a value narrowed to `None`) every visible method's `self`
takes it, so everything is offered (`greet`, `resolve`, `flat`, String's `op_index`…). Two rules
for one question.

**Fix.** `accessibleMembersOf` returns `noMembers` when `stops(type)`. If the lookup layer may not
import from `constructs/`, move `stops` beside `isPrimitive` in `types/type/primitives.ts` and have
both import it. Size: tiny. Red-first: a `member.test.ts` `it.each` row "a value always none after
`?.`" (`const m: Pair? = none`, `m?.‸`) expecting no unresolved offers; today it lists dozens.

## R5 — the member property's oracle blames the member for its receiver (B169)

**Mechanism.** Both remaining member failures stand inside a diagnostic the program already
reports:
- `invalid-local-uses.ista` `xs.push(1)` is wholly inside 5310 (the local's uses disagree). There
  the receiver is `Array<?>` (error element), on which `flat` is taken, as the checker itself would
  accept it silently. The probe *removes* the conflicting use, so `xs` becomes `Array<String>` and
  `flat` fails: the probe changes the receiver it probes (proposal 21 decides a local from its
  uses). Completion is right; the oracle can't probe this site.
- `invalid-shared-structs.ista` `log?->value.push(2)`: 5210 covers `log?->value`. The probes report
  `5406 '?->' does nothing here` — about the receiver's operator, inside the probe's text — and the
  oracle counts every diagnostic in the probe's span against the member.

**Fix (test only).**
- Skip a site whose access lies inside a reported error, the rule `completion.test.ts` (B64)
  already states for names ("a name inside an error the checker reports is aside"). Put it in one
  test-kit helper both tests import (DRY; today it lives inline in B64's test).
- Count only diagnostics starting at the member name or later (the call), not the receiver's.
- Delete `offeredByB104` and its TODO (B104 no longer reproduces).
- Size: small. Red-first: pin `invalid-local-uses@561` and `invalid-shared-structs@1171` as
  example rows before changing the oracle.

## R6 — a static through an indexed type isn't listed (B64, 2 names)

`computed/type-field-loops.ista`: `S[K].make(seed)` — the target is an `Index` expression the
checker reads as a type (static call through `S[K]`, proposal 17). `member.ts` finds a type target
only through `qualifiedPath` names (`head`) or a `MemberType` (`owner`); for `Index`,
`valueMembers` gets `typeOf(target) === undefined` and offers nothing. The checker already knows
the target denotes a type; completion should ask it (the reading member-access checking uses to
choose a static access), not re-derive it from syntax. Size: small–medium (expose the checker's
reading through `lookup`). Red-first: `fn g<S is struct { [_] is Node }>(): … S[K].ma‸ke(1)`
offers `make`.

## R7 — a field loop's receiver is the union of its passes (B64, 1 site)

`variants/function-values.ista`: inside `for _, value in ...pair:`, `[value].map(…)` resolves per
pass (`Array<Int>`, then `Array<String>`), but `lookup` gives the joined
`Array<Int> | Array<String>`, on which only trait-met members (`iterate`, `includes`) are listed.
Completion should list what every pass's receiver takes (intersection over passes), as checking
resolves each pass. Low priority; size small–medium. Red-first: a field loop over
`struct{a: Int, b: String}` with `[v].‸` offers `map`, `length`.

## Should B64 be fixed and unskipped in the same work?

Yes, as its last step. It is the only corpus-wide guard for R2 and R3, which no other test catches
(the grammar property never writes a name followed by its arguments; member/expected tests use
hand examples). Order: R3, R2 (B64 drops to 4 names), then R6, R7 (0), then unskip.

Unskipping needs it to be fast enough: 184 s for all documents unloaded, `std:prelude` 48 s alone,
against a 20 s per-test limit and 4–5× slowdown under load. Make it a sweep
(`completion.sweep.ts` + `completion-<n>.sweep.test.ts` slices, `test/slices.ts`) dealt by
**(document, name)**, not by document, so prelude spreads over the slices, each `it` under
`slowTestTimeout`. Around 8–12 slices keeps each under a third of the limit under load.

## Test policy for the three properties (the flaky part)

All three are properties over finite, enumerable corpus sites. Random sampling of such a list
flakes by construction and files the failure against whoever draws it. Options, by cost:

| Option | Grammar (4185 sites) | Member (2117) | B64 (421 names checked) |
| --- | --- | --- | --- |
| Fixed seed (as `member.test.ts`) | deterministic, 1% coverage | as today, hid R4 | n/a |
| Exhaustive sweep in slices (slow tier) | ~12 min CPU as written; operand sites share text per program, so memoizing `mainProgram` by text cuts most of the operand half | ~8.5 min CPU | ~3 min CPU |

Recommendation: fix R1–R5 first with the pinned examples above (deterministic, quick tier), then
turn the operand-site and member properties into sliced sweeps (they found R1 and R4 only
exhaustively) and keep the statement-site property sampled under a fixed seed (0 failures in all
2859 sites). The CPU figures were measured with three sweeps running side by side, so they are
upper bounds.

## Plan

| Step | Fix | Files | Size | Red-first |
| --- | --- | --- | --- | --- |
| 1 | R3 callee → call expectation | `completion/expected.ts` | tiny | `expected.test.ts` 5 cases |
| 2 | R2 short form read from the head part | `places/grammar/position.ts` | small | `going-on.test.ts` 2 cases |
| 3 | R4 `stops` in `accessibleMembersOf` | `checker/lookup/members.ts` (+ move `stops`) | tiny | `member.test.ts` row |
| 4 | R1 literal-item words + `for` offer + oracle | `grammar-words.ts`, parser `struct-literals.ts`/`indented-values.ts`, `places/literal-field.ts`, `grammar/index.test.ts` | small | `literal-field.test.ts` 6 cases, `recursive-match@801` pinned |
| 5 | R5 oracle: in-error helper, receiver diagnostics, drop B104 | `member.test.ts`, `completion.test.ts`, a shared `*.test-kit.ts` | small | the two sites pinned |
| 6 | R6 static through an indexed type | `places/member.ts`, checker `lookup` | small–medium | `member.test.ts` example |
| 7 | R7 per-pass receivers | `places/member.ts`, `lookup` | small–medium | field-loop example |
| 8 | B64 as a sliced sweep, unskipped | `editor/lsp/providers/completion.sweep.ts` + slices | medium | it is the test |
| 9 | Sweep policy for the operand and member properties | the two test files → `*.sweep.ts` | small | — |

Tracker: close B104 (not reproducible); B165/B207/B210 → R1 (B207's description is wrong, same
site as B210); B169 → R5 (oracle); B64 → R2, R3, R6, R7 + sweep; file R4 as a new row if it isn't
fixed in this work.

## Quality flags met on the way

- `member.test.ts`: `offeredByB104` + `TODO(B104)` is dead; the pinned seed hides a real bug (R4).
- `grammar/index.test.ts`: unseeded random sampling of a finite list (the source of the flakes);
  `takes` sees only refusals at the word's offset (R1).
- `places/grammar/position.ts`: banner says the placeholder parse gives a short form's name as the
  deferred call; the code reads tokens on the cursor's tree instead, and the parse doesn't make one
  without parentheses. Two sources for one question (R2).
- `completion/expected.ts` `valueNamedBy`: "the value a name writes" covers literals, not calls (R3).
- `checker/lookup/members.ts`: `type.kind === 'error'` is half of `stops()`; the other half is
  missing (R4).
- `places/literal-field.ts`: item starters (fields, `...`) hand-rolled beside the parser's
  dispatch; `structComprehensionOpener` lives in the parser while every other dispatch word lives
  in `grammar-words.ts` (R1). The `spread` candidate's `'...'` is a literal of its own.
- `completion/placeholder/index.ts` is 414 lines, over the 400-line cap, with no `tsm.json` entry.
- `editor/lsp/providers/completion.test.ts`: the skip comment says "times out under load" and the
  tracker says "rotted"; both hold. The in-error rule is inline here and needed by `member.test.ts`
  too (R5).
- `lookup`'s field-loop receiver is a union of passes while checking resolves per pass: two shapes
  for one receiver (R7).
