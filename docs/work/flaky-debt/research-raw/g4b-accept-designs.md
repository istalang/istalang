---
description: G4b addendum to g4. Designs for decisions 1, 5 and 6 (P5b), which the human turned from "reject" into "accept". Covers a default naming its own declaration, an associated bound naming itself through Self, and implied constraints keeping alias-body reach. Also covers the shared groundwork, how they fit the rest of WS1, ordering against P2 and P5a, spec text, sizes and red-first tests. Read before planning or implementing P5b.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, checker, totality, cycles, defaults, associated-types, implied-constraints, research]
---

# G4b: designs for the accepted self-references

> Superseded in part by [decisions.md](../decisions.md): decision 6 keeps no alias-body reading, so §4's literal body walk (and the one in the prototype diff) is not implemented.

This addendum answers finding 1 of [plan-review-flaky-huze.md](../plan-review-flaky-huze.md). It
reads alongside [g4-checker-totality.md](g4-checker-totality.md) (M1, M2, WS1, WS2) and
[decisions.md](../decisions.md).

Every claim below was checked on `3be0e8344`. I used scratch copies of the tree (`/tmp/g4b/wt`,
`/tmp/g4b/wt2`) and a probe harness (`/tmp/g4b/t`, inputs in `/tmp/g4b/p`). The repo itself was not
touched. The prototype diffs are listed under Artifacts.

## Verdict

| Decision | Mechanism | New Type kind? | Touches `algebra/recursion`? | Prototype |
|---|---|---|---|---|
| 1, a default names its own declaration | A default is an **alias body**. The alias recursion graph gains default owners, and closing reuses `recursiveOf` unchanged. | no | uses it, changes nothing | all 242 checker, computed and unions files green; every probe behaves as below |
| 2, a member union naming itself (reject) | **Binder scoping**: a parameter's union and its default see only the parameters before it. No table and no stand-in. | no | no | B198, B48, `K in Array<K> \| "b"` report |
| 5, an associated bound names itself through `Self` once | Take the **derived kind bound** out of the written-bounds fact into a table of its own, with stand-in `DataKind<"simple">`. Cycle detection on the written fact then gives exactly the one-level rule. | no | no | e01 checks, B199 reports, all 183 checker files green |
| 6, implied constraints keep alias reach | Derive them from the **written pattern**, never from `typeMatchOf`. Each written application gives its declaration's parameter constraints. | no | no | B188 checks clean, B50 c reports, 242 files green |

Two pieces of groundwork serve all of these (§1). With decision 5, decision 6 and G2 applied
together, the whole quick project (`src/compiler` and `test/`) is green, apart from one CLI
package-manager test, a filesystem and timing failure under load.

## 1. Shared groundwork

### G1. A union or default names only the parameters before it (binder)

`defineTypeParameters` (`binder/constructs/declarations.ts`) declares every parameter, then walks
each parameter's union and default in that full scope. So all of these bind today:

- `struct X<T = T>`, accepted silently; the default leaks the open `T`
- `struct P<A = B, B = Int>`, accepted silently
- `K in "a" | K` (B198, B48)
- `K in Array<K> | "b"`, accepted silently against §8.1

The fix is to walk each parameter's union and default before the parameter itself, and the later
ones, are in scope. Constraints keep the full scope, as `T is Into<T>` needs.

What this buys:

- **Decision 2 needs nothing else.** A union that cannot name its own parameter cannot re-enter its
  member union. g4's planned member-union table and its stand-in are dropped. On the prototype,
  B198, B48, `K in Array<K> | "b"` and `<A in B, B in Status>` all report.
- **Decision 1's placeholder is unambiguous.** `parameterType(P)` can stand for "P's default" while
  its group closes (§2), because nothing written in a default can name `P`.
- The spec already says this: "`U` may mention earlier parameters", and a default "may name the
  parameters before it" (type-arguments.ts banner).

On the prototype, the plain scope reports 4000 ("'K' is not declared"). The corpus file
`unions/invalid-member-parameters.ista` then expects 5135 at `<S in S>` and `<A in B, B in A>`, and
gets 4000. So:

- Give the binder **one targeted diagnostic**. A name in a union or default that names this
  parameter or a later one in the same list gets "'K' is declared at or after this parameter: a
  union or a default names only the parameters before it (§8.1)". It must bind nothing; it must not
  fall through to an outer `K`.
