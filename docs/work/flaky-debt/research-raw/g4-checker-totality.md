---
description: G4 research — why the checker throws, overflows or hangs on self-referential or broken programs (B35, B48, B50, B188, B193, B194, B197, B198, B199, B204), the mechanism behind each, and the fix plan with partition, sizes, red tests and spec decisions; read before fixing any of these items or adding a cycle stand-in to an entry table
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, checker, totality, entries, cycles, lifetimes, research]
---

# G4: checker totality

Every reproducer below was checked on main `e9f9bb8c7` through `check.test-kit.ts` `reported`. The harness was a scratch vitest config outside the repo, with `istaTextPlugin` and `include` pointing at a scratch test. Fix experiments ran on a scratch copy of the tree, never on the repo.

## 1. Status of each item on main

| Item | Reproducer (shrunk) | On main | Mechanism (§2) |
|---|---|---|---|
| B50 a | `type List< = { head: Int, tail: List? }` | throws, table `resolved types` | M1, default |
| B50 b | `struct Tag<T = Tag` | throws, `resolved types` | M1, default |
| B50 c | `recursive-match.ista` with `case Box<infer T>: T` → `case Box<infer T[: T` | throws, table `type matches` | M2 |
| B188 | the `Element<D>` / `any(Source<infer T> & Flag)` program (type-algebra-shrink/verification.md) | throws, `type matches` | M2 |
| B198 | `fn reversed<K in K \| "b">(k: K) -> Bool: "b" == k` | throws, `resolved types` | M1, member union |
| B48 | `fn both<K in "a" \| K>(k: K) -> String:` + `match k` | **regressed**: it was 5135 on 11c7e1d0, and now throws the B198 error. The union normalization by inclusion (type-algebra) now asks `memberUnionOf` while the bound resolves. It is a duplicate of B198. | M1 |
| B199 | `trait Link { type Child is Link & struct { next: Self.Child.Child } }` | throws, `associated type bounds` | M1, associated bound |
| B194 | `loops-comprehensions-rest.ista` with `# c` after `fn collect<S is struct {` | throws, `struct constraints`. The comment eats the line, so `data: { [F in keyof(S)]: S[F] }` joins `S`'s own bound. | M1, struct bound |
| B193 | `struct Box<T { value: T }` + `x == Box{value: "s"}` | **passes** (2002, 2001, 5206) | none; add a regression example and close |
| B204 | dispatch.ista edit; shrunk: `trait Named {…}` + `fn f(e: any(Named)) -> any(Named): (1, e)` | stack overflow, also on this **valid** two-line program | M3 |
| B197 | the fanout replay (below) | hangs forever | M4 |
| B35 | `const one: (Int,) =` + `const back: Int = one` | throws `Only a one-element tuple is untupled` | M5 |

The B197 input, following the tracker's recipe:

```ista
import * as futures from '/std/futures'

ista async fn later(slot: Slot<Int>, value: Int):
  const first = await firstOfTwo()
  const (a, b) = (Slot.create<Int>(), Slot.create<Int>())
  const raced = futures.first([a.read(), b.read()])
  await later(b, 2)
  const (_, value) = await raced

ista async fn firstOfTwo() -> Int:
```

The stored seeds no longer replay. B50 c's `55801352/272:…` and B204's `-733305500/272` pass, and so does B48's `744611511`, because the corpus has moved since they were recorded. Only the shrunk texts above are durable.

More crashes of the same families turned up while probing. Several are **valid-looking programs**, not broken ones:

