---
description: every idea for shrinking the user code a browser receives for a live program, with measured payoff — read before planning delivery size, stenciling, dictionary passing or the JSON boundary
owner: toolchain
status: active
applies_to: compiler/lowering, codegen, runtime, live
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [bundle-size, stencils, generics, codegen, boundary]
---

# Shrinking browser delivery: ideas

Baseline, FormBuilder `supplierForm` (measured before the shapes rebuild, brotli):

| Payload | Size | First view |
|---|---|---|
| JS minified alone | 74 KB | |
| JS + tables the JS needs | 116 KB | 77 ms |
| IR without debug info (emitted in browser) | 125 KB | 151 ms |
| Ista source (compiled in browser) | 18 KB | ~1.5 s |

1586 code functions, 1163 of them instances of 117 generics. No dead code with respect to
the starts; every `live` function is a start, so a browser entry carries backend-only code.

## Ideas

| # | Idea | Removes | Kind |
|---|---|---|---|
| 1 | **Generalize stenciling**: share an instance by what its code reads of `T`, not by whether `T` is constrained (marker conditions, `T?`/unions per representation, per-use decisions) | generic copies whose code doesn't read `T`'s layout | root cause |
| 2 | **Dictionary passing**: trait methods and shape entries passed at run time, so a constrained generic compiles once per representation | most remaining copies (`views.build`, codecs, `List.make`, …) | root cause |
| 3 | **Table-driven native codec**: one native reads the `types` table instead of per-type synthesized `_toJson`/`_fromJson`; Ista code only for user-written codecs | ~105 codec copies, ~206 KB raw | root cause for codecs |
| 4 | **In-process boundary without JSON**: a live in-process host gets plain values in the declared type's shape; JSON only where a host is durable or remote | boundary encoders/decoders reached only to talk to the browser's own JS | dropped: JSON's shape kept, one shape per type; P4's codec removes the per-type code |
| 5 | **Build from chosen starts** (`ista build --start <fn>`) | ~20% of JS: backend-only starts | small |
| 6 | **Release build**: no `lines`, spans, names, function keys; minified JS | `lines` 61 KB raw, names+keys ~26 KB br | small |
| 7 | **Bake tables into the JS**: constants as literals, closures pointing at JS functions (no arity table), extern/start signatures at their call sites; only `types` stays | ~11 KB br of tables | medium |
| 8 | **Structured control flow** instead of `for(;;) switch(pc)`, plus copy elimination of `rX = rY` | JS size and speed per function | medium, codegen only |
| 9 | **Function-module JS** instead of a `new Function` body string; raw binary instead of base64 tables | parse/encode overhead | small |

Ideas 1–3 shrink every program that uses generics; 4–9 shrink every program alike.

## After the shapes rebuild (2026-12-09)

Generic copies are 82.6% of the JS `supplierForm` reaches (955 instances of 156 declarations).
Causes overlap: 58% of those bytes sit in declarations kept apart by three or more causes, so no
single remedy pays. Reachable JS saved (upper bounds, `research-raw/stencil-measurements.md`):

| Remedy | Saves |
|---|---|
| marker conditions ignored, alone | 2.1% |
| unions of `T` shared per representation, alone | 3.7% |
| dictionary passing of trait methods, alone | 2.2% |
| all three | 15.5% |
| + differences, + `_written`/`_remember` given the type at run time | 28.1% |
| + mapped/keyof/associated types and field loops decided at run time | 42.0% |
| same, one copy per JS lifetime class (plain / in-place / counted) | 53.0% |

The root cause is one rule: **compiled code never reads a type at run time** (spec §8.1,
`definition.md`), so every decision about `T` beyond its representation — union tag, field
index, field loop, witness, codec, associated type — forces a copy. Ideas 1 and 2 relax it for
two decisions each; the general fix is **type descriptors** (Swift's model): a parameter the
code reads is passed as its run-time type (an index into the `types` table, which carries
layout, fields, union members and witness tables), and each of those decisions becomes a
descriptor read. Research: `research-raw/dictionary-passing.md` (options A–E),
`research-raw/boundary-and-tables.md`.

Spec rules a release build or boundary change would touch: §12 (`Error.trace` names functions
and lines), §17.2–17.4 (host values cross as JSON).
