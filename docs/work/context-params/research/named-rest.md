---
description: research for the revised context-parameters design — named arguments, rests and packs today, anonymous structs over a type parameter, and the least-code path to an open named rest `...ctx: S` so the prelude `using` is plain .ista, with `fn() using(...S) -> R` and the hand-off of `ctx` to `body`; read before restating design.md for named contexts or implementing named rests
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [research, context-parameters, named-rest, proposal-12, proposal-24, calls, packs, anonymous-structs]
---

# Named rest for a plain-.ista `using`: research

Paths are under `src/compiler/checker/` unless written otherwise. "Not found" means I searched
and it does not exist. Probes ran `dist/cli/main.js check` on
`/private/tmp/claude-501/s/769968188311/scratchpad/nr/a.ista`.

## TL;DR

- **Named rests are already specified, but not implemented.** Proposal 12 (`docs/proposals/12-variadic-tuples.md`
  §3 "Rests") defines `...opts: S`, with `S` a struct type or an open `S is struct`. It takes "the
  named arguments naming no parameter of the function" and builds `S` "as its literal would". It
  is phase R4n of the draft plan (`docs/work/variadic-tuples/plan.md`), which depends only on R0.
  Today `fn restT<T>(...xs: T)` is error 5116 (`restNotArray`, `constructs/declarations/functions/signatures.ts` `checkRest`).
- **Packs are its exact positional twin, and they are implemented.** A pack's rest collects
  positional arguments into the tuple of their types. It is matched with `equal(slot.type, found)`
  (`resolution/choosing/binding/packs.ts`). Only one spread of the same pack fills it. Lowering
  passes it flattened (`lowering/calls/emit-call.ts` `restParameters`). An open named rest is the
  same rule with "anonymous struct of the named arguments' types" in place of "tuple of the
  positional arguments' types".
- **Least-code path.**
  - Add one `RestSlot` kind, `{ kind: 'named' }`.
  - Leave the binding source kind as it is: `rest` with `passed` items, each carrying its `name`.
  - Generalize `packs.ts` into "rests matched together".
  - Lowering builds the struct with the existing `structValue`.
  - Restrict v1 to an **open** rest, `<S: {}>` (the empty shape already exists, §8.5), plus
    "one spread of the same `S`".
  - Cost: about 15 src files and about 180–230 LOC, plus about 120 LOC of tests.
- **Hand-off to `body`.** The cheapest new rule mirrors the pack rule: at a call, a spread of a
  value of `S` fills a named rest or context of the same `S`. The prelude then becomes:

  ```ista
  fn using<S: {}, R>(...ctx: S, body: fn() using(...S) -> R) -> R: body(...ctx)
  ```

  Making a function type's context **one struct-typed slot** (`FunctionType.context?: Type`) in
  place of a list makes `using(...S)` free, the way `fn(...A)` is with a pack. It also deletes the
  design's list normalization and its key-pairing inference rules.

## 1. Named arguments today

**Spec.** `docs/spec/06-functions/01-function-declarations.md`, "Arguments": "A call fills its
function's parameters as a struct literal fills fields (§5.2): by position, then by name, and each
parameter it leaves out takes its default." Under "Named arguments": "`f(name: value)` gives the
parameter of that name … Named arguments follow the positional ones, in any order. A positional
argument or a spread after a named one is a compile error, and so is a parameter given twice."
§6.3 (`03-overloading.md:30`): "A named argument rules out every function without a parameter of
that name (§6.1); names tell functions apart in no other way." §6.4: a function value's call gives
every argument by position.

**Implementation.** There is one binder for every call kind:
`resolution/choosing/binding/binding.ts`.
- `bindArguments` calls `boundSoFar`, which runs:
  - `bindByPosition`;
  - `bindByName`, which matches a name by `slots.findIndex(slot => slot.name === name)`;
  - `bindTrailing`;
  - `filled`.
- Failures (`BindingFailure`):
  - `unnamed`: no parameter has that name;
  - `twice`;
  - `packNamed`: a name given to a pack;
  - `missing`, `arity`, `spread`, `takesNoTrailing`.
- **An unknown name** gives `unnamed`, which `resolution/calls/resolve/explanations.ts:44,182`
  reports as 5118: "'using' has no parameter named 'h' to name in a call." (probe). It is a hard
  inapplicability, so across overloads it rules the candidate out. That is §6.3's name filter.
