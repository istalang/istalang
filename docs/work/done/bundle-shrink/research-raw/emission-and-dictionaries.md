---
description: why supplierForm's release module still weighs 68 KB brotli after P5 — the form's own code, the baked dictionaries and JS emission patterns, with measured generic fixes — read before scoping or implementing an emission phase
owner: tech-lead
status: active
applies_to: codegen, compiler/lowering/tables/folding
last_verified: 2026-12-10
last_updated: 2026-12-10
tags: [research, codegen, dictionaries, release]
---

# Emission and dictionaries (at 21f047e87, P5 in review)

Release module of `supplierDemo([supplierForm])`: 719,963 B raw / 68,430 brotli (tables
270,892 / 11,019; code 448,997 / 57,531). Method: acorn over the minified release, mangled
names mapped back via `entries:[…]`; savings from codegen patches (E1, E3) or AST rewrites.
Scripts and patched copy: the lead's session scratchpad (`scout/`, `exp/`, `repo/`), not kept.

## `/pkg/supplier.gen` (the generated form): 298 fns, 94.7 KB min, 9.4 KB brotli marginal

| Category | fns | min B | brotli marg |
|---|---|---|---|
| field-building lambda `fn at: FieldView{…}.build(at)` | 74 | 54,148 | 5,551 |
| constant thunk `fn(): "Size"` | 169 | 21,433 | 1,427 |
| expression lambda | 48 | 15,222 | 2,017 |
| named functions | 7 | 3,584 | 587 |

The form spec is built as code. Unfolded generics: none. Identical lambdas from different
sites never merge: 46 exact duplicates (`fn(): FieldWidget.Input(none)` ×21), 158 equal up to
constants. Field defaults run in `views.FieldView<_>`, called with many `void 0` arguments.

## Dictionaries: 1,664 over 172 shared fns; D 56,141 B min, I 18,732; 7.5 KB brotli marginal

signatureType 540 items / 30,521 B (285 distinct; 337 belong to `op_index`, `length`, `push`,
which never read them; the run reads a result's lifetime class, which parameters are
references, `resultType`; only json `_written`/`_remember` and testing read whole types).
154 dictionaries empty (folding gives every class member one even when nothing is read);
251 duplicate another's items. `I` spelled `M(540,0),M(540,1),…`.

## Emission patterns, all code (minified B)

value object literals 90,535 (variant ~45,800, closure 12,879); pc-switch scaffolding 65,574
(lowering ends every function with a `jump` to the next instruction, so all 709 switch);
`x=void 0` clears 42,183 (`letGo` clears every register, `movedOut` only counted ones; 2,768
of 3,116 `letGo`s touch no counted register); `let` lists 28,110; try/unwound 7,787.

## Measured fixes (full release module)

| # | Fix | raw | brotli |
|---|---|---|---|
| E1 | no jump to the next instruction (switching fns 709 → 276) | −35,284 | −2,081 |
| E3 | `letGo` clears only counted registers, as `movedOut` | −41,896 | −6,066 |
| E1+E3 | | −77,291 | −8,323 |
| L | value builders `V/S/C/A/T(…)` instead of object literals | −65,413 | −1,321 |
| I | `I` from function ids by map | −12,198 | −1,342 |
| SIG | signatureType as a bare type | −24,500 | −127…−281 |
| CF | structured if/else for the 209 acyclic fns still switching | ≤ −37,970 | ≤ −4,199 |
| DUP | one JS function per identical emitted text | −7,908 | −707 |
| DUPc | fold entries equal up to constants | ≤ −23,816 | ≤ −1,235 |
| K | captureless closures hoisted | −7,104 | −73 |

E1+E3+L+I+SIG: 719,963 → 540,561 raw (−25%), 68,430 → 57,224 brotli (−16%). Hoisting
constant literal trees: −25.7 KB raw, +1.9 KB brotli (worse). FormBuilder's `generate.ts`
emitting values for static props would remove most thunks (not measured).

## Quality problems passed

`letGo` vs `movedOut` clearing rules; `jumpTargets` counts fallthrough as a target;
`instanceClosure`/`closureDictionary` parallel switches (`codegen/dictionaries.ts`); value
layout spelled in `codegen/instructions.ts` and `definition/values`; signatureType baked whole;
empty per-member dictionaries; extern folding slots every differing signature type.
