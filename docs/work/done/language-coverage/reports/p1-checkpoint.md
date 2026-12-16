---
description: lead's checkpoint after the P1 merges — verify result and the design §2 per-test cost measurement
status: active
last_updated: 2026-12-15
---

# P1 checkpoint

- Task branch after p1a, p1b and main merged (da61e4ffa): `npm run verify` green — 732 files,
  26,974 tests passed, `test:std` 279 passed.
- design §2 cost targets (≤ 10 ms per run test, ≤ 2 ms per reject file), all 17 chapter runners in
  one quick run, at load average 65 on 12 cores: 471 tests (391 files: 121 reject, 11 suites,
  259 whole programs) in 17.5 s wall, 125 s CPU ≈ 265 ms CPU per test, std load per worker
  included. Not conclusive under that load; to re-measure on a quieter machine before P3 adds
  thousands of cases, with a per-kind breakdown (reject, suite, whole program, std fixed cost).