- Update the corpus expectations to the new code.
- `namesOneType` keeps its job (a union naming an earlier member parameter, or an associated type:
  5135). Its "`S in S`" mention in docs goes.

**Size:** about 20 lines in the binder and diagnostics, plus the corpus update.

### G2. `resolved types` gets a stand-in (`errorType`)

g4's order rule says a cycle is total in every order only if each entry it can be entered at has a
stand-in. `resolved types` has none, and every fact resolves its written nodes through it. So any
cycle can be entered at a node's entry first, and then crashes. This happens with an editor hover,
or with any check resolving a sub-node before the fact.

It already crashes on main with no change: resolving the body node of `type A = B` before `A`, on
`type A = B / type B = A`, throws (`/tmp/g4b/t/order.test.ts`). With
`cyclic: { standIn: () => errorType }` on the table, the same order reports `[5106, 5106]`, as the
normal order does.

- The stand-in carries no report. The fact table in the same SCC reports.
- A cycle made of node entries alone would give a silent error type. WS1's generator should assert
  "an error type is always explained" to catch that.
- This makes g4's WS1.2 (single entry point) a cleanup, no longer a correctness condition. Keep it
  anyway (DRY): the default is resolved in one place, and associated `memberOf` in one place.

**Size:** 2 lines, plus an order test.

## 2. Decision 1: a default is an alias body

### Reading

The codebase already supports recursive aliases. They have:

- a syntactic reference graph with guards (`alias-recursion.ts`);
- regularity (5128);
- closing with placeholders (`recursive-bodies.ts`, which calls `resolveClosing` and then
  `recursiveOf`);
- the 5106 cycle report;
- finiteness (`checkFiniteAlias`, 5211).

A default fits this exactly. **The default of `P` is a body written over the parameters before
`P`, and a use that leaves `P` out refers to it**, standing where its declaration puts `P`:

- guarded for a nominal type's or trait's argument;
- `parameterStandings` for an alias.

So `struct Tag<T = Array<Tag>>` is the regular recursive body `D = Array<Tag<D>>`, and `Tag` means
`Tag<D>`, which prints `Tag<Array<Tag<…>>>`. No laziness is needed, and no new Type kind.

### Mechanism (prototyped)

**`alias-recursion.ts`.**

- Its key becomes `BodyOwner = TypeAliasDeclaration | TypeParameter`.
- One `#ownersNamed(module, node)` gives each owner a named type refers to: the alias it names, and
  each defaulted parameter it leaves out, with that parameter's standing.
- Both `#referencesOf` and `writesReference` read it. This is DRY: today they test "names a group
  alias" separately.
- `ownParametersOf(owner)` gives an alias's own parameters, or a default's earlier ones.
- `bodyNodeOf(owner)` gives an alias's type, or a parameter's `defaultType`.
- Regularity checks a reference against `ownParametersOf`, and the target's arity too.

**`recursive-bodies.ts`.**

- It is keyed by owner.
- The placeholder is `parameterType(owner)`: the alias declaration, as today, or the
  `TypeParameter`, unambiguous after G1.
- A default node gets no label (closing allows `undefined`), so it prints by structure.
- One `reportCycle(owner)` picks 5106 or 5112. It replaces three copies of the `aliasCycle` report.

**`resolve-type.ts`.**

- `ClosingGroup.aliases` holds owners.
- In closing, `argumentsOf` passes `placeholderOf(parameter)` into the argument list, and
  `typeArgumentsFor` fills a group default with it.

**`Aliases` gets the defaults table.**

- A new table `type parameter defaults`, keyed by `TypeParameter`: `cyclic: { standIn: errorType,
  reportMember: reportCycle }`.
- Its compute mirrors `#aliasedType`: recursive gives `closed`, irregular gives the error type, and
  anything else resolves the node.
- `checker.defaultTypeOf(parameter)` reads it. `defaultArgument` becomes
  `substitute(checker.defaultTypeOf(p), earlier)`.
- `checkTypeParameters` asks the table before it resolves the node as written.
- This is the "new defaults table" of g4 WS1, keeping g4's stand-in and report, now with a
  recursion verdict.

