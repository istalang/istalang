# Decisions made on the human's behalf (autopilot)

## Steps: shown `current`, editable `revisit` (before autopilot, unreviewed by the human)
- Question: with edits routed only by a prop's declared type, how does Steps both show a stage and let a press on a done step move it?
- Decided: `current: Reactive<V>` (shown only), `revisit: Editable<V>?` (the state a press sets; absent = no revisit). Kitchen writes `steps(_stages, stage, revisit: stage)`.
- Why: plan review found that picking editability by the runtime member made any State passed to a display prop client-editable; a static type is the only safe rule.
- Alternatives: `current: Editable<V>` with read-only callers wrapping a value in a state (review.ista's stage comes from a query: awkward); two separate components.
- Shows in: `uikit/navigation/steps/*`, `ista/kitchen/navigation.ista` (p2).
