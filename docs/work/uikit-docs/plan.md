---
description: uikit-docs plan — help text for every uikit component and type, declared in its schema, generated as LSP-visible comments
status: active
applies_to: examples/hosted-app/uikit
last_updated: 2026-12-20
---

# Plan

**Process:**
- Two sequential phases. The content phase needs the contract that P1 fixes, and splitting it by
  group happens inside P2, with research subagents.
- P1 is reviewed (structural, codegen). P2 is reviewed and QA'd, because doc accuracy against the
  design is its whole value.
- One phase review sees each diff, and the phases are sequential, so the merge review is skipped.

Final state: design.md.

## P1 · Doc contract and generation

- Add `doc` to `defineComponent`, the type helpers and `externOf` (design.md § Contract). Here
  `doc` stays optional; within a given doc, the types require every prop, variant and field.
- The generator writes the comments where design.md § Output says.
- Button and ButtonVariant get real docs as the worked example.

**Acceptance:**
- `generate.test.ts` passes.
- Hovering `button` in an app's `.ista` (language-service test) shows the summary, the sections
  and the props list with types and defaults.
- Hovering a struct field or an enum variant shows its line.
- `when`'s hand-written ista is held to its generated comment.

## P2 · Docs written from the design

- Research subagents, one per group (actions, inputs, content, records, layout, navigation,
  feedback/overlays, values/kit types), each read three sources:
  - the design kit (the artifact, saved as `Kit*.dc.html`);
  - the component's actual React implementation, reviewed before writing a word: how it handles
    each prop, its states, and its size classes (`styles/kit.css`);
  - its schema.
- From these they write each doc, describing what the code and design do, not guesses. Their raw
  findings are saved to `research/`.
- Last step: `doc` becomes required.

**Acceptance:**
- Every component and type doc covers shows, behaves (including responsive changes), use and
  props.
- Each claim matches the view's code or the design.
- QA samples the docs against the running kitchen and the design.
