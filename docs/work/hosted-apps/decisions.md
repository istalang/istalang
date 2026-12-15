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

## Phases

- **Decided:** seven phases; see plan.md § Process.
- **Why:** plan.md § Process.

## No keys for lambdas at a constant's field paths (from the proposal review)

- **Decided:** `runtime.keyOf` keys only top-level named functions and a top-level constant's lambda, both keyed by
  §17.3 already. The interface export fails the build at a function part with no key.
- **Why:** with named functions as compile-time values (proposal §4) the wiring names functions directly, so path
  keys would be a second key spelling serving only forwarding lambdas, and would change when a field is renamed.
- **Alternative:** keys `<const>.<field path>(<types>)` for every lambda in a constant (the first draft).
- **Shows in:** proposal 26 §5, design.md §1/§3, P2, P4.

## Proposal 10's function identity stays as it was

- **Decided:** the first draft's edit ("parameter types always") is reverted; proposal 10 only gains that a host's
  call into a context is new work on the newest release, and that an extern's type is per release.
- **Why:** changing a non-overloaded function's parameters keeps its identity in proposal 10 on purpose (a
  migration runs); the reviewer showed the edit changed substance, not spelling. Release choice has one owner.
- **Shows in:** proposal 10 § Releases.

## Activation: on the deployed program, `create`, `signal`, `wake`, one commit batch

- **Decided:** `activate` is a `DeployedProgram` method; a call makes a missing context only with `create: true`;
  the host's `signal` stops an activation waiting on slow host futures at the next commit; the result names
  contexts whose watchers to wake; an activation's commits reach the store in one batch; the host serializes
  activations per context, unchecked by the runtime; `Runtime.wake` is deleted (activate without a call), and
  externs are bound by every host entry that runs code, never per runtime.
- **Why:** each answers a reviewer finding (no program named for new contexts; silent empty contexts on a mistyped
  key; in-flight jobs undefined; cross-context watchers; concurrency; two driving paths and two binding paths).
- **Alternatives:** a runtime CAS on the store (proposal 9 leaves it for later); activations that always abandon
  in-flight jobs (a job longer than an activation would never finish).
- **Shows in:** proposal 26 §1, design.md §4, P3.

## Effect keys name a position

- **Decided:** the key is (context, segment or job, ordinal), the ordinal being the one random draws already use;
  a host de-duplicates by key plus extern key and arguments; live runs outside a context carry none.
- **Why:** a job, or a segment whose extern results differ on re-run, can make a different call at the same
  position; de-duplicating by key alone would drop a real effect.
- **Shows in:** proposal 26 §1, design.md §4, P3.

## Natives charge fuel by declared cost

- **Decided:** a native call costs units in proportion to the elements it walks or makes, declared per native.
- **Why:** otherwise one call stalls a runner within budget; an exemption for values built under fuel still lets a
  loop of O(n) natives over one built value escape (proposal re-review R1).
- **Shows in:** proposal 26 §9, design.md §6, P6.

## bpms-app becomes its own last phase (from the plan review)

- **Decided:** P7 moves bpms-app onto the new surface after P1, P4 and P5; P4 is the export only; P6 runs from the
  start, P3 passing its budget through.
- **Why:** bpms-app uses FormBuilder's API P5 changes and the `select` P1 fixes; as part of P4 it would build on
  APIs changing in parallel.
- **Shows in:** plan.md, task.yaml.

## `typeof` takes top-level values only, for now (P2's question)

- **Decided:** the operand is a top-level value (const, ista const, extern constant, non-generic non-overloaded
  top-level function), bare or module-qualified, plus field reads; locals and parameters are refused with a message.
- **Why:** written types resolve once per node, apart from a body's flow; `typeof(local)` would need body-checking
  state, and an unannotated `let` has no type until the body is checked. The use found (`keyof(typeof(app.forms))`)
  needs only top-level values. Lifting it later only extends.
- **Alternative:** TypeScript's full reach (locals, parameters), at the cost of flow-dependent type resolution.
- **Shows in:** proposal 26 §6, design.md §3, P2.

## Pre-existing checker crashes found by P2 QA go to P1

- **Decided:** debts 2 and 3 (a lowering crash on `Fn<...A>` given a defaulted function, a witness-closing
  `Unreachable` under fuzz) are added to P1's scope.
- **Why:** every debt is paid within the task; both sit in the checker P1 is already changing, and debt 2 makes
  `runtime.keyOf` crash. P1 reports back if either is large.
