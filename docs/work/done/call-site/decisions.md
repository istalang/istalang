---
description: decisions the lead made on the human's behalf for call-site (autopilot from 2026-12-17) — read to review them
status: active
applies_to: call-site
last_updated: 2026-12-17
tags: [call-site, decisions]
---
# call-site — decisions

## `Caller` lives in the prelude, not `runtime`

- Question: the implicit `__caller` parameter needs its type in every module; `runtime` is loaded
  only when imported.
- Decided: declare `Caller` in the prelude (global, like `Future`).
- Why: `__caller` is language sugar now, not a library call; the cost is one small type.
- Alternatives: make `runtime` a role module loaded by every program, pulling in json, inbox,
  `_endings` and lifetimes into every program.
- Shows in: `src/stdlib/prelude/`, spec §6.1, §19.1.
