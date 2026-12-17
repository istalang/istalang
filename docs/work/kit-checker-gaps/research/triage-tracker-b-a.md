---
description: triage of tracker B rows B7–B245 (36 items) against main f768a0405 — status, repro, root cause, fix shape, size, spec questions, grouping — read when planning the phases that close tracker B items
status: active
last_updated: 2026-12-17
---
# Tracker B triage, part A (B7–B245)

Checked against main `f768a0405` with `dist/cli/main.js` built from it. Repros live in
`/private/tmp/claude-501/s/347412794989/scratchpad/tb/<id>/main.ista` (ephemeral). Design overlap
refers to `docs/work/kit-checker-gaps/design.md` (W1–W4, C1–C4, I1–I5, A1).

## Summary

| id | category | status | size | spec decision | group |
| --- | --- | --- | --- | --- | --- |
| B7 | tooling/package | open | L | no | G8 package |
| B14 | spec gap (docs) | open, 27 entries (25 real) | M | docs edits | G9 docs |
| B19 | editor/LSP | open | S | no | G7 editor |
| B26 | editor/LSP | open | S | no | G7 editor |
| B30 | test infra | open | M | no | G10 infra |
| B71 | checker perf | can't tell (numbers stale) | S | no | G10 infra |
| B87 | checker (lifetimes) | partly fixed; `any` witness + joined callbacks open | L | yes (open) | G1 lifetimes |
| B99 | checker (field defaults) | open | M | no | G4 field defaults |
| B100 | checker (field defaults) | open | M | no | G4 |
| B101 | checker (field defaults) | open | M | no | G4 |
| B106 | checker (inference) | open; its blocker (5380) is fixed | S–M | no | G2 inference |
| B113 | tooling (std dev) | open, worse than stated | S–M | no | G8 std tooling |
| B114 | tooling/CLI | open | S | no | G8 std tooling |
| B139 | checker (type match) | open | M | yes | G3 type algebra |
| B142 | checker (determinism) | open (code path) | S | no | G3 |
| B145 | checker (kinds) | open | M | yes | G5 marks/kinds |
| B156 | checker (witness search) | open (code path) | M | no | G3 |
| B170 | checker (fitting) | half fixed; meet half open | M | maybe | G3 |
| B176 | checker (diagnostics) | open | M | no | G2 |
| B185 | checker (literals/conversions) | open, all four forms | L | no | G2 |
| B189 | checker (witness packs) | **fixed** (commit not pinned) | — | — | G3 |
| B191 | checker (inference) | open | M | no | G2 |
| B196 | checker (marks) | open | S–M | no (clarify) | G5 |
| B200 | checker (marks) | open | M | no | G5 |
| B202 | checker (lifetimes) | partly fixed; joined/field callbacks open | L | decided (A) | G1 |
| B208 | checker (narrowing) | open, but matches current spec text | S–M | yes | G6 narrowing |
| B217 | parser | open | M | no | G7 editor/parser |
| B227 | checker (overloads) | open | M | no | G2 overload diagnostics |
| B232 | checker (coherence) | open | S | no | G3 |
| B235 | checker (exit outcomes) | open (inferred result only) | M | no | G2 |
| B236 | checker (agreeing values) | open | M | yes (small) | G2 |
| B238 | lowering | can't tell (unreachable behind B236) | M | no | G2 |
| B239 | checker (overloads) | open | M | no | G2 overload diagnostics |
| B242 | checker (mapped types) | open | S | yes | G3 |
| B243 | checker (widening) | open | M | no | G3 |
| B245 | refactor + spec naming | open | M | yes | G5 |

## Items

### B7 · no store or compiler exported for `istalang/runtime` hosts
- Category: tooling/package. Status: open. `package.json` exports `./runtime`, `./stdlib`,
  `./formatter`, `./live`; `createRuntime(binding)` needs `binding.store: InstanceStore`
  (`src/runtime/host/binding.ts:31`); `memoryStore` is only in `src/runtime/store.ts`,
  `directoryStore` in `src/cli/directory-store.ts`; no `istalang/compiler` export.
- Fix: add `./runtime/store` export (store.ts is a real module, no barrel), and land
  `istalang/compiler` (a compile-to-Definition entry). L because of the compiler export.