| Probe | Result |
|---|---|
| `struct Tag<T = Array<Tag>> { t: T }`, `type S1<T = S1> = T` | throws, `resolved types` (M1, default) |
| `fn r<K in "a" \| K>(k: K) -> Bool: true` | throws (M1) |
| `fn r<K in Array<K> \| "b">(k: K) -> Bool: true` | **accepted silently**. The spec (§8.1) allows `U` to mention only earlier parameters. |
| `fn g<S is struct { a: Int, b: S["a"] }>(s: S)`, `fn g<T is struct { a: keyof(T) }>(t: T)` | throws, `struct constraints` |
| `trait Into<X> {…}` + `fn g<T is Into<any(Into<T>) \| T>>(t: T)` | throws, `constraints` |
| `trait Link { type Child is Link & struct { next: Self.Child } }` | throws, `associated type bounds`, through the kind bound (`withKindBound` → `boundKindsOf(Self.Child)` → `memberUnionOf` → bounds) |
| `const (a, b): ((Int,), Int) = ("s", 1)` + `const c: Int = a` | throws (M5) |
| `struct P { x: Int }` + `const p: P = 5` + `const q: { x: Int } = p` | throws `Only a struct's value converts into its shape` (M5) |

## 2. Mechanisms

### How cycles work today (`foundation/structures/memo/entries/`)

- Each table may declare `cyclic: { standIn, reportMember? }`. Reaching a running entry answers its table's stand-in.
- Tarjan's algorithm runs as entries compute. Every member of a strongly connected component whose table has a stand-in answers that stand-in for good, and `reportMember` fires once per member. This is what makes answers independent of which entry was asked first.
- A member of a table with no stand-in answers its computed value. Reaching a running entry of such a table is `unreachable('… in a table with no stand-in.')` (`entry.ts` `answerOf`).
- Constants, aliases, function results, parameter defaults and function-alias targets already use stand-in plus `reportMember` with a cycle diagnostic (5xxx `constantCycle`, `aliasCycle`, `defaultCycle`). That pattern is the model to extend.
- **Order rule:** the re-entered entry is whichever cycle member was entered first. A cycle is total for every order of asking only if each entry it can be entered at has a stand-in. Otherwise the cycle must only be reachable through its stand-in entry.

### M1: a declaration fact whose own written types ask for it

A type parameter's default, member union, trait constraints or struct constraints, or an associated type's bounds, is computed by resolving written type nodes. Resolution and normalization then ask the same fact back:

- **Default**, re-entering `resolved types` at the default node: `resolveType(default)` → bare `Tag`/`List` → `typeArgumentsFor` → `defaultArgument` → `resolveType(default)`.
- **Member union**, re-entering `resolved types` at the bound: `memberUnionOf(K)` → `declaredMemberUnionOf` → `resolveType(K | "b")` → `unionOf` → `mergedByInclusion` → `isBelow` → emptiness → `memberUnionOf(K)`. The `namesOneType` guard in `struct-keys.ts` catches only a bare `<S in S>`.
- **Associated bound** (B199), re-entering `associated type bounds` at Child: `associatedBoundsOf(Child)` → `resolveStructConstraint` → `resolveType(Self.Child.Child)` → `associatedType` → `associatedDeclarationOf` → `knownConstraints(Self.Child)` → `boundsOf(Child)`.
- **Struct bound** (B194), re-entering `struct constraints` at S: `structConstraintsOf(S)` → `resolveType(bound)` → mapped keys / `keyof(S)` / `S[F]` → `keysOf(S)` → `fieldBoundsOf` → `structConstraintsOf(S)`.
- **Trait bound**, re-entering `constraints` at T: resolve the bound union → inclusion → trait implication → witness search → `requirementsOn(T)` → `constraintsOf(T)`.

None of these tables has a stand-in. Two tables involved, `memberUnionOf` and the defaults, are not tables at all: they are plain calls into `resolved types`.

### M2: an `infer` variable's implied constraints read its own alias's whole type match

The re-entered table is `type matches`, at the alias:

- B188: `typeMatchOf(alias)` → resolve the case pattern `any(Source<T> & Flag)` → `anyOf` → `traitImplies` → `metInstantiation` → root goal witness search → `requirementsOn(T)` → `constraintsOf(T)` → `impliedConstraints` → `casePatternOf` → `typeMatchOf(alias)`.
- B50 c follows the same path, except that the pattern `Box<infer T[…]>` reads `keysOf(T)` and goes through `structConstraintsOf(T)`.

