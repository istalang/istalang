---
description: kit-checker-gaps design, Agreeing values and literals (P2c, `checker/constructs/agreement`, `types/fitting`, `types/parts`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Agreeing values and literals (P2c, `checker/constructs/agreement`, `types/fitting`, `types/parts`)

- **A0 (refactor).** The join (`types/fitting/join.ts`) joins compound types part by part in one
  place: tuple elements (B701, `agreeing-tuples-with-none`: `[(1, 20), (none, none)]` agrees on
  `(Int?, Int?)`) and covariant arguments (D18).
- **A1 · B235, B236, B238 (D17, D18; one producer link).** Every value taking one type links as a
  producer before any settles a default (§4.3): a body's exits (`?`) join the result's producers
  before branch tails settle theirs (B235: `b235b` checks with no written result), and a collection
  literal's items, nested in branches too, are producers (B236). Two closed instantiations of one
  covariant type join pointwise (`Result<Int, Never>` and `Result<Never, String>` give
  `Result<Int, String>`, D18), and lowering emits the conversion that fit needs (B238, reachable
  once B236 checks). **[spec] §4.3** names items and the pointwise join. Hook: A1 changes only where
  producers are registered (`agreement/open-agreement.ts`) and relies on settling rule 5
  (`settle.ts`) calling `defaultOf` after every producer of its scope is registered, the order P2b
  keeps; a change A1 needs inside settling goes to the lead for P2b.
- **A2 · B450 (D19).** §4.3 is reworded: a freshly built literal stays open and may widen its
  invariant parts in a join (no alias sees it narrower). The code (`widening.ts` origin `'built'`)
  stays; `invalid-invariant-widening.ista`'s known-bug expectation goes, the file renamed to state
  the rule.
- **A3 · B243.** Widening a nominal type's argument stops at its parameter's bound
  (`widenedChildren`): `[bD(), bD()]` is `Array<Box<"draft">>`. The bound comes from the existing
  `TypeRules` reader of a declared parameter's bounds (`knownBoundsOf`, or `openBoundOf` as P2d · T1
  extends it), substituted against the other arguments; no new member beside them.
- **A4 · B185.** A literal waiting on a conversion is refitted once its target is fixed, and an
  element built through its guide is advised as the whole (`fitting/fit/literal-advice.ts`,
  `resolution/applying/argument-fit.ts`): all four `b185` forms check.
- **A5 · B208 (D16).** An assignment narrows to the literal where the declared type holds literal
  members, widening to the base only where the declared type holds the base; `y == E.C` decides as
  `y is C` does (one rule). **[spec] §11.3** Narrowing reworded. New 5421s in such code are the
  intended break.
