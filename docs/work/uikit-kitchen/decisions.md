---
description: decisions meso made on the human's behalf on uikit-kitchen in autopilot — review them
status: active
last_updated: 2026-12-20
---
# Autopilot decisions — uikit-kitchen

## "More" placement in every actions row
- Question: More last only in a Page header, or in every actions row (dialogs, cards, forms)?
- Decided: last in every actions row (one rule in ActionsRow).
- Why: one placement rule, no prop for two; follows the "More last" default the human accepted.
- Alternative: More last only in Page header, first elsewhere (a prop on ActionsRow).
- Shows in: P2, commit f402ec5a4.

## Showcase pages in their own app
- Question (berevo, P3b): put the five showcase pages in views-test-app, or in a new `showcase` app?
- Decided: a new `ista/showcase/` app, installed beside kitchen. Purchase request moves into it, and views-test-app goes back to holding only appkit's test probes.
- Why: views-test-app's build grew from 11.5 s to 19.8 s, and every appkit test paid for it. Keeping showcase screens out of a test fixture keeps both cohesive.
- Alternative: keep everything in views-test-app and give its build hooks the long limit.
- Shows in: P3b.