- Naming a rest parameter gives the whole value (`log(parts: more)`), because `bindByName` sets
  `{kind:'argument'}` on the rest slot.
- The binding contract is `surface/calls/call-bindings.ts`: `ParameterSource = argument | rest{items: RestItem[]} | default`, with `RestItem = passed{index,isSpread} | collected`. Lowering, flow, lifetimes and words all read it (16 files switch on `'rest'`).
- `Taken.slots` (`binding/applicability.ts` `Taken`) is built by `argumentSlotsOf`. It maps each
  argument number to its slot. A pack's items get **no** slot, because they are matched together
  (`packInapplicability`).
- **Overload ranking** (`resolution/choosing/choice.ts:324-334`): "a function without a rest
  parameter beats one with" is `!signature.parameters.some(slot => slot.rest !== undefined)`. It
  is generic over rest kinds, so a named rest is ranked below exact-name candidates with no new
  code. That answers review issue 12.5 (`docs/review/proposal-issues-2026-11-19.md`).
- **Hidden slots.** `BoundSlot.hidden` (`__caller`, P1) is cut from the positional view by
  `positionedSlots`, which slices at the first hidden slot.

## 2. Rests, packs and spreads today

| Construct | Spec | Implemented | Where |
|---|---|---|---|
| Array rest `...xs: Array<T>` | §6.1 "Rest parameters" | yes | `signatures.ts` `restSlotOf` → `{kind:'array', item}`; lowering `collectedArray` |
| Pack `<...A>`, `...args: A` | §8.1 "Packs" | yes | `packRestSlot`; `binding/packs.ts`; lowering `packElements` (flattened per instantiation) |
| `fn(...A) -> R` | §6.4, §8.1 | yes | `FunctionType.pack`, role `'pack'` in `function-slots.ts` |
| Spread at a call `f(...xs)` | §6.1: into an array rest; a pack's, into the same pack | yes | `constructs/expressions/calls/call-arguments.ts` `spreadArgument`, `spreadArgumentType` |
| Tuple rests / several rests (P12 R2–R5) | proposal 12 | **no** (`plan.md` status: draft) | — |
| Named rest `...opts: S` (P12 R4n) | proposal 12 §3 | **no** (5116) | — |
| Struct spread into named args `f(...s)` | proposal 12 §3 ("a struct to the named rest") | **no**: the probe gives 5302 "{ a: Int } isn't iterable" | — |

- **Collecting into a typed product and inferring its type: packs only.** `packOf` builds
  `tupleType(item types)`, then `equal(slot.type, found)` (`packs.ts:38-46`). Items must be passed
  by value, with no spread but one pack spread.
- **Collecting named arguments into a struct: not found.** The nearest analogue is a struct
  pattern's rest, `{x, ...rest}` (§11.3, `03-patterns.md:21`). It builds the anonymous struct of
  the fields no other item names, opaque for a shaped type parameter. The type `AnonymousStructType.origin` already admits a `RestPattern`.
- **Rest kind is derived in three places:**
  - `signatures.ts:331` `restSlotOf`;
  - `constructs/closures/nested-functions.ts:207` (`node.isRest ? packRestSlot`);
  - `constructs/expressions/calls/value-calls.ts:325`.

  Proposal 12's notes call these out too ("three derivations of a rest's kind").

## 3. Anonymous structs over a type parameter `S`

- **Type.** `anonymousStructType(origin, fields)` (`types/type/fields/anonymous-structs.ts`) is the
  one constructor. Its fields are kept in name order, so identity ignores order: §5.2 says
  "`{ a: Int, b: Int }` is `{ b: Int, a: Int }`". That is exactly the set semantics the design
  wanted for clauses.
- **A literal with no expected type** is "the anonymous struct of its named items, so
  `struct{value: 1}` is `{ value: Int }`" (§5.2 `02-structs.md:72`). Inference already treats a
  `struct{…}` argument as a *shape* lower bound that gives way to typed bounds
  (`types/inference/shapes.ts`).
- **Values.** `lowering/values/struct-values.ts` provides:
  - `structValue(context, type, named: Map<name, Register>, span)`, which builds any struct by
    field name;
  - `rebuiltAs`, which projects a wider struct into a narrower one (a pattern's rest, or nominal
    to anonymous).