`implied-constraints.ts` derives the constraints "from the pattern as resolved". The spec (§4.6 Cases) says something narrower: "a variable standing at a constrained parameter meets that parameter's constraints **in the case's type**". The constraints are a matter of the written position, and they hold only in the result. The pattern's resolution never needs them, so the cycle is an artefact of the implementation. A stand-in cannot fix it: `type matches` would answer its stand-in for good and break a valid program.

### M3: proposals for one (type, trait) recursing with no table

`proposedInstantiations` (`met-instantiations/index.ts`) sends a non-nominal type holding inference variables straight to `instantiationsOf`, uncached. For a closed type, `program-type-rules.ts` checks `proposed.running(key)` and searches afresh. In both cases the same question re-enters itself without bound:

proposals for `('v, any{Named})` → witness candidates for `name`, the trait's own requirement on `any(Named)` among them → `bindingAs` → `matchReceiver` → relate into `any(Named)` → `relatedThroughProposed` → proposals for the same type.

This is a per-site guard that turns re-entrancy into unbounded recursion. There are also two paths for one question.

### M4: lifetime summaries with no canonical order

`#analyzeGroup` (`rules/lifetimes/lifetimes.ts`) iterates `for (;;)` until `sameGroupAnalyses` holds. `summaryOf` (`summaries/summary.ts`) removes repeats but keeps the input order, and `sameSummary` compares lists by position. In the B197 group (`later`, recursive), the `leaks` list alternates between `[global…, parameter 0]` and `[parameter 0, global…]` on alternate rounds, a period-2 oscillation of order only. The lattice is finite, but its representation is not canonical, so the loop never ends.

### M5: a misfit recorded as an exact fit

`reportedFit` (`wiring/body/reported-fits.ts`) reports a misfit, then returns `{ fit: exactFit }`. The body checker records nothing for an exact fit. So `fitsAt` gives `[]` both for "keeps its layout" and for "did not fit": one representation for two meanings.

Constant computation (`rules/computation/forms.ts`) then keeps the initializer's form, for example the `"s"` of `const one: (Int,) = "s"`, under the declared type. A later fit that is legal for the declared type (`untupled`, `shape`) meets a form of the wrong shape and fails `unreachable`. This mechanism is independent of the cycle family.

## 3. Fix design

### WS1: declaration facts own their cycles (M1)

This covers B50 a/b, B198, B48, B199 and B194, plus the probes found here.

1. Each fact that its own written types can reach is answered by one entry table, with `cyclic: { standIn, reportMember }`. The facts are a parameter's default (a **new** table, keyed by `TypeParameter`), member union (**new** table), trait constraints, struct constraints and associated bounds.
   - The stand-ins are `errorType` for a default or member union, `[]` for constraints, and `unbounded` for bounds.
   - `reportMember` reports at the fact's written node. This is the same pattern as `constantCycle` and `aliasCycle`.
2. **Single entry point.** A fact's written nodes are resolved only by its table, so any path into the cycle crosses the stand-in entry first and the order rule holds. Two sites break this today:
   - `checkTypeParameters` (`declarations.ts`) resolves `parameter.defaultType` directly.
   - An associated type's `memberOf` is resolved in two places: `declarations.ts` `checkAssociatedBounds` and `type-parameters/index.ts` `resolveAssociatedBounds`.
3. The `namesOneType` special case in `declaredMemberUnionOf` becomes the member-union cycle's report. A self-reference anywhere in `U`, including `Array<K>`, is then one rule, as §8.1 says ("`U` may mention earlier parameters").
4. Improve `answerOf`'s message to name the table and key, so the next such report needs no instrumentation.

**Alternative considered and set aside:** cycle recovery inside the framework. On reaching a running entry with no stand-in, the framework would abort and answer the stand-in of the innermost running participant above it. This makes the order rule automatic, but:

- An aborted member's notes differ by the order of asking, which risks `order.sweep`.
- It needs `RevisionMemo` to become exception-safe; it has no `finally`.
- It changes a widely imported foundation unit.

