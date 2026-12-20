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

## P2 · Visual parity with the design kit, and page titles once
Added after the human reviewed the kitchen (2026-12-20). Scope:
- every visual issue in `research/visual-issues.md` (QA agents comparing the kitchen in a browser at 375, 768 and 1280 px against the design artifact's Kit pages), including the human's: ListItem hover past its radius; SegmentedControl stretching full width; size classes stuck at regular (no 3 columns at wide); clickable Card broken; disabled inputs without their border; Steps without connecting lines; Select/MultiSelect menu not matching its trigger's width, stray border at its top-left;
- tracker Q251, the human's choice (a): `page` takes the title its registration gives; a page's title is written once.
Acceptance: each listed issue fixed and re-checked in a browser at the three widths (screenshots in the report); Q251's row removed; ista check and the hosted-app suite pass. Built by a cold expert from the issue list; review yes; QA yes (the visual re-check).

P3a and P3b were added after the human's second look (2026-12-20). They run beside P2's last fixes, in their own worktrees, because they touch the example apps and the mock platform rather than the kit. Their files don't overlap each other's, so they also run beside each other.

## P3a · Platform shell and leave pages
The mock platform (`platform/web/app.tsx`) and the leave app:
- **Person picker:** it moves out of the flow above the layout into a place of its own (the sidebar's head or a top bar), so it no longer pushes the whole layout down.
- **Side menu:** the active page is highlighted, and every item has a pointer cursor. Services ("actions") leave the menu.
- **Chat page:** a "Chat" page in the menu.
  - It shows the chat thread, with the services' start buttons as the last item inside the chat.
  - To do and Following sit on the same page, side by side at wide sizes and stacked at compact, laid out with the kit's layout components.
- **Leave app pages** (leave, days left, team): they get a proper page layout, as the kitchen's pages have (`Page` with its header and sections).

Acceptance:
- Checked in a browser at 375, 768 and 1280 px (screenshots in the report): the person picker no longer pushes the layout down; the active item is highlighted; no services in the menu; the Chat page shows the thread with the service buttons last, and To do and Following side by side when wide.
- The hosted-app suite passes.

Review yes; QA yes (visual, in a browser).

## P3b · Showcase pages
Add example pages beside "Purchase request" (views-test-app) that use the kit's components in real-world scenarios, such as:
- a settings form;
- a records list with filters and a detail page;
- a dashboard of stats and charts;
- an onboarding flow with steps.

Together with Purchase request, they use every GROUPS component at least once, and each page reads as a real product screen, not a catalogue.

Acceptance:
- A drawing test finds every GROUPS component across the showcase pages.
- Each page has been checked in a browser at 375, 768 and 1280 px, with screenshots in the report.
- The hosted-app suite passes.

Review yes; QA yes (visual).

## P4 · Demo polish
Added at the human's request (2026-12-20). It takes ideas from `examples/FormBuilder` to make the hosted-app demo pretty. The sources to read are `src/app.css`, `src/app.tsx`, `src/theme-toggle.tsx`, `form-builder/renderer/renderer.css` and `motion-defaults.tsx`.

Where the design kit specifies something, the kit stays loyal to it. Polish goes only where the design is silent.

Scope:
- **Dark mode:** a theme toggle. Dark values come from the chysta tokens where they exist, and are derived from them where they don't.
- **Background:** a pretty app background behind the shell.
- **Page width:** a max-width for page content, so desktop, tablet and mobile each read well.
- **Field motion:** fields animate when they hide or show (`motion`, the library FormBuilder already uses).
- **Page card:** each page sits inside one card-like frame, as FormBuilder's Order and Supplier pages do: a nice border and radius, a shadow over the background, and a transition when the page changes. Nothing of the view leaves that frame. This is a visual frame only, with no semantic or structural change to the views.
- **Other touches:** small ones in the same spirit, such as transitions on overlays, menus and page changes.

Acceptance:
- Light and dark are each checked in a browser at 375, 768 and 1280 px, with screenshots in the report.
- Hiding or showing a field animates.
- Every kit component still matches the design's light mode.
- The hosted-app suite passes.

Review yes; QA yes (visual).

## P5 · Pay debts D2–D4
Added in autopilot (decisions.md). Every debt is paid before the task ends. These are structural, so they get their own phase, run beside P4 in their own worktree. P4 restyles; P5 changes APIs.
- **D2:** typed choice inputs. An enum-backed choice binds its own type, with no hand-mapped key, label or parse per enum. Both showcase pages use it. If the language lacks something this needs, raise it to meso as a spec simplification.
- **D3:** appkit's `modal` opens a view that responds nothing, and `reviewInModal`'s workaround is gone.
- **D4:** the showcase's requests live in one appkit table. A decision taken on one page shows on every page.

Acceptance:
- D2, D3 and D4 are ticked in debts.md.
- The showcase's enum choices have no per-enum key, label or parse code.
- A test shows a decision taken on Purchase request appearing on Requests.
- The hosted-app suite and `ista check` pass.

Review yes; QA yes.

## P6 · Merge-review fixes and debts D6–D9
Added in autopilot (decisions.md) after the merge review of the task branch asked for changes. Scope:
- **Closed sets typed:** every closed set the showcase keys by a `String` becomes an enum with `Option<Enum>`: Settings' digest and topics (persisted), its tabs, and Overview's periods. Overview's figures hold one field per period, or a match, so the `?? Figures{}` fallback is gone.
- **`purchase/request.ista` under 400 lines:** its seed data moves to `purchase/samples.ista`.
- **`kit-design.md` §1:** it states `Option<V>` with `count`.
- **D6:** `TableSort` names its column by meaning (a typed sort key), not an Int index.
- **D7:** appkit's `page` takes a page that loads nothing, without an empty props struct.
- **D8:** `Steps` has no phantom `V`.
- **D9:** the showcase's times are std `time` values, not ISO strings.
- **Nits:**
  - `choice-value.ts` states its bound once;
  - one spelling of a defaulted type parameter across generated structs, if the checker allows it;
  - the shell's close and menu buttons use the kit's `CloseButton` and `iconButtonClass` where its palette allows.

Acceptance:
- No closed set in the showcase is typed `String`.
- D6–D9 are ticked.
- `request.ista` is at most 400 lines.
- The hosted-app suite and `ista check` pass.

Review yes; QA yes, behavioural, plus a browser check of Settings, Overview, Requests sorting and Onboarding.
