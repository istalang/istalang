---
description: the shared surfaces between visible-copies phases — names, shapes, owners — and which phase owns which files; read before starting, examining or amending any visible-copies phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [visible-copies, proposal-25b, contracts]
---

# Contracts

Parallel phases code against these. A phase that finds one wrong reports to the tech-lead, which
amends this file and tells the affected phases. Names are binding; file placement inside the owner's
area is the implementer's.

## K1 · Held reads (owner P1a)
- `heldReads(flow, facts: ReadFacts)` lives beside `checker/surface/flow/flow-ir.ts`, with
  `usesOf` and the last-use computation (one home; the lifetimes analysis' `lastUsesOf` is
  replaced by it).
- `ReadFacts { reachable(value): boolean; mayChange(op, value): boolean }` is derived from the flow IR
  and the signature, never from lowering's registers. Lowering passes the fact-free `mayChange`
  (today's `runsCode`); the checker passes a summary-backed one (P4a).
- `livesUntil(flow, variable)`: the last use of a variable, the uses of every borrow and lend taken
  from it included. P2a's last-use release reads it; P3b extends it to lends (P3b owns that
  addition in `checker/surface/flow/`).

## K2 · Path overlap (owner P1a)
- One predicate `overlaps(a: Place, b: Place, mayAlias)` over flow-IR places, replacing
  `constructs/statements/distinct-places.ts`'s own. Element steps always overlap; handles compare by
  the path after the handle when `mayAlias` says so.

