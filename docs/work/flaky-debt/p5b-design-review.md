---
description: cold review of the P5b design (g4b-accept-designs.md at 670041387) against the code and decisions.md — stand-in semantics, placeholder punning, unprototyped tables, stale text; read before implementing P5b
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, review, p5b, checker, cycles]
---

# Design review: P5b (g4b)

```
REVIEW: plan (P5b design)
VERDICT: revise. The direction is sound; four changes are needed before code.
```

This is a second opinion, not an instruction. Check each finding against the code and decide for yourself.

The core designs fit the codebase well:
- A default as an alias body, reusing the recursion graph: no new `Type` kind and no laziness.
- Binder scoping for unions and defaults.
- The written-pattern walk for implied constraints.
- Splitting the derived kind bound out of the written one.

Each of these reuses an existing mechanism instead of adding a second. The findings concern what the stand-ins do to *other* programs, and where the evidence stops.

## QUALITY / CORRECTNESS — must fix

### 1. A stand-in changes the answer of every SCC member, not just the re-entered one, and decisions 3/4 are unprototyped
**Where:** g4b §5, "Struct constraints | 3 | Unchanged from g4" and "Trait constraints | 4 | Unchanged"; order step 6.

`entries/entry.ts` `answerOf` answers the stand-in for any entry that is `running || member`. `index.ts` `#produce` fires `reportMember` for every member of the component. Today a member of a table with **no** stand-in answers its computed value (`entry.value`). So giving `constraints` and `struct constraints` a stand-in plus a report changes more than the reject cases. Any component those entries happen to join, entered at another stand-in table, flips them to `[]` for good and reports a cycle at them:
- `met instantiations` (exists today);
- P5a's new `proposed instantiations` stand-in;
- `function results`.

`constraints` is read inside every witness search, which makes it the likeliest table to sit inside someone else's component. g4b's evidence ("242 files green") covers G2, decision 5 and decision 6. g4 never prototyped decisions 3 and 4 either (it prototyped WS3 only).