- **Over `S` (§8.6, `06-shapes.md:7`).** "wherever one is required the subject is a struct type,
  and `keyof`, `S[K]`, mapped types, field loops, spreads, update copies, literals building `S`
  and writes under `exactly` apply to it."
  - `S: {}` is "the empty shape where a condition stands, met by every struct" (§8.5 `05-type-conditions.md:50`).
  - Update copy: `struct{...s, x: 5}` must keep `s`'s type, with a leading spread used once (§5.2).
    No type-*extending* spread exists.
  - A mapped struct with a named entry, `{ id: String, [F in keyof(S)]: S[F] }` (§5.2), is the
    only existing way to write "S plus a field" as a type.
  - Struct comprehensions: `struct{id, for k, v in ...rest: [k]: f(v)}` (§10.5).
- **Spreading a struct into a call's named arguments: not found.**

## 4. An open named rest `...ctx: S` with the least code

**Rule (spec text, §6.1 under Rest parameters).** A rest parameter may instead be a *named rest*,
`...name: S`, with `S` a type parameter whose condition is a shape (`<S: {}>`).
- It collects the call's named arguments that name no other parameter into an anonymous struct,
  whose type infers `S`, as `struct{…}` of those arguments would be typed.
- It takes no positional argument.
- One spread of a value of the same `S` fills it whole, as a pack's spread does.
- Named, it takes a whole `S` (`opts: o`), as an array rest does.
- At most one rest per function, as today.
- It stands last, or last before a function-typed parameter, as an array rest does.

This is the open subset of P12 R4n. P12's **closed** form (`...opts: RequestOptions` with field
defaults computed in the callee, unknown-name errors and collision errors) is the expensive part.
The context feature does not need it.

**Pieces that carry it:**

| Need | Existing unit | Change |
|---|---|---|
| Slot kind | `types/type/functions/function-types.ts` `RestSlot` | add `{ kind: 'named' }` (+3) |
| Declaring it | `signatures.ts` `restSlotOf` / `checkRest` | `isShapedTypeParameter(type) ? named`; relax 5116; forbid on extern/start/variant/lambda (+20) |
| Positions skip it | `binding.ts` `bindByPosition`, `positionalCounts`, `positionedSlots` | treat `rest.kind==='named'` as not positional (+15). `positionedSlots` slices at the first hidden slot; a named rest sits before `body`, so this becomes a filter with index mapping (+10) |
| Leftover names | `binding.ts` `bindByName` | name not found → append `{kind:'passed', index, isSpread:false, name}` to the named rest's `rest` source, else `unnamed` (+12). A name naming a real parameter goes to it (P12: "a declared parameter takes precedence") |
| Empty | `filled`/`unfilled` | already gives `{kind:'rest', items: []}` → `S = {}` (0) |
| Function value | `bindValue` | a named rest is one positional struct parameter (P12 §3), as an array rest is (0–3) |
| Item names | `surface/calls/call-bindings.ts` `PassedItem` | `name?: string` (+3). `parameterOfArgument`/`argumentsOf` stay unchanged |
| Infer `S` | `binding/packs.ts` | generalize to "rests matched together": `packOf` → tuple, `namedOf` → `anonymousStructType(callSite, items.map(name→type))`; then the same `equal(slot.type, found)` (+30) |
| Slots | `binding.ts` `argumentSlotsOf` | skip `named` like `pack` (+1) |
| Explanation | `call-arguments.ts` `Inapplicability` `'pack'` + `explanations.ts` | generalize to `'collected'`, or add `'named'` (+15) |
| Struct origin | `types/type/index.ts` `AnonymousStructType.origin` | admit the call node (+2) |
| Overloads | `choice.ts` ranking | 0: the rest preference already covers it |
| Clashes | `constructs/declarations/functions/clashes.ts:97,324` | a named rest takes no position: drop it from the positional slots (+5) |
| Lowering | `lowering/calls/emit-call.ts` `restParameters` | `declared.rest.kind==='named'` → `structValue(context, concrete S, Map(name→registerOf(passed(i))))`; one spread → pass it as is (+15) |
| Conversions | `lowering/calls/fitted-calls.ts:194`, `closed-calls.ts:71` | `named` like `pack` (exact, no targets) (+3) |
| Flow and words | `rules/flow/build/expressions/calls.ts:113`, `rules/words/pack-forwards.ts:96`, `words.ts:265` | treat a named rest's spread or forward like a pack's (+10) |
| Spec | §6.1, §6.3:30 (name filter: "…or a named rest takes it"), §8.1, §6.4 | ~12 lines |

