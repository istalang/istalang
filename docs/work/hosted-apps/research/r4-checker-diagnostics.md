---
description: scout r4-checker's research on proposal 26's checker items C1 (narrowing after a select with a return), C2 (Json not Decodable), C3 (keyof-typed argument message), C5 (variant named like a prelude type), C6 (ownership diagnostics 5725/5230 in generic library code) and X4 (codecs for an associated type in generic code), each reproduced at main with its root cause in src/compiler and the fix at its owning unit; read before fixing any of them or rewriting proposal 26's section C
status: active
last_verified: 2026-12-15
tags: [research, hosted-apps, checker, narrowing, inference, codecs, diagnostics, lifetimes, proposal-26]
---

# r4-checker: checker bugs and diagnostics (C1, C2, C3, C5, C6, X4)

## Brief

WHY THIS RESEARCH EXISTS
The human is building a BPMS host ("Chysta") that runs apps written in Istalang. A different agent wrote
`docs/proposals/done/26-hosted-apps.md`, a list of requirements (M1–M6 MVP, X1–X7 additions, C1–C11 bugs) drawn
from `examples/bpms-app` (read its WALKTHROUGH.md) and from the host's own design docs at
`/Users/arash/Projects/wisdomise/chysta/.work/ista-apps/docs/work/ista-apps/` (spec.md, design.md, designs/, research/).
That agent may have misread the language or its spec (`docs/spec/`). Some items may already be possible with
existing constructs: then we build at most sugar on top, never a second feature. The proposal must only EXTEND
the language, never restrict it. Other proposals in `docs/proposals/` (notably 10 upgrading persistent work,
9 native runtime, 24 context parameters) may overlap or contradict it; flag any overlap you meet.
Your findings decide, per item, a verdict and the smallest design, which become a rewritten proposal and an
implementation plan. Project principles that judge designs: build on existing constructs before new builtins;
everything lowers to the Definition IR and every backend behaves alike; least surprise for most programmers;
simplicity first (no caching/optimisation unless forced); one way per problem, one shape per concept.

HOW
- Repo: `/Users/arash/Projects/istalang` (main, commit f29312e31). Read only; change no file in it except your report.
- Reproduce with the built CLI: `node /Users/arash/Projects/istalang/dist/cli/main.js <check|build|run|…>`
  (run `--help` first). Put scratch programs under `/private/tmp/claude-501/s/797839531921/scratchpad/<your-scout-id>/`.
  If dist looks stale relative to src, say so.
- Docs are large: outline first (`rg -n '^#+ ' file`) and read only the sections you need. `docs/arch/architecture.md`
  is 177K; never read it whole. `docs/reuse/*.md` indexes reusable units. Use the `tsm` CLI (ts-refactor skill) for
  TS symbol queries where it helps.
- Evidence, not conclusions without it: commands with their output, spec quotes with section, code paths and symbols.

OUTPUT
Write your full report to `/Users/arash/Projects/istalang/.work/hosted-apps/docs/work/hosted-apps/research/<file>.md`
(file name given below), with front-matter (description saying what it covers and when to read it; status: active;
last_verified: 2026-12-15; tags) and this brief copied verbatim at its top under "## Brief". Per item:
1. Repro at main (exact program, command, output), or why none applies.
2. What the spec says (quote, section).
3. What the code does (paths, symbols).
4. Verdict: real gap | already possible (show how) | misread of the spec | proposed fix is wrong (and why).
5. Smallest design built on existing constructs, with the alternatives you weighed and why they lose.
6. Blast radius: modules, spec sections, IR/codegen/runtime impact, tests.
7. Adjacent issues noticed: bugs, DRY violations, double standards, overlaps/contradictions with other proposals.
Then return to me a summary of at most 40 lines: one verdict line per item plus the most important adjacent issues.

## Setup

- `dist` freshness: `dist/cli/cli.js` was built Dec 14 18:07; no file under `src/compiler/checker` is newer
  (`find src/compiler/checker -newer dist/cli/cli.js` gives 0 files). Some codegen and lowering files are newer,
  which matters to none of these items. The checker in `dist` is current.