Keep it in reserve. Pursue it only if the systematic generator (below) finds cycles entered at a table that has no stand-in by design (`type matches`, `composed kinds`, `root trait goals`).

**Size:** medium-large. Roughly 5 tables touched, 2 new; 1 shared or 4 specific catalog entries; spec text; about 250–350 lines with tests. All of it follows one pattern, so it lands together, one commit per fact after a shared structural commit.

### WS2: implied constraints from written positions (M2: B188, B50 c)

Rewrite `impliedConstraints` to walk the **written** pattern:

- Each written application, whether a nominal type, an alias, or a trait inside `any(…)`, whose argument node is the variable gives that declaration's parameter constraints.
- Struct-case entries are walked alike.
- Sibling arguments are resolved only when a constraint needs substituting.
- It never reads `typeMatchOf` and never resolves the pattern node. That removes the cycle and matches §4.6's wording.

Behaviour change: an alias application `W<infer T>` no longer contributes the constraints of the declarations inside `W`'s body (today `usesIn` walks the resolved body). See spec decision 6.

**Size:** medium, about 100 lines plus tests. It is independent of WS1, but must land before WS1's generator, which would otherwise flag M2.

### WS3: one table for proposals, with a stand-in (M3: B204)

- Route open types through the same `proposed instantiations` table. The key already spells inference variables uniquely, and the answer depends only on the type and the trait.
- Give the table `cyclic: { standIn: () => [] }`: a proposal reached again while it is made proposes nothing, as `met instantiations` meets nothing.
- Delete the `running → afresh` branch.

**Experiment** on a scratch copy: every B204 probe reports 5101 instead of overflowing. All 183 checker test files, lowering, `test/**` (the corpus) and the runtime and stdlib tests stay green. Two `test/` files fail only because the scratch copy had no `dist`.

**Risks:** more entries, one per open type asked, which needs measuring with `npm run bench`. A valid program where the afresh recursion ended with a non-empty answer would now get `[]`; none exists in the suites. If entry growth hurts, key open types with variables renamed to canonical positions, then substitute back, as the nominal path already does.

**Size:** small, about 15 lines plus tests.

### WS4: a misfit is its own step (M5: B35)

`reportedFit` returns no step for a misfit, and the body records a misfit at the site as its own variant (for example `{ kind: 'misfit' }` beside `FitStep` in the `fits` record). Its consumers dispatch on it:

- computation answers `unknown`;
- the flow builder treats the value as opaque;
- lowering and `selections.ts` take it as `unreachable`, since accepted programs never hold one.

**Size:** medium, about 80 lines across about 6 files. Independent.

### WS5: canonical summaries (M4: B197)

`summaryOf` sorts each list by a full key, as well as removing repeats. The existing buckets, `cycle.kind` and `to.kind`, are too coarse to sort by, so effects, relations, requirements, cycles, conversions and every input list each need a total key. `sameSummary` can then stay positional.

**Experiment:** sorting the input lists alone makes the B197 program finish with 5007, 2010 and 5001, and the same suites as WS3 stay green.

**Size:** small, about 30 lines plus tests. Independent.

### B193

It no longer reproduces. Add its two-line program to the example table and close it.

## 4. Red-first tests

Deterministic examples go in `check.test.ts` › "checking is total", as one `it.each` of the shrunk texts above. Each asserts that checking does not throw, and asserts the diagnostic once the spec decision is made.

| Workstream | Test cases | Expected |
|---|---|---|
| WS1 | B50 a/b, B198, B48, B199, B194 and every M1 probe | the cycle diagnostic |
| WS2 | B188 | checks clean, like the closed two-trait pattern |
| WS2 | B50 c | no throw |
| WS3 | `(1, e)`, `([], e)`, `[({number: "1"}, e)]`, the dispatch edit | 5101 |
| WS4 | the four M5 programs | 5001 only |
| WS5 | the B197 program (B197) | finishes; give it a time limit |

The B197 group is driven by order, so also add a `summary.test.ts` property: permuting each list of a summary gives a summary `sameSummary` to it.

**Systematic generator, after WS1 and WS2.** Generate a program for each fact position against each written form, and assert that checking never throws.