- **Total.** About 15 files and about 150–180 LOC of src for the rest itself. Tests: about 60 LOC
  in `binding.test.ts`, and conformance under `test/conformance/06-functions/` (about 6 cases).
- **Syntax, formatter, VS Code grammar: no change.** `...name: T` already parses everywhere.

**Interactions.**
- **Trailing lambda.** Confirmed to parse and bind today. The probe declares
  `fn using<T, R>(g: T, body: fn() -> R) -> R` and calls `using(g: 1) { 2 }`: no error. §6.5's
  example `test("parses", setup) { … }` is the same form.
  - `takesTrailing` reads the last positioned slot, `body`. That still holds with the named rest
    skipped.
  - `using` stays an ordinary identifier at a call.
- **Defaults.** The rest-after-defaults rule (§6.1) is unchanged. A named rest with a default is
  already refused (`restDefault`).
- **Overloads.**
  - An open named rest accepts every unknown name, so §6.3's filter must say "without a parameter
    of that name or a named rest".
  - The existing rest ranking prefers an exact-name candidate.
  - A user `fn using` overload in scope competes as any overload does.
- **Name collisions.**
  - A context named like `using`'s own parameter (`body`) goes to that parameter, or is `twice`.
    Name `using`'s parameter so collisions are unlikely: `_body` is private, or keep `body` and
    accept it.
  - Naming the rest itself (`ctx: s`) passes a whole `S`.
- **ADL** (§13.1 `01-modules.md:46`): named arguments are arguments, so `using(g: graph)` also
  finds an exported `using` in `Graph`'s module. That is consistent with today, and harmless
  unless such a module declares `using`.
- **Variant calls** share the binder (`constructs/patterns/walk/kinds/variant-calls.ts:372`). Forbid
  a named rest in variants in v1 (P12 lists that as open).
- **Externs.** An extern's rest reaches the host as an array (§17.4). Forbid a named rest on
  externs and starts in v1.
- **Marks.** `using` must keep `body`'s mark and kind (an async or `inert` body). That needs
  `M: Persistence` and `Snd: Captures` written in, as `logged` does (§6.4 "Keeping an argument's").
  The current design's `fn using<T, R>` signature ignores this too.

## 5. `fn() using(...S) -> R`, and handing `ctx` to `body`

**Similar today.** `fn(...A) -> R` (a pack as a function type's rest, `FunctionType.pack`, role
`'pack'`). Substitution flattens it (§8.1). A clause spread is **not found**.

**Recommendation: the context is one slot holding one struct type.** Use
`FunctionType.context?: Type`: an anonymous struct, or a type parameter `S: {}`.
- `using(g: Graph)` is sugar for context `{ g: Graph }`, and `using(...S)` is context `S`.
- Substitution needs no flattening: `S := {g: Graph}` is the clause.
- The cost is one role in `functionSlots`, `orderedSlots`, `functionTypeMapped` and
  `form-variance.ts`, as P1's report foresaw for `context`.
- `Fn` gains `Context = {}`.
- **Deleted from design.md:** the `Type[]` list, its sorting by key, the "duplicate is an error"
  normalization (anonymous struct identity already gives both), the key-pairing rules for
  unsettled variables, and the separate `contextFields` constructor. Use `anonymousStructType`.
- A declared function's hidden pair stays as designed: hidden `<C: {g: Graph}>` plus
  `__context: C`.
  - Seen this way, **a clause is a hidden open named rest with a shape condition**: the named rest
    and the context are one mechanism.
- `using(g: Graph, ...S)` maps to the existing mapped form `{ g: Graph, [F in keyof(S)]: S[F] }`.
  Defer it, and make it an error in v1.
- Clause parsing: the shared `SignatureTail` (P1, `syntax/types/signatures.ts`) already parses
  `...A` in function-type parameter lists. Reuse that entry parser for `...S`.

