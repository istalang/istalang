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
