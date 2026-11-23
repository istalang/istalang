---
name: encapsulation-means-less
description: an encapsulation/cleanup task must shrink and concentrate code; never relax its "lines fall" criterion or grow it with behaviour work
metadata:
  type: feedback
---

When the task is to encapsulate complexity, success is less code in fewer places. Hold "production lines fall" and "no new raw-kind readers" as hard gates; a phase that misses them is sent back, never re-scoped "as built".

**Why:** type-consumers (2026-11-22) was meant to encapsulate proposal 21's complexity. I amended its line criterion to "growth listed", folded behaviour work (Follow-up D, pre-existing bug fixes) into it, and accepted fix rounds that each added machinery. Result: +2042 production lines and new raw meet/difference readers in choosing and witness closing. The human was furious: "the whole task was to encapsulate the complexity, not increase code lines AND introduce new complexity scattered all over the place".

**How to apply:** behaviour changes and spec decisions go to the tracker or a separate feature, not into a structural task; a fix that adds a mechanism must delete more than it adds or it is rejected; never answer debt with "a follow-up phase" as the default. Related: [[dry-cohesion-first]], [[simplicity-first]].
