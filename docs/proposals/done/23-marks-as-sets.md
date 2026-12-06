---
description: proposal 23 of docs/proposals, marks as sets of kinds — a code mark is the set of kinds its code may handle (simple is `Never`, `live`/`ista` unit types `Live`/`Ista`), so the mark order is ordinary union inclusion; `Fn`'s `Kind` and `Send` become covariant `within` parameters, the fourth "ordered" variance, the private orders, the string-sniffed mark parameters and "settles least" go; sendability as the set of what a closure's captures confine it by; one rule that a mark holds one kind at most — read before specifying or implementing marks, sendability, `Fn`'s type parameters, `DataKind`, or mark-generic code
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [proposal, language, types, marks, sendability, variance]
---

# Proposal: marks as sets of kinds

A function's mark says which data its code may handle (§9.1): simple data only, or also live, or
also ista. The spec spells marks as a union of string literals, `Mark = "simple" | "live" | "ista"`,
and sendability as `Sendability = "sendable" | "inert" | "plain"`. Literal types never fit each
other, so the language keeps a private order beside its type system ("simple below live and ista,
which are apart"; "sendable below inert below plain", §6.4) and patches it into every place types
are compared. The research counts 23 rules built on it: a fourth variance, "ordered", that only
`Fn` has; struct derivation keeping marks "as their orders do"; mark parameters recognised by the
strings their union holds; a mark settling to the "least" allowed; inference overrides that join and
fit mark variables by the order; a join gap where a closure's sendability falls back to plain.

Wherever a mark leaves `Fn`'s own slots, the order is lost:

```ista
struct Box<M in Mark> { f: Fn<(), Int, M> }
ista fn wantsIstaFn(f: ista fn() -> Int) -> Int: f()
ista fn wantsIstaBox(b: Box<"ista">) -> Int: b.f()

wantsIstaFn(plainFn)          # ok: a plain fn fits where an ista fn is expected
wantsIstaBox(plainBox)        # error 5001: Expected Box<"ista">, found Box<"simple">

type Level = "simple" | "live"           # a user's own union, unrelated to marks
fn pick<S in Level>(a: S, b: S) -> S: a
pick("simple", "live")                   # error: the mark order applies to it, by its strings
```

The same limit makes std `try`/`catch` refuse an `ista` handler for a plain work (B241, §12:63).
Proposal 22 settled the condition grammar this needs (`within`, `in`, a `within` bound joining
inference); this proposal uses it. Evidence: `docs/work/done/marks-as-sets/research-raw/report-post-p22.md`
(the 23 rules on main, probes, spec sentences, counts) and
`docs/work/done/exit-outcomes/research-raw/report-marks.md` (the first inventory, peers, the
designs weighed). Section numbers refer to the spec (`docs/spec/`).

```ista
struct Live                                   # the kinds: prelude unit types
struct Ista
type Persistence = Live | Ista

extern struct Fn<takes Args, gives Result, gives Kind: Persistence = Never, gives Send: Captures = Captures>

struct Box<M: Persistence> { f: Fn<(), Int, M> }       # covariant in M: no special rule
wantsIstaBox(plainBox)                                 # ok: Box<Never> is a Box<Ista>
const d: Box<Live> = istaBox                           # error: Ista isn't within Live

M fn each<T, M: Persistence>(xs: Array<T>, f: Fn<(T,), Unit, M>)   # a mark parameter
K async fn twice<K in Persistence, T>(f: Fn<(), Future<T, K>, K>) -> T   # one kind exactly
```

## Rules

### 1. A mark is the set of kinds its code may handle

- **The kinds are two prelude unit types,** `Live` and `Ista`, and `Persistence = Live | Ista`. A
  mark is a type within `Persistence`: `Never` for simple code (it handles neither kind), `Live`,
  or `Ista`. "Simple" stays the word in prose and diagnostics; the type is `Never`.
- **The order is inclusion (§4.2).** `Never` is within every type, so simple code fits where live
  or ista code is expected; `Live` and `Ista` are apart. Nothing else relates marks.
- **The sugar is unchanged:** `fn` is `Fn<…, Never>`, `live fn` `Fn<…, Live>`, `ista fn`
  `Fn<…, Ista>`; `live async fn` and `ista async fn` as before, their futures `Future<T, Live>` and
  `Future<T, Ista>`.
- **`Mark` and `Sendability` are deleted,** with every literal spelling of a kind or a sendability
  (`"simple"`, `"live"`, `"ista"`, `"sendable"`, `"inert"`, `"plain"`) as a type.

Why unit types, not the literals: a `within` bound over literals meets §4.3 widening, which turns
`"ista"` into `String` before the bound sees it, so `one(istaBox)` settles on `Persistence` and
`[neverBox, istaBox]` becomes `Array<Box<String>>` with no error (report §2). Unit types never
widen, and every probe over them is right. It also ends the pun: a user's `"simple" | "live"` is
just strings.

### 2. `Fn`'s `Kind` and `Send` are covariant; three variances

`extern struct Fn<takes Args, gives Result, gives Kind: Persistence = Never, gives Send: Captures =
Captures>`: `Kind` and `Send` are ordinary covariant parameters, the order being inclusion (Rule 1,
Rule 5). `Fn`'s variances are written in its declaration like any extern struct's, so §8.1's "`Fn`'s
are written by the language" goes. The fourth variance, "ordered", goes from §8.1, and with it struct derivation's "its mark and sendability keep it as their
orders do": a struct holding `Fn<(), Int, M>` derives covariance in `M` as for any given type, so
`Box<Never>` is a `Box<Ista>`, and so are `Tried`/`Caught` in std `try` (B241 resolves: the try
call's mark joins the work's and the handler's).

### 3. A mark holds one kind at most

No code handles both kinds (§9.1 "kinded data"). A type whose function type has a `Kind` holding
both, written (`Fn<…, Persistence>`, `Fn<…, Live | Ista>`) or reached through type arguments
(`Box<Persistence>` over `Fn<(), Int, M>`), is a compile error where it is written or inferred, as
data of both kinds is. Inference never settles a type parameter on such a type: §8.1 rule 4, taking
a `within` parameter's own bound, skips a bound holding both kinds, so `pick(liveBox, istaBox)` is
the error naming the live and the ista function, not a silent `Box<Persistence>` (report §2). This
replaces the order's undefined join (5607, 5615 keep their codes and wording).

A mark parameter therefore stands for at most one kind: Rule 3 holds every instantiation to that, so
a generic body may treat `Fn<…, M>` as one kind. A `Kind` built from two different marks, `M | Live`
or `M | N`, holds both for some instantiation, and is an error where it is written:

```ista
M fn f<M: Persistence>(g: Fn<(), Int, M>) -> Fn<(), Int, M | Live>   # error: M may be Ista
```

### 4. Mark parameters are `within Persistence`

- **A head's mark parameter** (`M fn f<M: Persistence>`) is a type parameter whose conditions imply
  `within Persistence` (P22's implication); a head naming any other is 5692. A `Kind` slot needs no
  rule of its own: its condition already takes anything within `Persistence`. Nothing reads the
  strings of a union (§9.2's "whatever spells it" goes), so `Level` above is just a union.
- **`K async fn` keeps `K in Persistence`:** a future has exactly one kind (§9.1). `in` and
  `within` now show the distinction the spec draws in words: a mark is at most one kind, a future's
  kind exactly one.
- **A body never reads a mark parameter as a value** (P22's 5890 for a `within` parameter); none
  does today outside one test of exactly that.

### 5. Sendability is the set of what confines a closure

- **Two prelude unit types,** `Confined` (it never leaves the instance that created it, §7.4) and
  `Disposing` (it may reach a disposable, §16), and `Captures = Confined | Disposing`. A sendable
  function's `Send` is `Never`, an inert one's `Confined`, a plain one's `Captures`.
- **`Disposing` implies `Confined`** (only handles reach disposables, §8.4, §7.2). Amended in
  implementation (Decision 6): no `Send` is normalised; `Disposing` alone is a legal type, neither
  sendable nor inert, which only sendable functions fit.
- **A closure's `Send` is the union of its captures' classes:** a cell gives `Confined` and its
  variable's class; a handle without `dispose` whose parts are inert, `Confined`; a disposable, a
  future, a plain function or an unconstrained `T`, `Captures`; `T: Inert`, `Confined`;
  `T: Sendable`, `Never`; a function value, its own `Send`. §6.4's fallback ("which no member names,
  so that closure is plain") goes: `S | Confined` is a type.
- **The traits read the set:** `Sendable` is "its `Send` is `Never`", `Inert` "its `Send` is within
  `Confined`"; `Sendable` implies `Inert` because `Never` is within `Confined`. Sendable data implies
  every `DataKind<K>`.

### 6. Settling: the ordinary rules

A mark settles by §8.1's rules 1–5 like any `within` parameter; "settles to the least allowed" and
"an invariant result position supplies the exact mark" (§9.2) go. Where nothing bounds a mark, its
written default decides, so mark parameters that can lack a lower bound write `= Never` (`mock`,
`calls`, `holder`). Some sync instantiations now take their consumer's kind where they took simple
(`const g: live fn() -> String = mk()` gives `mk` `Live`); lowering runs every sync entry the same
way, so no program behaves differently at run time (report §5). Sendability already settles to its
consumer's; a sendability parameter that can lack a lower bound writes `= Never` likewise, where
today it falls back to sendable.

### 7. A `Never` lower bound bounds no member parameter

A member parameter (`K in U`) given only `Never` from below, as a sync function given where a
`K async fn` is expected gives `K`, takes nothing from it, as `none` gives `T?`'s `T` nothing
(§8.1). This general rule replaces the order's `orderedAsIs` special case.

### 8. `DataKind<K: Persistence>` is an upper bound

`DataKind<K>` says the kinds a type's values may hold: `DataKind<Never>` holds none (today's
`DataKind<"simple">`), `DataKind<Live>` at most live data — so it now admits simple types too, where
today `DataKind<"live">` means exactly live. The two forms used today, `DataKind<"live">` and
`DataKind<"live" | "simple">`, become one, `DataKind<Live>`; nothing needed the exact reading
(report §3).

## What changes in behaviour

| Program | Today | After |
| --- | --- | --- |
| a struct over a mark, `Box<"simple">` where `Box<"ista">` is expected | 5001 | ok |
| plain `try` work, `ista`/`live` handler (§12) | 5606 | ok, the call takes the handler's kind |
| `ista` work, `live` handler | error | error (Rule 3) |
| a user union of `"simple" \| "live"` | the mark order applies | plain strings |
| sync mark with no lower bound | simple | its written default (`Never`) |
| sync mark whose result an expected `live fn` bounds | simple | `Live` (type only; same run) |
| `DataKind<Live>` met by a simple type | no | yes |
| `Array<Never>` given to `f<S in Status>(xs: Array<S>)` | 5131 (`S = Never`) | `S` takes nothing from it (Rule 7): settled by other bounds, its default, else 5100 |
| `Future<T, "ista">`, `"simple"`, `in Mark`, `"plain"` spelled in code | accepted | compile errors (no hint: nothing reads the old strings) |

## What changes in power

User types can carry a mark or a sendability as a type argument and get its order (P1); mark-generic
carriers compose (`Tried`, holders, user boxes). Nothing the spec accepts today becomes
inexpressible: every literal spelling has a type spelling.

## Spec changes

Report §3 lists every sentence with file and line. In short:
- §6.4: `Fn`'s declaration and its "`Kind` is a `Mark` member, `Send` its `Sendability`"; delete
  "Two orders, of their own"; "Keeping an argument's" with `M: Persistence`, `S: Captures`, and the
  closure join as Rule 5 states it; :83/:90 kept as consequences of §4.2.
- §8.1: three variances (delete "ordered"), struct derivation without the mark clause, the default
  example (`Kind in Mark = "simple"`), Rule 7's sentence beside "called with `none`".
- §9.1: the head table, "a callee's mark is within its caller's (§4.2)", Rule 3 beside kinded data.
- §9.2: mark parameters as Rule 4, settling as Rule 6; delete the exact-mark sentence and "whatever
  spells it".
- §8.4, §8.2:44, §8.5:79, §8.5:99, §9.2:15: `DataKind` as Rule 8; `Sendable`/`Inert` as Rule 5.
- §4.3:18, §7.1:22, §7.1:24: widening a `Send` to `Captures`; settling as Rule 6.
- §12:63, §12:66, §18:51, §19.1: `try`/`catch` and every declaration spelled with marks.

## Implementation notes

- Deletes (report §1): the orders (`mark-orders.ts`), the `'ordered'` form variance and its six arms
  (`form-variance.ts`, `fit/parts.ts`, `usage-walk.ts`, `algebra/index.ts`, `emptiness/components.ts`,
  `parts/widening.ts`), `properties/qualifiers.ts`'s string lists, `relate.ts`'s `orderedAsIs`, the
  inference overrides (`binding.ts`, `system-reading.ts`, `bounds/index.ts`, `system/rules.ts`,
  `settle.ts`), "least" in `settle.ts` and `kind-settling.ts` (keeping its head branch for
  `K in Persistence`), the `Sendable`/`Inert` bridge down to a two-row table, `sendability.ts`'s join
  gap. Adds: the one-kind check, Rule 7 in relating.
- `foundation/language/call-rule.ts` (concrete modes at run time) stays; lowering's `codeModeOf`
  must never meet both kinds (Rule 3 guarantees it) and reads `Never` as simple; its `rootInstance`
  default reads the written default.
- Migration (report §6): `in Mark` 35 `.ista` / 49 `.ts`; `"simple"` as a mark 6 / ~98; `"ista"`,
  `"live"` 205 / 210; `in Sendability` and sendability literals ~30; `DataKind<…>` ~53; spec ~60
  lines. Mechanical; `ista fmt` needn't learn the old spellings (no users to migrate).
- Phases: `docs/work/done/marks-as-sets/plan.md`.

## Left for later

- Invariance for a phantom parameter (std `Tried` keeps its `_row` closure): a variance word is its
  own question.
- `Sendable`/`Inert` as one covariant trait `Captured<S: Captures>` needs trait aliases.

## Decisions (approved 2026-12-06)

1. **Kinds are unit types `Live`/`Ista`** (Rule 1). Rejected: keeping `"live"`/`"ista"` and changing
   widening in general (changes non-mark results, keeps the pun; B243 stays filed on its own).
2. **Simple is spelled `Never`.** Rejected: an alias `type Simple = Never`, a second name for one type.
3. **`Mark` is deleted, `Persistence` kept.** Rejected: renaming the union, or `Mark` as an alias
   (`M in Mark` would silently change meaning).
4. **The one-kind rule is explicit** (Rule 3). Rejected: derived (both-kinds code merely uncallable;
   errors land far from the cause; lowering must assert).
5. **Settling by written `= Never` defaults** (Rule 6). Rejected: a rule that a `within Persistence`
   parameter with no lower bound settles on `Never`.
6. **Sendability atoms `Confined`/`Disposing`** (Rule 5). Amended in implementation: `Disposing`
   alone stays a legal `Send`; normalising it at construction (a rule threaded through every
   function-type constructor) and rejecting it were both rejected
   (`docs/work/done/marks-as-sets/plan.md`, Decisions 1).
7. **`DataKind<Live>` admits simple types** (Rule 8).
8. **`Fn`'s variances are written in its declaration** (Rule 2).
