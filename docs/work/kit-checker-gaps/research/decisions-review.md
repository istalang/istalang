---
description: second-witness review of every Recommended answer in spec-decisions.md (the close-without-change lines and D1–D29), each tested for contradictions, fit with the language's design and peer-language surprise, then classified clear-default, clear-alternative or borderline; read before answering or amending spec-decisions.md
status: active
last_updated: 2026-12-17
---
# Review of spec-decisions.md's Recommended answers

A second witness, not an instruction: validate each point yourself before acting on it. Checked
against the spec (`docs/spec/`), the triage files, the checker's catalogs and probes run on `dist/`
(main `f768a0405`) from a scratch dir.

Tests: (1) contradicts nothing (spec rule, another answer, behaviour code relies on); (2) fits the
language's established choices; (3) intuitive to TS / Rust / Go / Swift developers.

## Summary

| id | class | one line |
|---|---|---|
| Close-without-change (all 20) | CLEAR-DEFAULT | each states main's behaviour, which matches the spec or a peer; notes on Qp3i-5, Qp3i-19 below |
| D1 | CLEAR-DEFAULT | every peer leaves a loser's channel untouched; "consumed" loses data silently |
| D2 | CLEAR-DEFAULT | makes the `select` form agree with the awaited form (one rule); Rust `select!` drops the same way |
| D3 | CLEAR-DEFAULT | §12 forbids catching panics outside `isolate`; the alt would contradict it |
| D4 | CLEAR-DEFAULT | all peers show the await chain; a trace depending on an earlier wait is the surprise |
| D5 | BORDERLINE | `!` pairs with `?` (already on both) vs an explicit method; lean default |
| D6 | BORDERLINE | one generic `Comparable` rule (Swift/Python) vs NaN propagation (JS/Go); lean default |
| D7 | CLEAR-DEFAULT | Float text already follows Kotlin/Python (`1.0`), which print `-0.0`; round-trip |
| D8 | CLEAR-DEFAULT | silently dropping an offset is the worst option; Java/chrono refuse |
| D9 | BORDERLINE | exact round trip (same principle as D7) vs strict RFC 3339 text; lean default |
| D10 | CLEAR-DEFAULT | every peer accepts both orders; `decimal` already does |
| D11 | CLEAR-DEFAULT | every peer has them; state `d / n` truncates toward zero and panics on 0, like `div` |
| D12 | CLEAR-DEFAULT | spec already says "as JavaScript does"; split without groups because `Array<String>` can't hold `undefined` |
| D13 | CLEAR-DEFAULT | one shape per name; also decide negative `from`: today strings clamp it to 0 (JS), against the language's count-from-end index rule |
| D14 | CLEAR-DEFAULT | §4.6 already gives an unreduced `match` its cases' kinds; types should follow; TS does |
| D15 | CLEAR-ALTERNATIVE | report every statically empty written meet where written (`Int & String` too), not this case alone |
| D16 | CLEAR-DEFAULT | TS narrows exactly so; the declared type already governs later assignments |
| D17 | CLEAR-DEFAULT | items are "several values taking one type" by §4.3's own words |
| D18 | CLEAR-DEFAULT | pointwise join on covariant parameters is the standard lub (Kotlin/Scala) |
| D19 | CLEAR-DEFAULT | frame it as §4.3's existing "a literal stays open until what it goes into settles it"; the TS peer claim is wrong |
| D20 | CLEAR-DEFAULT | conservative error now, extension later; no use case for opaque keys |
| D21 | CLEAR-ALTERNATIVE | an error in 5892's family (distribution makes a top-level union pattern unmatchable), not a new warning |
| D22 | CLEAR-DEFAULT | Rust `'static` / Swift `@escaping` in protocol signatures; §6.1 already trusts natives' words |
| D23 | CLEAR-DEFAULT | the weak-self idiom of every peer; kept conservative |
| D24 | BORDERLINE | general callee-reach rule vs keeping today's conservative rule until a flipped verdict is reproduced; lean default, gated on a repro |
| D25 | CLEAR-DEFAULT | reuses B202's decided fact; Alt (A) over-rejects common app state |
| D26 | CLEAR-ALTERNATIVE | require the `clone` in every mark: §7.2 counts unseen calls as writers and "may ask for a clone that costs nothing, never miss one" |
| D27 | CLEAR-DEFAULT | a bound is met only through bounds (§8.1); Rust's `Send` alike; late errors rejected |
| D28 | CLEAR-DEFAULT | §9.2 already implies it; Rust `#[must_use]` futures / TS no-floating-promises agree |
| D29 | CLEAR-DEFAULT | "one representation per meaning, no punning": a slot holding a mark is named `Mark` |

