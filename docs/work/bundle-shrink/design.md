---
description: design decisions for type dictionaries (one entry per representation, a type's reads passed at run time) and release builds — read before implementing or examining a bundle-shrink phase
owner: tech-lead
status: active
applies_to: compiler/checker parametricity, compiler/lowering, definition, codegen, runtime, live, cli
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [design, stencils, generics, dictionaries, boundary, release]
---

# Bundle shrink: design

Human decisions (2026-12-09): compiled code may read a type passed at run time (spec §8.1
changes); a release build drops lines, spans, module line starts, function names and
`functionKeys` and minifies (§12 changes); an in-process host keeps JSON's shape (§17
stays). Primitives are specialized only where they already are, until a benchmark says
otherwise. Evidence: `ideas.md`, `research-raw/`.

## Type dictionaries

1. **Entry identity.** A shared entry is the fold of instances whose lowered code is equal up
   to dictionary slots, each slot's operands one representation (`representationOf`: a
   primitive is its own). Not grouped per JS lifetime class: `definition.md` keeps the IR runnable
   by a native backend.
2. **A dictionary is a constant, one per instantiation** (Go's model, closed world), carried
   in the slot that already carries per-instance context: **an instantiation of a shared
   entry is a constant closure of that entry capturing its dictionary**. A call to it passes
   that closure in the calling convention's closure slot (`f<i>(...parameters, closure)`), so
   calls stay direct; the entry reads its dictionary as a capture. No hidden parameter, no new
   reference shape: closure constants, equality and persistence keep their paths. No type is constructed at run time, so the `types`
   table stays static and complete. Polymorphic recursion is already an error.
3. **What a dictionary holds is what lowered code differs in** (P2a's finding, 2026-12-09):
   every instance is lowered concretely, as before; a fold pass groups a declaration's
   instances (and their lambdas) and folds entries equal modulo operands that agree in
   representation (type ids, variant numbers, switch targets, constants, callees); each
   differing operand is a dictionary slot. An instance whose code differs structurally just
   doesn't fold, so sharing is correct by construction. Stencils (sharing before lowering by
   stand-ins) go: one mechanism. `parameterReadsOf` (P1) stays the query explaining why an
   instance doesn't fold. Measured: reached JS of `supplierForm` −51%.
4. **Values built in a shared entry carry the real type**, the index its dictionary gives, so
   `==`, printing, encoding, disposal and snapshots see what a concrete instance would.
5. **One way to call a witness.** A requirement call in any entry, and a call through an `any`
   value, go through a witness table: an `any` value carries its member's (Swift's
   existential). The per-trait `switch` entries, and lowering's rewriting of `any` entries as
   types reach them, go. This reverses `definition.md`'s rejection of run-time descriptors.
6. **Per-instantiation state** (`transient` variables, mocks) is keyed by the instantiation's
   closure, not the function index. Closures compare by entry and captures, so two
   instantiations' closures are equal exactly when their dictionaries are.
7. **Persistence:** dictionaries are constants of a Definition, which a snapshot already pins
   by hash, so no data migrates; the formats still change (transients keyed by dictionary in
   P2a, `any` values carrying a witness table in P3), each a format version bump.

## Contracts

Shared roots, each with one owner phase, landed before any phase reading it:

| Contract | Owner | Readers |
|---|---|---|
| **Instance reference**: a table referring to an instance (`starts[].encode`, `types[].encoder`, a type's `dispose`) holds a closure constant, of no captures for an entry that reads no dictionary; a direct call names the entry and passes a shared instantiation's closure | P2a | every later phase |
| **`types` run-time facts** the type reads use: a difference's subtracted part, literal values | P2b | P4 |
| **`types` codec facts**: field defaults' and `Default`'s instance references | P4 | P4 |
| **Witness tables** on dictionaries and `any` values | P3 | P4 |
| **Constant pool** holding dictionaries and witness tables | P2a, P3 | P6b bakes it |

## Codecs

A derived codec is one generic Ista codec per direction, reading the dictionary's fields,
variants and members and calling each part's codec through its witness; a declared codec still
wins (it is the witness). `_written`/`_remember` are one extern each, taking the type. The
`types` table carries what a codec reads and it lacks today: a difference's subtracted part,
literal values, field defaults' entries, `Default` values.

## Boundary

Unchanged in shape: an in-process host gets the same JSON-shaped values a durable one does,
built by P4's one generic codec, so a type has one shape whatever the host, and host code runs
alike in a browser or against a remote run. The per-type code at the boundary goes with P4.

## Release build

`ista build --release [--start <fn>]…`: only the named starts are roots; no `lines`, spans,
line starts, function names or `functionKeys`; JS minified; constants as literals and
arities, extern and start signatures baked into the JS, so only the tables the run reads
remain. `Error.trace` in a release build names what it still can (spec §12 says what). The
`istalang/live` runtime imports codegen only for unbuilt programs.
