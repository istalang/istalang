---
description: plan for shrinking browser delivery — type dictionaries (one entry per representation), one derived codec, and release builds; process, phases, acceptance — read before forking or examining a bundle-shrink phase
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

**Phases cut by the contracts they change.** P2b–P4 make more instances' code equal so they
fold, scoped from P2a's leftovers by cause (`research-raw/unfolded-groups.md`, 2026-12-09).
The `types` table, the dictionaries table and the instance references tables hold are shared
roots (`design.md` Contracts), each with one owner phase, ordered before every reader. *Why:*
by payoff the boundary and the release build look independent; by contract they read what
the dictionary chain changes. An in-process host keeps JSON's shape (human, 2026-12-09), so
the boundary changes only through P4's codec.

- **Order:** {P0 ∥ P1} → P2a → P2b → {P2c ∥ P2d ∥ P6b} → P4 → P5 → P7 → {P8a ∥ P8b}; P6a beside them from P0.
  P2b first: it reshapes `folding/`, which every later slot kind extends. P2c, P2d and P6b
  touch disjoint lowering, runtime and codegen code; each adds slot kinds only through
  `folding/operands.ts` `foldables` and `DictionaryItem` (owner P2b; additions merge
  one at a time, the later one rebasing). P4 needs P2d's run-time field walk.
- **Re-scope (2026-12-09):** witness tables (old P3) dropped: no unfolded entry differs in a
  witness call's callee shape. Representation stays a fold barrier (design.md 1).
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

Behavioural. `design.md` Dictionaries: instances lowered concretely, then folded into shared
entries with dictionaries (a Definition table); calls pass the dictionary in the closure slot;
instance references `{function, dictionary?}`; transients keyed by (function, dictionary,
register) (snapshot format bump); stencils removed. Spec §8.1, `definition.md` Generics row, `codegen.md`.

**Accept:** an instance folds whenever its lowered code differs only in slot operands of equal
representation. A `Box<Foo>` built in a shared entry is `==`, prints, encodes and round-trips a
snapshot as one built concretely; `transient` state stays per instantiation. Change p50
measured. Full suite green.

## P2b · Folding gaps

Structural first, then behavioural. `unfolded-groups.md` quality list 1–9: one production
reference walk in `definition/` (replacing `unsharedOf`'s and the test kit's), types'
function references by schema walk, no `-1` or `body ?? index` punning, no renamer through
`sharedOf`; Q221. Then: a closure's target from a slot as a call's is (the refinement
fixpoint goes); `variantField.variant` foldable; a fold-on/off differential sweep over examples and corpus (Q222).

**Accept:** the differential sweep passes; on `supplierForm` `views.build`, `model.List.make`
and `prelude._cursor` lose their (g)/(vf) entries (≈ −23 entries, −45 KB raw); full suite
green.

## P2c · Optional layout independent of its member

Behavioural. Cause (b)+(e): a `T?` match, widening or `None` test lowers to code whose shape
doesn't depend on how many variants `T` contributes (switch arity, re-tag switches, a
`variant` wrap present or not); a `keyof` literal union to `String` alike. Spec unchanged.

**Accept:** `views.draw`, `Field.read`, `setJson`, `toJson`, `Hidden.seen` have no two
entries differing only by `T`'s member count; union and optional suites pass unchanged.

## P2d · Field loops at run time

Behavioural. Causes (a) and (h, moved from P2b): a field loop over a parameter runs at run
time over the dictionary's per-field items instead of being unrolled, so its variables'
registers no longer drift per field type.

**Accept:** `model.read`, `model.seen`, `Group.make` and `views.build`'s cases have one entry
per representation tuple; `same<S: {[_]: Foo|Bar}>` over {Foo,Foo,Bar}, {Foo,Bar,Bar},
{Bar,Foo,Foo} folds to one entry (`reports/p2b.md`); field-loop suites pass unchanged.

## P4 · Generic externs fold