**Principles:** Step back (front-load uncertainty), Local reasoning (a table's answer must not depend on a distant cycle).
**Change:**
- Prototype decisions 3 and 4 now, on top of the decision 5/6 diff plus P5a's WS3. Run the corpus (`test/`), lowering and the editor suites.
- Assert that no corpus program gains a diagnostic.
- Move the step before decision 1 in the commit order, since it is the riskiest unknown left.

### 2. G2 makes a silent error type possible, and the check for it arrives last
**Where:** §1 G2, "The stand-in carries no report … WS1's generator should assert 'an error type is always explained'"; the order puts the generator at step 7, after P5a.

`resolved types` is the most central table, and its stand-in (`errorType`, unreported) now applies to every node entry that joins any component (finding 1's mechanism). The plan's own contract makes an error type mean "explained → silent":
- `stops(type)`;
- P1's `Computation.of` → `unknown`.

So a silent error type silences the whole downstream chain: a program checks with no diagnostic, and lowering later hits `unreachable`.

**Principle:** One representation per meaning (`errorType` would then mean both "explained" and "cycle swallowed").
**Change:** land the "every error type is explained" assertion together with G2, not with the generator. Put it in the existing "checking is total" property and the corpus sweep: any error-typed resolved node lies inside a reported diagnostic's span, or under a reported cycle member. It costs a few lines in the test kit and guards P1's contract too.

### 3. A default's placeholder puns on the parameter itself
**Where:** §2 "The placeholder is `parameterType(owner)` … the `TypeParameter`, unambiguous after G1"; the prototype `placeholderOf: closing.aliases.has(parameter) ? parameterType(parameter)`.

G1 only stops a default from naming *its own* parameter. A **later** default may name an earlier parameter, and decision 7 makes that legal: in `struct P<B = Array<P>, C = Map<B, P>>`, C's body writes `B` as an open parameter. That is the same `parameterType(B)` that stands for B's default while the group closes. Aliases avoid this because their placeholder key is the `TypeAliasDeclaration`, never one of its parameters.

Today the collision is unreachable only by accident: `#irregularReference` requires equal `ownParametersOf` lengths around every edge, so `D_B` and `D_C` of one declaration can't share a regular group, and the example reports 5128. Nothing states that invariant, and a later relaxation of regularity would silently close `Map<B, …>` into `Map<D_B, …>`.

**Principle:** AGENTS.md "One representation per meaning; no punning".
**Change (simplest first):**
- **(a)** State the invariant in `recursive-bodies.ts`'s banner and pin `struct P<B = Array<P>, C = Map<B, P>>` (→ 5128) as a red-first example.
- **(b)** Give the default its own placeholder key. That means a `ParameterKey` member, which is a root change, so take it only if (a) feels too fragile.

### 4. The prototype and g4b still carry the overruled reading of decision 6
**Where:** the verdict row "6, implied constraints keep alias reach"; §4 "Reach"; the §7 last bullet ("for the human to confirm"); `/tmp/g4b/decision5-6.diff` (still holds the `usesIn(aliasedType(W))` body walk).

`decisions.md` item 6 now reads "from the written pattern only". An implementer applying the diff lands the body walk the decision removed: a second reading of what 5101 already enforces.
**Principles:** DRY, and D (a doc left wrong costs every later session).
**Change:**
- Drop the body walk from the diff.
- Fix the verdict row and the §4 heading, and delete the §7 bullet.
- Add the `infer-constraints.test.ts` cases that today rely on body reach, if any, to the red-first table as expected narrowings.

## SHOULD FIX

5. **B199's second diagnostic has no owner.** §3 "Silence the 5132 through the shared 'already explained' rule (plan-review finding 2)" doesn't fit that contract. The plan's rule is `stops(type)`, and the bounds stand-in `unbounded` is not an error type, so `stops` never sees it. Decide in the design: either pin both diagnostics in the test and say why, or let the written-bounds stand-in carry an explained marker that the `.Child` lookup stops on. Don't defer the choice to P1.
6. **Decision 5 adds a spec rule the human hasn't made.** "A kind its struct constraints would derive through itself is `"simple"` unless a `DataKind` is written" (§7, §8.2 text) is new language behaviour. It is an over-rejection, which matches the human's "conservative, with a workaround" preference, but it needs a line in `decisions.md`. The conformance message it produces should also name the workaround (write `DataKind<…>`), or the over-rejection is invisible to the developer.
7. **Newly legal programs have no end-to-end test.** Decision 1 turns throwing programs into accepted recursive types (`struct Tag<T = Array<Tag>>`, mutual struct defaults). Add one lower-and-run example. Lowering's "compiles every program the checker accepts" property won't sample these shapes. Also, `struct Tag<T = Tag>` is accepted (`[]`) until `checkFiniteAlias` takes owners: keep 5211 in the same commit as the owner generalization, never after it.

## NITS

8. Decision 1 was suite-checked only against checker, `computed` and `unions`, and separately from the decision 5/6 diff. Run the combined diff over the whole quick project once before the first commit.
9. The prototypes live in `/tmp/g4b`, which a reboot clears. Push them to a scratch branch, not to `docs/work`.

## INTEGRATION

- **P1:** findings 2 and 5 touch P1's "already explained" contract, so add both to the plan's Contracts table.
- **P2:** no shared files, as claimed, but P2 changes how recursion-free unions nested in node bodies normalize, so default-printing expectations (`Tag<Array<Tag<…>>>`) may shift. Re-run P5b's examples after both merge.
- **P5a:** finding 1's prototype should include WS3.

## ARCHITECTURE DOC

Update after landing:
- `docs/reuse/types-and-fitting.md` or the alias-recursion entry: an owner is now an alias or a default.
- The memo docs: `resolved types` now has a stand-in.

## Root causes

- **Stand-ins are treated as local, but they are component-wide.** Each fact table's stand-in is argued from its own reject case. The framework applies it to every component the entry joins, so each new stand-in is a global change to the checker's answers. A sentence in the `entries/` banner, "adding a stand-in changes answers of any component the table joins", and a no-new-diagnostics corpus check per stand-in commit would make this visible.
- **Derived data baked into written facts.** g4b says this itself (§9): `DataKind` in the bounds and in the struct-constraint entry rule. Decision 5's whole table exists to undo it. The remaining entry-rule form is correctly filed as its own row.
