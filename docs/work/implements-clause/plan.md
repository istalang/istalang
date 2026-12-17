---
description: plan for proposal 29 (the `implements` clause, `extends` on traits and shapes, `todo`/`@BlocksRelease`, the declare-missing-members fix) — process, phases and acceptance criteria; read before forking, examining or amending an implements-clause phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [plan, implements-clause, proposal-29, traits, shapes]
---

# Plan: the `implements` clause

Spec: `docs/proposals/29-implements-clause.md`. Final state: `design.md`. Research: `research/`
(cost of the clause, the derived-traits inventory, three proposal reviews).

## Process

Five phases. P1 (the walks over a type's parts), P2 (the clause) and P3 (`todo`/`@BlocksRelease`)
own disjoint files and run in parallel, each in its own worktree; P4 (`extends` on heads) follows P2,
whose head grammar and formatter slot it extends; P5 (the editor fix) needs P2, P3 and P4. Every
phase gets a reviewer and QA. P1 has no consumer in P2–P5; it is the cleanup of the code the clause's
derived-trait checks read, kept in this task at the human's call, and merges on its own. A
merge review runs at the end, since no single phase sees every partition. I merge one phase at a
time, and merge the task branch to main after each merge that leaves it releasable.

Each phase writes the spec sections and docs it changes (the proposal's "Spec changes"), and
`docs/reuse/` lines for the units it adds. New checker diagnostic codes are allocated here so
parallel phases can't clash: P2 5955–5957, P3 5958, P4 5959–5960. Heavy test runs go through
`herd queue`.

## P1 · The codec walk over the value walk

Scope: the codec walk (`rules/boundary/codec-parts.ts` `partsOf`, `json-forms.ts` `#formsByKind`)
reads the value walk's own listing of a type's parts (`partsByKind`) instead of listing struct,
enum, tuple and anonymous fields a second time, keeping only its judging of each part through
conformance and its fixed rules. The value walk keeps its two views (held, handled): they answer
different questions on purpose (`@Holds` is ignored by kinds because a native may hand back a value
its handle only watches, proposal 8 Rule 2: `WeakRef<T>`'s `deref`). The `tethered` predicate gets
one home its four readers call. `sendabilityAt`, the site-dependent answer where a parameter meeting
every bound holds nothing, is replaced by substituting a holds-nothing stand-in and asking the cached
path. A difference between readers is settled only where a spec sentence decides it; any other is
raised to the tech-lead, as a user decision. §7.4 states each form the code handles (anonymous
structs, mapped types, meets, `any(…)`) and how `@Holds` reads on extern structs.

Acceptance:
- One structural commit whose output is unchanged over the conformance corpus and examples, then
  one behavioural commit per settled difference, each with its spec sentence and a test.
- The codec walk lists no part kind the value walk lists; one `tethered` predicate.
- No `sendabilityAt`; its callers' answers unchanged (tests at each call site's case).
- §7.4 states each form the code accepts; a conformance test per newly stated form.
- `npm run verify` green.

## P2 · The `implements` clause

Scope: the clause on struct, enum, shared and extern struct heads (proposal §1): grammar, binding,
the check as a judged bound through a core `conditionWitnesses(argument, condition, goals)` split out
of `argumentWitnesses`, which keeps the mark check and the parameter's wording for calls, its errors, formatter, semantic tokens,
hover/definition/references on its names, VS Code grammar. Structural first: one helper for a
declaration's own instance (built in 7 places today), and `isGenericDeclaration`/`genericKinds`
kept in one home.

Acceptance:
- Each §1 example checks clean; removing one witness reports the unmet bound's own diagnostic
  (5101, 5134, …) at the clause's failing part, with the trait's `@OnUnmet` wording.
- A shape on an enum, shared or extern struct, a union or `within`/`in`/`exactly` condition in the
  clause: an error at the clause (5955–5957).
- A generic type is checked under its declared conditions only: `struct Box<T> implements Sendable`
  over `v: T` is an error, `struct Box<T: Sendable> implements Sendable` checks clean.
- Removing a clause changes no other diagnostic and no built output (property over the conformance
  corpus).
- `implements` stays an ordinary name elsewhere; `ista fmt` round-trips the clause, `and` printed
  as `&`.
- `npm run verify` green.

## P3 · `todo()` and `@BlocksRelease`

Scope: proposal §2: the prelude's `BlocksRelease` and `todo`, its placement rules, the flag carried
as a third argument of 5915 (`warnedFunction`), read through `argumentsOf`, `ista build --release` refusing those uses, packages included.

Acceptance:
- `fn f() -> Int: todo()` checks with one 5915 whose arguments mark it blocking; `ista build` builds it,
  `ista build --release` fails naming the use; the same in a dependency package.
- A function alias of a `@BlocksRelease` function blocks at its uses.
- `@BlocksRelease` without `@Warn`, or on anything but a function or trait requirement: 5958.
- A module's `fn todo()` clashes with the prelude's; `fn todo(x: Int)` joins its overloads.
- `npm run verify` green.

## P4 · `extends` on traits and shapes

Scope: proposal §4: the head grammar; a named trait or shape expanded into its parts at
construction, in `conditionOf` (`types/conditions/condition/`), through a `TypeRules` entry memoized
per declaration and substituted for its type arguments, the written name kept as the bound's display,
so every reader (implication, `any` normalization, object safety, witness search, `@OnUnmet`) sees the
parts unchanged; cycles, an extended shape's `[_]` over the extending
shape's fields with unmeetable parts reported at the `extends`, formatter and editor names.

Acceptance:
- `top<T: Ordered>` passing `T` to `least<U: Comparable>` checks; `any(Ordered)` converts to
  `any(Comparable)`; `any(Ordered & Comparable)` normalizes to `any(Ordered)`; `any(Ordered)` is
  refused when a part isn't object-safe.
- A type missing an extended trait's member reports that trait's unmet requirement in its own
  wording.
- A cycle (5959); `shape LineItem extends Priced { qty: Slot<Int> }` with `Priced`'s
  `[_]: Encodable` reported at the `extends` (5960).
- An `implements Ordered` clause (P2) checks the extended parts.
- `npm run verify` green.

## P5 · Declare missing members

Scope: proposal §3: a checker query listing every requirement a clause's type lacks (missing,
never a mismatch), and the editor fix stubbing functions, getters and static functions with
`todo()` bodies, and shape fields that name one type, with the imports they need, printed by
hover's `signatureOf`, which gains a substitution and extra type parameters so hover and stubs share
one printer, and imports added through a new import-edit unit completion can reuse later.

Acceptance:
- Applying the fix to each of proposal §3's cases removes the clause's error, leaving only 5915
  warnings, for a trait, an extended trait, a generic type, a `confined`/marked/async requirement, a
  trait with type arguments, a requirement naming a type the module doesn't import, and a shape.
- No stub for a mismatched or ambiguous witness, a missing associated type, or a shape entry naming
  a condition; no fix on a type without a clause.
- `npm run verify` green.
