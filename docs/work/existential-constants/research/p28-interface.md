# P28 items 5 and 6: research (read-only)

Code read in the worktree `/Users/arash/Projects/istalang/.work/async-sugar-static-starts` (HEAD 86e12b603).
Experiments: scratch projects in `/private/tmp/claude-501/s/476483303154/scratchpad/p5`, `p5b`, `p6`, built with the
worktree's `dist/cli/main.js` (built 17:18, HEAD committed 17:22; only a test commit after it).

## Item 5: the interface tells calls from references

### Q1. How `reaches` is computed today

- `src/definition/analysis/reached.ts`:
  - `reachedFromStarts(definition, keys)`: roots are `referencesOf(start, found)` for each start record; the
    walk is `nodesReachedFrom(roots, referencedBy)` (`foundation/structures/graphs/reachable.ts`).
  - `referencedBy` gets an entry's references with `referencesIn(schema, entry)` (`src/definition/references.ts`),
    a schema walk that finds every `functionId`/`typeId`/`constantId`/`dictionaryId` in the entry. It knows no
    instruction shapes. Only `body` is stripped (`runOf`), so `==`'s family entry isn't counted.
  - `reachedHostExterns(definition, key, held)` = the extern entries, with `entry.host` set, among the reached
    functions, sorted.
  - `heldHostExterns` = every host extern the Definition holds.
- Called from `assembledInterface` in `src/compiler/lowering/synthesized/boundary/program-interface/assemble.ts`
  (`reaches: reachedHostExterns(definition, start.key, held)`), over the **optimized** Definition. It runs a full
  walk per start.
- Why a function only named as a value counts: the walk treats every reference alike. The IR schemas give a
  function the same reference type whether it is called or only named:
  - `call` (`src/definition/instructions/calls.ts`): `callee` is an `instanceOperand` (a direct call) or
    `{kind:'value', register}` (an indirect call).
  - `closure` (`src/definition/instructions/data.ts:124`): `instance: instanceOperand`. This only creates a
    function value.
  - A closure value in a constant (`src/definition/values/on-disk.ts:97`, `function: functionId`).
  - `start.target` (`src/definition/tables/index.ts`) is "the entry a function value of it runs": a name, not a
    call. `start.function` and `start.encode` are calls.
  - Type entries: `dispose` and `encoder` (`tables/types.ts:142-157`). The runtime calls these.
  - A dictionary item `{kind:'instance'}` (`tables/dictionaries.ts:45`) is "The instance a call **or a closure**
    names". The item doesn't say which.
- P26 decided this on purpose: `docs/work/done/hosted-apps/design.md:167`: "Reach: `reachedFromStarts` promoted …
  rooted at any entry; over-approximate."

Verified (p5): `names()` builds `Button{run: submit}` into an unused local, and its `reaches` is
`['/pkg/main.record(Int)']`. That is the same as `submit` itself. `pure` reaches `[]`.

**The proposal's example doesn't build as written.** `fn view() -> Button: Button{run: submit}` gives "main.ista
has no function a host may start named 'view'". `Button` holds a function, so it isn't `Encodable` (§17.4;
P27 §1: a function type has no JSON form). Today a reference reaches a host as data in only two ways:
`runtime.keyOf(f)` as a `String` (`src/stdlib/runtime/runtime.ista:50`), and a `--const` export. The example
needs `runtime.keyOf(submit)`, a constant, or an internal-only reference as in `names()`.

### Q2. Soundness

**Today's `reaches` is not only over-approximate: it is unsound across starts.** Verified (p5b):

```ista
extern fn record(x: Int) -> Int
fn submit(x: Int) -> Int: record(x)
fn pure(x: Int) -> Int: x
ista const handler = new Shared<sendable fn(Int) -> Int>{value: pure}
ista fn register(): handler->value = submit
ista fn fire(x: Int) -> Int: handler->value(x)
```

