---
description: review findings on proposal 19 from the 2026-11-20 review of the split, not yet decided — read when settling and planning proposal 19
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-23
tags: [review, proposal-19, narrowing]
---

# Narrowing — open review findings

The [design open questions](design.md#open-questions) consolidate this review with the later compiler probes and plan review.

Found by the 2026-11-20 review of proposal 6's split into proposals 6, 19 and 20 (raw report:
`../familiar-forms/research-raw/second-review-split.md`). Each item says what was found and what the
tech-lead proposes. None is decided: proposal 19 is out of scope until it is settled and planned
on its own.

1. **One region, one owner.** Proposal 19's Rule 2 defines where a test holds; proposal 12's
   facts use the same region (now said there). **Proposed:** proposal 19's implementation notes
   say it is built once, by whichever of the two lands first.
2. **"Lost" claims nothing breaks, which is wrong.** A name inferred from a narrowed one gets the
   narrower type:

   ```ista
   if x != none:
       let y = x        # today an Int?; after, an Int
       y = none         # compiles today, an error after
   ```

   The same goes for `[x]` then `.push(none)`, and for an overload chosen by `x`'s type. **Proposed:** "Lost" lists them, as TypeScript users know them.
3. **`x is not limit`, with `limit` a top-level constant.** Proposal 6's error (a pattern binding
   over a constant) and proposal 19's (`is not` binds nothing) both fire. **Proposed:**
   proposal 6's wins, since it names the fix: compare with `==`.
4. **Gaps the narrowing research found and the proposal never said.** **Proposed:** an "Open
   questions" section in proposal 19, to settle before it is planned:
   - comprehension filters and `case` guards are also places where a test holds;
   - whether a `match` case narrows its subject's name, not only reads variant fields;
   - variant fields after a failed test (`d is not Approved` then `d.by`);
   - context constants are accessor calls, so they don't narrow.
5. **Small fixes:**
   - a behaviour row for `?.` on a non-optional;
   - inlay hints show declarations only, so that claim goes;
   - the raw narrowing report's header names proposal 19.