- Scratch: `/private/tmp/claude-501/s/797839531921/scratchpad/r4-checker/` (`c1/`, `c1t/`, `c2/`, `c3/`, `c5/`,
  `c6/`, `ex/` = a copy of `examples/bpms-app/bpms` beside a copy of FormBuilder's library). `ddist/` is a copy of
  `dist` with `console.error` traces added, used only to locate root causes.
- CLI used: `node /Users/arash/Projects/istalang/dist/cli/main.js check <file>`.

## Summary

| Item | Verdict | Owning unit | Fix |
|---|---|---|---|
| C1 | **real bug**, worse than reported: unsound | `constructs/expressions/control/select.ts` | Fork the narrowing facts per case and join them, as `if` and `match` do. Move the fork and join into `Branches`, so no branching construct can skip it |
| C2 | **real bug**, in inference. `Json` *is* `Decodable`; the proposal's framing (a union rule) is wrong | `types/fitting/fit/index.ts` `matched`, `types/inference/system/relating/equal.ts` | Inference binds a variable to a recursive type whole, never to its unfolding |
| C3 | **real diagnostic gap** | `resolution/choosing/binding/applicability.ts`, `resolve/explanations.ts` | Give the existing `severalMembers` explanation a "no member" sibling that names the union, substituted |
| C5 | **misread of the spec**: the program is invalid by §5.3. The message is the gap | `constructs/variants/bare-variants.ts`, the 5426 and 5104 report sites | A "name shared by a variant and a type, qualify it" diagnostic. Optional: a spec simplification (below) |
| C6 | **by design** (static-lifetimes design §5.6, a conservative rule with a workaround); the messages are the gap | `rules/lifetimes/findings/reports.ts`, `diagnostics/lifetimes.ts`, `diagnostics/copies.ts` | 5725 should name the type-level remedy (`sendable`/`inert` parameter). 5230 should name the other holder |
| X4 | Half **already possible**: associated-type bounds exist (§8.2) but FormBuilder doesn't use them. Half **real gap**: no derived codec for a mapped or `match` struct type over open keys | `rules/boundary/json-forms.ts` (`mapped: formless`, `match: formless`) | Bound `type Seen: Inert & Encodable & Decodable` in FormBuilder, and defer derived codecs of open computed types to instantiation |

---

## C1 · Narrowing lost after a `select` with a `return` case

### 1. Repro

`c1/main.ista` is the proposal's program, plus `import Inbox from '/std/inbox'`:

```
c1/main.ista:6:9: warning 5421: This is always true, by its operands' types: a branch it guards always runs (§11.1).
 6 |   while got == none:
c1/main.ista:12:3: error 5001: Expected Int, found None.
 12 |   got
```

Narrowing it down (`c1/b.ista`, `c1/c.ista`):
- The same loop with an `if n > 3: return n` or a `match` holding `case 0: return n` checks clean. Only `select` is affected.
- The same `select` outside a loop (`m`) checks clean.

The real defect is **unsoundness**: one case's body sees the facts another case's body produced. `c1t/u.test.ista`:

```ista
ista async fn u(a: Inbox<Int>, b: Inbox<Int>) -> Int:
  let got: Int? = none
  await select:
    case a.receive() as x:
      got = x
      0
    case b.receive() as y:
      got + y          # got is none here; the checker reads it as Int
```

`check` passes it without a diagnostic. `ista test` (with `b.send(5)`) crashes in generated JS:

```
<anonymous_script>:3326
    r43 = r42 + r41;
TypeError: Cannot mix BigInt and other types, use explicit conversions
```

### 2. Spec

- §15.4: "**Sequential evaluation.** Case expressions are evaluated top to bottom … Selection happens only after all
  cases are evaluated."
- §15.4: "**Same type.** Case bodies agree on one type as the branches of `if` and `match` do (§10.1)."
- §11.3 (narrowing of a `let`): "A loop's turn starts from what holds before the loop joined with what each turn ends with". A case body runs from the state after every case expression, and only one body runs.

The proposal's program is valid, and `u` must be rejected (`got + y` on an `Int?`).

### 3. Code

`src/compiler/checker/constructs/expressions/control/select.ts` `checkSelect` loops `checkCaseFuture(...)` then
`branches.add(selectCase.body)` on the one shared `context.narrowing.current`, and never forks or joins facts.
Compare `control.ts` `checkIf` and `checkBranches` (`narrowing.flow(whenTrue, () => branches.add(body)).end`, then
`narrowing.advance(narrowing.join(ends))`), and `match.ts:103-106`, which use the same pattern.

With the loop, case 2's `return` leaves `unreachable(current)` (`constructs/statements/statements.ts:89`) as the
select's end. The loop's turn then brings back nothing (`constructs/narrowing/loop-turns.ts`), so the head keeps
`got: None`, which explains both the 5421 and the 5001. The flow IR (`rules/flow/build/expressions/control.ts`
`selectFlow`) branches correctly; only narrowing is wrong.

### 4. Verdict

Real bug, and an unsound one, not only a false error.

### 5. Design

- In `checkSelect`, check all case futures first, in order, binding each `as` name. This is §15.4's "selection
  happens only after all cases are evaluated", and a future containing an `await` advances facts. Then run each body
  from the facts after the futures, through `narrowing.flow(...)`, and finally `narrowing.advance(narrowing.join(ends))`.
- To keep the rule in one home, move the fork and join into `Branches`. `add(body, from: Facts)` runs the body under
  `narrowing.flow(from, …)` and keeps its end; `Branches.join()` advances to the join. `checkIf`, `checkMatch` and
  `checkSelect` all go through it, so a future branching construct can't forget it. That removes three copies of
  `ends.push(narrowing.flow(...).end)` plus `advance(join(ends))`.
- Weighed alternative: patch `checkSelect` alone, about 6 lines. It loses because it keeps the copied pattern that let
  `select` forget it.

### 6. Blast radius

- Checker only: `select.ts`, `branches.ts`, `control.ts`, `match.ts`. No IR, codegen or runtime change.
- Tests: in `constructs/narrowing/narrowing-flow.test.ts` or `statement-flow.test.ts`, the proposal's loop (accepted)
  and the `u` program (rejected with 5001 at `got + y`).
- Spec: none.

### 7. Adjacent

- The case binding `as x` is declared in the current scope before the body is checked (`checkCaseFuture`
  `context.variables.declare`). Check that it stays scoped to its case once futures are hoisted.
- Tracker Q74 (a select's futures stated twice in the flow IR) touches the same construct but is independent.

---

## C2 · `Json` is not `Decodable`

### 1. Repro

`c2/main.ista`, `c2/b.ista`, `c2/d.ista`:

```ista
import * as runtime from '/std/runtime'
import Json, Encodable, Decodable from '/std/json'
import * as json from '/std/json'
extern live async fn fetch() -> Json
ista async fn go1() -> Json: await runtime.delegate<Json>(fetch)   # OK
ista async fn go2(): const r = await runtime.delegate fetch()      # 5101
fn need<T: Decodable>(x: T) -> T: x
fn a2(j: Json) -> Json: need<Json>(j)                               # OK
fn a3(j: Json) -> Json: need(j)                                     # 5101
fn b3(s: String) -> Result<Json>: json.parse(s)                     # 5101
fn b4(j: Json) -> Result<Json>: json.decode(j)                      # 5101
fn needE<T: Encodable>(x: T) -> T: x
fn a6(j: Json) -> Json: needE(j)                                    # OK
```

```
error 5101: Bool | Int | Float | String | Array<Json> | Map<String, Json> doesn't satisfy Decodable: it needs a JSON form, which a union has only as an optional or as literals.
```

The type in the message is `Json` minus `None`. Even `json.parse(s)` into a `Result<Json>` fails. With the type
argument written explicitly, every case checks.

### 2. Spec

- §17.4 table: "`json.Json` | the JSON it holds … its codecs are the identity".
- §19.2 (via §4.2 Unions): "A union equal to a recursive alias is that alias: `Json | Int` and `Json?` are `Json`."
- §4.6 (04-types/06-type-aliases.md): "Identity is structural (equi-recursive) … two recursive types whose unfoldings
  are equal are one type".
- `src/stdlib/json/json.ista:161`: `fn Json.fromJson(json: Json, path: String) -> Result<Json>` exists.

`Json` is meant to be `Decodable`, and is when written explicitly. The proposal's reading ("the union rule rejects
it") misdiagnoses the cause.

### 3. Code (root cause, traced)

1. Inference unfolds the recursive type before binding. `types/fitting/fit/index.ts` `matched()` does
   `const value = unfolded(found); const place = unfolded(expected);` and then `ownConversion` → `rules.exact` →
   `types/inference/system/relating/relate.ts` `boundVariables` → `bindLower(T, <unfolded union>)`. The traced stack
   is `bindLower ← boundVariables ← relatedAsIs ← rules.exact ← ownConversion ← matched ← matchConversion`.
   `types/inference/system/relating/equal.ts:86` does the same for equalities: its `recursive` branch comes before
   its `variable` branch, so `T = Json` binds `T` to the unfolding. A trace of `settleOne` shows every bound of `T`
   as `kind: 'union'`, never `'recursive'`.
2. Static-function witness lookup depends on the representation. `types/written/names/static-owners.ts`
   `staticOwnerOf` gives the key `recursive → typeKey(type)` (where `Json.fromJson` lives), but for a `union`
   containing `None` it gives `optionalOwner`. So for the unfolded union, `witnessCandidates`
   (`resolution/choosing/candidates.ts:274`) offers only `Optional.fromJson<T>`, with `T = Json - None`, whose bound
   `T: Decodable` fails through the union rule (`rules/boundary/json-forms.ts` `union: … noForm('union')`).
   Traced choices: inferred, `union(7) → candidates: Optional`; explicit, `recursive → candidates: Json → chosen`.
3. `Encodable` works because `toJson(self: Json)` is found through its receiver's parameter type, not a static owner.

Two representations of one type, one meaning (the principle "one representation per meaning"), give two witness
answers.

### 4. Verdict

Real bug in inference, at the checker level. It's not a missing feature and not a spec gap. The proposal's stated
cause (the union rule) is wrong, though its symptom is right.

### 5. Design

- **Owning fix: a variable is bound to a type as given, never to its unfolding.** Unfolding exists to take a value
  apart (§4.6: "No fold or unfold is ever written"), not to name a type.
  - In `matched`, try `rules.exact(expected, found)` on the types as given before unfolding. Unfold only for the
    conversions.
  - In `equal.ts`, test the unknown-variable case before the `recursive` case.
  This keeps every inferred type in the representation the program wrote.
- **Defensive, optional:** make `staticOwnerOf` invariant. A union whose identity key (`typeKeys`, equi-recursive)
  is a recursive type's gets that type's owner. Without the first fix this alone would still leave unfolded types
  flowing into hovers and messages (the 5101 text prints the unfolding), so it is secondary.
- Weighed alternative: special-case `Json` in the codec rules. It loses as a hack, since any recursive union alias
  with a static witness has the bug.
- Weighed alternative: fold every union back into a recursive alias in the union constructor. It loses because the
  graph body must stay a union to be taken apart, and searching all aliases on every union build costs too much.
- Workaround today: write the type argument, `runtime.delegate<Json>(fetch)` or `json.parse<Json>(s)`.

### 6. Blast radius

- Checker inference only: `types/fitting/fit/index.ts`, `types/inference/system/relating/equal.ts`.
- Risk: inference laws (`types/inference/inference-laws.test.ts`, `infer.test.ts`) and recursive-type fitting tests,
  since binding to the as-written type may change what hovers print (for the better).
- Tests: `need(j)`, `json.parse(s)` into `Result<Json>`, `runtime.delegate fetch()` with an extern returning
  `Json`, and a user recursive union with a static witness.
- No IR, codegen or runtime change.

### 7. Adjacent

- Same root, other symptoms: any static-trait requirement (`Self.fromJson`, `Self.default`, `Self.parse`) on a
  recursive union alias, met by a static function declared on the alias, fails under inference. `Default` and
  `Parsable` on a user recursive alias are suspects.
- `c2/c.ista`: a module-local union alias `type V = None | Int | String` with `fn V.fromJson` is "passed over"
  (5145: "a module declaring neither V nor Decodable declares no witness"). That is coherence per §8.2 (a union has
  no module), as specified. Mentioned only because a library writer will hit it next.

---

## C3 · Key-typed parameter mismatch says "Expected K, found String"

### 1. Repro

`c3/main.ista`:

```ista
import Encodable from '/std/json'
struct Table<R> { _key: String }
struct Balance { person: String, days: Int }
fn eq<R: { [_]: Encodable }, K in keyof(R)>(self: Table<R>, field: K, value: R[K]) -> Int: 0
fn use1(balances: Table<Balance>) -> Int: balances.eq("persn", "u1")
fn use5<R: { [_]: Encodable }>(t: Table<R>) -> Int: t.eq("person", 1)
fn use7(balances: Table<Balance>) -> Int:
  const f = "persn"
  balances.eq(f, "u1")
```

```
5:55: error 5001: Expected K, found String.
11:58: error 5001: Expected K, found String.
16:15: error 5001: Expected K, found "persn".
```

The literal is printed as `String` when written in place, and `K` is printed bare, without its union
`keyof(Balance)` = `"days" | "person"`. The "`R` not known yet" case (`use5`, and the proposal's array case) gets
the same message.

### 2. Spec

- §8.1 Member parameters: "A type parameter written `<S in U>` stands for exactly one member of the union `U` … An
  argument whose type is one member of `U` fills it". It is an error otherwise.
- §5.2 Key types: "`keyof(S)` is the union of `S`'s field names as String literal types … Over a type parameter with
  a shape condition it is opaque, holding the literals of the fields the shape names."

Rejection is correct in every case; only the wording is at issue.

### 3. Code

- `resolution/choosing/binding/applicability.ts` `judgedArgument` already special-cases the member-parameter
  failure "several members" (`inference.severalMembers` → `{kind: 'severalMembers', …}`), reported by
  `resolve/explanations.ts` `severalMembersReport` → `checkerDiagnostics.severalMembersArgument` (5130: "'K' stands
  for one member of U, and a value of X may be several; narrow it first").
- The sibling failure, "no member of U takes it", falls through to a plain `Misfit` (`{ index, expected:
  inference.substituted(slot.type) }`) with `K` unsubstituted. That goes to `misfitOf` → `typeMismatchOf` (5001).

### 4. Verdict

Real diagnostic gap.

### 5. Design

- Generalize the existing note rather than add a parallel one: `MatchNotes.severalMembers`
  (`types/inference/system/bounding/notes.ts`) becomes a member-misfit note `{ variable, found, how: 'several' |
  'none' }`, and `Inapplicability.severalMembers` becomes `memberMisfit` with the same `how`. That gives one shape
  for one concept.
- Report with the union substituted by what the call already settled (`R = Balance` from the receiver, via
  `inference.substituted`), and `found` as the argument's literal type, the written literal and not its base. For
  example: `'K' stands for one member of keyof(Balance), "days" | "person", and "persn" is none of them (§8.1).`
- When the union is still opaque (`keyof(R)` with `R` open, as in `use5`), say so: `… keyof(R), whose keys this
  call doesn't know: R's shape names none of "person"`.
- Weighed alternative: a keyof-specific message. It loses because the same gap exists for every `S in U` (an enum
  of statuses, say), and keys are just one union.

### 6. Blast radius

Checker only: `notes.ts`, `applicability.ts`, `call-arguments.ts` (the `Inapplicability` union), `explanations.ts`,
`diagnostics/calls.ts` (5130's template gains the `how`, or a new code beside it). Tests: diagnostic tests for
5130's file. No IR change.

### 7. Adjacent

- `pick<Balance>("persn")` for `pick<R, K in keyof(R)>` gives 5020 ("takes 2 type arguments, found 1"). §8.1 doesn't
  say whether a trailing member parameter may be left to inference when others are written. Not this item, worth
  one line in the plan if the host API uses explicit `R`.

---

## C5 · Variant named like a prelude type (`Cancelled`)

### 1. Repro

`c5/main.ista`:

```ista
struct Decision { ok: Bool }
struct Cancel { reason: String }
enum Outcome { Decided(decision: Decision), Cancelled(cancel: Cancel) }
fn f(o: Outcome) -> String:
  match o:
    case Decided(d): "d"
    case Cancelled(c): c.reason        # 5426
fn g(c: Cancel) -> Outcome: Cancelled(c)          # 5104
fn h(c: Cancel) -> Outcome: Outcome.Cancelled(c)  # OK
fn k(o: Outcome) -> String:            # OK
  match o:
    case Outcome.Decided(d): "d"
    case Outcome.Cancelled(c): c.reason
```

```
7:10: error 5426: 'Cancelled' isn't a variant: only a variant is taken apart as a call is written; take a struct apart in braces (§11.3).
8:29: error 5104: Cancelled has no static function 'from'.
```

### 2. Spec

- §5.3 Qualified names: "Where an enum type is expected (…), bare variant names are enough …; **a name that
  variants of two members share, or a variant and a type share, is qualified there**: `case Decision.Approved`."
- §13.1: "A module's top-level declarations and the names its imports bind can't reuse a prelude name". A variant is
  no top-level declaration, so declaring `Outcome.Cancelled` is legal.
- §12: "The prelude re-exports `try`, `catch` and `Cancelled` alone (§19.1)".

The program is **invalid by §5.3**: `Cancelled` is a name a variant and a (prelude) type share, so it must be
qualified. Declaring the variant is legal, and qualifying it works (`h`, `k`).

### 3. Code

- Binder: `binder/link/index.ts` `#resolveFree` binds `beyond` (imports/prelude) before `isVariant ? variants`. So
  the bare name binds to the prelude struct, and the checker never sees that a variant also has the name.
- Pattern: the refusal 5426 (`diagnostics/patterns.ts` `notVariantCalled`) is reported because the name is a type.
- Call: `Cancelled(c)` is a conversion `T(x)` → `Cancelled.from` (5104).
- The checker already has the bare-variant machinery (`constructs/variants/bare-variants.ts` `chooseVariant`,
  `variantMeant`, `qualifiedHere`; 5107 `bareVariant` with qualified suggestions), but neither report site asks it.

### 4. Verdict

The proposal misreads the spec (the rejection is specified). Its request, a better message, is a real gap. It is not
a name-resolution change.

### 5. Design

- One helper in `bare-variants.ts`, `sharedWithVariant(context, name, expected)`: the variant an expected enum (or
  the module's only enum) has under a name the binder bound to a type. Both report sites ask it before their own
  message: the call-pattern refusal (`constructs/patterns/walk/outcomes/refusals.ts`) and the conversion call's
  "no static function 'from'". When it finds one, they report a new diagnostic: `'Cancelled' names the prelude's
  struct Cancelled and the variant Outcome.Cancelled; qualify the variant: 'Outcome.Cancelled' (§5.3).` That is one
  home and two callers.
- **Optional spec simplification, for the human:** "where an enum is expected and has the variant, the variant wins
  over a type from another module (import or prelude)". It only extends (rejected programs become valid), matches
  Swift's contextual lookup, and removes this diagnostic's reason to exist. Costs: it changes §5.3's explicit
  "a variant and a type share … is qualified", and a bare name would mean different things in different positions,
  which hurts least surprise. Recommendation: keep the spec and fix the message. Workflow vocabulary (`Cancelled`,
  `Withdrawn`, `Expired`) makes this common for BPMS apps, so the human may still prefer the simplification.

### 6. Blast radius

Checker only: `bare-variants.ts`, the pattern refusal, the conversion-call report, one diagnostic in
`diagnostics/patterns.ts` (or `calls.ts`). Tests: a pattern and a call with a variant shadowed by a prelude type and
by an imported type. Spec: none (or a §5.3 edit for the simplification).

### 7. Adjacent

The same silent precedence applies to an *imported* type named like a variant, so the fix must not be
prelude-specific.

---

## C6 · Ownership diagnostics 5725 / 5230 in generic library code

`bpms/forms.ista` has one commit (`fc95c11bf`) and no history, so both cases were reproduced by undoing the fixes the
author made, on a copy (`ex/bpms-app/bpms`, with `../../FormBuilder` resolving to the library).

### 1a. Repro: 5725 (drop `sendable` from both `open` and `check`)

```
forms.ista:29:9: error 5725: 'run' runs code given here, relying on what that code reaches (its 'open') to share nothing with another value given here (its 'check'), of type live async fn(Group<M>.Data) -> Problems?: the two may share one here, and what that code changes could close a cycle through a disposable (§16). Give values sharing nothing, or hold one side through a 'WeakRef'.
 29 |   await run(open, input) fn data: none
forms.ista:32:15: note: 'run' is declared here.
```

- Dropping only one of the two `sendable`s checks clean. Only both plain reproduces.
- The same error comes when `check` is a capture-free top-level function (`await run(open, input, none2)`) or an
  independent parameter (`run4`). Two plain function values are judged by their types, which may hold anything.
- A smaller program without FormBuilder's `Form` (a `shared struct` holding plain functions, `c6/main.ista`) didn't
  reproduce. The finding needs what `Built<M>` reaches (a `Graph` behind `Source`/`View` closures).

### 1b. Repro: 5230 (drop `clone(…)`)

```
forms.ista:40:23: error 5230: This is a second holder of a value that code running meanwhile may copy while another still holds it: write clone(…) around it, so a clone causes the copy (§7.2).
 40 |       const checked = open(none).validate(value)
forms.ista:44:25: note: Where code running meanwhile may copy it
 44 |           const extra = await check(data)
forms.ista:41:13: error 5230: … (same) …
 41 |       match checked:
```

### 2. Spec

- §16 Cycles: "a call whose callee would close one with what it is given … is a compile error … **A plain function
  value may hold anything, since its type doesn't say what it captured.**"
- §7.2 Visible copies: "The holders counted are … state behind a handle …, which code running meanwhile (… a wait
  …) may change."

Both rejections are as specified.

### 3. Code and design record

- `docs/work/done/static-lifetimes/design.md` §5.6, "What closures capture: not refined": "Refining 'anything' into
  what closures of a fitting type actually capture … is not built (decided 2026-11-12): the rule stays conservative
  … The declared answer is an inert function type (proposal 14)". It names "FormBuilder's `run`" as a known case.
- `rules/lifetimes/type-facts/reach.ts`: "What a plain function, a type parameter or an `any` value holds is any node
  at all."
- 5725 text: `diagnostics/lifetimes.ts` `cycleSeparation`. 5230 text: `diagnostics/copies.ts` `extraHolder`, whose
  arguments carry only `CopiedBy`, not the other holder.

### 4. Verdict

By design: a conservative over-rejection with a workaround, consistent with the "lifetimes: conservative and simple"
policy. The proposal is right that the messages don't lead to the fix:
- 5725 names both parameters but offers only remedies that don't apply to generic library code: "values sharing
  nothing" can't be expressed with plain `fn` types, and "WeakRef" doesn't fit either. The remedy the author found,
  typing the callee's parameters `sendable` (or `inert`, proposal 14), isn't mentioned.
- 5230 never names the first holder: the state behind the form's `Graph` handle that `validate`'s result shares.

### 5. Design (diagnostics only, no rule change)

- 5725: when the callee is in the program's source and both parameters are plain function types, append: `or
  declare one of 'run''s parameters 'open' or 'check' sendable or inert, whose type says it shares nothing (§7.4,
  §16)`. The finding already holds the callee's parameter names (`SeparatedParameters`).
- 5230: carry the other holder into the finding (a variable's name, or `state behind <HandleType>` for a handle's
  state, which §7.2 already enumerates) and print it: `…a second holder of a value that state behind Graph also
  holds, which 'await check(data)' may change…`.
- Report one 5230 per copy event, at the first extra holder: `match checked` is a second report of the same missing
  `clone`. design.md §7 says "Each site reports once", but these are two sites with one cause.
- Rejected: refining closure captures (design §5.6, C4). That reverses a recorded human decision, and the type-level
  remedy is one word.

### 6. Blast radius

`rules/lifetimes/findings/reports.ts` and `finding.ts` (thread the other holder), `diagnostics/lifetimes.ts`,
`diagnostics/copies.ts`, the copies analysis that builds 5230 (`rules/copies/`), and test expectations that match
message text. No IR change.

### 7. Adjacent

Proposal 26 C10 (FormBuilder sources become async) will add more awaited callbacks in the same library. Expect more
5725/5230 there, and type its callbacks `inert`/`sendable` from the start.

---

## X4 · Codecs for an associated type in generic code (`Group<M>.Seen`)

### 1. Repro

`ex/bpms-app/bpms/x4.ista`, against FormBuilder as it is:

```ista
fn decodeSeen<M: { [_]: FormNode }>(j: Json) -> Result<Group<M>.Seen>: json.decode<Group<M>.Seen>(j)
fn encodeSeen<M: { [_]: FormNode }>(s: Group<M>.Seen) -> Json: json.encode(s)
```

```
error 5101: Group<M>.Seen doesn't satisfy Decodable: it needs every value inside it to be sendable.
error 5101: Group<M>.Seen doesn't satisfy Encodable: it needs every value inside it to be sendable.
```

The same file against a copy of FormBuilder whose `FormNode` declares `type Seen: Inert & Encodable & Decodable`
(`ex/FormBuilder/form-builder/forms/model.ista:25`). FormBuilder's own modules still check clean with that bound.

```ista
fn d1<M: { [_]: FormNode }>(j: Json) -> Result<Group<M>.Seen>: json.decode<Group<M>.Seen>(j)          # 5101
fn d2<M: { [_]: FormNode }>(j: Json) -> Result<{ [F in keyof(M)]: M[F].Seen }>: json.decode<…>(j)    # 5101
fn d3<S: { [_]: Decodable }>(j: Json) -> Result<{ [F in keyof(S)]: S[F] }>: json.decode<…>(j)        # 5101
fn d4<N: FormNode>(j: Json) -> Result<N.Seen>: json.decode<N.Seen>(j)                                 # OK
fn d5<S: { [_]: Decodable }>(j: Json) -> Result<S>: json.decode<S>(j)                                 # 5101 (sendable)
```

```
x4.ista:4:64: error 5101: Group<M>.Seen doesn't satisfy Decodable: it needs 'fromJson' as Decodable declares it.
x4.ista:5:81: error 5101: { [F in keyof(M)]: M[F].Seen } doesn't satisfy Decodable: it needs 'fromJson' as Decodable declares it.
x4.ista:6:77: error 5101: { [F in keyof(S)]: S[F] } doesn't satisfy Decodable: it needs 'fromJson' as Decodable declares it.
x4.ista:8:53: error 5101: S doesn't satisfy Decodable: it needs every value inside it to be sendable.
```

### 2. Spec

- §8.2 Associated types: "A trait may require an associated type, `type Key`, maybe with a bound: `type Key:
  Stringable & Encodable`. A type meets it with an associated type of that name meeting the bound." So
  `M.Seen: Decodable` is already expressible, as a bound in the trait.
- §5.2 Mapped struct types: "A mapped struct type is an anonymous struct, the same type as any anonymous struct type
  with its fields … for an `S` with a shape condition, [T is checked] once per named entry of its shape and once for
  its other fields, where `S[F]` meets the `[_]` entry".
- §8.2: "`Sendable`, `Encodable` and `Decodable` are derived for [an anonymous struct] as for any struct."
- §8.1: generic bodies compile per instantiation.

A mapped struct over a shape-conditioned parameter whose entries meet `Decodable` should therefore be `Decodable` in
the generic body.

### 3. Code

- `rules/boundary/json-forms.ts` `#formsByKind`: `mapped: formless`, `match: formless`, `associated: formless`,
  `parameter: formless`. An open computed type has no JSON form, so no derived codec.
- `resolution/conformance/conformance.ts` `undeclaredWitness` already defers a derived codec to instantiation when
  `awaitsInstantiation(type)` ("An instantiation may reduce the type to one meeting the trait otherwise … so the
  witness is chosen then", via `computedRequirement`). But it is reached only after `derive` reports `derived`,
  which the formless kinds never do.
- `Sendable` does derive through the mapped type. With the bound it stops being the complaint, so only the JSON-form
  table lags.

### 4. Verdict

- Half already possible: the bound is expressible today (§8.2), and `d4` (`N.Seen` with the bound) checks. FormBuilder
  just never bounded `Seen` by the codec traits.
- Half real gap: no derived codec for an open mapped or `match` struct type, so `Group<M>.Seen` stays non-`Decodable`
  in a generic body even with every entry bounded.

### 5. Design

1. FormBuilder (`examples/FormBuilder/form-builder/forms/model.ista:25`): `type Seen: Inert & Encodable & Decodable`.
   The host's start boundary already decodes `Seen` concretely, so every `Seen` type has codecs. Checked: the
   library still checks with it.
2. Checker: give an open computed struct type (mapped, or a type `match` whose every case is a struct) a deferred
   JSON form. It meets `Encodable`/`Decodable` when the value type of each entry does: the named entries' types and
   the `[_]` entry's `S[F]` read through the shape or the associated bound. The witness is then chosen at
   instantiation through the existing `awaitsInstantiation` → `calledThrough(computedRequirement)` path, where the
   type is a concrete anonymous struct and derives as today.
   - Same mechanism as `T - None`, so no new runtime or IR concept.
   - Lowering already instantiates per type, so the codec call is a normal derived codec of the concrete struct.
3. `d5` (a shape-conditioned `S` itself) is a separate question (could `S` be a nominal struct that declares no
   codecs?). Leave it out of X4.

- Weighed alternative: a `json.decode` overload or a runtime reflection codec for "any struct of Decodables". It loses
  as a second way to decode, against §17.4's "no reflection".
- Weighed alternative: require the library to pass `fromJson` as a function value. That is the current workaround,
  one per form, which the proposal is right to call out.

### 6. Blast radius

- `rules/boundary/json-forms.ts` (form table: deferred kinds), `resolution/conformance/derived/derived-traits.ts`
  and `conformance.ts` (the deferral is reached for computed types), and a lowering check that a deferred codec
  instantiates through the existing per-instantiation path. No runtime change.
- Tests: `d1`–`d3` accepted with bounded entries, still rejected with an unbounded entry, and a round trip at one
  instantiation.
- Spec: §8.4 or §17.4 can state "a mapped struct type whose entries cross crosses", which §5.2 already implies.

### 7. Adjacent

- Tracker B156 (the `Sendable` implied by codecs is judged by search site) is in the same conformance area. Fix X4
  with it in mind, since a deferred computed requirement on a host type is exactly B156's case.
- Overlap: proposal 26 M-items where the host decodes a form's value at the start boundary. With X4 done, the
  library could validate generically, which is the design the proposal mentions.

---

## Cross-item notes

- C1, C2 and X4 are correctness bugs or gaps in the checker. C3, C5 and C6 are diagnostics only. None needs a spec
  change; C5 has an optional extending simplification.
- C2 and C1 share a theme: one construct (`select`) or one representation (an unfolded recursive type) that took a
  path the rest of the checker doesn't. Each fix moves the rule into its one home (`Branches`; "bind as given").
- No overlap found with proposals 9, 10, 12 or 24 for these items. Proposal 14 (inert functions) is the designed
  remedy for C6.
