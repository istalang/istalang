---
name: context-budget
description: agents must not stop or hand over for "low context" before ~800K used; restarts waste time and tokens
metadata:
  type: feedback
---

Context isn't low at 300K: sessions go to ~800K and still have ~200K left. Agents (forks, experts) don't stop or hand over before ~800K used.

**Why:** every relay costs time and tokens to rebuild the context; P4e lost five relays to agents stopping at ~300K (2026-12-13).

**How to apply:** every brief says "don't hand over before ~800K context used"; one agent carries a phase to its end.
