---
description: language and checker design for P19 narrowing — fact contract, evidence, regions and narrowed reads; read before implementing any P19 phase
owner: compiler
status: active
applies_to: istalang
last_verified: 2026-11-26
last_updated: 2026-11-27
tags: [proposal-19, narrowing, planning]
---

# Narrowing design

[Proposal 19](../../proposals/done/19-narrowing.md) is the contract; [decisions.md](decisions.md) keeps why. Code references are to `main` at `fca298f0c` (after P6, P20 and P21). P6 Rule 11 (optional `?` propagation) shipped at `69bea17fb`.

## Facts flow forward

The checker carries what is known at each point forward, as it checks, the way it carries scopes and expected types. A pull model (walk up from each read) was rejected on 2026-11-26: desugared cores such as a chained comparison's `const $1 = n; none != $1 and $1 < 3` aren't in the syntax tree, answers it needs (does a statement exit, is `a.b` stored, was a branch ruled out) come from checking in order, and it needed a cache with rollback to stay linear.

Three rules keep the forward model free of synced copies:

1. **Facts are an immutable value.** Each construct computes its children's facts as a function of its own facts and its tests' outcomes. Leaving a block returns to the outer value; nothing is restored.
2. **Nothing changes facts in place.** An assignment yields a new value for what follows it.
3. **Nothing is stored but each read's result.** A read records its narrowed type, and a member read its proven variant, in the checked body, as every expression's type is recorded today. Facts themselves are never attached to nodes or kept past the check.

A postponed check captures the facts with everything else through the body checker's `here()` seam, so a lambda checked late sees the facts where it was written.

## Contract

As shipped in N2a. The shapes and the `Narrowing` interface are `checker/contexts/narrowing.ts`, beside `scopes.ts` and `locals.ts`, since the body contract can't import above inference. The operations and the state are `checker/rules/narrowing/`: `facts.ts` (`assume`, `joinFacts`), `paths.ts` (which values have a path), `index.ts` (`BodyNarrowing`, and `checkedCondition`, the one home of what a condition is checked as, which `decidedValue` shares), `narrowed-reads.ts` (the record flow reads). `wiring/body/` composes them; `here()` captures the current facts.

```ts
type PathStep = { kind: 'field'; name: string } | { kind: 'position'; index: number };
interface ValuePath { root: VariableEntity; steps: readonly PathStep[] }
type Variants = ReadonlySet<string>                        // N3: an enum value's possible variants
interface Known { type: Type; variants?: Variants }       // N3: undefined variants = any
interface Facts { reachable: boolean; known: ReadonlyMap<VariableEntity, ReadonlyMap<string, Known>> }
interface Outcomes { whenTrue: Facts; whenFalse: Facts }   // a condition's result
interface Proof { whenTrue: Evidence; whenFalse: Known }   // what one test proves of its subject
interface Evidence { known: Known; parts?: PartProof[]; bound?: BoundPart[] }  // where a pattern matches
interface PartProof extends Known { steps: PathStep[] }    // N2c: a part a pattern tested, where it holds
interface BoundPart { name: Identifier; steps: PathStep[] } // N3: a name bound to the value or a part

interface Narrowing {
  current: Facts;
  within(facts, work)                  // run `work` where `facts` hold
  readAs(read, variable, declared)     // a name's type here; records the read when narrowed
  readPartAs(read, declared)           // N2c: a stored field's or tuple item's type here, likewise
  recordTest(test, subject, proof)     // a test notes what it proves of its subject's path
  outcomes(condition, check)           // check a condition, take the outcomes it noted
  recordOutcomes(condition, outcomes)  // `not`, `and`, `or` note their composition
  join(routes): Facts                  // reachable routes only; a path missing on one is dropped
  advance(facts)                       // N2b: what follows, in the current frame, runs where `facts` hold
  flow(facts, work): { result, end }   // N2b: `within`, also giving the facts where `work` ended
  exitTo(loop, exit, facts)            // a `break`'s or a `continue`'s facts, gathered per loop
  throughLoop(loop, check): Facts[]    // Q152: check from the head (entry joined with what turns bring back); the routes leaving
  capturedBy(fn): Facts                // N2b: the current facts a nested function written here reads
  holding(facts, subject, evidence): Facts // N2b: a `match` case's subject (N2c: its parts; N3: names bound)
  variantsOf(read): Variants | undefined // N3: the variants a checked read was recorded to hold
  knows(read); assigned(target, type, declared); forget(target)  // N2b: by the value an expression names (`pathOf`)
  passWhole(read); changedWithin(place) // N2c: a `&` callee may change a value whole, or its parts
  isStable(read)                       // N2c: whether narrowing can know of the value read
}
```

