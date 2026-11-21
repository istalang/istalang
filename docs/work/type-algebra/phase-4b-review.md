---
description: review of type-algebra phase 4b (Never's traits, a member union in a trait bound, == legality), diff 20657f23..c1adcf11 — read before fixing phase 4b or merging it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-4b]
---

# Phase 4b — review

REVIEW: phase 4b (`20657f23..c1adcf11`, 7 commits)
VERDICT: **changes required**. C1 is a silent miscompile: programs main refuses now check and give
wrong answers. Everything else is small.

Treat this as a second witness, not an instruction: validate each finding yourself and decide.

The acceptance criteria hold as tested: the `Array<Never>` row, `DataKind<"live" | "simple">`
accepted and `Tagged<"draft" | "sent">` refused, and `==` taking unrelated sides only where one is a
literal or `none`. The legality rule lives in `resolution/calls/equality.ts`, not
`constructs/expressions/` as phases.md and design 4.1 say. That is the right call: literal and field
patterns (`constructs/patterns/`, a lower layer) take the same rule, so the expressions layer can't
be its home. Update phases.md §4b and design 4.1 to match. Folding `fitEqualSides` and
`decidedEquality` into one `equalityOf` read by all three callers is a real DRY gain.

## CORRECTNESS — must fix

### C1. Three conformance verdicts now accept equivalent types that lowering lays out differently

Commit `fbbb9eca` (labelled `refactor`) moved these from `sameNormalForm` to
`equivalent(...).kind === 'yes'`:

- `witnessChosen` in `conformance.ts`: a witness's result against the required result;
- `fieldGetters` in `meetings.ts`: a stored field reused as a trait's required field;
- `ruleShortfall` in `shortfalls.ts`: a struct constraint's `name: Type`.

At each site a "yes" also tells lowering to use the value **as it is, with no conversion**. Two types
can hold the same set of values yet be laid out differently. The design's own example (2.2) is
`(Int | String, Bool)` against `(Int, Bool) | (String, Bool)`.

Run with `node dist/cli/main.js run` (dist built after `c1adcf11`):

```ista
trait Pairs { fn pair(self: Self) -> (Int, Bool) | (String, Bool) }
struct Doc { n: Int }
fn pair(self: Doc) -> (Int | String, Bool): ("x", true)
fn viaTrait<T is Pairs>(t: T) -> (Int, Bool) | (String, Bool): t.pair()
live async fn main() -> Bool:
  const want: (Int, Bool) | (String, Bool) = ("x", true)
  viaTrait(Doc{n: 1}) == want
```

| Program | main | phase 4b |
| --- | --- | --- |
| above (witness result) | error 5101: "Doc doesn't satisfy Pairs … the one declared gives (Int \| String, Bool)" | runs, prints `false` |
| `trait Held { held: (Int, Bool) \| (String, Bool) }`, `struct Box { held: (Int \| String, Bool) }`, read through `T is Held` | error 5101: "needs a field 'held: …'" | runs, prints `false` |
| `S is struct { held: (Int, Bool) \| (String, Bool) }` given that `Box` | error 5134 | runs, prints `false` |

In every case the values are equal, so the right answer is `true`.

**Fix (simplest).** Keep these three on `sameNormalForm`, and add the three programs as tests that
are refused, as on main. Read the design's criterion as it is meant: a yes that lets lowering reuse a
value unconverted is a layout question.

The alternative is `equivalent` plus a recorded conversion at each site. That is more code, and no
spec row asks for it.

**Checked and safe:** the `==` family (`comparable`, and through it literal, field and constant
patterns) is protected today by lowering's new `comparedAlike`. It re-fits the sides from the
instance's types, so the same pair compares correctly (`[true,false]`, as on main). Q1 makes that
protection hold by construction.

**Process:** the behaviour change sits in a commit typed `refactor` (Clean Dev B.5). Any commit that
fixes this is a `fix`.

### C2. "A literal or `none` side" is defined twice, and the two definitions disagree

**DRY; reuse what exists.**

- `isLiteralSide` (`resolution/calls/equality.ts`) counts a literal by spelling or by type, but
  `none` only by spelling.
- `decidedEquality`'s `literalAgainstKnown` (`types/fitting/equality.ts`) uses a third definition.

So `w == none` is taken while `w == n`, with `n: None`, is refused, although Rule 14.3 says
"a literal or `none`". `hasOneValue(type)` (`type/primitives.ts`, "a literal's or `none`") is already
exactly that test. Use `isLiteralSide = hasOneValue(type) || writtenLiteral(node) !== undefined`.
The written `none` then needs no case of its own, since its type is `None`.

`literalAgainstKnown` goes when phase 6 replaces `decidedEquality`. Note in phases.md §6 that it is
deleted then, not ported.

## QUALITY — must fix

### Q1. No double standards: an `==` side's conversion now has two homes

- **Checker:** `fitEqualSides` records a fit on a side's expression (`context.fit`), trying **right
  into left first**.
- **Lowering:** `comparedAlike` (`lowering/flow/operations.ts`) re-fits every `==` from the
  instance's types, trying **left into right first**.

For a non-generic `==` the two run back to back: the recorded conversion makes the types equal, so
lowering's fit does nothing. For `t == 5` only lowering's runs. Their precedence disagrees wherever
both directions fit.

**Fix:** keep the AGENTS.md rule, "contracts carry semantics, never premature layout".
- The checker decides only legality (`fitOf(...) !== undefined`, recording nothing).
- Lowering derives the conversion from the concrete types, as `comparedAlike` already does for every
  `==`.
- Delete `SidesFitting.fit` and the recording loop.

This is less code. It also makes `comparable` returning `equivalent` safe by construction, not by
accident (C1).

Before deleting, confirm nothing else reads an `==` side's recorded fit, for example flow-uses'
`copy` handler or the lifetime rules.

**Cost if unfixed:** every change to fitting has two places to land, and the two can choose
different sides.

### Q2. DRY: a second list of what a trait's requirements hold

`requirementsMention` (`parameter-bounds.ts`) lists a trait's parts: its functions with their own
type parameters' bounds, its fields, and its associated types' bounds. `partsOf`
(`wiring/program/program-type-rules.ts:336`) already lists them for variance, covering only functions
and fields. The two lists already disagree.

Example: `trait Keyed<S in Status> { type Key is Tagged<S> }`. Rule 14.2 counts `S` as mentioned.
The usage walk never meets it and settles it covariant.

**Fix now (4b's half):** one enumerator in `types/traits/`, beside `requiredFunctions`,
`requiredFields` and `requiredAssociatedTypes`, of the types a trait's requirements hold.
`requirementsMention` reads it.

**Debt (variance's half):** `program-type-rules.ts` belongs to 4a (plan, shared files), so moving
`partsOf` onto the enumerator waits for 4a. Filed as tracker Q92. Whether variance should count
associated-type bounds is that item's question.

**Cost:** every new kind of requirement must be added in two places, and they have already drifted.

## QUALITY — should fix (small)

### Q3. Contain complexity: `Never`'s conformance policy is spread out

`never-traits.ts`' banner states four rules but holds one function, `runsWithoutValue`. The other
three are `isPrimitive(type, 'Never')` branches inside `conformance.ts`:
- `conform` skips the derivation;
- `conform` skips the getters;
- `undeclaredWitness` chooses the witness.

Fix: one early branch in `conform`, handing `Never` to a function in `never-traits.ts`, so the
banner and the code sit together and `conform` stays free of `Never`.

### Q4. One way per problem, no punning: lowering treats code reached only with a `Never` value two ways

- `switchOverMembers` (`lowering/synthesized/trait-objects.ts`) emits `unreachable`.
- `readRequiredField` (`lowering/values/required-fields.ts`) returns the `Never` register as the
  field's value, a register of one type standing for another.

Emit `unreachable` in both.

### Q5. DRY nits

- `noteConstraints` (`written/type-arguments.ts:124`) adds a third spelling of "a trait's arguments
  plus `Self`". The other two are `typeArgumentsFor` (same file, `:58`) and `constraintSubstitution`
  (`traits/constraints.ts:180`). For a trait, build it with `constraintSubstitution`.
- Stale pointer: `constructs/expressions/operators/operators.ts:11` still names
  `types/fitting/equality.ts` as `==`'s home.
- A stray blank line splits the imports at `decided-conditions.ts:22`.

## QUALITY — filed as debt

1. Variance's `partsOf` onto Q2's enumerator, after 4a → tracker **Q92**.
2. **The `Answer` → boolean collapse is spelled inline at every caller.** This phase adds seven
   (`.kind === 'yes'`, `!== 'yes'`, and two local `same` lambdas), and 4a is converting about 100
   more. Each one silently decides that "not yet" counts as "no". Design 6.1 has a choice made now
   report "write the type" or "too large" instead, and phase 7 must find every site that drops a
   `NotYet`. One named collapse in `types/type/answers.ts` makes them greppable. This changes the
   algebra's API, so it is the tech-lead's call (plan, contracts) → tracker **Q93**.

## ARCHITECTURE DOC

Still accurate. The `resolution/calls` line now names `==`'s rule.

## Root cause

C1 and Q1 share one cause. Design 2.2 sorts `sameNormalForm` callers into two groups:
- "a key, a cache or lowering → identity";
- "a verdict a user sees → set equality".

It misses a third group: verdicts whose "yes" licenses lowering to skip a conversion. Those are
layout contracts that look like verdicts. I approved that criterion in the design review and missed
this; it is my miss as much as the implementer's.

**Phase 4a is applying the same criterion to about 100 callers right now.** Tell its tech-lead before
it merges. The test for each caller: "if this says yes, does any later code use one type's value
where the other is expected, unconverted?" If so, the caller is `sameNormalForm`, or `equivalent`
plus a recorded fit.