**Finiteness.** `checkFiniteAlias` generalizes to an owner: it reads `defaultTypeOf` for a default.
This is needed for `struct Tag<T = Tag> { t: T }`; see the table below.

### What each form gives (prototype unless noted)

| Program | Result | Today |
|---|---|---|
| `struct Tag<T = Array<Tag>> { t: T }` plus `x.t.length()` and literals | checks | throws |
| `struct Tag<T = Tag> { t: T }` with a use | should be **5211** ("make it optional or put it in a collection"), as `type L = Box<L>` is. The prototype gives `[]` until `checkFiniteAlias` takes owners. With `t: T?` it checks. | throws |
| `type S<T = S> = T` | **5112** at `T` (unguarded: `S` puts `T` bare) | throws |
| `type S<T = S> = Array<T>` | checks | throws |
| `struct A<T = B>` with `struct B<U = A>` | checks | throws |
| `type L = Array<Tag>` with `struct Tag<T = L>` | checks | 5106 at `L` |
| `struct P<A, B = Array<P<A>>>` | checks | throws |
| `struct Node<V = Int, C = Array<Node>>` | **5128** (the inner `Node` passes `D_V`, not `V`). This is the alias rule, `type L<A> = Array<L<Int>>`. Workaround: `C = Array<Node<V>>`, which checks. | throws |
| `trait Tr<X = any(Tr)>` | 5112 | n/a |
| `struct X<T = T>`, `struct P<A = B, B = Int>` | G1's diagnostic | silent |

### Questions the task asked

- **`type S<T = S>` with no structure** is decided by where `S`'s body puts `T`, exactly as for
  `Id<A>` in §4.6. `= T` (unguarded) is the default-cycle error 5112. `= Array<T>` is a legal
  recursive type. Nothing new is needed.
- **`<T = Tag>` bare on a nominal type** is a legal recursive type (`D = Tag<D>`, like
  `type L = Tag<L>`). Its values are governed by the finiteness rule (5211), which gives the
  intuitive fix.
- **Decision 1's "can never finish filling" set** is exactly the unguarded set. The existing 5112
  covers it. Its message should drop "value": "A default of 'T' depends on 'T' itself …", and say a
  default names its declaration only inside a type built from others.
- **5128's message** names "the recursive alias": give it the owner's noun.

### Type impact, algebra, and the order with P2

- No new `Type` kind and no `ParameterKey` member. `TypeParameter` is already a key.
- `algebra/recursion` is used as recursive aliases use it, and is not edited.
- P2's defect needs a body that closes no cycle (a forwarding body). Default groups come from the
  same component analysis as alias groups, so every body is on a cycle (g2 "Reach in production").
  **No dependency on P2, and no shared files.**

### Size

The prototype is about +105 net:

| File | Net |
|---|---|
| `alias-recursion.ts` | +55 |
| `recursive-bodies.ts` | +5 |
| `aliases/index.ts` | +31 |
| `resolve-type.ts` | +7 |
| `type-arguments.ts` | 0 |
| wiring | +7 |

Then add `checkFiniteAlias` +5, diagnostics +4, and G1.

`alias-recursion.ts` reaches 441 lines, over the 400 limit. So land it in this order:

1. **Structure only:** move `Standing`, `typeChildrenOf` and `standingAs` to `alias-standings.ts`.
2. **The owner generalization.**

Net lines rise, because this is a feature the decision made legal. It reuses one mechanism instead
of adding a second.

## 3. Decision 5: one level through `Self`

### Why cycle detection alone cannot do it today

`associated type bounds` holds the written bounds **and** the derived kind bound:
`resolveAssociatedBounds` calls `withKindBound`.

- For `type Child is Link & struct { next: Self.Child }`, the derived kind needs the kinds of
  `Self.Child`. That goes through `boundKindsOf`, then `memberUnionOf` and `knownConstraints`, and
  re-enters `bounds(Child)`.
- `Self.Child.Child` re-enters the same entry, from resolving the written node.

Both are the same re-entry of one entry. Tarjan answers the stand-in for good to every member, so a
stand-in there would erase the valid one-level bound too. The stacks are `/tmp/g4b/stack-e01.txt`
and `stack2-e02.txt`.

### The minimum split