- `known` is keyed by root, then by the steps spelled apart (`.name`, `#n`), so a field `"0"` and position `0` never meet. Its value is what is `Known`: the type, and of an enum's value the variants it may hold (N3). A variant is no type (§5.3), so the variants ride beside the type, which stays the enum. `assume` keeps the variants both it and what was known allow while the type stays, a fact teaching none keeping the old; a value left no variant holds no value, so its route is unreachable. Joins keep the variants any route allows, where every route knows them of one type.
- `assume` **replaces** a path's type: sound because every proof is computed from the subject as read where it is tested, which is already narrowed. N2b (`y = e`, met with the declared type) and N2c (sub-pattern evidence) must keep that invariant or meet explicitly. A `Never` type makes the route unreachable; it keeps its incoming facts for code still checked there.
- A statement of type `Never` advances to an unreachable route; an `if`, a `match` and a loop advance to the join of the routes leaving them. `true` notes an unreachable `whenFalse`, so `while true` is left by its `break`s alone. A field loop's or field comprehension's passes each start where the loop does (field-passes.ts).
- Outcomes pass from the node noting them to the construct that checked it through one slot, forgotten before each check: a condition that notes nothing gives the current facts both ways (no narrowing, never a wrong one).
- A narrowed read is recorded per pass (`NarrowedReads`), keyed by the read itself (a name, a namespace member's access, a part's read), and asked by it through parentheses (`narrowedFrom`). Flow reads it as `CheckedBody.narrowedFrom(read)`: the declared type, from which flow reads the value and projects it with the `member` step (`narrowedStep`, `narrowedRead`; a place's part likewise, unless written whole). Each part of a place carries the site reading it (`Place.path`), which types the part's read as stored. A global's flow value is built at that declared type.

A field step carries the field's name, never its offset: instantiation may lay the struct out differently. Paths are built through the checked access (`pathOf`), so only stored fields (`storedFieldName`: a field by position, or one a struct constraint names) and tuple items qualify; a getter, a required field a getter may meet, a keyed member, an index, a handle read, an optional chain and a call end the path. Before a read is checked, `writtenPathOf` reads its members as fields: facts know only of stored ones, so `knows` asks by it safely. A part's declared type is what its target, narrowed perhaps, gives it; a part's fact is met with it where read (`readPartAs`). Facts on a value and on its parts lie side by side: forgetting a value forgets its parts (`forgettingPath`, by whole steps: `.v` is no part of `.vw`).

## Evidence

- **Positive:** the walked pattern's matched type, what `case P as x` binds (`constructs/patterns/walk/`). **Negative:** `remainingOf` (`patterns/exhaustiveness/remaining.ts`). `if` and `match` agree by construction; no second rule says what a pattern selects.
- `==`/`!=` with an operand typed `None` gives `is None`/`is not None`'s outcomes, operands in either order.
- A sub-pattern on a stable root's stored field or position gives that path its own evidence (`b is Box{v is Int}` narrows `b.v`).
- A variant test gives a variant fact; the negative side removes a tag only when the whole variant was covered. Alternatives keep only what every alternative proves.
- Budgets are P21's. A failed, refused or over-budget proof never invents an unreachable route. An undecided generic test keeps a symbolic fact on its success.

## Where facts change

| Construct | Facts |
| --- | --- |
| `not`, `and`, `or` | `not` swaps outcomes. `and`'s right side sees the left true; its false outcome joins left-false with left-true-right-false. `or` is dual. Joins stay local, so nesting is linear. |
| Chained comparison | The `and` it desugars to. Its held `const` resolves to the operand's path, read off the tree (`paths.ts`), so `none != n < 3` narrows `n`, and `none != b.v < 3` will narrow `b.v`. No alias is stored, so nothing needs forgetting. |
| `if`/`elif`/`else` | Each test sees the failures before it. After the chain, the routes that complete normally join. A test decided true by narrowing rules out what follows it, so `ifFlow` must not write `Unit` into a value-typed result (N2a audit). |
| Exits | A branch typed `Never` (`return`, `break`, `continue`, `panic`, a `Never` call) completes abnormally. Code after it is unreachable but still checked; it reads the incoming facts, and joins ignore it. Labelled `break`/`continue` go to their own target. A nested function's `return` exits only it. |
| Loops | The body sees the guard true. The exit joins guard-false with every `break` to that loop; `while true` has no guard-false route. A `while` forgets, before its condition, every `let` its condition or body may change; a `for` checks its iterable once, then forgets before its body. |
| `match`, comprehension | A case body sees its pattern and guard true; the subject's path reads the case's evidence; the next case sees the exclusions. A produced expression sees its filter true. |
| Lambda, local `fn` | Capture the facts at creation, minus every captured `let` changed after that point or anywhere in a loop that encloses the lambda but not the `let`'s declaration. |

## `let`

- **What changes a `let`** (`rules/narrowing/changes.ts`, a pre-scan of the function declaring it, read through `holdersOf` and `bodyOf` so an edit elsewhere re-checks nothing): each change reaches a value, the `let` or a path from it as written, and what lies below. An assignment (`=`, compound, a destructuring target) or `&` of a path may change it whole; past an index, the container's parts only. A method call on a path may take it by `&self`: as it reads, so changing its parts only, or whole, where only its declared type names the method (`readReceiver`). Which, only checking knows, so the site keeps its access, and a capture, and a loop's head in a check past those that may settle, count it whole wherever the path's declared type names the method (`membersOfAccess`, as `readReceiver` asks), which a whole pass needs; the declared type, not the one known there, since a read at the call may be narrower still. A callable value's call takes it as it reads. In a nested function, where reads may not be narrowed alike, either changes the path whole. The paths are read by one walker (`writtenPath`, `rules/narrowing/paths.ts`), checked (`pathOf`) or as written. A `let` a nested function changes in any way never narrows (N2c: a part assigned there too); a nested function's capture forgets what a change may reach where it may run first, and so does a loop's head in a body's last check (`rules/narrowing/loop-turns.ts`; every other check's head joins what the loop's turns brought back in the check before, the body checked again until no turn brings back more than its head assumed) (`precedes` compares the spans, which share the body's segment).
- **Writing through a narrowed `let`** acts on the narrowed value and keeps what is known of it: `b.v = 2`, an `&self` method (resolved on the narrowed type, so it can only write a value of it), `x += 1` (read narrowed, written whole). Of its parts, an assignment to one teaches its value (N2c: a part is written whole, as declared, as a variable is), and a callee taking any of it by `&` forgets what lies below what it takes (`changedWithin`, decided in `passedViews` where the call stands). An element written, `b[0] = 9` or `&b[0]`, passes its container by `&` to `op_setIndex`, so it forgets the container's parts: one reach (`reachOf`, paths.ts) serves the pre-scan and the forward path. A read a call took whole records that (`NarrowedReads.passedWhole`), never a type equal to its declared one. A condition is decided by its outcomes (`decidedBy`): a test notes what it proves and, where its types fix it, that its other outcome never runs, in one call (`Narrowing.recordTest`), and `not`/`and`/`or` compose outcomes once. Only a test makes an outcome one that never runs, through `noteTest`, which warns of it (by its types, or by what narrowing proved of its parts), so whatever rules a route out is warned of. A `true`/`false` literal, bare or composed, decides nothing: its outcomes are the facts where it stands both ways, and `while true` is left only by its `break`s (`checkWhile`). A condition's outcomes still pass to the construct checking it through the last noted (`outcomes`), not as the check's value: every expression is checked through one type-returning entry (`expect`/`expression`, sugars and blocks included), which would otherwise have to carry outcomes for every node. Flow reads and places reach a narrowed variable through one `narrowedStep` (`rules/flow/build/parts.ts`), and an assignment enters the variable whole; lowering reaches the member with the held variant's place step (`heldSteps`), so Definition needed no new step. (The human's decision, 2026-11-26, as Kotlin, C# and Swift.)
- **`&x` takes either view:** its argument carries its narrowed type and, as `stored`, its declared one (`CallArgument.stored`). Matching tries the views in one order (`passedViewsOf`, `resolution/choosing/call-arguments.ts`): a parameter no type parameter decides, the narrowed view first; one a type parameter decides, the declared view first, inferred as before P19 (`swap<T>(a: &T, b: &T)`), then the narrowed one (`add<T>(xs: &Array<T>, …)`). Once the call is chosen, where it stands, `passedViews` (`resolution/applying/argument-fit.ts`) reads which one the solved parameter is (`takesNarrowed`): a whole pass forgets the facts and records the read as reading its declared type, so flow (`narrowedStep`: a read as wide as declared narrows nothing) passes the variable itself and hover shows what is passed; the request and its application both carry the chosen view. Overloads of both views choose the narrowed one. A receiver whose narrowed type names no member its declared type names (`self: &Box?`) is passed whole the same way (`readReceiver`). Receivers decide their view at member lookup, which comes before the call is chosen, and arguments once it is: two deciders by design, each where its question is answered; N2c's paths reuse them rather than adding a third.
- An assignment `y = e` gives `y` the type `e` reads as, met with `y`'s declared type, after it; a value as wide as the place teaches nothing. A pattern's proof of a part meets what was known of it. `drop x` checks the declared type.
- **A declaration teaches as an assignment does** (N4): its one name starts holding its initializer, read from it (`teach`, constructs/statements/assignments.ts, `Narrowing.assigned`). A type written is the upper bound: of a union, the members the initializer's type shares a value with (`membersHolding`, through the algebra's `membersSharing`), so `let x: Int? = 5` reads as an `Int` and `x = none` compiles; any other type stays what it is, since the value was converted into it (`const u: U = fn() -> Int: 1` holds a `U`). The same rule holds for every assignment. A transient never narrows: every call nested in the outermost one shares it, so any call may change it (`isStable`, paths.ts). `drop x` releases the variable whole, as declared (`passWhole`).
- **`let y = x`, un-annotated,** declares `widened(before, 'kept')`, where `before` is the initializer's type before narrowing, so `const c = 1; let y = c; y = 2` still compiles. The initializer is checked as usual (hover shows it narrowed) and fitted to the declared type, so the flow copies through the existing fit (re-wrapping an optional, re-boxing an `any`). `y` starts with the initializer's narrowed type as its fact. `let y = (x)` and `let y = b.v` behave the same: the initializer is checked first, then fitted to the type before narrowing it read (`narrowedFrom`); a destructuring `let` declares each part from the un-narrowed type. No literal exclusion is dropped.

