# P28 §1 + §2 research: inference from the expected type, op_call choice

Repo untouched (git status clean). Repro files: `/private/tmp/claude-501/s/476483303154/scratchpad/research/p28/*.ista`
(each = the proposal's shared declarations in `decls.ista` + one `view`). Instrumented copy of `src/` (debug logs +
an env-gated hack) at `/private/tmp/claude-501/s/476483303154/scratchpad/research/dbg`, run as
`node --import dbg/register.mjs dbg/src/cli/main.ts check X.ista` (register.mjs loads `.ista` as text, like
`scripts/ista-text-plugin.ts`). `ista` on PATH symlinks to this repo's `dist` (built Dec 15 23:51). Running the
b813e4931 source (git archive into `research/old`) gives the same results as main.

## Headline

The expected type already reaches generic struct literals, collection items and generic calls, through
"one expression, one inference" (constraint scopes) and the advisory `expect`. **Both examples fail on one
root cause, and it is not missing threading:** inference's search for the trait instantiations a type
may meet (`proposedInstantiations`) proposes **nothing** for `Stat`. `Stat`'s witness `fn draw<E>(self: Stat)`
is generic in the trait's parameter, and the receiver doesn't fix it, so `Stat` meets *every*
`Component<X>`. So relating `Stat` into `any(Component<E>)` while `E` is still a variable answers **no**
where it should give nothing (not decided yet). The array's item variable then gets conflicting bounds,
completion is `open`, and the literal falls back to agreeing on its own items: "expected Stat".

A one-line hack (return `pendingAnswer` when nothing is proposed for `Stat`) makes **every** failing case
below check clean, ex1, ex2 and the 5380 case included. `ista run` of ex1 plus `main` gives the right
value (1).

## 1. Reproductions (`ista check`, main's build)

| file | program | result |
|---|---|---|
| ex1 | proposal §1 verbatim | `18:5 error 5301: Every element of a collection literal must have one type: expected Stat, found Respond<Did>.` |
| ex1b | same, root written `Card<Did>{…}` | clean |
| ex2 | proposal §2 verbatim | `19:25 error 5001: Expected Array<any(Component<E>)>, found Array<Stat>.` + `19:47 error 5301: … expected Stat, found Respond<Did>.` **No 5380.** |
| ex2fn | §2 with `fn panel<E>(title, children: Array<any(Component<E>)>) -> Card<E>` instead of op_call | the **same** 5001 + 5301 |
| o2 | op_call given `items(Stat{…}, Respond{…})` (`fn items<T>(a: T, b: T) -> Array<T>`) | `error 5380: Which 'op_call' this calls can't be chosen…` + `5100 Can't infer 'T' for 'items'` |
| o2fn | same through `panel(...)` | the **same** 5380 + 5100 (`'panel'`) |

