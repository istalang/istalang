---
description: uikit-kitchen plan — a kitchen-sink app showing every uikit component live
status: active
last_updated: 2026-12-20
---
# uikit-kitchen plan

Process: one phase, forked (a long build over ~50 components), reviewer yes; QA skipped: the page is a demo whose behaviour is the kit's, already covered by the kit's tests; a drawing test over the kitchen (every component in `GROUPS` appears) is the acceptance. No merge review: the one phase review sees the whole diff.

## P1 · Kitchen app
Scope: a new ista app `ista/kitchen/` (the uikit's showcase), installed by default beside leave (`INSTALLED`), with one page per kit group (actions, inputs, content, records, layout, navigation, feedback, overlays). Each page shows every component of its group in its main variants, sizes, tones and states, inputs bound to live states (their values echoed), actions showing what they did (toasts, a modal, a confirm), and the design kit's purchase-review screen reachable (views-test-app's `review` page installed too, or the kitchen links it). Written as an app writes views: through the generated constructors only.
Acceptance:
- `npm run dev` shows the kitchen's pages in the page list.
- A drawing test renders each kitchen page and finds every component of `uikit/components.ts` GROUPS at least once (`when` included); it fails when a component is added to the kit and not to the kitchen.
- ista check and the hosted-app suite pass.