## Reading a narrowed value

The declared type stays available for writes, sendability (judged on declared capture types) and diagnostics. For a successful `x is Int` on `any(Stringable)`, project the boxed value for the integer use. A failed test keeps the box for the residual `any(Stringable) - Int`. At a value read the checker records the semantic source and selected result, and for a proven variant the declaring enum, variant and member. After substitution a flow read can project a present optional, select an arm of a union, downcast a trait object, read a variant payload, or reuse the already-correct representation. Evaluate the receiver once. Preserve ownership, copy and lifetime behavior for direct and captured reads. Every narrowed read (variable, module constant, field, position) projects through the one existing `PartStep` `member` step (`outOfUnion`); a module constant's flow value is built from its declared type, never a narrowed one. `FieldRead` already distinguishes a stored field from a trait requirement, which a getter can satisfy. `PartStep` already supports selecting a variant payload. `x.by` and `r.by` reuse that machinery (N3, under **Variant facts** below). [Field access](../../../src/compiler/checker/surface/checked-field.ts) · [Pattern parts](../../../src/compiler/checker/surface/checked-pattern.ts) · [Flow reads](../../../src/compiler/checker/rules/flow/build/parts.ts)

**Variant facts (N3).** Which variants of an enum a value may hold is known of the enum its type is or holds (`enumOf`, `types/algebra/constructors-of.ts`; `rules/narrowing/variants.ts` is the one home of `Variants`: `meetVariants`, `joinVariants`, `normalizedKnown`): the type itself, or the one enum member of a union, derived from the type wherever asked, so tests on `Decision?` or `Decision | Int` keep them in any order, and narrowing the union to or away from its enum keeps or drops them by the type alone. No variant left means no value of the enum: the type loses the enum, or the route is unreachable where it is the enum (`normalizedKnown`, which `assume` and an `is`'s failing side both go through). A pattern's evidence is read off its exhaustiveness row, so `if` and `match` agree by construction (`constructs/patterns/exhaustiveness/variant-evidence.ts`): where it matches, the variants its row may take on the subject's enum (`variantsMatched`, through the member's constructor on a union, `shapeWithin`); where it fails, and for a later case, the variants a value of which still reaches a probe after it (`variantsLeft`, `remaining.ts`, sharing `isTakenWhole` with `remainingOf`). A case's facts ask for the variants left only where something reads them: a stable subject or a name the pattern binds. A name a pattern binds learns the variants the pattern proves of the part it binds, whatever step reaches it (`case Ok(Rejected(...) as r)`), and, binding the whole subject, those the test proves (`noteBound`, `walk/proofs.ts`; `withEvidence`, `rules/narrowing/evidence.ts`). A read records the variants it may hold (`NarrowedReads.recordVariants`), and what reads it after reads that record (`variantsOf`, on the narrowing and on the checked body), never the facts: a `match` and an `is` pass them to `analyzedCases(…, possible)`, where the variants ruled out cover first as values outside the type do, so a case only they reach is 5422 and none is asked for. A member read on a receiver its tests left some variants looks its name up among the fields they share (`Receiver.variants`, `membersNamed`, `variantFieldOf`), so calls, reads and completion (`accessibleMembersOf`) agree, with a struct's collision rules; the read is a `FieldRead` `variant` arm (the field by its position in its variant, its type derived where flow reads it), lowered as the existing `variantField` step, a stored field for paths (`storedFieldName`). A write or `&` through it is refused (5153: `fieldWriteOf` asks the read). A callee that may change a value's parts (`&` at its narrowed view, an `&self` method) forgets which variant it holds with its parts (`forgettingPath`). What N4 added: a value assigned or initialized carries the variants its read was recorded to hold (a copy) or the one its constructor builds (`builtVariantOf`, variants.ts), through `Narrowing.assigned`'s `AssignedValue.from`; a variant payload step names its field (`PartStep.variantField.name`, the well-known `resultFields`/`stepFields` for `?` and loops), so a payload sub-pattern proves a stable path's variants (`w is Has(Rejected(...))` then `w.d.by`); a receiver its tests left several variants reads a field they all have with one type (`fieldsSharedBy`, named-variants.ts; `FieldRead` `variant` `at` each position), which flow reads by testing the variant held (`readVariantField`, flow/build/member-values.ts); and a pattern's type arguments on a subject narrowed out of its declared union are judged on that union (`CheckedSubject.declared`, `writesAnotherMember` ruling out a member it no longer holds). Not carried: the variants a failed test leaves of a union with two enum members (Q145).