## Close without change

All twenty are CLEAR-DEFAULT: each records behaviour main has, consistent with the spec's existing
choices. One line each on what was checked; notes where something needs saying.

- **Qp3a-1** named lambda: correct (§6.4); JS named function expressions are the twin.
- **Qp3d-1** nominal → anonymous struct: matches §5.2 and Go's assignability of identical struct
  types; reverse stays nominal (Swift/Rust have no anonymous structs).
- **Qp4d-2** getter written twice: fine; just fix the message's "proposal 22" citation.
- **Qp3f-1** `case Never` → 5422 warning: matches every other unreachable value case. See D21 for why
  the *type*-`match` analogue is an error (different family, 5892).
- **Qp3i-1** built-in `==` for `includes`: Rust/Go/Swift agree; JS's `includes` (SameValueZero) is
  the outlier, and a second equality would be a double standard.
- **Qp3i-5** NaN keys accumulate: Go behaves exactly so. Note for the spec text: entries keyed by NaN
  can never be read back or removed; one clause saying so warns durable code that would leak them.
  Refusing `Float` keys (Rust) is the only real alternative and is a far bigger change.
- **Qp3i-2 / Qp3i-3** call order, comparator sign, stability: every peer. "Unchanged after a
  panicking comparator" is only observable through `runtime.isolate` (§12); fine to state.
- **Qp3i-4** primitives not `Disposable`: no peer makes integers disposable.
- **Qp3i-6** `..5 by -1`: the only reading consistent with iteration.
- **Qp3i-8** `d == 1`: refusing it while `d + 1.5` is accepted would be the double standard; Swift
  and Python accept.
- **Qp3i-10** zone ids not link-resolved: deterministic across hosts' tzdata, which a durable map
  key needs; Java `ZoneId` agrees. Temporal's `equals` does resolve links, so TS developers using
  Temporal may be surprised: the spec sentence should say "links stay distinct" explicitly.
- **Qp3i-12** hex either case: Go/Python/Node/Rust all accept both.
- **Qp3i-14** trim set and `{}` counter: Rust's `format!` rule; the code-point list keeps a re-run
  segment stable across Unicode versions.
- **Qp3i-16** futures edges: matches JS (`all([])`, `allSettled([])`, `any([])`); `race([])`
  panicking beats JS's forever-pending.
