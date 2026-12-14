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

## K1 · Held reads (owner P1a, shipped)
- `checker/surface/flow/` holds `usesOf` (reads, writes, releases), `lastUsesOf`, `heldReads`,
  `borrowsOf`, `readFactsOf` and `lifeEndsOf`; lowering and the lifetimes analysis both read them.
- `ReadFacts { reachable, mayChange }` derives from the flow IR and the signature's `&` parameters,
  never from registers. Lowering passes the fact-free one; the checker a summary-backed one (P4a).
- `lifeEndsOf(flow, facts) → Map<holder, LifeEnd[]>`, whole-flow, a holder a variable or a held
  read (a release lists a read of a variable at a name apart, `namedReads`): an end is `after` a position or on an `edge` into a block
  the holder is dead entering; borrows count. P2a's release reads it once
  per flow (`lifeEndsOf(flow, readFactsOf(flow, checker, references))`); a cell variable's closures
  aren't seen by it. P3b extends it to lends.

## K2 · Path overlap (owner P1a, shipped)
- `overlaps(first, second, mayAlias) → 'none' | 'may' | 'must'` over `OverlapPath<Root>`
  (`checker/surface/flow/place-overlap.ts`). An assignment rejects `must` only; a lend rejects `may`
  too. P3b writes the flow-IR adapter `placePathOf` beside its lend rule and passes `mayAlias` from
  `typeRelations`.

## K3 · Relations (owner P1a, shipped)
- `type-facts/relations.ts`: `typeRelations(checker, { isUnbounded })` gives `contains`, `mayShare`,
  `reaches`, `mayAlias`; the old handle-reach predicates are `mayHoldOne`/`mayReachOne`.
  `isUnbounded` has no production wiring until P1b's `@UnboundedSize` is read.
- `Summary`'s fields are one table in summary.ts; `emptySummary`, `summaryOf`, `sameSummary`,
  `joinedSummaries`, `mappedSummary` derive from it.
- `TypeFacts.tracked` is the tracking seam (`Nodes.isTracked`), wired to relevance; cycle reporting
  and code-running questions ask `Nodes.reachesDisposable`. P2b widens `tracked` and the relevance
  pruning inside `handleReachOf`'s fold to: may contain an unbounded node, a handle (a `Future`, a
  `Slot` and any `@Holds` extern included), a type parameter or `any`, or a closure.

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

## K5 · Counted runtime (owner P1c, shipped)
- One counted class: `lifetimeOf` answers `counted` or `plain`; `inPlace` and the sticky mark are
  gone. Counts are exact (a fresh node counts 0), a private field every builder in
  `definition/values/builders.ts` reserves; decoded values and constant literals get it lazily.