- Related: architecture.md line 19 plans `istalang/compiler`, `istalang/language-service`.

### B14 · doc fences that don't check
- Category: spec gap (docs). Status: open. `src/compiler/checker/check.test.ts:61`
  `uncheckedExamples` has 27 entries (was 28). Two are intentional (5146 alias hint, 5230 the
  example's own error), so 25 real. 18 are only `4000` (undeclared names the document leaves out).
  Deeper ones still listed: spec §6.4 #2 `[5105]`, §16 #2 `[4000, 5100, 5103]`, guide 2.9
  `[5022, 5103]` (the 5026 gone), guide 2.12 `[4000, 5214]`, guide 2.11 `[3000]`. §15.1 is no
  longer listed (fixed).
- Fix: docs edits (declare elided names or mark fences elided) plus a look at the 5105/5100/5214
  ones, each possibly a real checker gap. M. Needs human approval for spec/guide edits.

### B19 · rename doesn't refuse codec fields or externs
- Category: editor/LSP. Status: open by code: `src/editor/language-service/navigation/rename.ts`
  refusals (banner lines 9–26, `targetRefusal`) cover std, overloads, trait/shape names, anonymous
  structs, conventions; nothing for `extern` declarations or fields of a struct whose JSON codec is
  derived (`grep extern|codec` in navigation/ finds only `codecFunctions`, the codec *function*
  names).
- Fix: two more refusal reasons in `targetRefusal`: a declaration marked `extern` (host name), a
  field of a struct that is `Encodable`/`Decodable` by derivation (wire name). S. Ask the checker
  whether the owner meets a codec trait rather than re-deriving.

### B26 · semantic tokens: `case Int` shows as a variable
- Category: editor/LSP. Status: open. `semantic-tokens/name-types.ts:94` `NamePattern` returns
  `[]` for a one-segment path without type arguments, so `Int` falls to "variable".
- Root/fix: highlighting is syntax-only by design (banner). Spec §11.3 (03-patterns.md line 25)
  makes the case decide: a PascalCase bare name refers (variant, fieldless struct or type), a
  camelCase one binds. So a syntax-only fix exists: PascalCase single-name `NamePattern` → `type`
  (or `enumMember`; the tree can't tell variant from type, choose `type` or ask the checker only
  for that refinement). S, no checker needed. The tracker's "checker knows" route is not required.

### B30 · incremental-checking verification mode
- Category: test infra. Status: open. Only `checker/revisions.sweep.ts` (+ `revisions.slow.test.ts`)
  compare incremental vs fresh; no per-entry recompute-and-compare mode exists.
- Fix: a debug flag in the entry tables (`wiring/program/program-checker.ts`, where a checker
  "takes over" the previous one) that recomputes each reused entry and asserts equality; run over
  corpus + std suites in a slow-tier test. M.

### B71 · data-rule checking cost
- Category: checker perf. Status: can't tell: the numbers are against `698d8bdd`; kinds code was
  reworked since (marks-as-sets `a8a4d6f25`, sendability `a507abf3f`, kind readers `9c05f118b`).
  Needs a fresh `npm run profile:check`. The concrete idea (dispose candidates found once per type,
  `types/properties/value-kinds.ts:239` `disposeKindsOf`) still stands. S, low value; fold into a
  perf pass or drop.

### B87 · unseen code returning a global
- Category: checker (lifetimes, 5721). Status: **partly fixed**. Now caught (5721): a generic
  `settle<T: Homed>` called with `Door`, the concrete one, and a closure passed straight
  (`settleCb(ista fn(): homes, n)`). Still missed (no diagnostic):
  ```
  ista fn settleAny(t: any(Homed), n: Node): t.homeOf()->next = n
  ista fn callAny():                       # passes
    const n = new Node{lease: new Lease{n: 2}, next: homes}
    settleAny(Door{n: 1}, n)
  ista fn callCbJoined(flag: Bool):        # passes, both branches return `homes`
    const n = new Node{lease: new Lease{n: 2}, next: homes}
    const f = if flag: ista fn(): homes else: ista fn(): homes
    settleCb(f, n)
  ```
  (`Node` = `shared struct Node { lease: Lease, next: Node? = none }`, `Lease` disposable,
  `ista const homes = new Node{…}`.)
- Root: summaries can't say "may give back a global"; an `any(Trait)` requirement call and a joined
  function value lose what their code returns. Same "function value may give back X" fact B202
  needs. Fix shape: the tracker's option (A) (pseudo-input "any global" for unseen results), or a
  "may give back" fact on function values that survives joins (B202's decided (A)), extended with
  "a global". L. Needs the open design decision (A vs B); recommend unifying with B202's fact so
  one mechanism covers weak-refs and globals.
- Related: B202 (same root), design W2 (`reachOf` reading of `any`: the one home for what an
  `any` value may hold).

### B99 / B100 / B101 · field defaults reading their own struct (5112)
- Category: checker (field defaults). Status: open, all three:
  ```
  struct A:            # 5112 "A default of 'A' depends on 'A' itself."
    x = 1
    f = fn(a: A) -> Int: a.x          # B99
  shared struct A: … f = fn(a: A) -> Int: a->x      # B100, 5112
  struct A: … f = fn(a: A) -> Bool: a is A{x}       # B101, 5112
  ```
- Root: a default-typed field's type comes from one entry checking all defaults (B99); `->` reads
  the whole layout via `sharedValueOf`/`#fields.get` (B100); struct patterns take names from
  `fieldsOf` (B101). One fix family: per-field layout reads (lazy, a field's type resolved alone),
  then per-default entries (`defaultsOf`). M each, ~L together; do B100+B101 first (shared root),
  then B99.
- Related: design P1b C1–C4 (field defaults in constants, `#defaultValue`) touches the same
  construct but not this cycle; same people/code area.

### B106 · operators stand as `boundary` in the scope protocol
- Category: checker (inference). Status: open:
  `fn op_add<R>(l: B, r: B) -> Array<R>`, `id(b + b)` → `5100 Can't infer 'R' for 'op_add'`;
  `op_negate` alike; `id(add(b, b))` checks. The stated blocker is **gone**:
  `fn quad<T: Monoid>(x: T) -> T: add(twice(x), x)` now checks clean (was 5380).
- Fix: `Binary`/`Unary` → `opens` in `checker/wiring/body/scopes/scope-protocol.ts:103–104`, and
  update the banner (lines 25–27). S–M (run the conformance suite for regressions).
- Related: B191, B185 (inference ordering).

### B113 · a checking error in a std module crashes lowering
- Category: tooling (std development). Status: open, and **worse than stated**. Reproduced on a
  copy of dist with a broken std function:
  - `fn badLen(self: String) -> Int: nope(self)` → `ista test` and `ista run` crash:
    `Unreachable: A Identifier at 1 of module /std/strings, which checking found a mistake in, is lowered.`
  - `fn badLen(self: String) -> Int: "x"` → no diagnostic at all; `ista run` prints `"x"` for an
    `Int` function, a test fails with `expected 1, found "x"`.
  - `ista check` exits 0 in both.
- Root: `src/compiler/compile.ts:89` `...(isStd ? [] : checkProgram(program).diagnosticsOf(id))`:
  std modules are checked only by `stdlib/std-modules.test.ts`, by design.
- Fix: where lowering reads a std module, report its checker diagnostics (as it reads it lazily),
  or `diagnose` includes std diagnostics for std modules the program reaches, only when the std is
  not the shipped one (dev builds). S–M.
- Related: B114.

### B114 · `ista check` on a std file reports 5913 for its externs
- Category: tooling/CLI. Status: open: `node dist/cli/main.js check src/stdlib/time/time.ista` →
  `16:13 error 5913: The host's extern 'at' is unmarked or 'live'…`. (decimal.ista now checks clean:
  it has no ista externs left.)
- Root: the file loads as a project module, so `isHostExtern` (`rules/kinds/signature-kinds.ts:89`)
  sees a host extern. Fix: the project loader (`src/project/`) maps a path that is a std module's
  source to that std module, or refuses it with a message. S.
- Related: B113 (std diagnostics as a whole).

### B139 · an unreduced type `match` isn't bounded by its cases
- Category: checker (type algebra). Status: open:
  ```
  type Num<T> = match T: case String: Int; case _: Int
  fn d<T>(x: Num<T>) -> Int: x                 # 5001 Expected Int, found Num<T>.
  type Elem<T> = match T: case Array<infer E>: Int; case _: String
  fn c<T>(x: Elem<T>) -> String: `${x}`        # 5060
  ```
- Spec: §4.6 (06-type-aliases.md line 54) says an unreduced use is "opaque and equal only to the same
  alias", so today's behaviour matches the spec text; the type-algebra design 1.2 says bounded.
  **Question:** does an unreduced type `match` fit the union of its cases' types (each `infer`
  variable at its bound), for fitting and member/template lookup? **Recommend yes**: TypeScript's
  constraint of a conditional type is the union of its branches; least surprise. Add to §4.6.
- Fix: `TypeRules.boundOf` (`checker/wiring/program/program-type-rules.ts`) gains the `match` case
  from case types computed without on-demand resolution (the cycle the tracker describes for
  recursive matches: cut at a recursive case by bounding it as unbounded, deterministically). M.

### B142 · stable keys tie across segments
- Category: checker (determinism). Status: open by code:
  `checker/types/algebra/keys.ts:70` spells `${name}@${segment.kind}:${from}`, which ties two
  declarations of one name at one offset in two segments.
- Fix: a seam passing the owner's qualified name into `stableKeyOf`. S.

### B145 · a type parameter meets the implicit `DataKind<Never>` bound
- Category: checker (marks/kinds). Status: open:
  ```
  extern live struct Socket
  trait Tag {}
  struct W<U> { k: U }
  fn f<S: { k: Tag }>(s: S) -> Int: …
  fn h<U: Tag>(w: W<U>) -> Int: f(w)            # passes
  live fn caller(w: W<Socket>) -> Int: h(w)     # passes: f holds live data unjudged
  fn direct(w: W<Socket>) -> Int: f(w)          # 5134 "doesn't meet DataKind<Never>" (correct)
  ```
- Spec: §9.2 (02-mark-parameters.md "Transparent generics" vs "What a type parameter computes has
  its bounds' kind"). **Question:** does an unbounded type parameter meet an implicit
  `DataKind<Never>` (simple) bound? **Recommend no**: a type parameter meets a `DataKind` only where
  its own bounds imply it (as Rust's `T: Send` never follows from nothing); `h` then writes
  `U: Tag & DataKind<Never>` or its own mark. Late re-check at instantiation is the C++-template
  alternative, rejected for late errors.
- Fix: `lackedKind`'s reading of an unbounded parameter as simple aligns with `mayBeOfKind`. M.

### B156 · witness search depends on its site
- Category: checker. Status: open by code: `resolution/conformance/trait-objects.ts:61–63` retries
  at `hostSite(searchSite(checker))` when the plain search fails.
- Fix: the `Sendable` implied by `Encodable`/`Decodable` is added where the goal is asked (root
  goals, instantiation sites), the search site-free; drop the retry. M.

### B170 · meets and constrained parameters into a struct type naming their fields
- Category: checker (fitting). Status: **half fixed**. `fn b<U: struct { x: Int }>(u: U) -> Int:
  take2(u)` with `take2<T>(v: { x: T })` now checks. Still refused:
  `fn a<U: { x: Int }>(u: U & { y: String }) -> Int: take(u)` with
  `take<T>(v: { x: T, y: String })` → `5002 No 'take' takes (U & { y: String })` (also with
  `take<Int>`). Reading `u.x` and `u.y` works; `U & { x: Int, y: String }` fits.
- Fix: fitting into a struct type reads a meet's fields from all members (the shape's fields of `U`
  plus the struct member's). M. Maybe a spec check: whether `U & { y: String }` (a struct type, not
  a shape, in a type site) is inhabited for a `U` with field `x`; if struct types are exact it is
  empty and the call is rightly refused, with a worse message.

### B176 · a misfit through an emptied meet names `Never`
- Category: checker (diagnostics). Status: open:
  `fn f<T>(x: T & (Int,), y: T)`, `f(1, (2,))` → `5001: Expected Never, found Int.`
- Fix: tracker's lean (b): a meet emptied by instantiation keeps an operator spelling
  (`aliasedAs {kind: 'operator'}`) so `typeText` shows `Int & (Int,)`. M.
- Related: design I1/I5 (misfit explanation paths, "say what is open").

### B185 · literals settling before a conversion is known
- Category: checker (literals/conversions). Status: open, all four:
  ```
  fn only<T>(x: T - 0, y: T)            only((1,), 2)  → 5001 Expected Int - 0, found (Int,)
  fn f(d: ((Int,), Int) - ((0,), 0))   f((1, 2))      → 5001 … found (Int, 2)
  fn h(d: (Int | String) - (0 | ""))   h((if k: 1 else: "a",)) → 5001 + 5001 Int/String
  fn m(self: ((Int,), Int) - ((0,), 0)) (1, 0).m()    → 5214
  ```
- Fix: as the tracker says (refit the waiting relation once `T` is fixed; an element built through
  its guide advised as the whole). L; touches `fitting/fit/literal-advice.ts`,
  `resolution/applying/argument-fit.ts`.

### B189 · variadic witness vs direct boxing
- Category: checker. Status: **fixed** on main: the verification.md repro (`direct(s: S) ->
  any(Source<Int?>): s` with `fn read<...P>(self: S, ...args: P) -> Int`) checks clean. Commit not
  pinned (no log message names B189). Close with a conformance test.

### B191 · repeated-trait inference depends on member order
- Category: checker (inference). Status: open, now on the **argument's** member order:
  ```
  trait Conv<T> { fn conv(self: Self) -> T }
  fn pick<X>(v: Shared<any(Conv<(X, Bool)>) & any(Conv<(Int, Int)>)>) -> Int: 1
  pick(v) with v: Shared<any(Conv<(Int, Int)>) & any(Conv<(String, Bool)>)>   → 5100
  pick(v) with v: Shared<any(Conv<(String, Bool)>) & any(Conv<(Int, Int)>)>   → clean
  ```
- Root: a failed tuple-prefix binding leaks to the next candidate in `equalConstraints` (AGENTS.md
  "Probes do not mutate"). Fix: isolate each candidate's bindings (transactional probe), or match
  the meet's members order-free. M.
- Related: B190 (closed), B106.

### B196 · `const timer = time.delay(1s)` checks in simple code
- Category: checker (marks). Status: open:
  `fn a(): const timer = time.delay(1s); ()` → clean; `_ = time.delay(1s)` and a bare call → 5613.
- Spec: §9.2 Settling: "an async head's kind nothing bounds is the calling code's"; "one a variable's
  initializer leaves to the variable's uses settles by them". An unused `const` gives no bound, so
  the caller's (simple) kind applies → 5613 for all three. No decision needed; a clarifying clause
  ("a variable no use bounds settles as nothing bounds it") helps.
- Fix: the variable-settled mark falls back to the calling code's kind. S–M.

### B200 · lambda inherits `ista` from a simple disposable
- Category: checker (marks). Status: open:
  ```
  shared struct D<M: Persistence = Never> { f: Fn<(), Unit, M> }
  M fn dispose<M: Persistence = Never>(self: D<M>): self->f()
  M fn mkD<M: Persistence = Never>(esc f: Fn<(), Unit, M>) -> D<M>: new D<M>{f}
  fn nothing(): ()
  ista fn host():
    const f = fn(): mkD(fn(): nothing())
    const g: fn() -> D<Never> = f   # 5001 … found sendable ista fn() -> D<Never>
  ```
  `mkD<Never>` checks clean.
- Fix: the lambda's mark comes from the kinds its body handles at the settled `M` (§6.4), not the
  enclosing `ista`; the `dispose` candidate's mark is read after `M` settles. M.

### B202 · cycles through a callback giving back a weakly-watched target
- Category: checker (lifetimes). Status: **partly fixed**. Now caught: a closure passed straight
  (`install(target, fn(): weak.deref())`), relayed through a forwarding fn, and a joined `f` called
  in the same body (`target->next = f()`, 5720). Still missed:
  ```
  install(target, if flag: fn(): weak.deref() else: fn(): none)       # no diagnostic
  const f = if flag: fn(): weak.deref() else: fn(): none
  install(target, f)                                                   # no diagnostic
  viaField(target, Cb{make: fn(): weak.deref()})  # fn viaField(t, c: Cb): install(t, c.make)
  ```
- Fix: decided (A) in the tracker: a "may give back a watched value" fact on function values that
  survives joins, fields and parameters. L.
- Related: B87 (same fact for globals).

### B208 · assigning a literal to a `let` of a literal union doesn't narrow
- Category: checker (narrowing). Status: open, but it **matches the spec text**: §11.3 Narrowing,
  "An assignment teaches its value's type widened as a `let` widens it (§7.1), of the members of the
  declared type it may land in": `"a"` widens to `String`, which lands in every member of
  `"a" | "b" | "c"`. Observed: `let x: S = "a"; if x == "c"` and `x is "c"` are never decided,
  even with no reassignment; an enum `let y: E = E.A` then `y is C` gives 5421 (variant facts),
  while `y == E.C` does not.
- **Question:** does a literal assigned to a `let` whose declared type holds literal members
  narrow to that literal? **Recommend yes**: widening exists so later assignments may take any
  value of the base, but a declared type already governs those; TypeScript narrows
  `let x: "a"|"b"|"c" = "a"` to `"a"`. Rule: widen to the base only where the declared type holds
  the base. Secondary: should `==` with a variant decide as `is` does? Recommend yes (one rule).
- Fix: assignment-narrowing in the flow facts. S–M.

### B217 · speculative type-argument parse discarded on any error
- Category: parser (editor-visible). Status: open: `echo<String.>("hi")` → 5503, 5001 "found
  Bool", 2001; `case Box<Int.>{value}` → 4000, 2001 ×3, 5001.
- Fix: one rule for "`<` starts type arguments" shared by `postfix.ts` and `patterns.ts`, and a
  speculation that keeps an accepted attempt's diagnostics. M.

### B227 · arity misfit hidden behind generic overloads
- Category: checker (overloads). Status: open: `fn v<T>(f: fn(T) -> Int)` +
  `fn v<U>(f: fn(U, U) -> Int)`, `v(fn x: 1)` → `5003 Several 'v' take (_)`; alone,
  `w(fn x: 1)` → `5100 Can't infer 'U'`.
- Fix: lambda arity is an applicability filter before inference (a one-parameter lambda can't fit
  `fn(U, U)`), and the single-candidate report names arity. M.
- Related: B239 (same "which candidate failed and why" layer), design I3 (arity step `takesCount`
  for named function values; reuse it for lambdas, no second filter) and I5 (5100/5507 wording).

### B232 · overlap 5141 never reported for an imported trait
- Category: checker (coherence). Status: open: `import helper, Describe from './lib'` plus two
  overlapping `describe` union functions → clean; the same with a local trait → 5141.
- Fix: `checkWitnessOverlaps` reads every trait the program declares, not the site's
  `visibleTraits`. S.

### B235 · branch tails default before a body exit joins
- Category: checker (exit outcomes). Status: open for an inferred result only:
  ```
  fn parse(s: String) -> Result<Int, String>: Ok(1)
  fn f(s: String):
    _ = parse(s)?                     # 5405 '?' would return an Err of String … holds Error
    if s == "": Ok(1) else: Ok(2)
  ```
  With `-> Result<Int, String>` written, clean.
- Fix: the body's exits (`?`) join the result's producers before branch tails settle their
  defaults. M.
- Related: B236/B238 (producer linking), §4.3 "Agreeing values".

### B236 · collection-literal items don't link as producers
- Category: checker (agreeing values). Status: open:
  `const z = if k: [Result.Ok(1)] else: [e()]` → 5005 (`e() -> Result<Never, String>`), while
  `if k: Result.Ok(1) else: e()` checks. Also observed: `if k: o() else: e()` (closed
  `Result<Int, Never>` vs `Result<Never, String>`) → 5005, `[o(), e()]` → 5301.
- Spec: §4.3 Agreeing values names branches and results for producer linking, not items.
  **Question:** do a collection literal's items, and the items nested in branches, link as
  producers? **Recommend yes** (items are "several values taking one type", already under
  agreeing values). Secondary: does the join of two closed instantiations of one covariant type
  take pointwise joins (`Result<Int, String>`)? Recommend yes (Kotlin/Scala lub); that is what
  makes B238 reachable.
- Fix: M.

### B238 · closed covariant fit needing a conversion crashes lowering
- Category: lowering. Status: can't tell: unreachable from source while B236 refuses first (see
  `[o(), e()]` → 5301 above). Fix with B236, adding the lowering conversion. M.

### B239 · overload pollution reports a bare 5002
- Category: checker (overloads). Status: open: with `take(p: P, k: Int)` and
  `take(s: String, b: Bool, c: Bool)`, `take(P{n: 1}, "x")` → `5002 No 'take' takes (P, String).`;
  a lone `only(p: P, k: Int)` → `5001 Expected Int, found String` at the argument.
- Fix: when exactly one candidate is plausible (arity/named arguments fit), report its own
  failure; otherwise list candidates with their first misfit (Swift/Rust style). M. Unblocks
  moving try/catch `op_call` rows out of the private std module.
- Related: B227.

### B242 · a mapped entry over a member parameter is the error type, silently
- Category: checker (mapped types). Status: open:
  `struct F<K in "a" | "b"> { m: { [P in K]: Int } }` checks; `fn f(x: F<"a">) -> Bool: x.m` also
  checks (error type swallows the misfit).
- Spec: §5.2 Mapped struct types is silent. **Question:** is `[P in K]` over a member parameter an
  error (5135) or a one-field struct with an opaque key? **Recommend 5135 now** (simple, nothing
  reads such a field in the generic body); an opaque-key reading (TypeScript allows `{[P in K]: V}`
  over a generic key) can come later if wanted.
- Fix: report 5135 for mapped entries (`key-types.ts` `isKey` member-parameter branch). S.

### B243 · widening breaks a `within` bound over literals
- Category: checker (widening). Status: open:
  ```
  type Status = "draft" | "done"
  struct Box<T: Status> { s: T }
  const xs = [bD(), bD()]                       # Array<Box<String>>, no error
  const y: Array<Box<"draft">> = xs             # 5001 … found Array<Box<String>>
  ```
- Fix: `widenedChildren`'s nominal case doesn't widen an argument past its parameter's bound; a
  new `TypeRules` read of a declared parameter's condition, substituted against the other
  arguments. M.

### B245 · "mark" and "kind" punned
- Category: refactor + spec naming. Status: open: spec prelude (19-standard-library/01-prelude.md
  line 31) `gives Kind: Persistence = Never` in `Fn`; code `simpleKind = neverType`
  (`types/type/functions/code-kinds.ts:25`), `isSimpleKind`, `kindSlotOf`
  (`function-qualifiers.ts:105`), `marksMeeting`, `boundMarksOf`; 29 files use those names.
- **Question:** spell `Fn`'s slot `Mark`? **Recommend** `Fn<…, gives Mark: Persistence = Never, …>`
  (free since the `Mark` type is gone); consider `DataKind<M>`, whose argument is a mark too.
- Fix: spec edit, then one rename sweep with `tsm rename`. M.

## Grouping suggestions

- **G1 lifetimes, "what a function value may give back"** (L): B202, B87. One fact on function
  values surviving joins/fields/parameters, covering weakly-watched values and globals. Same
  subsystem as design P1a (W1–W4; W2's `reachOf` of `any` touches B87's `any(Homed)` case).
- **G2 inference, overloads and agreeing values** (L): B106 (quick win), B191, B185, B176, B235,
  B236 + B238, B227 + B239. Sub-phases: (a) overload diagnostics B227+B239 with design I3/I5;
  (b) producer linking B235/B236/B238; (c) ordering B106/B191; (d) literal conversions B185; B176
  with I1/I5's misfit work.
- **G3 type algebra and conformance** (M): B139 (spec), B170, B243, B242 (spec), B232, B156, B142.
- **G4 field defaults** (M–L): B100 + B101 (lazy per-field layout), then B99. Adjacent to P1b.
- **G5 marks and kinds** (M): B145 (spec), B196, B200, B245 (spec + rename sweep).
- **G6 narrowing** (S): B208 (spec).
- **G7 editor and parser** (M): B19, B26, B217.
- **G8 std tooling and package** (S–L): B113, B114 (S each); B7 (L, with `istalang/compiler`).
- **G9 docs** (M): B14, after the spec decisions land (some fences may then check).
- **G10 infra/perf** (M): B30, B71 (re-measure or drop).
- **Close now**: B189 (fixed; add a regression test).

Spec decisions to put to the human together: B139, B145, B208, B236 (two questions), B242, B245;
B196 and B170 need only a clarifying sentence or a check.
