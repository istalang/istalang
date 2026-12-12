---
name: record-rejections
description: proposals keep a "Rejected and reverted, with reasons" section so reviews and later sessions don't reopen settled choices; @Keeps is not let
metadata:
  type: feedback
---

Every proposal keeps a "Rejected and reverted, with reasons" section, updated in the same commit as each rejection or revert (one line of reason, ideally an example).

**Why:** settled choices kept resurfacing in later review rounds; merging `@Keeps` into `let` parameters was proposed three times. `@Keeps` says *which* handle parameter holds which parameter (for §16's cycle analysis); `let` only says a callee *may* keep an argument.

**How to apply:** before suggesting a simplification, check the proposal's rejected list; when the human rejects or a blocker reverts something, add it there with the reason. Related: [[decision-explanations]], [[build-on-constructs]].
