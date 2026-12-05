---
description: (pre-proposal 22; its placeholder `fits` is P22's `within`; proposal 23 builds on it) research report on Mark/Sendability/Persistence as string-literal unions with hard-coded orders — inventory, probed problems, peers, three designs, recommendation (marks as sets of kinds over existing union subtyping)
owner: tech-lead
status: active
applies_to: docs/spec/06-functions, docs/spec/08-generics-and-traits, docs/spec/09-marks, src/compiler/checker
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [exit-outcomes, marks, variance, research]
---

# Marks as a declared system — report

## TL;DR

The flaw is the representation, not one missing rule. `"simple"`, `"live"`, `"ista"` are literal
types; literal types don't fit each other, so the language adds a private order beside the type
system (`QualifierOrder`, `src/compiler/checker/types/type/mark-orders.ts`) and patches it into every
place types are compared. Every construct carrying a mark as a type argument rather than an `Fn` slot
(`Tried`, `Caught`, the brief's `Box<M in Mark>`) falls outside it, and each new case needs another
patch (phase 3b was the next one). Recommended: **a mark is the *set of kinds* code may handle** —
simple = `Never` (the empty set), members stay `"live"` and `"ista"`. The order then *is* the
language's existing union subtyping (`Never` fits `"ista"`; `"live"` and `"ista"` apart), so "ordered"
variance becomes ordinary covariance, `Box`/`Tried` derive it with no rule, and the private order and
its inference special cases go. Cost: one general feature, an upper-bound type parameter
(`M fits Persistence`). Sendability reduces the same way (the set of non-sendable capture classes).

## 1. Inventory

Tag: **O** = a consequence of an order on values; **S** = a *set* reading of the same order, used
elsewhere already; **D** = genuinely different.

| # | Rule | Where | Tag |
|---|---|---|---|
| 1 | `Mark` ordered "simple" below "live" and "ista", apart; `Sendability` "sendable"<"inert"<"plain"; "orders on these two types alone, not subtyping" | §6.4 `04-function-types-and-closures.md:17`; `mark-orders.ts:90-113` | O |
| 2 | A fourth variance, **ordered**, written by the language for `Fn`'s `Kind`/`Send` | §8.1 `01-generics.md:47`; `form-variance.ts:33-53` | O |
| 3 | Derived struct variance: mark/send positions "keep it as their orders do" | §8.1 `:48`; `usage-walk.ts:148` | O |
| 4 | A member parameter (`M in Mark`) is invariant | §8.1 `:48`; `variance.ts:238` | D (collides with 1) |
| 5 | Call rule: a callee's mark is at most its caller's | §9.1 "Calls follow from it"; `marks.ts:25` `kindAdmits`; `call-kinds.ts:125,205` | O |
| 6 | Kinded data: a value's kind is the join of its parts'; "both kinds" is an error | §9.1 "Kinded data"; `value-kinds.ts:212,247` | O (undefined join = error) |
| 7 | Unmarked `async fn` an error; `Future<T, K in Persistence>` | §9.1, §6.4 | D (Persistence = Mark minus bottom) |
| 8 | A mark/sendability parameter is recognised by **the strings its union holds** | §9.2; `properties/qualifiers.ts:28-42` | D (pun, P3) |
| 9 | A mark settles to the *least* allowed; a sendability to its consumer's | §9.2; `settle.ts:238-252,319`; `kind-settling.ts` | D (inference policy) |
| 10 | "An invariant result position supplies the exact mark" (`Holder<"ista">`) | §9.2 | consequence of 4 |
| 11 | An associated type's / struct-constraint field's kind from its `DataKind` bound | §9.2 | S |
| 12 | `DataKind<K in Mark>` takes a *union* of marks = "any of"; `DataKind<K1>` implies `DataKind<K2>` when K1 ⊆ K2 | §8.4 `04-built-in-traits.md:19`; `constraint-implication.ts:121` | S |
| 13 | Member-parameter exception: "a constraint's trait may give it a union of members… where no requirement mentions it" (exists for 12) | §8.1 `:45` | S |
| 14 | Requirement marks: met by a function of its mark or an unmarked one; unmarked requirement also by one of Self's kind | §9.3; `declared-witness.ts:211-262` | O + D |
| 15 | A closure's `Send` = least its captures allow, but "S beside inert… no member names it, so plain" | §6.4 `:18`; `sendability.ts:127` | O (join gap) |
| 16 | `sendable fn` fits where `inert fn` is, inert where `fn` is | §6.4 | O |
| 17 | `Sendable` ⇒ `Inert` ⇒ trait implications bridged to the `Send` slot; `Sendable` ⇒ `DataKind<"simple">` | §8.4; `constraint-implication.ts:40,95-128` | O (duplicated in traits) |
| 18 | Widening: sendable/inert fn widens to plain like a literal to its base; marks don't widen | §4.3 `03-literal-types.md:18` | O |
| 19 | Inference: "the bottom where a can't-be-bottom variable stands bounds nothing" | `relate.ts:164` `orderedAsIs` | O |
| 20 | Inference joins/fits mark variables by the order, not by fitting | `binding.ts:136`, `system-reading.ts:98`, `settle.ts:306`, `rules.ts:109` | O |
| 21 | A function value is simple data whatever its mark | §9.1 | D |
| 22 | Only a lambda infers its mark | §9.1, §6.4 | D |
| 23 | `oneKindOfEither` diagnostic for simple code where `K in Persistence` stands | `member-arguments.ts:62` | D |

**23 rules: 12 are one idea (an order on marks, O), 3 the same idea read as sets (S), ~8 genuinely
different (4, 7, 8, 9, 10, 14-part, 21, 22, 23).** The order is also read in **5 switches** of
`'ordered'` (`form-variance.ts`, `fit/parts.ts:85`, `algebra/index.ts:206`,
`emptiness/components.ts:242`, `usage-walk.ts:148`), and ~70 checker/lowering files import a
mark/qualifier predicate (`isSimpleMark`, `isMarkVariable`, `isOneKind`, `qualifierOf`,
`persistenceOf`, …). `DataKind` already treats a mark as a set (`DataKind<"live" | "simple">`), so
the language has two representations of one concept: a point in an order (`Fn`) and a set
(`DataKind`).

## 2. Problems today (probed: `node dist/cli/main.js check test/zz-*.ista`, each with a must-fail case; scratch deleted)

**P1 — a mark as a type argument is invariant.** A plain `fn` is an `ista fn`, but a box of one
isn't a box of the other:

```ista
struct Box<M in Mark> { f: Fn<(), Int, M> }
ista fn wantsIstaFn(f: ista fn() -> Int) -> Int: f()
ista fn wantsIstaBox(b: Box<"ista">) -> Int: b.f()
  wantsIstaFn(plain)                     # ok
  wantsIstaBox(b)        # b: Box<"simple">  -> 5001 Expected Box<"ista">, found Box<"simple">
  const d: Box<"live"> = Box<"ista">{…}  # 5001 (must fail; does)
```

Same for sendability: `Keeper<"sendable">` is no `Keeper<"plain">` (5001). Workaround: abstract over
the whole function type, not its mark — `struct BoxF<F> { f: F }` with `BoxF<fn() -> Int>` fits
`BoxF<ista fn() -> Int>`, no error. The language handles this order correctly *inside* `Fn`, and
fails only when a mark is lifted out as a parameter.

**P2 — try/catch (the trigger).** Simple work, ista handler, in ista code:

```ista
ista fn a() -> Int: try { parsed("x") } catch fn e: note(e)
# 5606: a lambda calls ista 'note'; declare it 'ista fn'
ista fn a() -> Int: try { parsed("x") } catch ista fn e: note(e)
# 5001: Expected fn(String) -> Int, found sendable ista fn(String) -> Int
```

`Tried<W, M, R>` pins `M` to the work's `"simple"`; the first diagnostic's advice leads to the
second; no fix short of marking the work. Controls: unmarked handler passes; live handler refused.

**P3 — qualifiers recognised by string content (a pun),** `qualifiers.ts:36-41`:

```ista
type Level = "simple" | "live"           # a user's own union, nothing to do with marks
type Plain = "low" | "high"
fn pick<S in Level>(a: S, b: S) -> S: a
pick("simple", "live")     # 5001 Expected "live", found "simple"   (joined by markOrder!)
pickPlain("low", "high")   # 5100 Can't infer 'S'                    (the generic rule)
```

A user type whose literals happen to be mark/sendability names silently gets the mark order in
inference — against AGENTS.md "one representation per meaning; no punning".

**P4 — no join between the two kinds:** `[liveFn, istaFn]` → 5301 "Every element… must have one
type" (fine, but it comes from `markOrder.join` returning `undefined`, not from the general join).

**P5 — two representations of one concept:** `Fn`'s mark is a point (`"simple"`), `DataKind`'s a
set (`"live" | "simple"`), forcing the member-parameter exception (rule 13). Sendability: `Send` is a
point in a chain while the `Sendable`/`Inert` traits restate the chain as trait implication, bridged
by hand (`constraint-implication.ts:40`).

**P6 — every new carrier needs a patch.** Phase 3b's proposal (member parameters of an ordered union
derive ordered variance) is the 24th rule. Handles (`Holder`, `Deferred`, `Resolver`) stay invariant
under any design (§8.1), so the fix matters only for value structs (`Tried`, `Caught`, user
carriers).

## 3. Peers

| Peer | Declared | Compiler derives | Extensible | Cost |
|---|---|---|---|---|
| Checker Framework / Foster et al. type qualifiers ([PLDI'99](https://www.cs.tufts.edu/~jfoster/papers/pldi99.pdf), [manual](https://checkerframework.org/manual/)) | A lattice via `@SubtypeOf` per qualifier | Subtyping lifted through every type constructor, lub/glb, `@PolyX` | yes | qualifier parameters on classes are **invariant** — P1 again; one poly variable per method |
| Scala/Kotlin sealed markers ([variance](https://docs.scala-lang.org/scala3/book/types-variance.html)) | marker classes + `+M` | class subtyping via declared variance | yes | variance written on every carrier |
| Scala capture checking ([cc](https://docs.scala-lang.org/scala3/reference/experimental/cc.html)) | capture *sets* | subcapturing = set inclusion; pure ⊆ everything | labels | experimental; syntax churn |
| OCaml Jane Street `Perms` ([doc](https://ocaml.janestreet.com/ocaml-core/v0.13/doc/core_kernel/Core_kernel/Perms/index.html)) | polymorphic-variant tags, `Read_write = [Read \| Write]` | row inclusion = the order | powerset orders | hand-written variance once wrong → soundness bug ([CHANGES](https://github.com/janestreet/core_kernel/blob/master/CHANGES.md)) |
| Koka / Unison / Flix effect rows ([Koka](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/koka-effects-2013.pdf), [Unison](https://www.unison-lang.org/docs/language-reference/abilities-and-ability-handlers/), [Flix](https://dl.acm.org/doi/10.1145/3428222)) | effect labels | "total fits effectful" via set inclusion / row polymorphism | labels | effect variables in higher-order signatures |
| Pony capabilities ([subtyping](https://tutorial.ponylang.io/reference-capabilities/capability-subtyping.html)) | nothing (fixed) | subcap lattice, cap-set generics (`#read`) | no | steep learning curve, opaque errors |
| Swift Sendable / isolation ([SE-0302](https://github.com/swiftlang/swift-evolution/blob/main/proposals/0302-concurrent-value-and-concurrent-closures.md)) | marker protocol, `@Sendable` | inference; `@Sendable` fn <: fn hard-coded | no | severe Swift 6 migration pain |
| Rust auto traits, `const`, effects initiative ([2026 goal](https://rust-lang.github.io/rust-project-goals/2026/const-traits.html)) | auto/marker traits | structural derivation; fixed coercions (safe → unsafe fn) | no | generalising over const/async still stalled |
| C++ `noexcept`, cv ([P0012](https://www.open-std.org/jtc1/sc22/wg21/docs/papers/2015/p0012r1.html)) | built in | fixed conversions | no | no polymorphism |
| TypeScript literals | unions | `"a"` <: `"a" \| "b"` (sets) | encoding only | no order beyond inclusion |
| GHC DataKinds + classes | promoted kinds, `class a <= b` | nothing automatic | yes | constraint noise, hand-written transitivity |

Lessons: (1) declaring an order once and lifting it works (Checker Framework) but a declared order
alone doesn't fix class-parameter invariance — variance must still be derived through it;
(2) powerset orders get subtyping free from set inclusion (rows, capture sets, Perms) — Istalang's
marks are exactly a two-atom powerset: {} < {live}, {ista}; (3) hard-coded orders age badly (Pony,
Swift, Rust); (4) hand-written variance invites soundness bugs (Perms) — Istalang's derived variance
is the right base.

## 4. Designs

### Design 1 — a declared order on a literal union (Checker Framework style)

```ista
type Mark = "simple" | "live" | "ista" ordered "simple" < "live", "simple" < "ista"
type Sendability = "sendable" | "inert" | "plain" ordered "sendable" < "inert" < "plain"
struct Box<M in Mark> { f: Fn<(), Int, M> }     # derives ordered-covariant in M
```

Derived: the compiler builds `QualifierOrder` from the declaration (Hasse closure, unique lub or none,
bottom/top); `qualifiers.ts` reads the declaration instead of sniffing strings (fixes P3); a member
parameter of an ordered union derives variance through the order (= 3b generalised; fixes P1/P2 for
any ordered union). Stays special: `ordered` as a fifth relation in every switch, now also nominal
arguments (`argumentVariance`); the `mayBeBottom` flag (Persistence); the `settlesLeast` flag (needs
declaring too); the DataKind set exception (12, 13); the `Sendable`/`Inert` bridge; the join gap (15);
inference specials (19, 20). Code: +declaration form, +order builder (~150 lines), +ordered nominal
variance in variance/fit/algebra/emptiness/inference; −the two constant orders and `qualifiers.ts`'s
string lists. Net ≈ neutral, possibly larger. Migration: two prelude lines, spec; no user programs.
Verdict: general for user ordered unions — a feature nobody asked for — and it keeps a second
subtyping relation beside the type system's.

### Design 2 — marks are sets of kinds over existing union subtyping (recommended)

```ista
type Persistence = "live" | "ista"                       # the kinds; unchanged
type Simple = Never                                      # optional spelling
extern struct Fn<Args, Result, Kind fits Persistence = Never, Send fits Captures = Never>
type Captures = "shares" | "reaches"                     # what a closure holds beyond sendable data
type Inert = "shares"                                    # sendable = Never, inert = "shares", plain = Captures

struct Box<M fits Persistence> { f: Fn<(), Int, M> }     # derives covariant: no special rule
M fn try<W, M fits Persistence>(work: Fn<(), W, M>) -> Tried<W, M, RowOf<W>>
extern shared struct Future<T, K in Persistence>          # one kind exactly; unchanged
```

A mark is the set of kinds the code may handle; simple = `Never` (empty). `Never` fits `"ista"`,
`"ista"` fits `"live" | "ista"`, `"live"` and `"ista"` apart — all §4.2 union subtyping as it stands.
**One new general feature:** `T fits U`, an upper-bound type parameter (TypeScript `extends`) = any
subset of U, while `in` keeps meaning exactly one member. Inference already has upper bounds; the
bound is one more.

Derived (rule removed from spec and checker):
- 1, 2, 3, 16: `Fn`'s `Kind`/`Send` become *covariant*. `'ordered'` `FormVariance` and its 5 switch
  arms go; `QualifierOrder`, `markOrder`, `sendabilityOrder`, `qualifierMeet` go (most of
  `mark-orders.ts`).
- 4, 10 for marks: `Box`/`Tried`/`Caught` derive covariance. P1 passes; P2: `M` joins work's `Never`
  with handler's `"ista"` → `"ista"`; ista work + live handler still fails (no join). Meets phase 3b's
  acceptance with no 3b code.
- 5: call rule = `callee mark fits caller mark`; `kindAdmits` → `fits`.
- 6: "of one kind at most" — the same check now covers values, heads and written
  `Fn<…, "live" | "ista">`. Inference never infers a union (§4.2), so P4 unchanged.
- 8: a mark parameter is one declared `fits Persistence` — nothing to sniff; P3 gone;
  `properties/qualifiers.ts` goes.
- 12, 13: `DataKind<K fits Persistence>`; "K1's marks are K2's" is plain fitting; the member-parameter
  exception for traits goes.
- 15, 17: a closure's `Send` is the union of its captures' classes — `S | "shares"` exists, the "else
  plain" join gap goes; `Sendable` ⇔ `Send = Never`, `Inert` ⇔ `Send fits "shares"` — one fitting test
  instead of a bridge.
- 18: sendable fn widening to plain is already literal-style widening of a covariant part.
- 19, 20: `orderedAsIs`, the `viewFor`/`join`/`fits` overrides and `rules.ts` `orderOf` go; variables
  fit and join as every variable does.

Stays: 7/23 (a future's `K in Persistence` stays one kind; `oneKindOfEither` still fires). 9 (settling
least, marks only) may not fall out: for a mark absent from the call's result the ordinary Rule 3
(join of lower bounds) already gives the least; head marks with no lower bound need a per-parameter
policy or default ordering — prototype must check which observable instantiations change. 21, 22 and
the data rule itself are semantics, not representation. 14's unmarked-requirement half reduces to "a
requirement's mark defaults to Self's kinds" — optional.

Risks: `fits` is a general generics feature (parser, binder, checker bound, inference upper bounds);
`Never` spelled as "simple" reads oddly (the `Simple` alias and sugar `fn`/`live fn` hide it);
`"live"`/`"ista"` are `String`s but the bound on `Fn`/`M` excludes `String` (struct atoms would avoid
it at a large migration); a mark parameter is no longer a *value* in the body (a member parameter of
literals is, §8.1) — the body mustn't read one; none found (unverified).

Code estimate: −400–600 lines (`mark-orders.ts` most, `qualifiers.ts`, the 5 arms, `relate.ts`
`orderedAsIs`, `settle.ts` qualifier branches, `binding.ts`/`system-reading.ts`/`rules.ts` overrides,
`constraint-implication` bridge, `sendability.ts` `joinedLevel`, `marks.ts` predicates rewritten as
bound tests); +250–400 (`fits` end to end, one-kind check on heads and `Fn`).

Migration (mostly mechanical):

| change | .ista | .ts test sources | spec |
|---|---|---|---|
| `in Mark` → `fits Persistence` (or `fits Mark` with `Mark = Persistence`) | 37 | 43 | 8 |
| `"simple"` → `Never`/`Simple` | 11 | 106 | 10 |
| `in Sendability` → `fits Captures` | 2 | 15 | 2 |
| sendability literals | 14 | 29 | — |

`in Persistence` (147 sites) and `"ista"`/`"live"` spellings (409) unchanged; `Future<T, "ista">`
stays as written. Spec sentences removed: §6.4 "Two orders, of their own" bullet; §8.1 "ordered"
variance and the trait-union member exception; §6.4 closure-join fallback; §9.2 "invariant result
supplies the exact mark"; §8.4 DataKind implication clause.

### Design 3 — traits as marks (Rust/GHC style), rejected

`trait Live`, `trait Ista`, mark-polymorphic code bounded by `M is …`. Gives bounds, not subtyping:
"simple fits live" needs trait implication plus a rule lifting it through `Fn` and every carrier — P1
in a new form; function values have no captures to derive a trait from, so their type must carry the
mark anyway; peers report constraint noise and leaking auto-trait errors (GHC, Rust, Swift). Worth
noting only because Istalang already half-does it: `Sendable`, `Inert`, `DataKind` are the trait-side
duplicate Design 2 collapses.

On "marker structs with declared supertypes": in Istalang's set-theoretic types (proposal 21: a type
is the set of its values), a unit type "inheriting" from two others *is* a union. `Live = Simple |
LiveOnly` is Design 2 with an extra atom; with simple = `Never` the atom vanishes. The
"inheritance-like declaration" the human asked for already exists — an alias over a union. Real
nominal supertypes would be new machinery across fitting, joins and emptiness for nothing gained.

## 5. Recommendation

Design 2, staged (one commit/phase each):
1. `T fits U` bounds as a general generics feature (+ spec §8.1).
2. Re-encode `Mark`: simple = `Never`, `Fn`'s `Kind` covariant `fits Persistence`, `Tried`/`Caught`
   `M fits Persistence`; delete the mark half of `QualifierOrder`, the `'ordered'` arms for marks,
   `qualifiers.ts`'s mark sniffing, the DataKind exception. Acceptance: phase 3b's (P1/P2 pass, ista
   work + live handler fails) plus P3's control behaviour, plus every `_attempts`/futures/lifetimes
   suite unchanged in outcome.
3. Re-encode `Sendability` as a `Captures` set; delete the rest of `QualifierOrder` and the trait
   bridge.
4. Settling policy (rule 9): keep "least" for head marks only if the stage-2 prototype shows Rule 3/4
   changes observable instantiations.

Risks: introducing bounded quantification widens the generics surface; mark settling policy unproven;
readability of `Never`-as-simple depends on sugar/alias; ~220 lines of .ista/test sources mechanical.

If deferred: at minimum fix P3 now (recognise qualifier parameters by the prelude's `Mark`/
`Persistence`/`Sendability` entities, not member strings — contradicts §9.2's "whatever spells it", a
spec sentence that looks accidental), and do not land 3b's ordered member parameters: it is rule 24 of
the same representation.
