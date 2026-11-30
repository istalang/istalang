---
description: pass-1 triage of tracker rows B139–B219 (Behaviour and correctness, lines 266–298)
owner: tech-lead
status: active
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage, research]
---

# Pass 1 — Behaviour and correctness, B139–B219

Repros live in `/tmp/p1-6b/*.ista`, checked with `node dist/cli/main.js check|run|fmt` on main at `cfe38cc37`.

| id | bucket | importance | loc | confidence | evidence (paths, symbols, repro result, commits) | fix or reason (one line) |
|---|---|---|---|---|---|---|
| B139 | EASY | mid | +20 | mid | `checker/wiring/program/program-type-rules.ts:250` `boundOf` switches on `keys`/`field` only; `default: return` for `match` (`MatchType`, `types/type/computed-types.ts:90`). 3c3cb24fc closed only `S[K]`; design doc 64da32bac still marks it open | Add a `match` case giving the union of its cases' result types (a case binding pattern variables bounded by their own bounds, or unbounded) |
| B142 | MEDIUM | low | +25 | high | `checker/types/algebra/keys.ts:53` `placed()` spells `segment.kind:offset`; the comment says the segment has no name; cc2154057 narrowed it | Pass the owner's qualified-name speller into `namedIdentities` through a seam from the program; only matters for budget-cap ties |
| B143 | EASY | low | -5 | high | `/tmp/p1-6b/b143.ista`: 5609 at `3:6` (the parameter) and again at `3:28` (the body's `s`); `rules/kinds/signature-kinds.ts` + `data-kinds.ts` both still report | The body rule skips a function the signature rule already reported (one report per function, §9.1) |
| B145 | MEDIUM | mid | +40 | mid | `/tmp/p1-6b/b145.ista` (the row's `f`/`h`/`W<Socket>` chain from a `live fn`) checks clean; `lackedKind` / `mayBeOfKind` (`types/traits/derived/data-kind.ts:152/52`) unchanged | Needs the spec decision the row names, then a parameter meeting an implicit `DataKind<"simple">` bound must carry it to callers |
| B147 | STALE | — | 0 | high | `/tmp/p1-6b/b147.ista`: `if c: [k1: 1] else: [k2: 2]` and `[[k1: 1],[k2: 2]]` check clean; assigning `m` to `Int` reports "found Map<String, Int>", which is Rule 11's type | Fixed by the later literal-widening work (e.g. 49967669b); close |
| B148 | EASY | low | +20 | mid | `/tmp/p1-6b/b148.ista`: `first(s)` still gives 5001 "Expected Shared<Box<A> \| Box<B>>, found Shared<Box<Int> \| Box<String>>" | In `inference/equal.ts`, an ambiguous union pairing gives no binding, so 5100 follows; add §8.1's unique-pairing rule |
| B156 | MEDIUM | mid | +10 | high | `resolution/conformance/trait-objects.ts:51-58` `memberWitnesses` still retries at `hostSite(searchSite(...))` after the plain search fails | Move the Sendable that codecs imply to root goals and instantiation sites, and drop the host-site retry |
| B162 | EASY | mid | +5 | high | `/tmp/p1-6b/b162.ista`: `x.0` reads, `case (p, q)` gives 5202 "takes apart 2 values, but the value is (Int, Int) & T"; `patterns/pattern-forms.ts:151`, `pattern-types.ts:117/277` still use `tupleElements(outerLayoutOf(…))` | Use the existing `laidOutTupleOf` (`types/traits/fields/field-reads.ts:164`) in the pattern code |
| B166 | MEDIUM | low | +30 | high | `/tmp/p1-6b/b166.ista`: `case 0` after `case Int` on `any(Shows)` and on `T` gets no unreachable warning | Key open-part exhaustiveness by base as well as by literal (sound today, only imprecise) |
| B170 | MEDIUM | mid | +40 | high | `/tmp/p1-6b/b170.ista`: `U & { y: String }` → `{x: T, y: String}` gives 5002; `U is struct { x: Int }` → `{ x: T }` gives 5001, with `T` written or inferred | Fitting into a shape reads the fields of a meet's parts and a parameter's struct constraint |
| B171 | EASY | low | 0 | high | 8 sites spell `.declaration.kind === 'TypeParameter'` (flow/build/expressions, annotations/placements, algebra/index, argument-homes, keyed-indexes, struct-keys, bodies/index, body-recursion); `typeParameterOf` at `types/type/index.ts:356` is beside it | Add one `isTypeParameter` predicate and replace the 8 spellings (fewer than the row's 10) |
| B172 | EASY | mid | +15 | mid | `/tmp/p1-6b/b172.ista`: `case any(Takes<T>)` on `x: Int` gives 5422 plus 5400; `isTestedNow` (`types/algebra/index.ts:333`) doesn't look inside an `any`'s constraints | `isTestedNow` treats an `any` whose constraints name an open parameter as tested per instantiation |
| B173 | EASY | mid | +10 | mid | `/tmp/p1-6b/b173.ista`: `y.a = 1` on `{ a: 1 }` then returning `y` gives 5001 "found struct { a: Int }"; the meet form gives 5153 plus 5001 | Flow keeps the field's written literal type when the written value fits it, instead of widening |
| B176 | EASY | low | +15 | mid | `/tmp/p1-6b/b176.ista`: `f(1, (2,))` gives "Expected Never, found Int." | The mismatch message prints the written type with the inferred arguments when the substituted type is empty |
| B178 | MEDIUM | mid | +40 | high | `/tmp/p1-6b/b178.ista`: the two overloads declare cleanly; `f("b")` gives 5003 | Same root cause as B180 (its row says so): judge joint satisfiability of both bound sets |
| B180 | MEDIUM | mid | +60 | high | `/tmp/p1-6b/b180.ista`: 5105 for both pairs (`struct{x:Int}`/`struct{x:String}`, struct/member union); `UseSite.meetingEveryBound` still assumes every bound | Replace the faked clash-trial arguments with one joint-satisfiability judgement over both bound sets, which also fixes B178 |
| B181 | EASY | low | +15 | mid | `/tmp/p1-6b/b181.ista`: `bounded(none)` gives 5100 "Can't infer 'T' for 'describe'" | The witness search's inference failure becomes an unmet bound (5101), since a union naming a parameter covers no member (`coveredUnion`, `declared-witness.ts`) |
| B182 | MEDIUM | mid | -20 | high | Int case fixed (`1.m()` and `m(1)` both run as 2). Still split: `"a".m()`→1 vs `m("a")`→2, and `(1,).n()`→1 vs `n((1,))`→2 (`/tmp/p1-6b/b182b.ista`). `readReceiver` still exists (`constructs/expressions/calls/method-receivers.ts:41`). The tuple-element part changed: both `(1,0).o()` (5214) and `o((1,0))` (5001) now fail, see B185 | Look the receiver up once, tested as `typedFits` tests it, and delete the syntax-read literal fallback |
| B183 | MEDIUM | low | 0 | mid | `types/type/literals.ts:52` `baseOf` returns its input for non-literals; `identity.ts` `memberHolding` does `base !== held`; 31 call sites | Split an optional `literalBaseOf` from the base-or-self operation and migrate callers that test identity |
| B184 | EASY | low | +10 | high | `checker/diagnostics/generics.ts` is 375 lines, the largest catalog by far (the next is 187) | Split it into one file per code family, as `struct-keys.ts` is |
| B185 | GROWS | mid | +150 | mid | `/tmp/p1-6b/b185.ista`: `only((1,), 2)` gives 5001 "Expected Int - 0, found (Int,)"; `f((1, 2))` gives 5001 | Refit the waiting literal relation once `T` is fixed and advise elements built through a guide as a whole, then remove the scalar re-check in `fitArguments` |
| B189 | MEDIUM | mid | +30 | high | `/tmp/p1-6b/b189.ista`: only `direct` gives 5101 "needs 'read' giving Int?, where the one declared gives Int"; `via` checks | Make `met-instantiations/witness-bindings.ts` pack alignment and ordinary witness selection share one pack binder |
| B191 | MEDIUM | mid | +20 | high | `test/unions/relations.test.ts:84` pins the order-dependent result (5100 in one order, clean in the other) | Isolate each candidate in `equalConstraints` so a failed tuple-prefix binding rolls back (probes don't mutate); update the pinning test |
| B192 | MEDIUM | high | +40 | high | `/tmp/p1-6b/b192.ista`: the checker crashes with `Unreachable: A key of a struct names no field.` | A field loop over `keyof(S & T)` splits its key domain per part (or passes symbolically over the meet) instead of asking one part for both keys |
| B196 | MEDIUM | mid | +20 | mid | `/tmp/p1-6b/b196.ista`: `const timer = time.delay(1s)` checks; `_ = time.delay(1s)` gives 5613 | Give an unannotated binding's call the same persistence-kind judgement as a discarded call (§9.1), kept apart from must-use |
| B200 | MEDIUM | mid | +30 | high | `/tmp/p1-6b/b200.ista`: `const g: fn() -> D<"simple"> = f` gives 5001 "found sendable ista fn() -> D<\"simple\">" | Derive the lambda's mark from the kinds its body handles after `M` is inferred, not from the enclosing `ista` |
| B201 | EASY | low | +15 | high | `/tmp/p1-6b/b201.ista`: three 5721 at `13:5`, for `Node`, `Node?` and `struct { n: Int, next: Node? }` | Deduplicate cycle findings per call site and cycle path (the same related declaration) |
| B202 | MEDIUM | high | +40 | high | `/tmp/p1-6b/b202.ista`: the conditional-callback `store(...)` at line 11 passes; only the direct `n->next = weak.deref()` gives 5720 | A callback's result flow covers `weak.deref()` as possibly the live target (unsound: misses a disposable cycle) |
| B208 | MEDIUM | low | +20 | low | `/tmp/p1-6b/b208.ista`: no 5421 for `if x == "c"`. In `/tmp/p1-6b/b208b.ista` the enum form (`let x: E = E.A; if c: x = E.B; if x == E.C`) gives no 5421 either, so the row's "enum narrows" contrast didn't reproduce (maybe my syntax) | Narrow a declared `let` by its assigned literal or variant through the assignment join; the tracker marks it `open` |
| B209 | EASY | low | +5 | high | `/tmp/p1-6b/b209*.ista`: `fmt` prints the line with clarifying parens on one line, and a second `fmt` breaks it. `formatter/expressions/index.ts:143` `clarified` wraps with a bare `['(', doc, ')']`, while a written `Parenthesized` prints as a breakable group | Print clarifying parentheses through the same doc builder as written parentheses, then lift the width cap in `upcast.test.ts` |
| B216 | EASY | low | +5 | high | `checker/types/algebra/recursion/closing.ts:165/181` `termsOver`/`reducedOver` still gate on `namesNodeOf` | Reduce every computed term (or document the precondition in `RecursiveGroup`) and add a test; unreachable today |
| B217 | MEDIUM | mid | +30 | high | `/tmp/p1-6b/b217.ista`: `echo<String.>("hi")` gives 5503 plus 2001, so it is still read as comparisons (the codes differ from the row's 5713/5016) | One type-argument decision rule for `postfix.ts` and `patterns.ts`, and a speculation that keeps an accepted attempt's diagnostics |
| B219 | EASY | low | +5 | high | `compiler/parser/parse.bench.ts` imports `./parse.ts` through vitest; `editor/language-service/edit.bench.ts` loads `dist` via `built()` | Load `parse`/`scan` from `dist` as `edit.bench.ts` does (share `built` in a bench test-kit) |

## Notes

- **B178 and B180** share one root cause (B180's merge-review note already says so): fix them as one item. Clash trials should judge joint bound satisfiability instead of faking an argument for each bound kind.
- **B182 and B185** overlap on the one-element tuple conversion staying at a fit's top (§4.5). B182's tuple-receiver sub-case now fails in both forms, so it agrees, and what remains of it is B185's. B182's literal-receiver part (String and tuple literals) is separate and still splits.
- **B189 and B191** both come from witness and inference probes that bind on failure ("probes do not mutate"). They belong with the B190 work in `done/type-algebra-shrink/verification.md`.
- **B191** is pinned by a test that asserts the buggy order dependence (`test/unions/relations.test.ts:84`), so the fix must flip that test.
- **B201 and B202** both live in the static lifetime rule. B202 is a soundness hole (a missed cycle); B201 is only noise.
- **B143, B176, B181 and B148** only make diagnostics better: the programs are still rejected, just with a duplicate or the wrong code/text. They can be batched cheaply.
- **B171, B183, B184, B216 and B219** are internal tidiness with no effect on behaviour.
- **B147** is fixed; it can be cancelled once pass 2 confirms.
