---
description: evidence for proposal 23 (marks as sets of kinds), re-checked on main after proposal 22 — the 23 mark/sendability special rules today, probes of `within` over String vs unit-type kind atoms, the spec sentences to change, sendability as sets, settling without "least", migration counts, open questions
owner: tech-lead
status: active
applies_to: docs/spec/06-functions, docs/spec/08-generics-and-traits, docs/spec/09-marks, src/compiler/checker
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [proposal-23, marks, sendability, variance, research]
---

# P23 evidence: marks as sets of kinds, on main after P22 (`6a7c94c09`)

Builds on `../../done/exit-outcomes/research-raw/report-marks.md` (pre-P22; its `fits` is P22's
`within`). §6.4 = `docs/spec/06-functions/04-function-types-and-closures.md`, §8.1 =
`08-generics-and-traits/01-generics.md`, §8.4 = `…/04-built-in-traits.md`, §9.x = `09-marks/0x-*.md`;
code under `src/compiler/checker/` unless rooted. Probes: scratch `test/zz-*.ista`, deleted.

## Summary

- P22 removed rule 13 and made rule 12 ordinary trait covariance; the other 21 rules stand; the old
  P1/P2/P3 reproduce exactly.
- `within` works for a mark set today on user types (`Fn`'s `Kind` is still `in Mark`): `Box<Never>`
  fits `Box<"ista">`, `Box<"live">` fits `Box<Persistence>`, an
  `extern struct MyFn<…, gives Kind: Kinds = Never>` relates covariantly.
- **Blocker: String-literal kinds widen.** Rule 3 + §4.3 widening make `"ista"` a `String`:
  `one(istaBox)` settles `M = Persistence` (both kinds); `[neverBox, istaBox]` is
  `Array<Box<String>>`, violating `Box`'s own bound with no error at the literal. A P22 gap for every
  `within` parameter (`T: Status` too). **Unit-type atoms** (`extern struct Live`, `Ista`) behave
  correctly in every probe.
- **P22 Rule 4 settles a mark on its own bound:** `pick(liveBox, istaBox)` silently gives
  `Box<Persistence>`; no P22 condition says "at most one kind", so P23 needs a one-kind rule.
- Settling by ordinary rules moves some sync mark instantiations from simple to the consumer's kind —
  type-level only (lowering runs every sync entry as `'simple'`,
  `src/compiler/lowering/functions/modes.ts:16-21`).
- No production body reads a mark parameter as a value (only `qualifiers.test.ts:16-23`, which tests
  exactly that).

## 1. The 23 rules on main

| # | Rule | Now? | Spec | Code | P22 |
|---|---|---|---|---|---|
| 1 | two private orders | yes | §6.4:17 | `types/type/mark-orders.ts:89-113` | — |
| 2 | fourth variance "ordered" | yes | §8.1:62 | `types/type/form-variance.ts:35,53-54`; arms `fitting/fit/parts.ts:86`, `variance/usage-walk.ts:143`, `algebra/index.ts:219`, `algebra/emptiness/components.ts:242`, `parts/widening.ts:104-113` | — |
| 3 | struct derivation "keeps it as their orders do" | yes | §8.1:63 | `usage-walk.ts:140-144` | — |
| 4 | member parameter invariant | yes | §8.1:63; P22 Rule 6 | `variance/variance.ts:245-249` | restated |
| 5 | callee at most caller | yes | §9.1:24 | `types/marks/marks.ts:26-32`; `resolution/applying/call-kinds.ts:125`; `src/foundation/language/call-rule.ts:10-12` (runtime, concrete modes; stays) | — |
| 6 | value kind = join; both kinds an error | yes | §9.1:22 | `properties/value-kinds.ts:209-211`; 5615 `rules/kinds/data-kinds.ts:214`, `signature-kinds.ts:133`; 5607 `call-kinds.ts:125-128` | — |
| 7 | unmarked `async fn` an error; `K in Persistence` | yes | §9.1:25, §6.4:74 | 5612 | — |
| 8 | mark/sendability parameter recognised by its union's strings | yes | §9.2:13 | `properties/qualifiers.ts:28-43` (duplicate list `:22` beside `foundation/language/well-known/marks.ts:18`); 5692 names `M in Mark` (`diagnostics/concurrency.ts:134`) | — (P3 reproduces) |
| 9 | mark settles least; sendability to consumer | yes | §9.2:13, §7.1:24 | `inference/settling/settle.ts:202-221,296-310,322`; `resolution/conformance/settling/kind-settling.ts:28-58`; `src/compiler/lowering/tables/instances/index.ts:77-92` | — |
| 10 | invariant result supplies exact mark | yes | §9.2:13 | `settle.ts:203` | — |
| 11 | associated type / entry kind from `DataKind` bound | yes | §9.2:15, §8.2:44 | `traits/trait-implication.ts` (`marksAllowedBy`); `value-kinds.ts:231-233` | — |
| 12 | `DataKind<K1>` implies `DataKind<K2>` | ordinary covariance | §8.4:19 | `trait-implication.ts:6-7,52-75` | Rule 6 |
| 13 | trait member parameter takes a union | gone | §8.1:60 now `within` | — | removed |
| 14 | requirement marks | yes | §9.3:13 | `resolution/conformance/witnesses/declared-witness.ts:291-307` | — |
| 15 | closure `Send` "else plain" gap | yes | §6.4:18 | `traits/derived/sendability.ts:126-128`; `mark-orders.ts:108-111` | — |
| 16 | sendable ⊑ inert ⊑ plain | yes | §6.4:83, :90 | via the order | — |
| 17 | Sendable ⇒ Inert ⇒ `Send` bridge; Sendable ⇒ `DataKind<"simple">` | yes | §8.4:15-16,19; §7.4:23 | `trait-implication.ts:30-47,93-107` | — |
| 18 | sendable/inert fn widens to plain; marks never widen | yes | §4.3:18, §7.1:22 | `parts/widening.ts:53-57,104-113` | — |
| 19 | `orderedAsIs` (bottom bounds nothing where it can't stand) | yes | — | `inference/system/relating/relate.ts:160-186` | — |
| 20 | inference joins/fits mark variables by the order | yes | — | `bounding/binding.ts:136-147`, `system-reading.ts:104-108`, `bounds/index.ts:30,382-387`, `system/rules.ts:97,112`, `settle.ts:284-290` | — |
| 21 | a function value is simple data | yes | §9.1:22 | | semantics |
| 22 | only a lambda infers its mark | yes | §9.1:25, §6.4:72 | | semantics |
| 23 | `oneKindOfEither` (5613) | yes | — | `fitting/member-arguments.ts:44-59` | stays |

New since / missed before: N1 §8.5:79 uses `type Key within Mark` as P22's example; N2
`trait DataKind<K: Mark>` (`src/stdlib/prelude/prelude.ista:1069`) is the first `within` over marks;
N3 §8.1:60 default example `Kind in Mark = "simple"`; N4 P22 Rule 4 settling a `within` parameter on
its bound gives both kinds; N5 §12:63 states the try handler-mark limit; N6 §4.2:17's merge
`sendable fn() -> Int | fn() -> Int` = `fn() -> Int` rests on the order (free once `Send` is
covariant); N7 two more order readers: `widening.ts:104-113`, lowering's `codeModeOf`
(`lowering/functions/modes.ts:16-21`, falls back to `'live'` — a both-kinds mark must never reach
lowering). Footprint: 44 non-test files import `marks.ts`/`mark-orders.ts`/`function-qualifiers.ts`;
21 use `simpleMark`/`isSimpleMark`.

## 2. Probes

P1/P2/P3 as before: `wantsIstaBox(Box<"simple">)` → 5001; `try {…} catch ista fn e: note(e)` → 5001
"Expected fn(String) -> Int, found sendable ista fn(String) -> Int"; `pick("simple","live")` over a
user's `type Level` → 5001 via the mark order, while `"low" | "high"` → 5891.

`within` with String atoms (`struct Box<M: Persistence> { k: fn() -> M }`):

| Case | Result |
|---|---|
| `wantsIsta(bNever())` | ok (`Box<Never>` fits `Box<"ista">`) |
| `wantsAny(bLive())` expecting `Box<Persistence>` | ok |
| `pick(bNever(), bIsta())` expected `Box<"ista">` | ok |
| `pick(bNever(), bIsta())` unguided | **`Box<Persistence>`** (`"ista"` widens to `String`, bound refuses, Rule 4 takes the bound) |
| `one(bIsta())` | **`Box<Persistence>`** |
| `pick(bLive(), bIsta())` | **accepted, `Box<Persistence>`** (5001 only where used as `Box<"live">`) |
| `[bNever(), bIsta()]` / `if` | **`Array<Box<String>>` / `Box<String>`, no error** |
| must-fail `wantsIsta(bLive())`, `Box<String>` | 5001, 5134 |
| `struct Box<M: Persistence> { f: Fn<(), Int, M> }` | 5131 "'Kind' stands for one member of Mark, which M isn't" |
| `M fn each<M: Persistence>` | 5692 "'M' is no mark" |

Same widening breaks non-mark code: `struct Box<T: Status>` with `[bD(), bD()]` →
`Array<Box<String>>`, error (5134) only later at `label(xs[0])`; `one(bD())` for `one<T: Status>` →
`Box<Status>`, where §8.1:17 rule 3 ("the join … which no upper bound refuses") reads as `"draft"`.
A P22 gap to file regardless of P23.

`within` with unit-type atoms (`extern struct Live`, `extern struct Ista`, `type Kinds = Live | Ista`):

| Case | Result |
|---|---|
| `one(bIsta())` | `Ista` |
| `pick(bNever(), bIsta())` | `Ista` |
| `[bNever(), bIsta()]`, `if` | `Box<Ista>` |
| `takesIsta(bNever())` | ok |
| `[bLive(), bIsta()]` | 5301 |
| `pick(bLive(), bIsta())` | **`Box<Kinds>`** (Rule 4; needs the one-kind rule) |
| `extern struct MyFn<Args, gives Result, gives Kind: Kinds = Never>` | `MyFn<(),Int>` fits `MyFn<(),Int,Ista>`; `Live` vs `Ista` 5001; `MyFn<…, Kinds>` **accepted** |
| `K in Kinds` over struct atoms | infers `Ista`; `H<Kinds>` 5891, `H<Never>` 5131 |

`Never` lower bound on a member parameter: `f<S in Status>(xs: Array<S>)` with `Array<Never>` → 5131
(`S = Never`); with another argument it settles to the member. Once `Kind` is covariant, a sync
function where `K async fn` is expected gives `K` a `Never` lower bound — `orderedAsIs`'s job today
(`relate.ts:175-183`). Needs a general rule: a `Never` lower bound bounds no member parameter (cf.
§8.1:13 "called with `none` … gives it nothing").

## 3. Spec sentences to change

- §6.4:15 `Fn<Args, Result, Kind = "simple", Send = "plain">` … "`Kind` is the code's mark, a `Mark`
  member, and `Send` its `Sendability`" → `Kind: Persistence = Never`, `Send: Captures = Captures`,
  new atoms.
- §6.4:17 delete the bullet "**Two orders, of their own.** …".
- §6.4:18 `M in Mark`/`S in Sendability` → `M: Persistence`/`S: Captures`; delete the join-gap tail
  ("and `"plain"` otherwise. Function values of `S` beside inert captures would make it the greater of
  `S` and `"inert"`, which no member names, so that closure is `"plain"`") → "the union of its
  captures' classes".
- §6.4:83, :90 keep as consequences (or cite §4.2 inclusion).
- §8.1:60 "its default, if any, is one member: `Kind in Mark = "simple"`"; `T: DataKind<"live" |
  "simple">` → `DataKind<Live>`.
- §8.1:62 delete the **ordered** variance; three variances, `Kind`/`Send` covariant.
- §8.1:63 delete "its mark and sendability keep it as their orders do, …".
- §9.1:20 head table `M fn f<M in Mark>()`.
- §9.1:24 "a callee's mark is at most its caller's, `"simple"` below the two kinds, which are apart" →
  "within its caller's (§4.2)".
- §9.2:13 "a member parameter of `Mark`, as in `M fn each<T, M in Mark>(…)`" → "a parameter within
  `Persistence`"; "A head naming anything else" → "anything not within `Persistence`"; delete/replace
  "a mark nothing fixes settles to the least …"; delete "An invariant result position supplies the
  exact mark, …".
- §9.2:15, §8.2:44, §8.5:99 `DataKind<"live" | "simple">`, `DataKind<"simple">`.
- §8.4:19 `DataKind<K: Mark>` … `"simple"` …; "`Sendable` implies `DataKind<"simple">`" → implies
  every `DataKind<K>`. Semantic change: `DataKind<"live">` today means exactly live
  (`struct-constraint-kinds.test.ts:6`); under sets it admits simple types; `DataKind<"live">` (17
  sites) and `DataKind<"live" | "simple">` (20) collapse.
- §8.5:79 `type Key within Mark`.
- §4.3:18, §7.1:22 "a sendable or inert function type the plain one" → "a function type's `Send`
  widens to `Captures`" (with literal atoms also "a part whose base its parameter refuses never
  widens").
- §7.1:24 "a mark settles to the least its uses allow (§9.2)".
- §12:63 "it takes the try call's mark: a simple work's handler can't call `ista` code" → "its mark
  joins the work's".
- §12:66, §18:51, §19.1:20,24,25 declarations `M in Mark`, `= "simple"`, `type Mark`,
  `type Sendability`, "Kind and Send ordered".

Proposed one-kind rule (§9.1 beside kinded data): a type whose function type has a `Kind` of both
kinds, written (`Fn<…, Persistence>`) or reached through type arguments (`Box<Persistence>` holding
`Fn<(), Int, M>`), is a compile error where written or inferred, as data of both kinds is; inference
never settles a type parameter on such a type (§8.1 rule 4 skips it), so `pick(liveBox, istaBox)` is
"'pick' calls live … and ista …". Reuses 5615/5607 and a held-type walk like `walkedKindsOf`.
Alternative "derived" (both-kinds code is uncallable) is sound only if lowering never sees one, and
errors land far from the cause. Recommend explicit.

## 4. Sendability as sets

Sendable = `Never` holds against §6.4/§7.4, with one wrinkle: the atoms aren't independent — "may
reach a disposable" implies "confined to its instance" (§8.4:18 `Disposable` covers only shared
structs and extern types; §7.2:13 those are handles). So {reaches} alone is meaningless (mirror of
marks' excluded both-kinds); `Send` normalises at construction: any `Send` holding the reaching atom
becomes the full plain set (AGENTS.md "normalize at construction"), else `Fn<…, "reaches">` is a
second spelling of plain.

Derived: a capture's class is the union of what it holds (a cell: confined + its variable's class; a
handle with no `dispose` and inert parts: confined; a disposable or future: plain; a plain function or
unconstrained `T`: plain; `T: Inert`: confined; `T: Sendable`: `Never`); a function value's class is
its own `Send`; a closure's `Send` is `S | Confined`, a real type, so the §6.4:18 gap goes; `Sendable`
= `Send` is `Never`, `Inert` = `Send` within the confined atom, `Sendable ⇒ Inert` is `Never` within
it; the bridge (`trait-implication.ts:93-107`) shrinks to a two-row table; settling unchanged
(sendability already settles to its consumer's, `settlesLeast: false`).

Atom names: recommend `Confined` (§7.4:21 "never leave the instance that created them") and
`Disposing` (§7.4:23, §16 "reach a disposable"), `type Captures = Confined | Disposing`: inert =
`Confined`, plain = `Captures`. Avoid `Shared` (prelude `Shared<T>`), `Inert`/`Disposable` (trait
names), the old `"shares"`/`"reaches"` (literals widen, §2; vague).

## 5. Settling without "least"

Probe: `M fn mk2<M in Mark>() -> Fn<(), String, M>: fn(): M` and relatives, in live code; predictions
assume P22 §8.1 rules 1–5 and a written default `M: Persistence = Never`.

| Case | Today | Sets |
|---|---|---|
| `const g: live fn() -> String = mk2()` | simple | **Live** |
| `const gs: Array<live fn()…> = mk3()` (rule 2 suppressed for marks, `settle.ts:322`) | simple | **Live** |
| `const p: (live fn() -> Int, String) = makeFn()` | simple | **Live** |
| `const gs = mk3(); takesLiveArr(gs)` | simple | **Live** |
| `which()` / `holds([])` unbounded | simple (`kind-settling.ts:43-45`) | `Never` from the written default; without one 5100 |
| `withF(fn(): 1)`, `withF(i1)`, `holds(xsLive)` | simple / live / live | same |
| `Holder<M>` (handle, invariant) | exact | same |

All changed cases are sync; lowering runs sync entries as `'simple'` (`modes.ts:16-21`) → no runtime
change. Changes: inferred types (hover, diagnostics, `_` results), instance counts, type `match`es on
`M`. Async marks stay `K in Persistence`. Recommend: drop "least"; write `= Never` on mark parameters
that can lack a lower bound (`mock`, `calls`, `holder`); `kind-settling.ts` keeps only its head branch
(`K in Persistence` defaulting to the code's kind); lowering's `rootInstance` default
(`instances/index.ts:82-92`) reads the written default.

## 6. Migration counts (scratch excluded)

| Site | .ista (src/test/examples/docs) | .ts tests | spec |
|---|---|---|---|
| `in Mark` | 35 (prelude 18, `_attempts` 8, lifetimes 6, testing 3) | 49 (40) | 10 / 8 lines |
| `"simple"` as a mark | 6 (prelude:42, :557; testing:99, :117; `holders.test.ista:59`, `:82`) | ~98 type position | 20 / 11 lines |
| `in Sendability` | 1 (prelude:557) | 16 (15) | 3 / 2 lines |
| sendability literals | 3 (prelude:552, :557) | 9 | 4+4+6 |
| `DataKind<…>` | ~16 `<"simple">`, 17 `<"live">`, 20 `<"live" \| "simple">` | | |
| `in Persistence` (unchanged) | 80 | 61 | 18 lines |
| `"ista"`/`"live"` (only if atoms become unit types) | 171 / 34 | 118 / 92 | 30 / 10 |

Non-test sources spelling mark literals: `well-known/marks.ts:18,26`, `properties/qualifiers.ts:22,38,41`,
`marks/marks.ts:18`, `mark-orders.ts:58-61,92,107`, `function-qualifiers.ts:16-45`,
`text/function-spellings.ts:19`, `value-kinds.ts:238`, `wiring/body/body-kinds.ts:43`,
`rules/kinds/data-kinds.ts:175`, `rules/testing.ts:199`, `constructs/expressions/access/names.ts:147`,
`constructs/declarations/conditions/index.ts:100`. Mark parameters read as values: only
`types/properties/qualifiers.test.ts:16-23` and `algebra/universe.test-kit.ts:44`; under `within` such
a read is 5890 (P22).

## 7. Open questions (recommendations)

1. Kind atoms: (A) unit types `Live`/`Ista` (and `Confined`/`Disposing`) — never widen, correct in
   every probe, removes the String pun; ~400 mechanical spellings (`Future<T, "ista">` →
   `Future<T, Ista>`), sugar (`ista fn`) untouched. (B) keep literals + two general fixes ("widening
   never takes a part outside its parameter's condition"; "rule 3 keeps a non-written-literal lower
   bound") — also fixes the `Box<String>` gap but changes non-mark results and keeps the pun.
   **Recommend A**; file the widening gap either way.
2. Simple's spelling: bare `Never` (recommended: `DataKind<Never>` reads "holds no kind") vs an alias.
3. `Mark` vs `Persistence`: once `Never` drops out, they're one type — delete `Mark`, keep
   `Persistence`; `M: Persistence` (at most one kind) vs `K in Persistence` (exactly one) shows the
   mark/kind distinction through P22's `within`/`in`.
4. `in Mark` afterwards: delete (every old site a compile error; P22's no-compatibility policy).
5. One-kind rule: explicit (recommended) or derived.
6. A mark parameter = any parameter whose conditions imply `within Persistence`, named in a head or a
   `Kind` slot; drops string sniffing, fixes P3; `K async` still needs `in`.
7. Sendability's impossible point: normalise at construction (recommended) or reject.
8. Settling: ordinary rules + written `= Never` defaults (recommended), or a general "no lower bound →
   `Never`" rule for `within Persistence` parameters.
9. `Never` lower bound on a member parameter: vacuous in general (replaces `orderedAsIs`).
10. `DataKind<Live>` admitting simple types: accept (the kind bound only needs an upper bound).
11. `Sendable`/`Inert` as one covariant trait `Captured<S: Captures>` would need trait aliases; keep
    two traits and a two-row table.
