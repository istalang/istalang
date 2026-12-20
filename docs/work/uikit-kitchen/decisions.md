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

## A page's title, written once in source and on screen
- Question (nevula, P2 QA): the kitchen views still write `page("Layout", …)`, and the platform draws the listing's title above the pane as well.
- Decided: (a). The platform stops drawing that title, the kit's Page reads the listed title, and `page(...)` loses its title argument.
- Why: the human chose Q251 (a), "a title is written once".
- Alternatives: (b) drop only the platform's title, so the screen shows it once but the source still writes it twice; (c) defer it to Q252.
- Shows in: P2.

## Compact control heights
- Question (nevula, P2 QA): should the compact heights (44/40) depend on a touch pointer or on the compact box?
- Decided: on the compact box, as the design has it.
- Why: the human said the kit stays loyal to the design.
- Alternative: keep P2's touch-pointer deviation.
- Shows in: P2.

## Debts D2–D4 get a phase of their own (P5)
- Question: where do P3b's three debts get paid (typed choices, a modal for a view that responds nothing, the showcase's requests held in one table)?
- Decided: a new phase, P5, beside P4 in its own worktree.
- Why: every debt must be paid before the task ends, and the reviewer asked for D4 soon. These are structural API changes, and P4 is visual polish; mixing them in one phase would make its diff hard to read.
- Alternative: fold them into P4.
- Shows in: plan.md § P5.

## A creatable select for non-String values (P5 review point 4)
- Question (vamode, P5): should `creatable` exist only for a `String` select? The type `Creatable<V> = match V: case String: Bool case _: false` expresses it, but a component field `Reactive<Creatable<V>?>` doesn't compile, because the checker doesn't prove that a type match over an open `V` meets `Inert`.
- Decided: (b). Keep `creatable: Bool`, and document that on a select of a non-`String` value it adds nothing: the state refuses typed text it can't decode, at run time and without a crash.
- Why: (a) is a language change, outside this task's scope.
- Alternative: (a) a type match whose every case meets a trait meets that trait. This goes to the human as a proposed todo item (a spec simplification).
- Shows in: P5.

## What "no per-enum key, label or parse code" covers (P5 QA)
- Question (zuguma, P5 QA): the per-enum label getters and variant lists remain, and Onboarding's `Stage` is still hand-mapped to option values. Are these violations?
- Decided: labels and variant lists stay, because they are screen text, and the language can't list an enum's variants. Onboarding's `Stage` hand-mapping is a violation, and it becomes a typed choice.
- Why: the debt (D2) was the hand-written key and parse mapping, not the display text.
- Alternative: count labels as violations too, which would need enum variant names as text in the language.
- Shows in: P5.

## Merge review findings become P6
- Question: how to answer the merge review's changes (closed sets still typed `String`, an oversized file, a stale doc line, debts D6–D9, and nits)?
- Decided: one phase, P6, takes them all, including the debts and three of the nits. These nits stay as they are: `_recent` borrowing `pageOf`, `_filed`'s limit, and the `transients.ts` refactor riding this branch.
- Why: every debt must be paid before the task ends. The findings share one root cause, a closed set or a contract carried as layout instead of meaning, so one dev sees them together.
- Alternative: hand the debts to the human as todo items.
- Shows in: plan.md § P6.