- **Qp3i-18 / 20 / 21 / 22**: statements of what main does; Qp3i-20 as one sentence is right (DRY).
- **Qp3i-19** JSON numbers: Go and serde_json refuse overflow and round underflow to 0. Note with
  D7: `json.parse<Float>("-0.0")` also reads `+0.0` today (probed), and encode writes `0`. That is
  JSON being consistent with itself (JS's stringify drops the sign too), but the spec should say
  "the sign of a zero is not kept" rather than only "`-0` reads as `0`", so D7's round-trip promise
  isn't read as covering JSON.
- **Qp2-1** `at`: confirmed §19.3 makes `at` count negative indices from the end, exactly JS's `at`.

## Decisions

### D1 · losing `select` receive — CLEAR-DEFAULT
(1) Fixes a contradiction (§15.1 "at once" vs §15.3 "a losing receive consumes nothing") in the
direction §15.3 states. (2) "Visible persistence" and a durable message primitive can't silently
drop messages. (3) Go `select`, CML, kotlinx `onReceive`, tokio cancel-safe `recv` all leave it. The
alternative is what B651 shows going wrong.

### D2 · winning case's call argument — CLEAR-DEFAULT
(1)(2) The same call awaited already releases at the call's end; the recommendation makes the
`select` form agree (one rule, "predictable disposal"). (3) Rust's `select!`: an async fn's future
owns its arguments and drops them as its body ends. The alternative makes the closure form the
odd one out.

### D3 · `rpc` handler panic — CLEAR-DEFAULT
The original alt (`Err unanswered`) requires catching a panic, which §12 forbids outside
`runtime.isolate`; caller and handler are one instance, so nobody is left to receive it. Erlang and
Go `net/rpc` agree.

### D4 · trace after `await` — CLEAR-DEFAULT
V8 (`at async`), .NET, Python and Rust all show the await chain; a trace whose depth depends on
whether a wait happened earlier is the surprise, and durable workflows panic mostly after waits.
The un-awaited-future rule is the natural boundary.

### D5 · `!` on a `Result` — BORDERLINE (lean default)
- For `!`: `?` already works on both carriers (Rust's symmetry), today's `!` on a `Result` is a
  silent trap (5406, the value stays a `Result`), and it removes five copies.
- Against: Swift/Kotlin/TS `!` are nullable-only (TS's is not even a runtime check); Rust spells
  it `.unwrap()`. `!` is warned at every use (5411), so moving tests from `assertOk` (silent) to
  `!` puts a warning on every test unwrap: decide whether 5411 is off in test modules.
- ```ista
  const n = Int.parse(s)!         # (a) default
  const n = Int.parse(s).value()  # (b) method; then `!` on a Result becomes an error naming it
  ```
- The spec must also say what `!` does on `Result<T, E>?` (try/catch refuses that type, §12) and
  what message a non-`Error` `E` panics with.

### D6 · `min`/`max`/`clamp` and NaN — BORDERLINE (lean default)
- Default: one generic `Comparable` rule in `.ista`; Swift's generic `min` and Python's `min` give
  exactly main's order-dependent results.
- Against: JS `Math.min` and Go `math.Min` propagate NaN; Rust `f64::min` ignores it. So
  `min(NaN, 1.0)` vs `min(1.0, NaN)` differing will surprise TS/Go users.
- A Float-only overload is a legitimate second rule (Float isn't totally ordered), not a double
  standard, but it costs a special case for a value most code never meets. Lean: state today's,
  with the corrected examples.

### D7 · `-0.0` prints `-0.0` — CLEAR-DEFAULT
Float text already follows Kotlin/Python/Java (`1.0`, `0.0`), not JS (`1`, `0`); those all print
`-0.0`, and `Stringable`/`Parsable` should round-trip. Note `math.round(-0.4)` gives `-0.0`, so user
text can show `-0.0`, as in those languages. JSON: see Qp3i-19's note.

### D8 · strict `DateTime.parse` — CLEAR-DEFAULT
Java `LocalDateTime.parse` and chrono's `NaiveDateTime` refuse offsets and bare dates; silently
dropping meaning is the worst choice for a durable value, and `Time.parse` is already strict.
Hosts sending `…Z` text into a `DateTime` already fail, so offsets failing too is consistent.

### D9 · seconds offsets in `format(z)` — BORDERLINE (lean default)
- Default: exact round trip everywhere, the same principle as D7; Java's `OffsetDateTime` writes
  and reads `+00:53:28`.
- Alt: output stays valid RFC 3339 / ISO 8601 (neither allows seconds in an offset), as Temporal
  rounds. Only pre-1900 local-mean-time instants are affected, where interop rarely matters.
- `berlin1890.format(berlin)`: `…+00:53:28` (default) vs `…+00:53`, parsing back 28 s off.

### D10 · `n * d` — CLEAR-DEFAULT
Kotlin, Swift, Rust, Go accept both orders; `decimal` already declares the mirrored operator.

### D11 · `time` subtraction — CLEAR-DEFAULT
Every peer has `t - t`, `t - d`, `d - d` and negation (`Duration` is a signed `Int` of ms here, so
`-d` is meaningful). Spec note: `/` on `Int` gives a `Float` in Istalang (`7 / 2` is `3.5`), so say
explicitly that `d / n` truncates toward zero at the millisecond (as Rust/Go/Swift do) and panics on
`0`, as `div` does. The "only `t - t` and `d - d`" alt leaves `t - 1h` written as `t + -1 * 1h`.

### D12 · regex replacement / split — CLEAR-DEFAULT
The spec already says "as JavaScript does" and main does exactly JS (re2js); the original alt needs
our own expander and diverges from JS. `split` without groups differs from JS (`"a,b".split(/(,)/)`
gives `["a", ",", "b"]`), so state it; Go/Rust/Java agree and `Array<String>` can't hold `undefined`.

### D13 · `from` on `indexOf`/`lastIndexOf` — CLEAR-DEFAULT
One shape per name for both `String` and `Array` (JS's signatures). The `-1` sentinel is why a
slice-and-add workaround is awkward, so dropping `from` is worse. State negative `from`: the
language's index rule ("a negative index counts from the end", §19.3) for both, which is JS's
`Array` behaviour. Today `"abcabc".indexOf("a", -2)` gives `0` (probed): it clamps, as JS
`String.indexOf` does, against the language's own index rule, so the decision must pick one and
change the other (lean: the index rule, as `Array` will need it).

### D14 · unreduced type `match` bounded by its cases — CLEAR-DEFAULT
§4.6 "Kinds" already says an unreduced use "may be any of its cases' types … so its kind is theirs";
fitting and lookup following the same union is consistency, not a new idea. TS's deferred
conditional type relates through its branches. Only accepts more.

### D15 · `U & { y: String }` — CLEAR-ALTERNATIVE
Exactness making the meet empty is right (§8.5, and the 5882 rule for `{ x: Int }`). But reporting it
"at the parameter" for this case alone is a double standard: probed, `fn e(x: Int & String)` and
`fn g(x: { x: Int } & { y: String })` check clean today, refused only at a call as "Expected Never".
- **Better:** one rule, "a written meet empty for every instantiation is reported where written",
  covering `Int & String`, two struct types, and this one, with the suggestion
  `U & { x: Int, y: String }`. B176's operator spelling then fixes the call-site message.
- TS reduces such meets to `never` silently; a diagnostic is kinder and is the same "statically dead"
  family as D21.

### D16 · literal narrowing on `let` assignment — CLEAR-DEFAULT
TS narrows `let x: "a" | "b" | "c" = "a"` to `"a"` the same way; the declared type, not widening,
already governs later assignments. Probed: `y is C` gives 5421 while `y == E.C` doesn't, so "one rule
for `==` with a variant" removes a real inconsistency.

### D17 · collection items as producers — CLEAR-DEFAULT
§4.3's "several values taking one type" already describes items; TS/Kotlin infer element types
across literals. Only accepts more.

### D18 · pointwise join of covariant instantiations — CLEAR-DEFAULT
The standard least upper bound (Kotlin, Scala); it is what §4.3's branch example
(`Result<Int, String>`) already promises one level up. The "annotate" alt is friction for no gain.

### D19 · fresh literal widening an invariant part — CLEAR-DEFAULT
Sound (nothing else holds the value), and it already matches §4.3's principle that "a literal is
typed by what its value goes into … it stays open until the type the whole goes into settles it".
Word the spec edit that way (a fresh literal stays open through a join) rather than as a variance
exception. Two notes: extracting the literal into a `const` first fixes its type and brings the
error back (§4.3 already accepts that for `[[1], [2.5]]`); and the Peers line is inaccurate:
TS gives `Map<"a", number> | Map<"b", number>`, a union, not a widened map.

### D20 · mapped entry over a member parameter — CLEAR-DEFAULT
An error now, extensible later, beats a silently swallowed misfit; no known use for opaque keys.
Matches the conservative default the lifetimes work adopted.

### D21 · top-level `infer V | None` case — CLEAR-ALTERNATIVE
The diagnosis is right (§4.6: unions distribute, and "a variable standing beside other members
binds what the type has beyond them" can never hold for one member). But the checker already has
this exact situation for `exactly U`: **5892, an error**, "a union subject is matched member by
member … match a one-element tuple, `match (T,)`". A new *warning* for the `infer` form is a second
answer to one problem.
- **Better:** extend 5892 to every top-level union pattern that distribution makes unmatchable
  (`exactly U`, `infer V | None`, …), an error with the same `match (T,)` suggestion. No one writes a
  dead case on purpose, and the TS users who expect it to match need the stop, not a warning.
- 5893 (a case an earlier case covers) and 5422 (value patterns) stay warnings: those are redundant,
  not misread.

### D22 · `esc` in requirements and function types is a claim — CLEAR-DEFAULT
Rust (`'static` in trait bounds) and Swift (`@escaping` in protocol requirements) make signatures the
contract a generic body relies on; §6.1 already trusts natives' words, and `unseenGiven`'s banner
lists both callee kinds. Errors offer `esc` as the fix.

### D23 · `deref()` local not outliving an `await` — CLEAR-DEFAULT
Swift `guard let self`, Rust `Weak::upgrade`, JS `deref()`; restricted to the one conservative case,
which keeps §16's "a call releasing its own future runs on" testable.

### D24 · transients a future holds — BORDERLINE (lean default, gated)
- Default: callee reach (the `#callees` table exists) is the general rule; a std-only rule would be
  a double standard, and import-dependent verdicts break local reasoning. Unseen calls (function
  values, `any(Trait)`) must still reach every transient.
- Against: the triage found **no** repro of a flipped verdict, and today's rule ("every future holds
  every transient") is exactly the simple conservative rule the lifetimes work prefers.
- Lean: adopt the rule in the spec, but do the checker work only when a flipped verdict is
  reproduced (file it as debt with that trigger).

### D25 · unseen code giving back a global — CLEAR-DEFAULT
One mechanism (B202's decided "may give back" fact) extended by one value ("a global") is cheaper
than a second mechanism; Alt (A) over-rejects writes into results that are `ista const` app state,
which durable programs do constantly. The `any(Trait)` part reads the program's witnesses, which
`unseenGiven` already does for requirements; the stated workaround (write where the global is named)
covers what remains.

### D26 · 5230 and the function's mark — CLEAR-ALTERNATIVE
One rule for every mark is right; its direction is wrong. §7.2 counts "state behind a handle …
which code running meanwhile (a call nobody sees …) may change" among the holders, and says "it may
ask for a `clone` that costs nothing, never miss one". In the repro, `item.name()` and `held.name()`
are calls nobody sees running while `held` and the kept `Keeper` both hold the value, in both
marks. So the unmarked 5230 is §7.2 as written, and the `ista async` silence is the bug.
- **Better:** the Alt, require `clone(held)` in every mark (O(1), quick fix exists).
- The Recommended's reason, "copy-on-change already keeps both holders apart", is the copy §7.2
  exists to make visible, so the stated reason argues against "visible copies" itself.
- If the human wants fewer clones here, it should come from teaching the checker that a fresh,
  unshared handle can't be written by unseen code, not from dropping the demand by fiat.

### D27 · type parameter and implicit `DataKind<Never>` — CLEAR-DEFAULT
§8.1: a type parameter meets a bound only through its own bounds; Rust's auto-trait `Send` works the
same way in generic code (`W<U>: Send` needs `U: Send`). "Transparent generics" (§9.2) is about
handling values, not satisfying bounds, so no contradiction. Re-checking at instantiation means late
errors, which the language avoids everywhere else. The diagnostic should offer
`U: Tag & DataKind<Never>`.

### D28 · unused `const` timer in simple code — CLEAR-DEFAULT
§9.2 Settling already implies it ("an async head's kind nothing bounds is the calling code's");
`_ = …` and a bare call already give 5613, so the `const` form agreeing is one rule. Rust
`#[must_use]` futures and TS's no-floating-promises flag the same thing.

### D29 · `Fn`'s `Kind` slot renamed `Mark` — CLEAR-DEFAULT
"One representation per meaning; no punning" (AGENTS.md); the name `Mark` is free. The code sweep is
mechanical (`tsm rename`). "Consider `DataKind<M>`'s argument" is open-ended: either decide it now
or drop the clause.

## Root causes

- **Answers stated as one-off rules where a rule family already exists.** D15 (empty meets: only
  this shape), D21 (a new warning beside 5892) and D26 (accepting because of a mark-free argument
  that §7.2 rejects) each answer the instance rather than finding the existing family first. The
  check before recommending: "which diagnostic or rule already covers this situation, and does the
  answer extend it?"
- **Recommendations judged against peers, not against our own spec text.** D26 and D19's peer line
  rest on a reading of other languages; the deciding text was in §7.2 and §4.3.
- **Precision work without a repro** (D24): the lifetimes work already learned to prefer the
  conservative rule until a real program pays for it.