- Fact positions: default, member union, `is` bound, struct bound, associated bound, case pattern.
- Written forms: the parameter itself, `keyof(P)`, `P["a"]`, `P \| X`, `any(Tr<P>) \| P`, `Self.A.A`.

The random property draws these about once in 15k runs, which is why the family keeps resurfacing as "flaky".

## 5. Partition

- **WS1** must land together: one design, a shared diagnostic shape and a shared generator. Its five facts can still be separate commits.
- **WS2** is independent. It should land before WS1's generator runs.
- **WS3, WS4 and WS5** are independent of everything else and of each other. They are small, with their fixes already validated, and can go first.
- **B193** needs a test-only commit.

## 6. Spec decisions needed (§8.1, §4.6, §5.2)

1. **A default naming its own declaration bare** (`struct Tag<T = Array<Tag>>`, `type S<T = S>`): an error, with which wording or code? `Tag<Int>` with explicit arguments stays legal.
2. **A member union mentioning its own parameter anywhere** (`K in "a" \| K`, `K in Array<K> \| "b"`): proposed as the 5135 rule generalised. The spec already lists `<S in S>` and `<A in B, B in A>`.
3. **A struct bound reading its own parameter's keys or fields** (`S is struct { b: S["a"] }`, `T is struct { a: keyof(T) }`): reject, the conservative choice?
4. **A trait bound whose normalization depends on the parameter's own bound** (`T is Into<any(Into<T>) \| T>`): reject, or define it? Rejecting is the conservative option and needs no new machinery.
5. **An associated type bound naming the associated type through `Self`**:
   - `type Child is Link & struct { next: Self.Child }` looks valid. Accepting it needs the kind derivation to read only the member-union part of the bound, splitting the bounds fact.
   - `Self.Child.Child` (B199) genuinely needs Child's bound to resolve Child's bound, so it is an error.
6. **§4.6 implied constraints:** confirm "standing at a constrained parameter" means the written position. Then `W<infer T>` implies only `W`'s parameter constraints, not those of the declarations in `W`'s body.

## 7. Quality issues found while tracing

- **`entry.ts` `answerOf`:** the unreachable message names neither the table nor the key. Every report in this family needed instrumentation to find the table.
- **`reported-fits.ts`:** a misfit is returned as `exactFit`, punning "fits exactly" with "did not fit" (M5). This is a direct breach of AGENTS' "one representation per meaning".
- **`program-type-rules.ts`, `met-instantiations/index.ts`:** "searching afresh when running" sits beside an uncached path for open types. These are two ways to answer one question, and a per-site re-entrancy guard (M3).
- **`summaries/summary.ts`:** the normalizing constructor removes repeats but leaves order unnormalized. Its dedupe keys `cycle.kind` and `conversion.to.kind` are only buckets. "Normalize at construction" is half applied.
- **`lifetimes.ts` `#analyzeGroup`:** termination rests entirely on summaries being canonical, and nothing states or checks that.
- **`struct-keys.ts` `declaredMemberUnionOf`:** self-reference is caught only in the bare form `S in S`, an ad hoc shape check. `K in Array<K> \| "b"` is accepted against §8.1.
- **Associated `memberOf`** is resolved in two homes (`declarations.ts` `checkAssociatedBounds` and `type-parameters/index.ts` `resolveAssociatedBounds`). The default type is resolved both by `defaultArgument` and directly in `checkTypeParameters`.
- **`implied-constraints.ts`** reads the resolved whole type match, contrary to §4.6's wording, and so creates M2.
- **`RevisionMemo`** is not exception-safe: an exception leaves `#open`, `#placeOf` and `#reached` stale. That is harmless while every exception is fatal, but it matters for any unwinding design.
- **Tracker hygiene:**
  - B50 merges two mechanisms (`resolved types` through defaults, and `type matches` through implied constraints).
  - B48's "possibly fixed" is a regression into B198.
  - Rows recorded with seeds alone go stale as the corpus changes; rows should keep the shrunk text.
