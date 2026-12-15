---
description: decisions the tech-lead took for the human under autopilot in the hosted-apps task, each with its alternatives and where it shows; read to review what was decided without the human
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [decisions, autopilot, hosted-apps]
---

# Hosted apps — decisions taken for the human

The human's own decisions (2026-12-15): `runtime.keyOf` for function identity; `typeof` in types as in
TypeScript; one effect key per extern call, `jobKey()` stays proposal 9's; `required` on every field type; this
scope without moving the forms library out of `examples/`; C5 keeps qualification.

## `typeof` names the declared type, never a narrowed one

- **Question:** inside a body where `x: Int?` was narrowed to `Int`, is `typeof(x)` `Int?` or `Int`?
- **Decided:** the declared type, or the type inferred at the declaration.
- **Why:** types are resolved without flow facts everywhere else; a narrowed reading makes a type's meaning
  depend on its position in a body. The main use is naming a constant's or a field's type.
- **Alternative:** TypeScript's narrowed reading, more familiar inside bodies, at the cost of flow-dependent type
  resolution.
- **Shows in:** proposal 26 §6, design.md §3, P2.

## `typeof` takes a value path, and is a contextual keyword

- **Decided:** its operand is a name, a module-qualified name, or field reads on one; `typeof` is a keyword only
  in a type before `(`. Overloaded or generic function names are refused.
- **Why:** TypeScript allows the same operand forms. A reserved word would break programs naming something
  `typeof`, and proposal 26 only extends. An overload set or a generic function has no single type to name.
- **Alternative:** any expression as operand (unevaluated); adds nothing a path can't reach.
- **Shows in:** proposal 26 §6, P2.

## No `runtime.post`

- **Question:** r1 proposed a fire-and-forget job (`post`), since a dropped `delegate` is withdrawn.
- **Decided:** not added.
- **Why:** effects that need no answer go through plain extern calls, which the effect key makes idempotent; live
  work is awaited through `delegate`. A second way to queue a job isn't needed by any case found.
- **Shows in:** proposal 26 §1 (absent).

## The host chooses a call's id

- **Decided:** `ActivationOptions.call.id` is given by the host, and `answers` echo it.
- **Why:** the host already has an id for what it delivers (an inbox item, a request); a runtime-assigned id
  would have to be stored by the host to be matched later.
- **Shows in:** design.md §4, P3.

## bpms-app becomes the end-to-end test

- **Decided:** P4 moves `examples/bpms-app` onto the new surface and adds a test driving a leave request through
  activations, run in `verify`.
- **Why:** the example is the requirement's source; keeping it compiling keeps the proposal honest.
- **Shows in:** plan.md § P4.

## Phases

- **Decided:** six phases: P1 ∥ P2 → P3 → P4 ∥ P5 ∥ P6 (P5 after P1 only).
- **Why:** plan.md § Process.