The interface gives `register` reaches `[record]`, although it never calls it, and `fire` reaches `[]`, although
it calls it. `ista run` with a host module (`run.ista`, `host.mjs`) printed `record called 5n` and
`{"_type":"Ok","value":500}`. A function value stored in state, in a context constant, a `Shared`, or a snapshot,
is invoked by a start that never names it. Spec §17.3 promises "the host's externs it may call at any depth", and
`fire` breaks that today.

What "calls" must mean to stay sound: a start calls an extern if some run of it can execute that extern. Such a
run can invoke:

1. what it calls directly (`call` with an instance callee, start function and encoder, type dispose and encoder,
   context-constant initializers, which are code under labels);
2. at each **invocation site** in that set, any function value that can reach the site. That value may have been
   made by this start, by another start, or by a constant or an initializer. The invocation sites are:
   - `call {callee: {kind:'value'}}`;
   - a call of a std native that runs its function argument: `spawn` (`prelude.ista:589`, `f: sendable ista
     async fn() -> R`), `runtime._isolated`, `_called`, `_jobCalled` (`runtime.ista:71,141,157`), and in test
     builds `testing._bind` and `spawnCrashingEveryAwait`. `runtime._keyOf<F>(f: F)` reads its argument and never
     invokes it.

   One rule tells these apart, derived and not listed by hand: a native's parameter whose declared type is a
   function type is invoked. `_keyOf`'s and `_bind`'s parameters are a type parameter `F`, so they don't count.
   Host externs can't take functions at all (no codec).

So "calls" = the closure over direct-call edges, plus, at every invocation site, the **address-taken set**: the
functions named as values anywhere in the Definition, not only within this start's reach, since state carries
values between starts. A per-start view that stops at the start's own references misses `fire`.

How each option fares, and what the IR gives:

- **(a) Count a reference as a call unless it only flows into the start's result.** It degenerates today: a
  start's result can't hold a function (no codec), so every reference counts, which is today's behavior and still
  misses `fire`. Telling "flows only into the result" needs flow analysis anyway. It is also the wrong question:
  even a reference that flows only into the result can't run, because only an invocation site runs one.
  **Reject.**
- **(b) Two lists, `calls` and `names`.** Cheap once edges have kinds:
  - `operandsOf` (`src/definition/instructions/instruction.ts`) is already a typed table per instruction kind.
    Its `call` and `closure` handlers share `instanceUse`, which returns `functions`, `dictionaries` and
    `slots: slotUse(operand,'instance')`. Splitting it by role, called or named (for example a `named` list, or a
    `SlotUse` role), is a few lines and follows the "typed table, never instruction shapes" rule.
  - Dictionary items: a shared entry's slot can be read by a `call` or by a `closure`. Once `SlotUse` carries the
    role, the analysis maps (entry, slot) to a role, then each of the entry's dictionaries' `items[slot]` to call
    or name edges. The alternative is splitting the dictionary item kind `instance` into callee and closure items,
    which follows "contracts carry semantics".
  - Table positions (schema walk): `start.target` and on-disk closure values are names. `start.function`,
    `start.encode`, type `dispose`, type `encoder` and `jobServer` are calls. Today `referencesIn` can't tell
    them apart, because each kind has one schema (`table-ids.ts`). Either give the name positions a schema or
    role of their own, or walk tables with an explicit list of the few name positions.
  - Invocation sites: a value `call` is visible in the instruction. A native that invokes is visible as an extern
    entry whose `parameters[i].type` is a `function` `typeReference` (`tables/functions.ts`, `signatureType`, a
    slot in a shared extern).
  - `names` as a list of host externs has little use for a host: a host that gets a key through `keyOf` starts it
    separately, under that start's own reach. If a host needs `names` at all, it is the start keys the start
    names, not externs.