- `new Lifetimes(dispose, values, writes)`, no type table. `adopt(value, handedOver?)` is untyped:
  a fresh node held once and its parts in turn, anything already held once more. What a native
  removes through `changes` is handed over; the runtime reads no `@Takes` (the checker's alone, P2b).
- Releasing a last holder walks the node's parts untyped, skipping primitives.
- Pins: constants whole, instances' closures, written JSON. A plain handle's shared-struct state is
  never let go (over-counts cost a copy, never a value).
- Values crossing in (context and remote arguments, invocations, host start arguments, settled
  futures) are adopted. `holdings.ts` states what holds what, for restore and the audit.
- Snapshot format v7 keeps sharing. Runtime `Step` is `{kind: 'tuple' | 'field', index}`.
- Test modes on `HostBinding.writes`: copy every write, copy notification, count audit at each commit.
- P2a adds a function type's `Send` to the Definition's type table, so the verifier and lowering
  read "may reach a disposable" from it, as not `Inert`.

## K6 · Places in the Definition (owner P3a; P3b emits it)
- `PlaceStep` gains `{ kind: 'element'; key: Register }`. The container kind is derived from the
  type table, never stored. Every place-taking instruction (load, store, reference, lend) accepts
  element steps: `xs[i].n = v` and `m[k] += 1` go through a `Place` with element steps.
- One instruction pair:
  - `lend { place: Place; into: Register }`, over the existing `Place` (root register, cell or
    reference; path with element steps), finds the slot (a missing key
    panics), opens the path by copying each shared node down to the slot, holds every container on
    it, and writes the reference to `into`.
  - `endLend { reference: Register }` re-finds the slot from the root. It panics unless the slot's
    container is the node the lend last wrote into. Then it releases the lend's holds.
- A lend is emitted only for a `&` whose path has an element step; any other `&` (fields, a handle's
  value) stays a plain `reference`, since its slot can't move. A lend's root is a cell or a
  reference, as `reference`'s is; validation refuses a register root.
- Writes through any reference, lent or plain, don't count active lends' holds on nodes strictly
  above that reference's slot (so `f(&s.a[0], &s.b)` writes in place); holds at and below count.
- Every access through a lent reference (load, store, a native's `changes`) checks its containers
  are still the live path's nodes, as `endLend` does, so a missed write panics before a stale write.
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
- A place's `PlacePart` carries `type`, the part's type as stored there, which the flow builder
  decides once (`flow/build/places.ts`): every read of a place, and every node the `nodes` grain
  makes for one, is of that type.

## K8 · Summary items (owner P2b)
- `Summary` gains `opens: Opening[]` (`Opening { input, type }`) and typed writes
  (`Write { input, type }`; ambient is derived: an input rooted at no parameter). `ResultRelation` gains a `movedFrom` relation kind. Invocation
  inputs carry argument relations, so a lambda's result is substituted at each call.
- A requirement called on a type parameter is an implicit function input (`WitnessInput`;
  `InvokedInput = parameter | witness`). `Invocation { of: InvokedInput; arguments; result: Type }`.
  Witnesses are substituted per instantiation by the lambdas' rule; `Instantiation` is `call |
  members | body`. `summaryAt(call)` leaves invocations symbolic: read a call's effects where the
  caller's analysis applies it, or close `summaryAt` first.
- `GivenValue.parts?` (by a part's key, `#0` or `.left`) says how each part of the result relates,
  where every return gives a value its parts were made apart of (S1); the whole's relations stay
  too. Joining alternatives (dispatched witnesses) keeps parts only where every one gives the same
  keys (`summaries/given-value.ts`). The caller holds each part in a `related` slot of the result's
  node, read for that part, and the result still holds the part read.
- `Effect.lands: 'in' | 'behind'` says where a kept value lands in its holder: in its value, held
  directly (a field, a whole replacement: the body lift's reference parameter aliasing it), or
  behind it, as an unbounded value holds its items and a handle its state (every native keep, a
  body's reach). A composed effect lands behind if its first does. The `nodes` grain contains a
  value landing in a place a variable holds, in a cell or not, and links one landing behind it.
- `GivenValue.items?` (the `nodes` grain) says how what the result holds behind its node relates to
  the inputs: each relation of a node the returned value reaches. It says more than the whole's
  relations where an input's state holds the items while the whole only shares with it
  (`Inbox.pending`). Alternatives join it by union. The caller holds an `item` path of the result
  related so, and blame reads it with the result's relations.
- An opening of a handle's state (`h->items` in a callee, a place given by `&` behind a handle) is
  lifted only to the input path that is that state, at every level; an opening of a value, to the
  inputs that are, hold or reach it. What reaches state shares it through the handle, never copies it.
- `Effect.byTypes` says an effect holds only by types, as code nobody sees may relate what it
  reaches (`unseen/index.ts closeOver`): applied at a call, its relation carries the `byTypes`
  trace (`reach-state/via.ts`), which a holder search ignores unless the holder is state.
- Lend facts are summary fields: `lendsToAsync`, `lendsToCalls` (`LentToCall { place, call }`).
- `Lifetimes.summaryAt(call): CallSummary`, instantiated through the call's types, is the one
  question P3b, P3c and P4a ask of a call.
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
