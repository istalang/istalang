---
description: debts the language-coverage task made or found, each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [debts, language-coverage]
---

# Debts

- [ ] Rename `slowTestTimeout` to `longTestTimeout` (test/timeouts.ts calls it the long limit since p1b; "slow" now names the slow project). One `tsm rename`. Left in p1b because it rewrites the test files P1a and P3 edit side by side; P5, after the moves.
- [ ] `-u` (`test/conformance/harness/stated.ts` `withMarkers`) writes several diagnostics of one line as one marker line (`#~^ 5025 \`_\` #~^ 5607 …`), against design §1's one marker per line; it should write `#~^`, `#~^^`, … each on its own line. Found by p3i, which split them by hand.