- **(c) Per-reference flow analysis.** Expensive. Values flow through struct fields, arrays, maps, `Shared` and
  `_Cell`, captures, futures, spawned instances, context constants and snapshots, and across starts. That is a
  whole-program points-to analysis. `definition/analysis/` has only intra-procedural passes (`forward.ts`,
  `liveness.ts`, `borrows.ts`, `register-facts.ts`, `cfg.ts`). **Reject.**

Precision knob within (b): which address-taken functions an invocation site may run.

- Coarse and simple: all of them. It is sound, but weak: std's `map`, `filter` and `flatMap`
  (`prelude.ista:912-920`) are `.ista` code with value calls, so most starts that use one get every address-taken
  function.
- Filtered by function type: registers are typed (`registerEntry.type`). A function `typeReference` carries
  `parameters`, `result` and `reachesDisposable`. A `closure`'s `dst` type could be matched against the type of a
  value call's `callee` register.
  - Risk: a conversion that changes a function's static type without a wrapping entry (one that keeps its layout)
    leaves the creation type unequal to the call site's type, and the filter becomes unsound. Widening that
    changes layout goes through `wrapping` entries (`tables/functions.ts`), which value-call their capture, so
    those chains are fine.
  - Match only on what every no-wrapper conversion keeps: arity and mode at least. Then hold the filter with a
    property test: every extern a run records calling is in the start's `calls`.

### What exists vs what's new (item 5)

| Need | Exists | New |
|---|---|---|
| direct-call edges vs name edges in code | `operandsOf` table, `instanceUse` | a role on `instanceUse` and `SlotUse` |
| table positions by role | `referencesIn` schema walk | a role or schema for name positions (`start.target`, closure values) |
| invocation sites | value `call`; extern `parameters[].type` | the derived rule "a function-typed native parameter is invoked" |
| address-taken set | `closure` instr, constant closures | a Definition-wide set, memoized per Definition |
| per-start result | `reachedHostExterns` | a fixpoint over call edges ∪ (sites → address-taken) |

## Item 6: constant exports carry static types

### Q3. How a constant export is written today

- `exportedConstants` (`program-interface/description.ts`) finds each `--const` by name and calls
  `exportedConstant`. That gets `{form, type}` from `tables.declared.writtenConstantOf(declaration)`
  (`CheckedConstant {type, form}`, `checker/check.ts:74`) and calls `exportedValue(lowering, {form, type, own})`.
- `exportedValue` and `Walk` (`program-interface/constant-export.ts`) walk the `ConstantForm` beside its static
  type:
  - struct or variant: by `checker.json.derivedFormOf(type)` fields, with the `_type` tag;
  - tuple or array: an array; a map with String or Int keys: an object;
  - `member`: `none` → `null`; otherwise it recurses into `form.value` **as `form.member`**;
  - function: its start key (`startableOf`);
  - anything else is a leaf, filled at build time by one run of the leaves' program (`constant-leaves.ts`,
    `cli/program-interface.ts`).
- `Walk.parts` records `{pointer, path}` for each part. That gives `locations`. The `type` passed to
  `part(form, type, at)` is the part's static type, and it is dropped.
- Persisted (`src/definition/formats/interface.ts`): `constant = {value, annotations, locations}`. **No type.**
  An annotation is `{type: KeyType, value}`. Starts and externs use `typed = {type: KeyType, schema}`.
- Types and schemas: `keyType(checker, type)` (`lowering/tables/keys/extern-keys.ts`) gives a structured
  `KeyType`. `JsonSchemas` (`program-interface/json-schemas.ts`) is one instance per direction. A named type is
  written once in `types.read` or `types.write` under `keyTypeText(key)`, and a schema refers to it as
  `{"$ref": "#/$defs/<pointerToken(key)>"}`. `describedInterface` builds both and the `typed(type, direction)`
  closure. `exportedConstants` runs before that, so constants never reach `typed`.
- Verified (p6): `const home = Page{title:"Home", view: Home{left:0}}` exports
  `{"title":"Home","view":{"left":0}}`, `types: {read:{}, write:{}}`. Nothing names `Page<Home>` or `Home`.

