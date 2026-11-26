---
description: language and checker design for P19 narrowing — fact contract, evidence, regions and narrowed reads; read before implementing any P19 phase
owner: compiler
status: active
applies_to: istalang
last_verified: 2026-11-26
last_updated: 2026-11-26
tags: [proposal-19, narrowing, planning]
---

# Narrowing design

[Proposal 19](../../proposals/19-narrowing.md) is the contract; [decisions.md](decisions.md) keeps why. Code references are to `main` at `fca298f0c` (after P6, P20 and P21). P6 Rule 11 (optional `?` propagation) shipped at `69bea17fb`.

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
interface Facts { reachable: boolean; known: ReadonlyMap<VariableEntity, ReadonlyMap<string, Type>> }
interface Outcomes { whenTrue: Facts; whenFalse: Facts }   // a condition's result
interface Proof { whenTrue: Type; whenFalse: Type }        // what one test proves of its subject

interface Narrowing {
  current: Facts;
  within(facts, work)                  // run `work` where `facts` hold
  readAs(read, variable, declared)     // a name's type here; records the read when narrowed
  recordTest(test, subject, proof)     // a test notes what it proves of its subject's path
  outcomes(condition, check)           // check a condition, take the outcomes it noted
  recordOutcomes(condition, outcomes)  // `not`, `and`, `or` note their composition
  join(routes): Facts                  // reachable routes only; a path missing on one is dropped
}
```

- `known` is keyed by root, then by the steps spelled apart (`.name`, `#n`), so a field `"0"` and position `0` never meet. N3 adds variant evidence to the inner map's value.
- `assume` **replaces** a path's type: sound because every proof is computed from the subject as read where it is tested, which is already narrowed. N2b (`y = e`, met with the declared type) and N2c (sub-pattern evidence) must keep that invariant or meet explicitly. A `Never` type makes the route unreachable; it keeps its incoming facts for code still checked there.
- `forget` is N2b's to add, with assignments.
- Outcomes pass from the node noting them to the construct that checked it through one slot, forgotten before each check: a condition that notes nothing gives the current facts both ways (no narrowing, never a wrong one).
- A narrowed read is recorded per pass (`NarrowedReads`) and read by flow as `CheckedBody.narrowedFrom(name)`: the declared type, from which flow reads the value and projects it with the `member` step. A global's flow value is built at that declared type.

A field step carries the field's name, never its offset: instantiation may lay the struct out differently. Paths are built through the checked access, so only stored fields and tuple positions qualify; a getter, a keyed member, an index, a handle read and a call end the path. N2a builds paths of length zero; N2c lengthens them without changing the shapes.

## Evidence

- **Positive:** the walked pattern's matched type, what `case P as x` binds (`constructs/patterns/walk/`). **Negative:** `remainingOf` (`patterns/exhaustiveness/remaining.ts`). `if` and `match` agree by construction; no second rule says what a pattern selects.
- `==`/`!=` with an operand typed `None` gives `is None`/`is not None`'s outcomes, operands in either order.
- A sub-pattern on a stable root's stored field or position gives that path its own evidence (`b is Box{v: Int}` narrows `b.v`).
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