## K3 · Relations (owner P1a)
- One module of the four relations: `contains(T, U)`, `mayShare(T, U)`, `reaches(T)`,
  `mayAlias(H, K)`, over a seam `isUnbounded(type)` (P1b's `@UnboundedSize`). A type parameter or
  `any(Trait)` contains, shares with and reaches everything. Today's `mayAlias`/`mayShare` in
  `type-reach.ts` are renamed for what they mean, so no two meanings share a name.
- `Summary`'s fields are one table; composition, canonical form and equality derive from it.
- Tracking is a seam, `tracked(type)`, separate from cycle reporting (`relevant(type)`, today's
  relevance). P1a wires `tracked = relevant` (no behaviour change); P2b widens it to: may contain an
  unbounded node, a handle (a `Future`, a `Slot` and any extern holding values through `@Holds`
  included), a type parameter or `any`, or a closure.

## K4 · Parameter passing (owner P1b)
- Checker: `ParameterSlot.passing: { kind: 'reference' } | { kind: 'value'; mut: boolean; esc: boolean }`
  replaces `reference: boolean`, everywhere (`SignatureParameter` too). Packs carry `passing` per item.
- Syntax: `Parameter.words` (before the name, destructuring included) and one item wrapper node for a
  function type's item (`fn(mut A, esc T)`), modelled on `ReferenceType`. `mut`, `esc` and
  `confined` are contextual.
- Fitting: plain ≤ `esc` ≤ `mut esc`, plain ≤ `mut` ≤ `mut esc`, in fitting and in the type algebra.
- Extern keys exclude words.
- `clone<T>(value: T) -> T` in the prelude; `@UnboundedSize` and `@Takes` declared beside `@Keeps`.
- `confined` is a declaration-level modifier, recorded on the function and on trait requirements.

## K5 · Counted runtime (owner P1c)
- One counted class: `lifetimeOf` answers `counted` or `behind a seam`; `inPlace` and
  `Lifetimes.#shared` go.
- A count is a non-enumerable field, reserved by one constructor per composite kind. Every
  creation path (lowering's constants, codec decode, std builders, `copiedNode`) builds through
  those constructors.
- Native results: `adopt` holds every result as a possible part of the arguments, unless one of the
  per-kind constructors above built it fresh (no second notion of freshness). A native declared
  `@Takes` hands over what it removed (a move), so it isn't held twice. The runtime reads `@Takes`
  from the extern facts, as the checker does (`type-facts/externs.ts`, beside `@Keeps`): one list.
  P1c stubs the reading until P1b merges.
- Release of a last holder walks the children whose type may hold a counted node (from the type
  table), so counts stay exact.
- Pins: a pinned count is never dropped (constant pool, constants, `WrittenJson`).
- A test-only mode copies on every write, selected through `testRuntime`, with a copy counter.
- P2a adds a function type's `Send` to the Definition's type table. `lifetimeOf` and the verifier
  read "may reach a disposable" from it, as not `Inert`.

## K6 · Places in the Definition (owner P3a; P3b emits it)
- `PlaceStep` gains `{ kind: 'element'; key: Register }`. The container kind is derived from the
  type table, never stored.
- One instruction pair:
  - `lend { root: Register; steps: PlaceStep[]; into: Register }` finds the slot (a missing key
    panics), opens the path by copying each shared node down to the slot, holds every container on
    it, and writes the reference to `into`.
  - `endLend { reference: Register }` re-finds the slot from the root. It panics unless the slot's
    container is the node the lend last wrote into. Then it releases the lend's holds.
- Lends nest strictly: within one call's arguments, and inner lends (a `&self` method lending
  `&self.lines`) end before outer ones. The verifier requires every path to end each lend exactly once,
  in LIFO order, with the root not let go while the lend is active.
- Unwinding (a panic) runs no end check; the exit machinery releases the lend's holds, as it releases
  registers.
- A lend's holds are ordinary holders for counting, except that a write through the lend's own
  reference (or a nested lend on the same path) doesn't count them. When that write copies a
  container, the holds and the slot move to the copy. The copy counter counts such copies like any
  other.
- No lend is active at a wait (lends into async calls are rejected), so snapshots assert there are
  none.
- Each phase that changes the Definition bumps its format version. No compatibility is kept.
- The runtime `Step` is a kind union with an entry step for map slots. Index and missing-key panics
  move beneath `runtime/`, where both `stdlib` and the runtime read them.

## K7 · Places in the flow IR (owner P3b)
- Flow IR `Part` gains `{ kind: 'element'; key: ValueId }`. Consumers derive the container kind.

## K8 · Summary items (owner P2b)
- `Summary` gains `opens: Opening[]` (`Opening { input, type }`) and typed writes
  (`Write { input, type, ambient }`). `ResultRelation` gains a `movedFrom` relation kind. Invocation
  inputs carry argument relations, so a lambda's result is substituted at each call.
- A requirement called on a type parameter is an implicit function input. Witnesses are substituted
  per instantiation by the same rule as lambdas passed to function parameters.
- `Lifetimes.summaryAt(call): CallSummary` is the one question P3b, P3c and P4a ask of a call.
- Host externs get the fixed summary. Natives read `@UnboundedSize` (fresh top node) and `@Takes`.

## K9 · Quick fixes (owner P2c)
- A table keyed by diagnostic code (`satisfies Record<Code, Fix>`) maps a diagnostic's arguments to
  text edits. One code-action provider serves it. A checker diagnostic offers a fix by putting
  what the fix needs in its arguments. P2c builds the table; P3c and P4a add their entries.

## File ownership
| Phase | Owns |
|---|---|
| P1a | `checker/surface/flow/`, `lowering/flow/reads/`, `checker/rules/lifetimes/` (structure only), `constructs/statements/distinct-places.ts` |
| P1b | `syntax/`, `parser/`, `formatter/`, `binder/`, `checker/types/` passing and fitting, `checker/constructs/closures/`, prelude `clone`, `stdlib/lifetimes/`, VS Code grammar |
| P1c | `runtime/run/holders/`, `runtime/run/externs.ts`, `definition/tables/type-facts.ts`, `definition/values/`, codegen holders and literals, `lowering/tables/folding/`, `runtime/host/instances/snapshot/`, std value builders |
| P2a | `lowering/flow/` (release placement, hand-over), `lowering/functions/` (owned `mut`/`esc` parameters), `checker/rules/flow/build/builder/scopes.ts`, `definition/validation/ownership*` |
| P2b | `checker/rules/lifetimes/` |
| P2c | `editor/lsp/providers/edits/`, `editor/language-service/` fixes |
| P2d | witness substitution in `checker/rules/lifetimes/` (after P2b merges) |
| P3a | `definition/instructions/`, `definition/definition.ts`, `definition/validation/parts/`, `codegen/instructions/`, `runtime/run/compiled/`, `runtime/run/objects/`, `runtime/run/holders/` (lends) |
| P3b | `checker/rules/flow/build/places.ts`, `checker/resolution/calls/places.ts`, the new lend rule under `checker/rules/`, `lowering/flow/places/`, flow IR `Part` |
| P3c | word checks under `checker/rules/`, `mock`'s fit check, the words' migration (std, examples, corpus, spec examples, TS literals), `testing` fakes |
| P4a | demands under `checker/rules/`, K1 with facts, LS marks, the `clone` migration |
| P4b | test-build tokens in `runtime/run/holders/`, `clone`'s cause-tagged hold in lowering |