Split derived from written, not `memberOf` from the rest (g4's suggestion):

- **`associated type bounds`** holds the written facts only: traits as written, structs, and
  `memberOf`.
  - It gets `cyclic: { standIn: unbounded, reportMember }`.
  - With the kind gone, the only re-entry left is resolving a written node that needs `Child`'s own
    bound, which is `Self.Child.Child`.
  - Cycle detection itself now gives decision 5's rule exactly, with no further split.
- **`associated kind bounds`** (new) holds `withKindBound(written)`.
  - Its stand-in is `withKindBound({ traits, structs: [] })`, that is `DataKind<"simple">` unless a
    written trait bounds the kind. This is the spec's own default (§8.2: "`DataKind<"simple">`
    where no `DataKind` is written").
  - It has no report.
- `associatedBoundsOf(requirement)` composes the two: written, with `traits` from the kind table
  where `memberOf` is undefined. Every reader stays unchanged.

### Evidence

| Program | Result | Today |
|---|---|---|
| e01: `Self.Child` | checks | throws |
| e04: the same without `Link` | checks | throws |
| e08: mutual `X is struct { y: Self.Y }`, `Y is struct { x: Self.X }` | checks | throws |
| e09: `Self.Child` beside a live field | checks | throws |
| B199: `Self.Child.Child` | reports | throws |

The full checker suite passes (183 files), including `data-kind-bounds.test.ts`. A first attempt
derived the kind at two readers instead. It broke that test's message, which reads
`constraintSetText(bounds)`. That is why the composition point is `associatedBoundsOf`, the one
home.

### Limits, stated

- **A kind derivation that reaches itself falls back to "simple".** For
  `type Child is struct { next: Self.Child, s: Socket }`, the derived bound is `simple`, so a type
  whose `Child` holds a socket fails conformance. That is an over-rejection, which is safe. The
  workaround is to write the kind: `& DataKind<"live" | "simple">` skips derivation. A stand-in
  cannot give the least fixed point, because every SCC member answers its stand-in for good.
  Answering `[]` instead, through `composed kinds`, would leave `valueKindsOf(T.Child)` simple while
  the bound says live, which is unsound. So the table and its stand-in are deliberate.
- **The nested entry form still reports.** In `type Child is struct { inner is struct { next:
  Self.Child } }` (e06), the entry's kind bound is baked into the struct-constraint model
  (`struct-constraints.ts:89`). The written fact still reads kinds, so this one-level form reports
  through the bounds cycle: conservative, no crash. It has the same root cause, a derived bound
  inside a written model. Moving it needs the entry-rule readers too (`known-constraints` field
  handler, `shortfalls/index.ts`, `common-entry-rules.ts`). File it as its own row; it is not in
  P5b.
- **One mistake gives two diagnostics.** B199 gives the cycle report plus a 5132 at `.Child`,
  because the owner's bounds are the stand-in. The red test should pin one diagnostic. Silence the
  5132 through the shared "already explained" rule (plan-review finding 2), or keep both and say so
  in the test.
- **The new diagnostic.** Something like "'Child''s bound needs 'Child''s own bound to resolve:
  name it through `Self` only where nothing must be read of it (§8.2)". The prototype reused 5106
  as a placeholder.

**Size:** about +20 in `type-parameters/index.ts`, plus a diagnostic. No reader changes.

## 4. Decision 6: implied constraints from the written pattern

### Why no stand-in placement works

- A stand-in on `type matches` erases the alias's real form for good (g4 M2).
- A `running` check ("while the match derives, its variables imply nothing") memoizes
  `constraintsOf(T)` without the implied part, through the entries computed during the derivation.
  It also records no read, so later revisions take stale entries over.
- A separate implied table still gets re-entered at whichever entry was first, which is
  `type matches`.

**Any design that reads the type match while it derives is broken.** Decision 6's mechanism
sentence ("gets a stand-in") cannot be implemented. Its substance can.

### Mechanism (prototyped)

`impliedConstraints(checker, module, variable)` stops calling `casePatternOf`, and with it
`typeMatchOf`. Instead it walks the case's **written** pattern node (`nodesUnder`):

1. Look at every `NamedType` whose written argument is the variable: its `infer`, or a later bare
   use of it. Such a node gives its declaration's parameter constraints, the same use-and-substitute
   loop as today.
2. Sibling arguments are resolved through `resolveType`, only for such nodes.
3. Struct-case entries and `any(…)` traits are written `NamedType`s too, so one walk covers them.

Nothing reads the alias whose case this is, so M2 is gone.

### Reach

The decision asks that `W<infer T>` keep the constraints declarations inside `W`'s body imply. An
alias's body is checked against its parameters' **declared** constraints where the alias is
written:

- `type W<X> = Field<X>` reports 5101 at `Field<X>`;
- `Rec<X>` reports 5134;
- `any(Into<X>)` reports 5101.

So in every program that checks, what the body implies of `X` is entailed by `W`'s own constraints
on `X`. Step 1 already gives those, and `knownConstraints` closes over supertraits.

Reading the body adds nothing the written walk lacks. The reach of §4.6 is unchanged, and the walk
is g4's WS2.

If the literal body walk is still wanted, the prototype has it:

- `usesIn(aliasedType(W))` under `W`'s own parameters, keeping only uses whose argument is a
  parameter mapped to the variable;
- about +12 lines;
- it terminates, since it never substitutes the variable into a body.

It is in the diff. **I recommend dropping it** (DRY: no second reading of what 5101 already
enforces).

### Narrowing, stated

A variable reaching a constrained place only through an alias's indexing is no longer seen. For
example, `case W<{ a: infer T }>` with `type W<P> = Field<P["a"]>`. That is exotic, and it is not
"standing at" a parameter in §4.6's words.

### Evidence

- B188 checks clean (today it throws).
- B50 c variants report instead of throwing.
- The `test/computed` suites pass, including `infer-constraints.test.ts`, and so do `test/unions`
  and the 183 checker files: 242 files.

**Size:** `implied-constraints.ts` is −5 net with body reading and about −20 without. The
signature takes `module`, and the caller passes it.

## 5. The rest of WS1 under one table per fact

| Fact | Decision | Design now |
|---|---|---|
| Default | 1 | Owner in the alias recursion (§2). The `type parameter defaults` table keeps `standIn: errorType` and reports 5112. |
| Member union | 2 | G1. **No table**: g4's "new member-union table" is dropped, and so is "`namesOneType` becomes the cycle's report". |
| Struct constraints | 3 | Unchanged from g4: `struct constraints` gets `standIn: []` and a report. Reading own keys (`S["a"]`, `keyof(T)`) re-enters. Naming `T` alone (`next: T?`) does not, so it stays legal. |
| Trait constraints | 4 | Unchanged: `constraints` gets `standIn: []` and a report. The rare sibling-argument re-entry of §4 (`Pair<infer T, any(Src<T> & F)>`) lands here too, and is the same rule. |
| Associated bounds | 5 | §3: the written table gets a stand-in and report, plus a derived kind table. |

The rejects still fit one table per fact. G2 makes them total in every order.

`answerOf` should name its table and key (g4 WS1.4).

## 6. Ordering

- **P2:** independent. There are no shared files, and default groups have no forwarding bodies.
- **P5a, WS3:** no shared files. g4's "never throws" generator over fact positions can reach M3
  (proposals), so it runs after P5a merges (review finding 7). The deterministic red tests below do
  not need P5a.
- **Inside P5b, in commit order:**
  1. G2.
  2. G1 (decision 2 lands here).
  3. Decision 6.
  4. Decision 5.
  5. The `alias-recursion.ts` structural split, then decision 1, including `checkFiniteAlias`.
  6. Decisions 3 and 4 (the stand-ins).
  7. Generator, then spec text.

  G1 must precede decision 1, which relies on the placeholder being unambiguous. Each of the rest is
  independent.
- **Shared with P1:** none. `rules/computation` is untouched.

## 7. Spec text

- **§8.1 Defaults**, appended: "A default names only the parameters before it, and may name its own
  declaration: a use leaving the parameter out refers to the default, as an alias's body refers to
  the alias (§4.6), so `struct Tag<T = Array<Tag>>` makes `Tag` the recursive
  `Tag<Array<Tag<…>>>`. One reached again where nothing guards it, `type S<T = S> = T`, names no
  type: a compile error."
- **§8.1 Member parameters:** add `K in "a" | K` to the error examples, keeping the existing "`U`
  may mention earlier parameters".
- **§4.6 Recursive aliases**, appended: "A type parameter's default is such a body too (§8.1): a use
  leaving the parameter out refers to it, standing where its declaration puts the parameter."
- **§8.2 Associated types**, appended: "Its bound may name it, or another of the trait's associated
  types, through `Self`, `type Child is Link & struct { next: Self.Child }`, but needing its own
  bound to read its bound, `Self.Child.Child`, is a compile error. A kind its struct constraints
  would derive through itself is `"simple"` unless a `DataKind` is written."
- **§4.6 Cases:** no change. The written-position reading is already its wording.
- **decisions.md item 6:** replace "gets a stand-in instead of a new derivation" with "derived from
  the written pattern, so no derivation reads the type match; the alias's declared constraints
  entail its body's (5101)". This is for the human to confirm.

## 8. Red-first tests

Put deterministic ones in `check.test.ts` › "checking is total" as one `it.each`, with feature
tests beside their code.

| Area | Test | Expect |
|---|---|---|
| G2 | resolve `type A = B`'s body node before checking, on `type A = B / type B = A` | `[5106, 5106]`, no throw (red on main) |
| G1 | `struct X<T = T>`, `struct P<A = B, B = Int>`, B198, B48, `K in Array<K> \| "b"`, `<S in S>`, `<A in B, B in A>` | G1's diagnostic only. B48 shows no 5400 cascade. |
| 1 | `struct Tag<T = Array<Tag>> { t: T }` plus `fn f(x: Tag) -> Int: x.t.length()` | `[]` |
| 1 | the same with `fn f(x: Tag) -> Int: x` | `[5001]`, message `Tag<Array<Tag<…>>>` |
| 1 | `type S<T = S> = T` / `= Array<T>` | `[5112]` at `T` / `[]` |
| 1 | mutual struct defaults; `type L = Array<Tag>` with `struct Tag<T = L>`; `struct P<A, B = Array<P<A>>>` | `[]` |
| 1 | `struct Tag<T = Tag> { t: T }` with a use / `t: T?` | `[5211]` / `[]` |
| 1 | `struct Node<V = Int, C = Array<Node>>` | `[5128]`, default wording |
| 1 | B50 a, B50 b (shrunk texts in g4) | parse errors only |
| 1 | order: resolve the default's inner `Tag` node first | the same diagnostics |
| 5 | e01 `Self.Child`; mutual `Self.Y`/`Self.X` | `[]` |
| 5 | B199 `Self.Child.Child` | the new diagnostic once |
| 5 | `Self.Child` beside a `Socket` field, plus a type giving it one | conformance names `DataKind<"simple">` (the stated over-rejection) |
| 6 | B188 | `[]`, like the closed two-trait pattern |
| 6 | B50 c (shrunk) | no throw |
| 6 | `case Field<infer T>: Shows<T>`, the struct case, `infer T is Sized` | as `infer-constraints.test.ts` has today |

## 9. Quality notes found on the way

- `defineTypeParameters` lets a union or default see itself and later parameters. That is the
  cause of three silent acceptances and two crash families (G1).
- `resolved types` has no stand-in, so every fact cycle crashes when it is entered at a node first,
  as an editor does (G2).
- A derived bound (`DataKind`) is baked into written models in two places: `resolveAssociatedBounds`
  and `struct-constraints.ts` `entryRule`. "Contracts carry semantics": this is premature derived
  data, and the cause of decision 5's cycle (§3; the entry form is left as a row).
- `aliasCycle` is reported from three sites in `aliases/` with identical code; there should be one
  `reportCycle`.
- `writesReference` and `#referencesOf` each decide "does this node name a group owner"; there
  should be one `#ownersNamed`.

## Artifacts

- `/tmp/g4b/decision1-defaults.diff`: decision 1 against `3be0e8344`; with G1,
  `/tmp/g4b/binder-scoping.diff`.
- `/tmp/g4b/decision5-6.diff`: decision 5's split, decision 6's written walk (body reading
  included), and G2.
- `/tmp/g4b/p/*.ista`: probes. `d*` are defaults, `e*` associated bounds, `f*` implied constraints,
  `g*` member unions.
- `/tmp/g4b/t/`: harness. `probe*.test.ts` gives codes, `msg3.test.ts` messages, `order*.test.ts`
  the entry order.
- `/tmp/g4b/suite-*.txt`: suite runs.