Behavioural. Re-scoped (2026-12-09/10, human): derived codecs stay generated by lowering:
their output is Definition IR, portable to any backend, while a generic Ista codec would need
type reflection the spec doesn't have (§5.5), and its run-time loops cost more bytes than the
unrolled code. What pays: a generic extern (`_written`, `_remember`, `op_index`, any other)
has one entry, its differing signature types read from the dictionary its call passes.

**Accept:** every generic extern reached from `supplierForm` has one entry (host externs and
rebindable builds excepted); release module bytes below P2d's; every codec, extern and
persistence test passes unchanged.

## P5 · Run tables shrink

Behavioural. Measured on P4's release module of `supplierForm` (75,338 B brotli): its run
tables are 17.8 KB brotli as hash + base64 of the binary format, 12.6 KB as JSON; `types` is
301 KB of their JSON. A built module embeds its run tables in a form brotli compresses (its
hash still over their bytes), and `types` keeps only what a run reads.

**Accept:** release module brotli below P4's; debug and release keep one hash; built-module,
snapshot and persistence tests pass unchanged; the run-tables format version bumps.

## P7 · Lean emission

Behavioural, generic, from `research-raw/emission-and-dictionaries.md` (2026-12-10, human
go): lowering emits no jump to the next instruction and codegen treats fallthrough as no
target; releasing a register clears only counted ones, as moving out does (one rule); value
literals through shared builders, the value layout in one home; the instances table derived
from function ids; a dictionary only where its entry reads a slot; signature types slotted
only where the run or the native reads them, and baked as bare types. Structured control
flow (P70) and FormBuilder's generator (P71) are filed.

**Accept:** release module of `supplierForm` ≤ 545 KB raw and ≤ 58 KB brotli (P5: 678 KB /
68.3 KB); change p50 within the 1.5× gate; every codegen, runtime and example suite passes
unchanged.

## P8a · One instance key, one slot shape

Structural, from the merge review (2026-12-10, human go). An instance reference is
`{kind:'entry', function} | {kind:'instance', dictionary}`, the runtime's one key and call
argument (one key function, one `callInstance`), its schema shared by snapshot and
transients. Every slot-able operand is one tagged `orSlot(schema)` with one reader. A parked
instruction's location has one rule (traces.ts). `dependency-layers.mjs` codegen allows only
what it imports. `folding/operands.ts` and `codegen/instructions/index.ts` within 400 lines.
`Run.call`'s arity invariant stated. Stale banners; architecture.md and definition.md
(version history to v18). Definition and snapshot formats bump once.

**Accept:** a Definition whose reference names a function and a dictionary of another fails
validation (no longer representable); one reader per slot operand; all suites unchanged.

## P8b · Re-rolling as a pure step

Structural, from the merge review. Run-time field loops re-roll their passes as a pure step
over the written code, as folding runs, so the writer keeps no rollback (`#keepFirstPass`
goes). "Alike up to representation" is one shape function in `folding/` for instances and
passes; `sharedExtern` builds through `Sharing`; `VariableRegisters` owns its key.
`flow/writer.ts` within 400 lines.

**Accept:** no rollback of writer state; one shape function; supplier ceilings and the
fold-on/off sweep pass unchanged; release module bytes unchanged or lower.

## P6a · Release builds

Behavioural. `ista build --release`, `--start` (narrows lowering's roots, reusing its reach, so
it reads no contract the chain changes); no lines, spans, line starts, names,
`functionKeys`; minified JS; `istalang/live` imports codegen only for unbuilt programs; spec §12
on traces.

**Accept:** a release build of `supplier-demo --start supplierForm` holds none of the stripped
tables, and reaches only `supplierForm`'s code; it runs the bench form as the debug build does;
the bench reports its payload.

## P6b · Tables baked into the JS

Behavioural. Debug info as one optional source table (Q223). Constants and dictionaries as JS literals, closures pointing at JS
functions, arities and extern and start signatures at their sites; only the tables the run
reads remain.

**Accept:** a release build ships no `constants` and no arity or signature table; the bench
form runs; the bench reports the payload against P6a's.