- **What changes a `let`:** an assignment (`=`, compound, a destructuring target) to it or a path below it, and passing it or a path below it as `&` where the declared type is expected. All are visible in the source, so one pre-scan per body finds them: which `let`s a lambda or local `fn` changes (those never narrow), and where each change stands, for the loop and lambda rules above.
- **Writing through a narrowed `let`** acts on the narrowed value and keeps what is known: `b.v = 2`, an `&self` method (resolved on the narrowed type, so it can only write a value of it), `x += 1`, and `&x` where the narrowed type is expected. Lowering needs a place step into a union's member (Definition has `tuple`, `field` and `variant` only). (The human's decision, 2026-11-26, as Kotlin, C# and Swift.)
- An assignment `y = e` gives `y` the type `e` reads as (met with `y`'s declared type) after it, and forgets `y`'s paths. Passing it as `&` at its declared type forgets it. `drop x` checks the declared type.
- **`let y = x`, un-annotated,** declares `widened(before, 'kept')`, where `before` is the initializer's type before narrowing, so `const c = 1; let y = c; y = 2` still compiles. The initializer is checked as usual (hover shows it narrowed) and fitted to the declared type, so the flow copies through the existing fit (re-wrapping an optional, re-boxing an `any`). `y` starts with the initializer's narrowed type as its fact. `let y = (x)` and `let y = b.v` behave the same; a destructuring `let` declares each part from the un-narrowed type. No literal exclusion is dropped.

## Reading a narrowed value

The declared type stays available for writes, sendability (judged on declared capture types) and diagnostics. For a successful `x is Int` on `any(Stringable)`, project the boxed value for the integer use. A failed test keeps the box for the residual `any(Stringable) - Int`. At a value read the checker records the semantic source and selected result, and for a proven variant the declaring enum, variant and member. After substitution a flow read can project a present optional, select an arm of a union, downcast a trait object, read a variant payload, or reuse the already-correct representation. Evaluate the receiver once. Preserve ownership, copy and lifetime behavior for direct and captured reads. Every narrowed read (variable, module constant, field, position) projects through the one existing `PartStep` `member` step (`outOfUnion`); a module constant's flow value is built from its declared type, never a narrowed one. `FieldRead` already distinguishes a stored field from a trait requirement, which a getter can satisfy. `PartStep` already supports selecting a variant payload. Reuse that machinery for `x.by` and `r.by`, with a `provenVariantOf(expression)` entry on the body facts (joined and instantiated as the others) for completion and hover after the check: a `variant` arm of `FieldRead` by field name; the proven variant passed to member lookup (`membersNamed`, `accessibleMembersOf`), so calls and completion see it; an `as` binding carrying the variant every alternative proves; field/method/getter collisions as on structs. [Field access](../../../src/compiler/checker/surface/checked-field.ts) · [Pattern parts](../../../src/compiler/checker/surface/checked-pattern.ts) · [Flow reads](../../../src/compiler/checker/rules/flow/build/parts.ts)

Use 5422 for a pattern impossible given the narrowed subject, 5401 when preceding cases already exhaust it. The surviving variants decide exhaustiveness, 5421 and 5422 as a type would. 5421 stays one diagnostic per test, settled across field-loop passes as today; the `else:` hint is its text, with no code action, for an `is`, `is not`, `==` or `!=` over stable names and literals that binds nothing.

## Optional operators (Rule 4)

5406 becomes the one redundant-optional warning for `??`, `?.`, `x?` and `!`; `!` on a provably present value gives it alone, not 5411. "Provably present" means the type can't hold `none`; an unconstrained `T` may, so `??` on it is accepted silently. A present operand of postfix `?` passes its value through: `PropagationExit` gains a `present` arm, while an unconstrained `T` still records the `none` exit and checks the enclosing return. A redundant `?.` keeps its optional result, as in Kotlin, Swift and TypeScript: `5?.toString()` is a `String?`. Presence is decided beside `unwrapped()`, never by relaxing it: the chain's flattening of `T??` relies on it returning nothing for a non-optional. Lowering decides presence from the concrete type (`holdingOf(..., noneType)`): none possible means the present path directly, so `Int`, `T = Int` and over-budget types need no case of their own. Parametricity treats `present` and `inside` on a generic value as uses of it.

## Invariants this relaxes

Reads narrower than their storage, and optional operators on non-optionals, break assumptions downstream. Each phase that relaxes one audits it:

- `lowering/values/optionals.ts` `optionalType` throws on a non-optional (N1).
- `rules/parametricity/flow-uses.ts` treats `present`/`inside` as opaque (N1).
- `rules/flow/build/flow-builder.ts` caches a global's flow value with its first read's type; `FlowChecker` needs the constant's declared type (`constantNamed`) to build it (N2a).
- `lowering/flow/parts.ts`: a `member` step lacks the `Never` guard the source has, for a member made `Never` by substitution (N2a). A narrowed field or position reads its un-narrowed part, then the `member` step, since `stepRead`'s fit only widens (N2c).
- `rules/flow/build/control.ts` `ifFlow` writes `Unit` into the result after a test decided true (N2a).
- `checkChangedPlace` and `readReceiver` read a place's type; under narrowing they need the place's narrowed view and its storage (N2b).

## Settled questions

The answers are in [decisions.md](decisions.md); the proposal is the contract.