### Q4. What type each part needs: static or concrete

- **Static is enough wherever a codec could write the value**, which is what §17.4 allows to cross:
  - a generic field, for example `Page<V>` with V = Home: the constant's static type is `Page<Home>`, inferred
    or written, so `types.write['/pkg/main.Page</pkg/main.Home>']` gives `view: $ref Home`;
  - an optional: `null` or the inner value, told apart by the JSON itself;
  - a union of literals: the literal;
  - an enum: `_type`.

  So the constant's root `type` plus its schema (`write` direction) determines every part's type. This mirrors
  the root only; per-part static types would duplicate what the `$defs` already give.
- **Static is not enough in two places:**
  1. **A union other than an optional or literals.** Verified (p6 `union.ista`): `view: Home | Away` given
     `Away{left:0}` exports `"view": {"left": 0}`, with no tag and no error. No codec could write this (§17.4),
     and a host can't tell `Home` from `Away`. The `member` case recurses with no "does this union cross" check,
     so the banner's "§17.4's JSON" claim and its walk = codec property hold only for encodable types. This is a
     **gap today**: refuse the part, or record the member's concrete type.
  2. **`any(Trait)`.** It can't be in a constant today:
     - verified: `const home = Page{…, view: Home{left:0}}` with `view: any(View)` gives error 5026 "A top-level
       const needs a value compile time computes";
     - `convertedForm` returns undefined for `conversion.kind === 'any'` (`checker/rules/computation/forms.ts`);
     - `json-forms.ts:237` has `any: () => noForm('any')`;
     - lowering rule `docs/reuse/lowering-and-ir.md:96` says an `any` variant index is "never kept … in a
       constant".

     P28's own trees (`Card<E>{children: Array<any(Component<E>)>}`) need exactly this. There the static type
     `any(Component<Did>)` says nothing, and a host needs each part's **concrete** type (`Stat` vs
     `Respond<Did>`). Supporting it needs a `ConstantForm` for an `any` value (the concrete type and value, like
     `member`), lowering of `any` constants after their variant order is final, and the export walking the
     concrete type's form.
- **An existing key or schema to point at: yes.** Use `keyType(checker, type)`, the same `KeyType` that
  start/extern `typed` and annotations use, and `keyTypeText` as the `types.write` key, with `$ref` for schemas.
  No new type syntax. The concrete type is already in the walk: `form.member`, and `form.type` for struct and
  variant forms.

### Q5. One task?

They share little code:

- Item 5 is `definition/analysis/reached.ts` + `instructions/instruction.ts` (`instanceUse`, `SlotUse`) +
  perhaps `references.ts`/`table-ids.ts`, on the optimized Definition, at build assembly.
- Item 6 is `program-interface/description.ts` + `constant-export.ts` (+ `json-schemas.ts` for a function's
  schema), on checker types.

They share only:

- `definition/formats/interface.ts`: one format version bump (`defineFormat('istalang-interface', 1, …)`) covers
  both;
- `assemble.ts`;
- spec §17.3's `--interface`/`--const` paragraph;
- boundary.md "Program interface";
- `cli/program-interface.test.ts`.

**One task with two independent phases**, parallelizable, with one format bump. Item 6's `any` support is
separate: it depends on P28 §1 (trees with `any` children as constants) and is a language and lowering change.
Split it into a later phase or fold it into §1's task.

### Q6. Quality notes on code passed

1. **Unsound reach** (above). `reached.ts`'s banner says it gives "the externs a host approves for a start". It
   misses invocations through state, and it counts names.
2. **The export walk exports untagged members of non-encodable unions** (`constant-export.ts` `case 'member'`).
   That contradicts its banner. The check exists already: reuse `checker.json`'s rule (an optional or
   `literalsForm`) and don't add a new one.
