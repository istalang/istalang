---
description: review findings on proposal 20 from the 2026-11-20 review of the split, not yet decided — read when settling and planning proposal 20
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [review, proposal-20, trailing-lambdas]
---

# Trailing lambdas — open review findings

Found by the 2026-11-20 review of proposal 6's split into proposals 6, 19 and 20 (raw report:
`../familiar-forms/research-raw/second-review-split.md`). Each item says what was found and what the
tech-lead proposes. None is decided: proposal 20 is out of scope until it is settled and planned
on its own.

1. **Aliases and callback names.** An alias's signature must equal its target's, but names aren't
   part of a type's identity, so `any`'s callback could name its parameter `x` while `some`'s is
   `it`. Then `xs.any { it > 0 }` and `xs.some { it > 0 }` would see different names.
   **Proposed:** an alias's callback parameter names must equal its target's, owned by whichever of
   aliases and proposal 20 lands second.
2. **"Lost" is incomplete.** Today a deferred call's arguments run now, so `retry f(load()?)` and
   `retry f(await x)` compile. After proposal 20 the `?` is refused inside, and the `await` makes the
   function async, which changes what `retry` must accept. **Proposed:** both are listed.
3. **The prelude-name rule for std callbacks** was "an error at the declaration" when decided, and
   became "a test checks the std". **Proposed:** keep the test, which is simpler, and record the
   change. A user library naming a callback's parameter `max` still gets the error at each use that
   hides `max`.
4. **The decisions record:** moved questions keep their old numbers in brackets, so the raw reviews'
   references resolve, and the name-mismatch question keeps the option it rejected.