**Options for the body to hand `ctx` to `body` in .ista:**
1. **Recommended: `body(...ctx)`.** A spread of a value of `S` at a call fills the callee's
   context of the same `S`. This is the pack rule word for word ("spread with `...` only where a
   rest of the same pack takes it", §8.1).
   - It needs: a spread's routing by type in `spreadArgument` (a struct → named, not iterable), a
     `BoundArgument` flag so the binder routes a struct spread to the named rest or context slot,
     and one value-call slot for `FunctionType.context` (`value-calls.ts:325`, beside the pack's).
     That is about 40 LOC.
   - It is a strict subset of P12's "a spread goes by its own type: a struct to the named rest".
2. **`body(ctx: ctx)` / a reserved name.** Explicit provision by name. It revives a form of the
   hand-on that design.md removed for `__caller`, and adds a reserved argument name. Not
   recommended.
3. **Keep the lowering-built body** (current design § Providing, modelled on `cloneEntry`,
   `lowering/functions/built-entries.ts:61`). No language rule, but it is not .ista. It needs about
   40–60 LOC across `built-entries.ts`, `tables/instances/own-entries.ts` and `entry-kinds.ts`, plus
   a well-known declaration. Option 1 deletes all of it.
4. **Allow named arguments to fill context entries at a declared call** (`f(g: x)`). This falls out
   of "a clause is a hidden named rest", but it changes provision semantics and still needs 1 for
   generic `S`. Leave it for later.

**Lambda side.** `using(g: graph) { draw() }`:
- `S` settles from the named arguments first. Lambdas are postponed to their placeholder
  (`constructs/expressions/calls/call-arguments.ts` header).
- The block then gets the expected type `fn() using(g: Graph) -> R`, and its frame provides `g`.
- **Resolution by name, then type.** I recommend that the name decides the frame (nearest frame
  with a context field of that name, through `nearestFrame`, `contexts/body/function-frames.ts`),
  and the type is then *checked*, not searched. That is lexical shadowing, simpler than
  "keep looking outward on a type misfit".
- Names also make the design's "bare type parameter in a declaration's clause is an error" rule
  unnecessary: lookup is fixed by name. Surface this simplification to the human.

## 6. Quality: duplication and seams passed

- **Rest-kind derivation in three places** (`signatures.ts:331`, `nested-functions.ts:207`,
  `value-calls.ts:325`). A fourth kind should land in one deriving helper, so merge these first.
- **"A rest slot mapped by a type function" is written twice:** `choice.ts:169-172` `slotsOf` and
  `constructs/closures/nested-types.ts:95`. Make one `restSlotMapped(rest, f)`.
- **A third shape for rests:** `clashes.ts:97,324-327` keeps its own `Slot` `{kind:'pack'}`
  representation.
- **`packs.ts` `packOf` is a single-purpose "matched together" rule.** P12's notes list "two
  `packOf`s". Generalize it to collected rests rather than adding `namedOf` beside it.
- **`positionedSlots` cuts by prefix at the first hidden slot.** It assumes every non-positional
  slot trails, and a named rest before `body` breaks that. Turn it into a predicate,
  `isPositioned(slot)`, shared by hidden and named slots.
- **`call-bindings.ts` `passedOf`** throws for `collected`. A named item with `name` keeps
  `PassedItem` a single shape. Don't add a third `RestItem` variant.
- **P12's open review items** (12.5 name filter, privacy of `_x:` fields in an open rest, externs
  under §17.4, variants) apply unchanged to this subset. Only 12.5 is answered by existing code.

## Cost summary

| Piece | Files | src LOC | Note |
|---|---|---|---|
| Open named rest (§4) | ~15 | 150–180 | P12 R4n subset; no syntax |
| Struct spread → named rest or context (`body(...ctx)`) | ~4 | ~40 | mirrors pack spread |
| `FunctionType.context` as one struct slot (vs. list) | ~6 | about −50 net vs. the current design | deletes list normalization and pairing rules |
| Prelude `using` in .ista (vs. lowering-built) | 1 `.ista` line | about −40 to −60 | deletes a built entry |
| Tests | 2–3 | ~120 | binding unit + conformance §6.1/§6.3/§8.1 |

**Net:** about 200 LOC of new src. Against the current design's P2b, the context's net delta is
roughly zero or a small saving, and the language gains P12's open named rest. Spec edits: §6.1,
§6.3, §6.4, §8.1, §19.