3. **Three shapes for "a value with its type" in one format.** Starts and externs have `{type, schema}`
   (`typed`), annotations have `{type}` with no schema, and constants have none. Unify on `typed`.
4. **A silent fallback** in `exportedConstant`: `json: value?.json ?? { kind: 'null' }`. With no form, a constant
   exports as `null`. It is unreachable while 5026 fails the build, but it is a punned sentinel. Make it
   `unreachable`.
5. **Two ways to get a start key:** `description.ts`'s `keyOfStart` wraps `startableOf(...)?.key`, while
   `constant-export.ts` calls `startableOf` directly. Minor.
6. A function's schema is `{}`: `schemaOf(fn)` finds no form, so a constant's `run` field would be "anything",
   although the export always writes a start-key string. In the write direction a function could be
   `{type:'string'}`, which is true wherever it is written (only exports write functions).
7. `reachedHostExterns` walks the whole graph again for every start. Fine at today's sizes. A fixpoint with an
   address-taken set wants one memoized pass per Definition.
8. Item 5's example in P28 §5 doesn't compile (`view` isn't startable).

### Q7. Candidate designs

**Item 5**

- **A. Today's semantics, renamed.** Rejected: unsound (`fire`).
- **B. (Pick) Call edges + invocation sites + a Definition-wide address-taken set, as a fixpoint.**
  - `calls(start)` = the least set closed under: direct call edges; and, for every invocation site in the set,
    every address-taken function, optionally filtered by a conversion-stable shape. Report it as the start's
    host externs.
  - Edge roles come from a role added to `operandsOf`'s `instanceUse`/`SlotUse`, and from the name positions in
    the tables. Invocation sites come from value `call`s and from natives with function-typed parameters.
  - It is sound across starts and through state, and needs no flow analysis.
  - Precision: `names()` → `[]`, `fire` → `[record]`, `register` → `[]`.
  - Cost: medium-small. Precision depends on the filter: coarse first, then measure on FormBuilder and bpms-app;
    add the arity-and-mode filter if needed, held by a run-vs-interface property test.
  - Format: `reaches` becomes `calls`, or keeps its name with a new meaning; bump the version either way.
  - `names`: leave it out unless a host use is named. If it is, list start keys, not externs.
- **C. Per-start flow (option c).** Rejected: whole-program points-to, no infrastructure.
- **D. Type-filtered RTA from the start.** More precise, but unsound under conversions that keep layout without
  a wrapper. Adopt it only as B's filter, after the property test.

**Item 6**

- **A. (Pick, phase 1) Root type + schema per constant.**
  - `constant = {type: KeyType, schema, value, annotations, locations}`, through `describedInterface`'s existing
    `typed(type, 'write')`. The named types go into `types.write`, so every part's type is derivable through
    `$ref`s.
  - Annotations get `schema` too, which makes one shape.
  - The export refuses a non-encodable union's member, which reuses json-forms. Without that, A is incomplete.
  - Small; no new walk.
- **B. Per-pointer static types** (`types: Record<pointer, KeyType>` beside `locations`). Cheap: the walk has
  `type` at each part. But it mirrors what A's root type and `$defs` derive (derive, never mirror). Rejected
  unless hosts can't follow `$ref`s.
- **C. (Phase 2, with P28 §1) Per-pointer concrete types only where the static type doesn't decide** (`any`
  parts, and non-optional union members if they are ever allowed): `concrete: Record<pointer, KeyType>` beside
  `locations`, from the walk's `form.member` or `form.type`.
  - It keeps `value` exactly the codecs' JSON, with no tag injected.
  - It needs `any` values to be computable in constants (a `ConstantForm` case, and lowering after `any` variant
    order is final) and the walk to write an `any` part by its concrete type's form.
  - Medium-large; belongs with P28 §1.
- **D. A tag inside the JSON** (`_type` on `any` parts). Rejected: the JSON stops being what any codec writes (a
  second JSON for one value, which P26 §7 rejects).