- **Alternative:** a todo.md item for a later task (the human's file; would leave `keyOf` crashing on such functions).
- **Shows in:** debts.md, P1's report.

## P3's contract questions: `ended`, effect keys for segments only, a world per host entry

- **Decided:** (1) the activation reports `ended` instances, not watcher contexts; the host wakes contexts whose
  `watching` names one. (2) Effect keys only on extern calls a context's segment makes; calls from live runs, jobs
  included, carry none, and a job's identity stays proposal 9's `jobKey()`. (3) Each host entry (`start`,
  `activate`, `retry`, `terminate`) runs in its own world over the shared store; a store is served by activations
  or by live `Runtime.open`, not both at once.
- **Why:** (1) watches live in the watcher's snapshot, which the host already reads; naming watchers would need a
  store-wide index. (2) Attributing a call to its job needs execution-local job tagging, which is `jobKey()`'s
  machinery, proposal 9's. (3) Binding externs per entry needs a world per entry.
- **Consequence for you to review:** your decision 2 kept `jobKey()` in proposal 9. Until it lands, writes a job
  makes (live externs) have no runtime key, so bpms-app keeps drawing an op key in the segment for those (P7).
- **Shows in:** proposal 26 §1, design.md §4, plan.md § P3.

## Huge `Int` arithmetic costs one unit per operation

- **Question:** P6 charges loops, calls, natives and the language's own walks; an operation on a huge `Int` costs
  time growing with its size but spends one unit.
- **Decided:** keep one unit per operation; the spec says so, and an `Int`'s size is bounded by the host's heap limit.
- **Why:** charging by operand size adds a size check to every arithmetic operation, the hottest path, for a case
  the heap limit already bounds.
- **Alternative:** charge arithmetic in proportion to its operands' length.
- **Shows in:** spec §14 *Budgets*, P6.

## FormBuilder's generator validates with its TypeScript types, not zod (P5's question)

- **Decided:** the generator type-checks the form JSON, embedded verbatim, as `const satisfies FormDocument` with
  the TypeScript compiler API, reporting each error at the JSON's line and column.
- **Why:** `form-spec.ts` relates field types, widgets and content policies at the type level; a zod schema would
  be a rewrite that keeps those relations only as untyped refinements. One home for the rules. Costs 1–2 s per
  generation.
- **Alternative:** a zod schema with the types inferred from it (the plan's first choice).
- **Shows in:** design.md §8, P5.

## The repeated `Inbox` send after a restore is fixed in P7

- **Decided:** the pre-existing crash on a second `send` to a restored context's `Inbox` (debts.md, found by P3 QA)
  is P7's first item.
- **Why:** bpms-app delivers several answers to one case, so P7 needs it; no running phase owns the runtime now.
- **Shows in:** debts.md, P7.

## FormBuilder: a valid tree over a refusing model panics; computed fields follow the one `required` rule

- **Question 1 (P5 review):** `Form.validate` panics when every shown node is valid but the model refuses (an
  unshown, unanswered required field, which only a hand-written form can make).
- **Decided:** keep the panic, naming the model error.
- **Why:** it is an authoring error, not a submitter's; a refusal with nothing to fix is what C8 removed, and a loud,
  deterministic failure points the author at it.
- **Question 2 (P5 risk):** computed or defaulted fields that may be empty now need `required: false`.
- **Decided:** keep the one rule you chose (`required` means "must be answered" on every type, default true).
- **Why:** a second default for computed fields would be a second rule; the generator and spec say it once.
- **Alternative for you to weigh:** computed fields optional by default.
- **Shows in:** FormBuilder spec §4.4, P5.

## A constant's JSON: a walk along function paths, leaves by the real codecs (P4's question)

- **Decided:** the export walks the constant at compile time only along parts leading to a function; function-free
  parts are written by their own type's codec, functions as their start keys. A property test holds the walk's
  container shaping equal to the encoder's.
- **Why:** writing the whole constant through the encoders needs a codec for function types, which §17.4 and
  proposal 26 rule out; a build-only codec mode would make functions `Encodable` somewhere and add a mode to the
  checker's codec search.
- **Alternative:** build-only function codecs (one writer, a checker mode).
- **Shows in:** design.md §5, P4.

## A debts phase beside P7 (plan change)

- **Decided:** P8 pays the debts found in P1–P5 outside bpms-app (a checker fuzz throw, two files at the line cap,
  lowering order dependence, the generator's second document shape, std codec schemas' home, the schema test kit);
  P7 also takes the `Inbox` restore crash and dissolves `test/hosted-apps/`. They run in parallel.
- **Why:** every debt is paid before the task closes; P7 and P8 touch different units.
- **Shows in:** plan.md § P7, § P8; task.yaml.

## `runtime.keyOf` takes any value (P7's question)

- **Decided:** `fn keyOf<F>(f: F) -> String?`; `none` for anything that isn't a keyed start.
- **Why:** with `Fn<A, R, M>` the result type is a type argument, so ista code can't pass a live async function
  (its future is live data, §9.1); no std trait names "any function" without its result.
- **Alternative:** a new std trait for function values regardless of result; a second shape for one need.
- **Shows in:** spec §19.2, design.md §3, P7.

## Std codec schemas stay in one table, held to the codecs by a test (P8's question)

- **Decided:** `json-schemas.ts` keeps the std declared codecs' schemas as a table (it restates §17.4's), and a test
  writes a sample of every std declared-codec type and validates each against its schema.
- **Why:** primitives, optionals, arrays and maps are the json module's generic rules, so their schemas are
  structural; putting the text types' schemas beside their codecs needs a new std annotation, a spec addition no
  user need asks for yet.
- **Alternative:** a `@JsonSchema` annotation on declarations with declared codecs, also usable by user types.
- **Shows in:** debts.md, P8.

## FormBuilder's generator keeps a loose read view (P8's question)

- **Decided:** `generator/document.ts` stays as the generator's read view of JSON already validated against
  `form-spec.ts`, renamed so it no longer reads as a second `FormDocument`, its banner naming `form-spec.ts` the one
  statement of the rules.
- **Why:** the generator walks nodes generically and isn't type-checked anywhere; reading `form-spec.ts`'s mapped
  union precisely means rewriting ~1,500 lines of an example's generator for no checked gain.
- **Alternative:** make `form-spec.ts` a module, type-check the generator, rewrite it over the precise types.
- **Shows in:** plan.md § P8.

## Test builds keep the whole build's starts (P7's question)

- **Decided:** `ista test` builds lower the starts a whole build lists, so `runtime.keyOf` answers in tests as in the
  build a host runs.
- **Why:** a test build listed no starts, so every library calling `keyOf` panicked in its own suites; code must
  behave the same under test as deployed.
- **Cost:** test builds lower every startable function's wrappers.
- **Shows in:** P7.

## `--const` names the build's starts (P7's question)

- **Decided:** `ista build --interface --const …` with no `--start` builds exactly the starts the exported constants'
  functions are, and needs no `main`; `--start` adds more.
- **Why:** a host learns every entry from the constants it exports (bpms exports `const door = deliver`), so
  nothing is named out of band; without it a constants-only build was a build of every start and required `main`.
- **Alternative:** keep naming such starts with `--start` beside the constants.
- **Shows in:** spec §17.3 *Building a program*, P7.

## Canonical witnesses at instantiation; trait-bounded `T` may hold `none` (P8's questions)

- **Question 1:** a Definition's hash depended on lowering order because `String?` met `json.Decodable` through
  `Optional.fromJson<String>` when chosen concretely and `Optional.fromJson<String?>` when chosen in generic code,
  under one instance key.
- **Decided:** at instantiation, take the witness the concrete type meets (searched once per type), so §8.2's
  coherence (one witness per type and trait) holds as a guarantee and each instance has one body.
- **Alternative:** key instances by their witnesses too (lowers both bodies; keeps the incoherence).
- **Question 2:** the type algebra treated a trait-bounded `T` as disjoint from `None`, so `x is None` was "always
  false" for `T: Default` even at `T = String?` (a miscompile).
- **Decided:** fixed in P8 as a bug fix, per §8.2; it only stops refusing and miscompiling.
- **Shows in:** P8.

## any(C) may hold a value whose own type meets no C (human decided)

- **Question:** a generic `T: C` converts into `any(C)`, and a union meeting `C` through its own generic function (`toJson<T>(self: T?)`) lets `none` into `any(Encodable)`. The algebra read `any(C) & X` as empty for X not meeting C, contradicting P1's `T: C & X` non-empty (laws.test.ts seed -1297560073).
- **Decided (by the human):** first A (a positive `any(C)` empties no concrete atom), then, once A broke 17 tests (lost §11.3/§4.2 warnings; lowering crashed on a concrete meet such as `Plain & any(Marked)`, since `any(C)` came to mean one set as a slot and another as a test), B: a type parameter converts into `any(C)` only for a union whose members each meet C, checked where the generic is instantiated, an error otherwise; P1's parameter rule narrowed so `T: C` with an any-able C decides against concrete atoms again; a note in spec §8.3.
- **Why:** sound, keeps today's semantics; restricts only a conversion that was unsound.
- **Rejected:** A (above); A2, two meanings for `any(C)` (one representation per meaning, too large); C, pinning the seed (keeps unsound narrowing).
- **Refined (lead, within B):** narrowing P1 proved unsound without a bound-level restriction (`isNone<T: Describe>(x) = x is None` at `String?`). Chose variant V, which is B's conversion check without the narrowing: P1's rule stays for type parameters, the algebra no longer reads `T: C` as `≤ any(C)` (a member parameter still is), and the conversion of `T` into `any(C)` is refused where the generic is instantiated. Measured over 13,376 quick tests: zero programs affected; 3 algebra unit tests rewritten. Cost: `x is any(C)` on `x: T` decided at run time. The bound-level check (refusing 2 feature tests) restricted more and was rejected.
- **Shows in:** P9b; spec §8.3.

## P9a: no `unanswered` on terminate; the answers map stays

- **Question:** the merge review asked that retry/terminate keep a host call's answer (`unanswered` on terminate) and that `Resident.answers` go.
- **Decided:** accepted keni's deviation. A context's panic already answers every host call in it (§17.3, §17.1), so terminate answering `unanswered` would be a second answer; the map stays as `callsAtCommit`, the in-world callers a crash rerun must answer (deleting it hung `delegate.test.ts`), read in one place.
- **Why:** the spec settles it; the code proved the map needed.
- **Alternatives:** a second answer on terminate (contradicts §17.1).
- **Shows in:** plan.md § P9a, design.md §4, `host-answers.ts`.

## 5026 admits instantiated generic functions

- **Question:** design §2 said 5026's admit list excludes instantiated generic functions; the code admitted them.
- **Decided:** the code stands and design §2 was corrected: spec §5.1 admits a named function "with any type arguments it is given".
- **Why:** the spec decides; excluding them would restrict the language.
- **Alternatives:** change the code to exclude them (contradicts §5.1).
- **Shows in:** design.md §2, P9b.

## P11b: codegen register naming instead of a raised release budget

- **Question:** building views eagerly (`children: [ViewNode]`) puts every node of a generated view in one function; its many registers get long names and brotli grows 54,778 → 56,835, over the 55,000 limit the plan keeps.
- **Decided:** codegen names a large function's registers by liveness (registers that never hold values at once share one JavaScript name, each taking the lowest its interfering neighbours leave; swc mangles the rest) in P11b.
- **Why:** a robust fix every program gains from; the plan said the budget is not raised; a raised limit would be a debt to pay before done anyway.
- **Alternatives:** raise the limit to 57,000 with a debt; split generated view functions per child (works around codegen).
- **Shows in:** P11b, codegen.

## A bare type parameter member is inferred last (human decided)

- **Question:** a value filling two union members that both hold `T` went to the member written first: `fn f<T>(e: Thunk<T> | T)` at `fn(): 1` gave `T = Int`, `T | Thunk<T>` gave the closure, though `A | B` is `B | A`.
- **Decided (by the human):** (b) a member that is a bare type parameter is tried last, the catch-all; both orders give `T = Int`. Spec §4.2 states it.
- **Why:** keeps today's programs; aliases like `Expr<T>` become order-free.
- **Rejected:** (a) an ambiguity error.
- **Shows in:** P11a, spec §4.2.

## Merge re-review 4: one ordering of a union's open members

- **Question:** P11a orders a union's open members twice: condition tiers (`meetsCondition`: surely meets, may meet, any) and then bare type parameters last. For `T | Thunk<T>` the second alone decides. Keep the tiers (with a `T | U` example and test where the bound decides), or drop them?
- **Decided:** drop the tiers and the `TypeRules.meetsCondition` seam (`RootGoals.meets` back to its old signature); keep bare-last; §8.1's example credits the order, not the bound.
- **Why:** one mechanism for one rule, no conformance search on every open union fit (the hot `T?`), and it is exactly the rule the human chose ((b): a bare type parameter is tried last). `T | U` with two bare parameters is left to written order, as before P11a.
- **Alternatives:** keep the tiers and justify them with a `T | U` case: more machinery for a shape no program here writes.
- **Shows in:** `fitting/fit/union-fit.ts`, spec §8.1, `union-fill.test.ts`.
