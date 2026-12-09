---
description: plan for shrinking browser delivery — type dictionaries (one entry per representation), witness tables, one derived codec, and release builds; process, phases, acceptance — read before forking or examining a bundle-shrink phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [plan, stencils, generics, codegen, boundary, release]
---

# Bundle shrink — plan

Ideas and measurements: `ideas.md`. Decisions: `design.md`. Evidence: `research-raw/`.

## Process

**Phases cut by the contracts they change.** The `types` table, the constant pool and the
references tables hold to functions are shared roots (`design.md` Contracts), each with one
owner phase, ordered before every reader. *Why:* by payoff the boundary and the release build
look independent; by contract they read what the dictionary chain changes. An in-process host
keeps JSON's shape (human, 2026-12-09), so the boundary changes only through P4's codec.

- **Order:** {P0 ∥ P1} → P2a → P2b → P2c → P3 → P4 → P6b; P6a beside them from P0.
  P2a carries the plumbing and the biggest read class first, so the speed gate fires early.
- **Examiners:** reviewer and qa on every phase, except P1's qa (behaviour-neutral:
  byte-equal Definitions are its test) and P0's qa (a bench, no behaviour). Merge review last;
  before it, the lead runs the browser bench form on the integrated branch.
- **Measure:** every phase from P2a reports against P0's baseline: entries per generic
  declaration, JS bytes (raw, min+brotli) reachable from `supplierForm`, change p50. A change
  p50 above 1.5× the baseline goes to the human before any specialization.
- **Contract changes** mid-flight come to the lead, who decides and tells the running phases.
- **Each phase** edits every doc its change makes false: spec, `architecture.md`,
  `definition.md`, `boundary.md`, `codegen.md`, `runtime.md`, reuse docs; and bumps the format
  version (`formats/format.ts`) of every persisted format it changes.

## P0 · Delivery bench

Extend `form-builder.bench.ts` and `bench-programs.test-kit.ts` (no second harness) with the
research's measurement (`research-raw/stencil-measurements.md` method): entries per generic
declaration and JS bytes reachable from a start, raw and min+brotli, and the payload of a
built program.

**Accept:** `npm run bench` prints today's numbers for `supplierForm`, within 1% of the
research's.

## P1 · Parametricity reports reads

Structural. `opaqueParametersOf` becomes `parameterReadsOf`: per type parameter, what its code
reads of it (layout, union member, field, witness, codec, field loop, computed type, test), each
with where. One "type names a parameter" helper, one "a function's code is its body and
defaults" reader, `flow-uses.ts`'s cast table on `Handlers`, `TypeReader`'s unused export gone
(`research-raw/stencil-measurements.md` §5).

**Accept:** every example's and the corpus's encoded Definition byte-equal to the base; an
unshared instance's reasons are one query.

## P2a · Dictionaries and unions

Behavioural. `design.md` Dictionaries 1–4, 6–7 and Contracts for unions of a parameter (`T?`,
matches and narrowing on it) and marker conditions: entries keyed by representation and marks,
dictionaries as constants captured by each instantiation's closure (`design.md`
Dictionaries 2), instance references, values built in
shared entries carrying the real type, transients keyed by dictionary (snapshot format bump).
Spec §8.1, `definition.md` Generics row, `codegen.md` calling convention.

**Accept:** in `supplier-demo`, a declaration whose parameters are read only as union members
or markers has one entry per tuple of representations and marks. A `Box<Foo>` built in a shared
entry is `==`, prints, encodes and round-trips a snapshot as one built concretely; `transient`
state stays per instantiation. Change p50 measured. Full suite green.

## P2b · Remaining type reads

Behavioural. Differences, type tests, field indices, computed, associated, mapped, keyof and
indexed types through the dictionary; the `types` table gains the facts these reads use
(`design.md` Contracts).

**Accept:** in `supplier-demo`, a declaration whose code calls no witness and has no field loop
over a parameter has one entry per tuple of representations and marks. Full suite green.

## P2c · Field loops at run time

Behavioural. A field loop over a parameter runs at run time over the dictionary's per-field
sub-dictionaries instead of being unrolled.

**Accept:** `views.build`'s `draw` has one entry per representation tuple; field-loop suites
pass unchanged.

## P3 · Witness tables

Behavioural. `design.md` Dictionaries 5: requirement calls and shape entries through the
dictionary's witness tables; `any` values carry their member's table (value format bump); the
per-trait dispatch entries and lowering's rewriting of `any` entries go.

**Accept:** in `supplier-demo`, no declaration has two entries with equal representations and
marks, except derived codecs (P4). One code path calls a witness. The `any` and trait-object
suites pass unchanged.

## P4 · One derived codec

Behavioural. `design.md` Codecs: one generic codec per direction over the dictionary; one
`_written` and one `_remember`; the `types` table gains the codec facts (`design.md` Contracts).

**Accept:** `_toJson`, `_fromJson`, `_written`, `_remember` each have one entry per
representation; a declared codec still wins at any depth; every codec and persistence test
passes unchanged.

## P6a · Release builds

Behavioural. `ista build --release`, `--start` (narrows lowering's roots, reusing its reach, so
it reads no contract the chain changes); no lines, spans, line starts, names,
`functionKeys`; minified JS; `istalang/live` imports codegen only for unbuilt programs; spec §12
on traces.

**Accept:** a release build of `supplier-demo --start supplierForm` holds none of the stripped
tables, and reaches only `supplierForm`'s code; it runs the bench form as the debug build does;
the bench reports its payload.

## P6b · Tables baked into the JS

Behavioural. Constants (dictionaries included) as JS literals, closures pointing at JS
functions, arities and extern and start signatures at their sites; only the tables the run
reads remain.

**Accept:** a release build ships no `constants` and no arity or signature table; the bench
form runs; the bench reports the payload against P6a's.