Use 5422 for a pattern impossible given the narrowed subject, 5401 when preceding cases already exhaust it. The surviving variants decide exhaustiveness, 5421 and 5422 as a type would. 5421 stays one diagnostic per test, settled across field-loop passes as today; the `else:` hint is its text, with no code action, for an `is`, `is not`, `==` or `!=` over stable names and literals that binds nothing, standing as the whole condition of the last `elif` of a chain with no `else` (`writesElse`); the message takes one of three wordings (`DecidedWording`). Only a comparison with a value typed `None` narrows, so `elif s == "sent"` after `if s == "draft"` is not decided.

## Optional operators (Rule 4)

5406 becomes the one redundant-optional warning for `??`, `?.`, `x?` and `!`; `!` on a provably present value gives it alone, not 5411. "Provably present" means the type can't hold `none`; an unconstrained `T` may, so `??` on it is accepted silently. A present operand of postfix `?` passes its value through: `PropagationExit` gains a `present` arm, while an unconstrained `T` still records the `none` exit and checks the enclosing return. A redundant `?.` keeps its optional result, as in Kotlin, Swift and TypeScript: `5?.toString()` is a `String?`. Presence is decided beside `unwrapped()`, never by relaxing it: the chain's flattening of `T??` relies on it returning nothing for a non-optional. Lowering decides presence from the concrete type (`holdingOf(..., noneType)`): none possible means the present path directly, so `Int`, `T = Int` and over-budget types need no case of their own. Parametricity treats `present` and `inside` on a generic value as uses of it.

## Invariants this relaxes

Reads narrower than their storage, and optional operators on non-optionals, break assumptions downstream. Each phase that relaxes one audits it:

- `lowering/values/optionals.ts` `optionalType` throws on a non-optional (N1).
- `rules/parametricity/flow-uses.ts` treats `present`/`inside` as opaque (N1).
- `rules/flow/build/flow-builder.ts` caches a global's flow value with its first read's type; `FlowChecker` needs the constant's declared type (`constantNamed`) to build it (N2a).
- `lowering/flow/parts.ts`: a `member` step lacks the `Never` guard the source has, for a member made `Never` by substitution (N2a). A narrowed field or position reads its un-narrowed part, then the `member` step, since `stepRead`'s fit only widens (N2c, `narrowedRead`; `valueAt` types a place's levels as stored, each member step its own).
- `rules/flow/build/control.ts` `ifFlow` writes `Unit` into the result after a test decided true (N2a).
- `checkChangedPlace` and `readReceiver` read a place's narrowed view; flow roots the place at the variable's storage and steps into its member, a whole assignment writing the variable itself (N2b, `rules/flow/build/places.ts`).

## Settled questions

The answers are in [decisions.md](decisions.md); the proposal is the contract.