Narrowing it down (all main's build):

- Works today, so the expected type does flow:
  - b: `-> any(Component<Did>): Card{title: "x"}` (E from an existential).
  - i2: `id(Card{title})` expected as `any(Component<Did>)`.
  - i7: `Card{children: [Card{title:"y"}, Respond{…}]}`.
  - j3: a non-generic `Plain` whose witness is `draw(self: Plain) -> Array<Did>`, then `Respond`.
  - m1/m2: `Stat2<E>`, a generic struct with `draw<E>(self: Stat2<E>)`, in place of `Stat`, in both the §1 and the §2 shape.
  - t1: bare variants `value: Cancel` inside the items.
  - k2: `pick(Stat, Respond)` expected as `any(Component<Did>)`.
  - k6: `Stat` into a concrete `any(Component<Did>)`.
  - r1–r6: block or trailing lambdas returning `[Stat, Respond]`.
  - n3/n4: nested op_calls and nested `panel` calls.
- Fails, and in every case `Stat` (a generic witness on a non-generic type) sits next to an open variable:
  - c_cardExpected: even with the expected type `Card<Did>`.
  - j1: the reverse order.
  - j2: `[Stat, Card{}]`.
  - h7: `take(Stat{}, Did.Done)` for `take<S>(c: any(Component<S>), s: S)` → 5002.
  - f_genericParam, s1, s2, q1 → 5001 "Expected any(Component<S>), found Stat".
  - r7: a lambda returning `Card{children:[Stat, Respond]}`.
- The proposal's related cases:
  - **5100 "Can't infer 'S'" was not reproduced** as described. The only 5100 I found is a different
    issue: a *generic* callable struct or receiver literal (o1 `Panel<E>{…}(…)`, o1m
    `Panel<E>{…}.add(…)`) gives `5100 Can't infer 'E' for 'Panel'`, while `op_call(Panel{…}, …)` (o1fn)
    checks clean. The hack doesn't fix this one.
  - **The block-lambda case was not reproduced** apart from the `Stat` root (r7).

## 2. Where inference happens, and how the expected type flows

- **Generic struct literal**: `checkLiteralFields`, `constructs/expressions/structs/literal-fields/index.ts:73`.
  - It does `new Inference(parameters…)` and commits to the scope.
  - Each item goes through `checkItem` → `checkFieldValue` (`literal-fields/items.ts:142`). A field type
    that isn't known yet is passed as expected `inference.open(field.type)`, then matched
    (`inference.matchArgument`).
  - **After the items**: `inference.expect(shape.typeOf(params), expected)` (index.ts:106, "As a call's,
    once what its items give is bound").
  - Then `context.scopes.join({... complete: completeLiteral})`. `complete()` calls `completeInference`
    (`types/inference/complete.ts`), which reports 5100 at literal-fields/index.ts:264, or 5001 when
    the expected type disagrees.
- **Call**: `resolveCall`, `resolution/calls/resolve/index.ts:111`.
  - `chosenCall` → `chooseCall`, `resolution/applying/applied-call.ts:121`.
  - On success, `application.inference.expect(signature.result(), request.expected)` (applied-call.ts:170:
    advisory, after choosing; spec §8.1 "Once the function is chosen, the type the call is expected to
    have bounds its result alike, but only advises").
  - Then `scopes.join` → `completeResolved` → `completeCall`.
- **The expected type of an expression that opens a scope**: `BodyScopes.#advised`
  (`wiring/body/scopes/body-scopes.ts:~298`, `this.root?.expect(type, expected)`) and `fitsLater` (:139).
- **Into an existential**: `expect` relates `Card<E>` to `any(Component<Did>)` through
  `convertsIntoAny` → `relatedThroughProposed` (`types/inference/system/relating/relate.ts:~356-390`).
- **Collection literal items**: `checkArray`/`checkMap`
  (`constructs/expressions/collections/joining-literals.ts:60`).
  - While a scope is open (inside any generic literal or call), they go to `checkJoiningArray` and
    **drop `expected`**. The literal becomes `Array<T>` with a fresh `T` (`joinedCollection`), each
    item a lower bound (`matchArgument`, or `matchApart` when `agreeOnNone`). The enclosing match
    (field or parameter) adds `T ≤ any(Component<E'>)`.
  - On completion, when `T` is open, `agree(produced, undefined)` → `settleAgreement` → 5301 at
    `collections.ts:189` (`agreeOn`). This is the misleading "expected Stat": it is the first item,
    not a type the user asked for.
  - With no scope open, `checkArrayLiteral` (`literals.ts:155`) checks each item against the expected
    item type (`collectionTarget`) and agrees.
- **A call argument whose parameter is generic**: arguments are checked first, with no expected type
  (`checkCallMade`, `calls.ts:~92`). `known = valueParameterTypes(...)` is non-empty only for function
  values. Generic literals and collections in the arguments join the call's scope, so the call's
  parameter, its expected type and its other arguments all reach them (§8.1 "One expression, one
  inference").
- **A block lambda's returned array**: postponed until its parameters settle, then checked against the
  expected result (`postponed.ts`). It works today (r1–r6).
- **Where the errors are raised**:
  - 5301: `itemTypes`, `diagnostics/collections.ts:19`. Raised at `collections.ts:189` (agreeOn),
    `literals.ts:149` (map spread) and `comprehensions.ts:80`.
  - 5100: `cannotInfer`, `diagnostics/calls.ts:10`. Raised at `literal-fields/index.ts:264` (literal),
    `resolve/explanations.ts:68` (call), `conformance/settling/instantiated.ts:37`,
    `fitting/expected.ts:177` and `scopes/open-locals.ts:267`.
  - 5380: `undecidedCall`, `diagnostics/choosing.ts:9`. Raised only in `reportUnmade`
    (`resolve/index.ts:~244`): the call was not chosen while its arguments were open, the arguments got
    the error type, and once the scope is solved, re-choosing succeeds.

Debug trace for c_cardExpected:

- `DISAGREE … use upper any(Component<E>) lower ['Stat','Respond<E>']`, from
  `VariableBinding.upper` ← `relate.boundVariables`.
- `PROPOSED Stat -> any(Component<E>) [] answer {"kind":"no"}`.
- `JOIN open … conflicts 1`.

## 3. Item 1's hard part: the existential expected type

To infer Card's E from `any(Component<Did>)`, the checker must find the witness that makes `Card<E>` meet
`Component<E>`, relate that to `Component<Did>` by the trait's variance, and so solve E = Did.
**This machinery exists and works** (case b):

- `relatedThroughProposed(target, found, relating)` (relate.ts) does, for each trait bound of the `any`:
  - `fitting.proposedInstantiations(found, trait)`;
  - `throughOne` over them: one relating binds through `pairsFit(pairedTraitBound(...))`; several give
    `pendingAnswer`; none gives `noAnswer`.
- `proposedInstantiations` (`resolution/conformance/met-instantiations/index.ts:151`, kept per type and
  trait in `wiring/program/program-type-rules.ts` `instantiationsIn`):
  - goes through `instantiationsOf` → `proposedFor` → `knownTraitsOf` + `instantiationsMet`;
  - `instantiationsMet` matches each required function's witness candidates (`candidateBindings`,
    `witness-bindings.ts`) and combines the bindings;
  - `proposalOf`: "**none where a parameter is neither found nor sought**".
- The spec already states the rule (§8.1): "a `LayoutView{…}` written where an `any(View<Scope>)` is
  expected gives its own `S` the same … Where several relate, it gives nothing".
- **The gap**: a witness generic in a trait parameter the receiver doesn't name (`fn draw<E>(self: Stat)`)
  leaves E "neither found nor sought", so `Stat` proposes `[]` and relates as **no**.
  - The concrete path, `searchMetInstantiation` → `fittingInstantiations`, passes the trait bound's
    arguments as `sought` and asks `meetsTraitAt` directly, so `Stat` into a concrete
    `any(Component<Did>)` works (k6).
  - The inference path asks with nothing sought (one cache entry per type and trait), so this case has
    no representation. A double standard between the two searches over the same witness candidates.
- A second reader of `proposedInstantiations`: `resolution/meets/traits.ts:65` `boundThroughMet` (type
  `match` `infer`, Rule 7). Any new variant must be handled there too.

## 4. Item 2: how op_call is chosen

- The path is `checkCall` → `calledValue` (`callee-reads.ts`, the callee read first via
  `context.settled(callee)`, line 86, **settled alone**) → `checkValueCall` (`value-calls.ts:152`) →
  `callStruct` (`callable-structs.ts`).
- `callStruct` builds the receiver argument plus `call.written` (already checked, no expected), then
  `topLevelCandidates(op_call, argument types)` → `callableThrough` → **`resolveCall`**.
- Named functions (`callEntity` → `resolve` → `resolveCall`, calls.ts:200), statics (calls.ts:285) and
  variants (`variants.ts:192`) all go through the same `resolveCall` / `chooseCall`. **One resolver for
  op_call and functions, not two**, and o2 vs o2fn and ex2 vs ex2fn give identical diagnostics.
- "The choice waits for the arguments": `chooseCall` → `choiceOf` takes the arguments as checked, open
  scope variables included.
  - When no candidate takes them now (here because `T :> Stat, T ≤ any(Component<E>)` conflicts),
    `resolveCall` calls `reportUnmade`, which abandons the arguments and re-chooses once solved: 5380 if
    one takes them then.
  - There is no "single candidate decides early" path for named calls (nothing like it in
    `resolution/`). The only early path is a *function value* call: `valueParameterTypes`
    (value-calls.ts:74) checks each argument against a known function type's parameter.
- Would "choose like a function call of the same signature" reuse the function path? It already does.
  Item 2 as written reduces to item 1: the 5380 comes from an argument that can't settle because of
  `Stat`, and named `panel(...)` gives the same 5380.
- **A real op_call double standard (not in the proposal text)**: a generic callable struct or receiver
  literal settles alone, before the call.
  - Callee: `callee-reads.ts:86` `context.settled(callee)`.
  - Receiver: `method-receivers.ts` `readReceiver` → `context.chains.target`.
  - As a plain argument it joins the call's scope. So `Panel<E>{…}(xs)` and `Panel<E>{…}.add(xs)` give
    5100, while `op_call(Panel{…}, xs)` and `add(Panel{…}, xs)` check clean.
  - Spec §6.2: "`value(args)` resolves `op_call(value, args)` by the ordinary overload … rules". The
    banner of method-receivers.ts says "a receiver and its plain call choose alike".

## 5. Shared root cause?

Yes, but not the one the proposal names. The expected type *is* threaded into generic inference. Both
items fail because inference relates a type that meets a trait for every instantiation (a witness generic
in a trait parameter) into an `any(Trait<variable>)` as "no", instead of giving nothing. One change, in
`proposedInstantiations` and its relating, fixes ex1, ex2, ex2fn, o2/o2fn (5380), c, h1/h4/h5/h7, j1/j2/j4,
f, s1/s2, q1, r7, n2/n8/m4 and o6 (verified with the hack). It does not fix o1/o1m (generic callee or
receiver literal), which is a separate change if the proposal means it.

## 6. Quality notes

1. **Two instantiation searches, one gap.** `searchMetInstantiation`/`fittingInstantiations`
   (fitting, sought = the trait bound) and `proposedInstantiations`/`instantiationsOf` (inference, none
   sought) walk the same witness candidates. Only the first handles a witness whose own type parameter
   fills a trait parameter. Every reader should get that case from one representation.
2. **`ProposedInstantiation` can't say "any argument here".** `traitBound.arguments` must be `Type[]`,
   so `proposalOf` drops the case. A fix must add a variant, not pun `errorType`, `undefined` or a
   witness's rigid parameter ("one representation per meaning").
3. **Misleading diagnostics.** When a joined collection's `T` can't settle because an upper bound
   refuses, `joinedCollection.complete` falls back to `agree` on the items alone, which reports 5301
   against the *first item's* type ("expected Stat"). ex2 reports twice (5001 + 5301) for one cause.
   The real misfit is item vs field or parameter type.
4. **Callee and receiver settled before the call** (§4 above): two rules for one value depending on
   whether it is written as `x(…)`/`x.f(…)` or `op_call(x, …)`/`f(x, …)`.
5. **Expected dropped in open scopes.** `checkArray` throws `expected` away when `scopes.isOpen`, so the
   `inference.open(field.type)` that `checkFieldValue` computes and passes is dead for collection items.
   It is harmless (matchArgument relates later), but the two regimes ("decided by where it goes" vs
   "joins the scope") are a fork worth stating in design.md.
6. **Value calls complete on a path of their own.** `applyValueCall` (value-calls.ts:224, own
   `whenSolved` re-take) vs `resolveCall` (scope join and completeCall). They share `takenBy`. This is a
   candidate for unification, outside P28's scope.
7. **Spec gap.** §8.1 covers "a witness declared for one instantiation" and "several relate", but not
   "a witness generic in the trait's parameter meets every instantiation and relates as giving
   nothing". Add one clause (a spec simplification candidate).

## 7. Candidate designs

**A. A free-position variant in `ProposedInstantiation` (recommended).**

- `proposalOf` stops dropping a trait parameter that a generic witness leaves to its own type parameter.
  It proposes the instantiation with that position marked free, for example
  `arguments: readonly ProposedArgument[]` where `ProposedArgument = {kind:'type', type} | {kind:'every'}`,
  or a `free: ReadonlySet<index>` beside it.
- `relatedThroughProposed`, through `pairedTraitBound`/`pairsFit`, relates `every` positions as
  satisfied and bounds nothing there. Both `sameProposed` (the cache equality) and
  `boundThroughMet` (`meets/traits.ts`) handle the variant: bind nothing at a free position.
- The concrete check at completion stays as it is (`searchMetInstantiation` with the settled trait
  bound → `meetsTraitAt`), and so does dispatch (`memberTraitBound`).
- Size: small, about 40–80 lines in met-instantiations, relate.ts, met-instantiation.ts and traits.ts,
  plus conformance tests (spec §8.1 clause).
- Pros: precise, normalizes at construction, one representation. Cons: touches the program-wide cache
  shape.

**B. One instantiation search with an optional sought trait bound.**

- Unify `fittingInstantiations` and `instantiationsOf` into one search taking `sought` (possibly with
  inference variables). Inference passes the `any`'s trait bound, so a free witness parameter is taken
  from it (as the concrete path does today).
- Pros: removes the double standard of note 1.
- Cons: sought arguments that hold variables can't key the program-wide cache, so the cache needs
  per-call computation or a variable-free skeleton key, with performance risk. Variables would leak
  into a search built for closed types. Larger change.

**C. Answer "pending" when nothing is proposed but the type meets the trait for some instantiation.**

- Stopgap. It is what the hack does, generalized: `throughOne`'s `noAnswer` for an empty proposal
  becomes `pendingAnswer` when a witness candidate exists for the trait.
- Pros: tiny. Cons: puns "every instantiation" with "several relate". "Has a candidate" is weaker than
  "meets", so a non-meeting type defers its error to a later fit (a worse message, later). It violates
  "one representation per meaning".

**Orthogonal additions if §2 is meant literally:**

- **D.** A generic callee or receiver literal joins the call's constraint scope instead of
  `context.settled(callee)` / `chains.target`. Candidates for op_call and methods are found by name plus
  the receiver's *declaration*, so an open `Panel<E'>` suffices. This aligns with §6.2.
- **E.** When a joined collection's parameter is refused by an upper bound, report the misfit of the item
  against the expected item type (5001 at the item) instead of the first-item 5301.

**Pick: A**, with E as a small diagnostic follow-up. Ask the proposal owner whether §2 means D: the
written §2 example reduces to §1 and needs no op_call change.
