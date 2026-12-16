---
description: what bugs escaped in Istalang's history (790 fix commits, 2026-10-24..12-15, plus ~300 bug rows filed in the tracker), classified by feature combination, layer, symptom and how found; top recurring patterns with example commits; the test kind and level that would have caught each class first; and the design problems behind the classes that keep coming back. Read before planning language-coverage tests
status: active
last_updated: 2026-12-15
tags: [language-coverage, research, bug-history]
---

# Bug history: what escaped, and what would have caught it

## Sources and method

- **Fix commits.** Every `fix(...)` commit in `git log` (790, from 2026-10-25 to 2026-12-14; the repo starts 2026-10-24). I read all 790 subjects. Each commit's touched files (`git show --name-only`) give the layers it changed and the kind of test it added.
- **Tracker rows.** Every `B`/`D` row ever added to `docs/work/tracker.md`, taken from `git log -p`: 447 rows. 296 of them describe a bug, meaning a behaviour or correctness defect and not a code-quality debt. A filed row is a definite escape: it outlived the phase that made it. 71 fix commits cite a `B` id.
- **Prior analyses.** `docs/work/done/structural-fixes/findings.md` and `research/churn.md` (the 3-week churn up to 11-14), `docs/work/done/tracker-sweep/decisions.md`, FormBuilder's archived `ista-alignment.md` (`git show 38f18b2b2^:examples/FormBuilder/ista-alignment.md`), and `docs/audit/`, `docs/review/` (mostly about DRY and architecture, with few bugs).
- **Tagging.** Regexes over subjects and row text, with manual reading on top. Subjects in this repo state behaviour ("a X does Y"), so keyword tags work. Still, read the counts as ±15%. Scratch scripts and data were kept only in the session scratchpad.
- **Caveat: escaped vs. in-phase.** History is nearly linear, with phases committed on main or merged without branch topology. So a fix commit can't be split mechanically into "escaped" and "fixed during its own phase's review". 693 of the 790 cite no tracker id. Most of those are fixes found during the feature's own work or its review/QA. Tracker rows and B-citing commits are the clean escape signal. The commit-level counts show where fixing effort went.

## 1. Classification

### 1a. Language features and combinations

Feature tags over the 710 language fix commits. A commit can carry several tags. Editor (58) and tooling/infra (22) commits are left out.

| Feature (tag) | Fix commits |
| --- | --- |
| disposal / ownership / holds / copies | 145 |
| generics / instantiation / witnesses / requirements | 133 |
| type algebra: meet `&`, difference `-`, `any(...)`, conditions (`or`, `exactly`, `in`) | 128 |
| unions / optionals / enums / variants | 124 |
| structs / fields | 110 |
| inference / overloads / expected types / fitting | 97 |
| patterns / match / narrowing / exhaustiveness | 89 |
| recursive types / associated types / type `match` / aliases | 87 |
| literals / tuples / collections / comprehensions | 73 |
| shared structs / handles (`->`) / `&` references / places | 69 |
| async / futures / select / waits / segments | 68 |
| traits / `any` objects / dispatch | 59 |
| contexts / host / externs / natives / mocks | 54 |
| field loops / type loops / keyed reads `S[K]` / `keyof` | 53 |
| static lifetimes (cycles, weak) | 47 |
| defaults (field and parameter) | 47 |
| persistence / snapshot / JSON / codecs / commit / replay | 45 |
| error recovery (broken or partial input) | 43 |
| closures / lambdas / captures / function values | 41 |
| marks and kinds (`inert`, `sendable`, `live`, `ista fn`) | 25 |
| packs / rest / spread | 21 |
| `==` / operators | 14 |
| transients / getters | 12 |

**Combinations (pairs co-tagged on one fix commit), top 25:**

| n | Pair |
| --- | --- |
| 37 | generics × type algebra |
| 36 | type algebra × unions |
| 31 | generics × traits/any |
| 31 | structs/fields × type algebra |
| 29 | generics × inference/overloads |
| 28 | generics × unions |
| 25 | inference × unions |
| 25 | field loops/keyed × structs |
| 24 | patterns × recursive/associated types |
| 24 | patterns × type algebra |
| 23 | async × disposal |
| 23 | generics × recursive/associated types |
| 22 | traits/any × type algebra |
| 22 | generics × patterns |
| 20 | structs × unions |
| 20 | generics × structs |
| 18 | disposal × shared/handles/refs |
| 18 | traits/any × unions |
| 17 | disposal × static lifetimes |
| 17 | disposal × unions |
| 17 | patterns × unions |
| 16 | async × patterns (select cases) |
| 16 | literals × generics |
| 14 | disposal × persistence |
| 14 | defaults × structs |

On the 296 filed bug rows, which carry code snippets, the leading pairs are closures × shared/handles (52), closures × inference (37), closures × generics (33), generics × inference (32), traits × type algebra (30) and inference × unions (30). Snippets with `fn`/`->` inflate those tags, but the closures-in-generic-inference signal is real (B88, B106, B227, B260).

**Reading:** almost no escaped bug involves a single feature. The typical escape is **a newer type form or construct reaching an older consumer**: a meet through a field read, a difference through a pattern, a recursive alias through a union order, a default through the expansion graph, a closure through lifetimes. Or it is **a generic body meeting an instantiation that collapses its cases**.

### 1b. Layer where the bug lived

By commit scope (790):

| Layer | Fixes |
| --- | --- |
| checker: types, inference, algebra, resolution, traits | 406 |
| runtime / host / snapshot | 79 |
| lowering / IR / folding / definition | 76 |
| static ownership: lifetimes, copies, flow, words | 64 |
| editor and formatter | 58 |
| checker: patterns, narrowing, exhaustiveness | 24 |
| scanner / parser / syntax | 23 |
| stdlib / prelude | 15 |
| binder / names | 14 |
| codegen / live | 7 |
| packages / cli / infra | 24 |

By files touched (non-test `src`), a fix touches 1 layer in 421 commits, 2 in 205, 3 in 86 and 4+ in 67. The top cross-layer pairs inside one fix are:

| n | Pair |
| --- | --- |
| 124 | checker ↔ resolution |
| 63 | checker ↔ lowering |
| 45 | checker ↔ patterns |
| 40 | checker ↔ inference |
| 30 | checker ↔ flow/copies |
| 28 | lowering ↔ resolution |
| 24 | checker ↔ lifetimes |
| 23 | flow/copies ↔ lifetimes |
| 21 | runtime ↔ stdlib |
| 17 | lowering ↔ runtime |
| 17 | definition ↔ runtime |
| 15 | codegen ↔ lowering |

checker ↔ lowering is the signature of "two homes for one fact" (see §4).

### 1c. Symptom

Over the 790 fix commits, using the touched layers plus the subject's verb:

| Symptom | Fixes |
| --- | --- |
| false rejection / wrong type of a valid program (checker only) | 237 |
| wrong runtime behaviour (lowering, runtime, IR, stdlib touched) | 183 |
| diagnostic quality: duplicate, cascading, wrong wording or position | 114 |
| static ownership analysis unsound (misses a cycle or copy) or imprecise (false copy or cycle) | 91 |
| editor / formatter | 58 |
| missing diagnostic (an invalid program accepted) | 45 |
| runtime persistence / replay / host boundary | 29 |
| tooling / infra | 22 |
| crash / hang / stack overflow named in the subject | 11 |

The crash count is understated at the commit level. Many "missing diagnostic" fixes exist because the missing diagnostic let lowering overflow.

Over the 296 filed bug rows:

| Symptom | Rows |
| --- | --- |
| false rejection / wrong diagnostic | 71 |
| imprecision / design, no wrong output yet | 68 |
| **crash or hang** (checker `Unreachable`, lowering `RangeError`, runtime) | 43 |
| wrong runtime behaviour | 40 |
| missing diagnostic / silently accepted | 35 |
| editor | 14 |
| perf | 13 |
| persistence | 12 |

Crashes are much larger among *escaped* bugs (15%) than among all fixes (≈2%). Crashes escape because no test runs a deep combination end to end.

### 1d. How bugs were found

| Source | Bug rows | Fix commits citing them |
| --- | --- | --- |
| code review (phase, merge, architecture) | 84 | 16 |
| implementation phase reports (found while building another feature) | 79 | 21 |
| property / sweep / oracle tests (see below) | 38 | 4 |
| research / audit / tracker triage | 33 | 9 |
| QA agents writing adversarial programs | 32 | 11 |
| FormBuilder (example app) | 7 | 3 |
| unknown | 23 | 14 |

About half of the 38 rows naming a property, sweep or oracle are real compiler bugs: B35 (lowering's "compiles every program the checker accepts"), B79 (incremental parse reuse sweep), B45/B66/B78 (member-completion corpus property), B112 (flow sweep), B93/B118 (shared-values property, `crashEveryAwait`). The other half are flaky or broken tests (B215, B118's column).

- **FormBuilder** is under-counted in rows, because its findings went into `ista-alignment.md` (26 items, most fixed as compiler limitations) and into fixes directly. It was the trigger for B32, B90, B91, B92 and B109; for the "recursive form definitions", "struct comprehensions over keyed fields" and "shared struct into `(any X)?`" fixes; for the visible-copies "formbuilder views repro" (936880896); and for 37799560e, 584927a4a and 76f426083.
- **Who finds bugs.** Agents reading code (review, QA and research together: about 150 of about 270 attributed rows) find most escapes, not tests. Generated or property tests found roughly 20 compiler bugs in 7 weeks.
- **Where regression tests went.** Unit beside code: 163/237 false-rejection fixes, 102/183 runtime fixes and 75/91 ownership fixes. A whole-program corpus `.ista` came with 28, 55 and 11 of those fixes. Only 3 fix commits added to `test/regressions/` and 13 to a sweep. This is the "one-off regression test per bug" pattern the plan wants to replace.

## 2. Top recurring patterns

The counts are subject matches, so one commit can count in two patterns. Months are Oct, Nov and Dec, to show whether the class keeps recurring.

### P1. Holds, releases and ownership timing in lowering and runtime (141; 13 / 86 / 42)

This covers values released too early or too late, or changed through an alias before their last use. It also covers temporaries not released on `break`, `continue` or a block tail, weak references that delay or never observe, and disposal order.

- **Combinations:** `&` references × async calls running on; handles × element writes; destructuring `_` × holds; defaults × the function's end; select/wait × the optional a case was taken from; clone × map keys.
- **Examples:**
  - c45812460: a read holds its value past a call running on with `&` to its variable.
  - 89c349edd, ac5f284bd, 8b16d243d, 005fc97c4: the read/hold family.
  - c757c3d28, cf34e942b, b61d627f8: temporaries at `break`, `continue` and block tails.
  - 1da761e15, da2cba082, 0a5ab8178: weak references.
  - 11dd3ded4: a map set by a key it holds.
  - 9226efdf6: clone counting.
- **Found by:** the aliasing suites, the ownership verifier (5aae54758), heap checks at each commit (66efbf7a2, ab8e16828) and the copy-every-write sweep. All four are oracles the project added after the bugs.

### P2. A new type form not handled by every consumer (93; 3 / 66 / 24)

Each of meet, difference, `any`, conditions (`or`, `exactly`, `in`) and `S[K]` had to be taught, consumer by consumer, to: field read, item read, keys, field write, struct-constraint match, fitting, inference, patterns, exhaustiveness, `==`, field loops and runtime dispatch.

- **Examples:**
  - 117a29ef7 / 8484b7e91 / 62543e73a: reading items and fields through a meet.
  - 46d5abf8f: a difference's items.
  - 697fe3eff / fef53926f / 16769748f: writes through a meet or a difference.
  - fbd59eb97: keys, completion and flow through both.
  - 7a2bb9fa5: lowering dispatch on a union holding a difference.
  - e71ed5b5c: decoding `A - P`.
  - The 12-05 conditions series (3ccc23bee … 592292fff): `exactly` × `or` × union members × per-instantiation subjects, 9 fixes in one day.
  - Open: B170, B176, B192, B262.

### P3. Async × cancellation × disposal × panics (runtime and prelude) (74; 7 / 58 / 9)

- **Examples:**
  - 0ea45289f / 22ae90499 / 161c7edcf: losers cancelled and disposed calls resuming only on `disposing()`.
  - 226eddd2e / bb311edf1: panics in nested async calls unwinding.
  - c58522a7c / 0135076ef / d517f227f (B83): a finished run stopping calls held by context constants.
  - 1a0c217e8 / 3fd14dcac / 2fbf70acd / b587d4525: a widened async function's future.
  - 51f15a9ad / 1044ff5c8 / 69aa77f93 / 986ce3d75: select and put holds.
  - ef0d590b6: a `disposed()` watch made anew.

### P4. Equivalent forms disagree (≈66 subjects worded "as X does", "alike" or "one rule")

Two spellings of one meaning got different verdicts or results.

- **Examples:**
  - Getter or operator vs. call (B88, B106: `id(b.empty)` vs `id(empty(b))`).
  - Method read vs. method call (B22).
  - Literal receiver vs. plain call (7eab6a95a, 2f29dc854, B182).
  - Tuple literal vs. named tuple vs. scalar in overload choice (79b0d444b, B187).
  - Collection items vs. branches as producers (B236).
  - Local `fn` vs. lambda for capture checks (329551c23, B89).
  - `_ = e` vs. `const x = e` (D101, B196).
  - Keyed receiver vs. union (9a7101e80, B110).
  - Lowering's `==` fit vs. the checker's (2390bfb80).
  - Lowering's type test through `any` vs. the checker's (9544106f4).
  - A namespace constant vs. a field read (a6734f363).
  - Union order depending on how the type was written (07f6bc5e2).

### P5. Static lifetimes and copies analysis soundness (64; 0 / 23 / 41)

- **Combinations:** closures capturing cells, futures holding what they were lent, defaults in recursive groups, requirement calls on type parameters, watching handles (weak), and rebinding through `&` parameters.
- **Examples:**
  - 98324bdbf / 54f1e6f1b / aa943fffb: closure cells.
  - b56ea11ef / 746793a0b / 72f1ebe33: futures.
  - 489a93769 / 4b36301b3 / 6f9012081: defaults and recursion.
  - 3422c1fb1 / a0ccd2a3b: witnesses into `any`.
  - 0235a9aeb: natives.
- **Open:** B86, B87, B200, B201, B202, B258, all found by **QA** writing adversarial programs.

### P6. Recursive types, associated types and type `match` (63; 2 / 56 / 5)

- **Examples:**
  - f6d4f60f1 / 25cfeae85: inferring through and reducing a recursive type.
  - 1103794a8 / 7fe153e05: an associated type on a cycle.
  - c1a0e05cc / 6941135da: unions and literals into recursive unions.
  - 07f6bc5e2 / 7a3b3ce32 / 5898ca45b: lowering names and orders recursive entries. B92 picked the wrong variant at run time; FormBuilder found it.
  - 2175fdd05 / 2eb2e9ffc (B138): algebra on recursive graphs.
- **Found by:** FormBuilder (B32 stack overflow, B91 "Expected X, found X", B92), and review.

### P7. Literal typing × expected type × overloads and inference (60; 10 / 44 / 6)

- **Examples:**
  - 506f351d1 / bc7a75371 / 55e517277: literals kept open, element by element.
  - 9fd9439d4 / 8770bb74a (B186) / 79b0d444b (B187) / 49967669b: widening.
  - 82503d835 / ad42a8a10 / 0ff820e0b / 78be98bf0: building a literal as another type.
  - 424d6765c: order independence of siblings.
  - 37c3a78dd / 8da848695: spreads × optional × overloads.
- **Open:** B185, B235, B236, B243.
- `rules/agreement.ts` had 12 fixes in 3 weeks (churn.md).

### P8. Defaults: field and parameter (47; 12 / 31 / 4)

- **Combinations:** defaults × expansion graph and cycles × generics × async entry × mocks × lifetimes × lambdas built in a default.
- **Examples:**
  - e08a18e4b / 825589ede / 010400d89 / e9a272e11: default-typed fields in the expansion graph.
  - 3480780e3 / 2aff1fa9e / a13c880c6: calls a default makes.
  - 81b9b0ca4 / 556c5ba7a: a cycle reported instead of a throw or overflow.
  - 6dd54f7a7: an async fn's own call filled in the default's entry.
  - 51bec338f: a mocked start via defaults.
  - 20888c6e8: holds of defaults.
  - 489a93769: lifetimes of defaults.
- **Open:** B99, B100, B101, B105, B224 (crash).

### P9. Generic body vs. instantiation divergence, and endless instantiation (27 + 17; still arriving in Dec)

The checker judges a generic body once. An instantiation then collapses a union (`T | "a"` at `T = String`), merges members, empties a meet, or decides a test or layout.

- **Divergence examples:**
  - 400231a65 / c9fa688e8: unions an instantiation collapses.
  - 4680da392 / 86db06a4d: members merged into a wider one.
  - 3dfddbc63 / 5690ad8c6: or-pattern and loop item types not substituted in the instantiated body.
  - d3a75aa9b / b7555b662 / 9dccc3e0e: patterns per instantiation.
  - f999c924f: a type parameter reaching lowering.
- **Open:** B172, B174, B233 (lowering crash), B122 (lowering).
- **Endless instantiation**, where the checker's reach misses what lowering will close and the program ends in a lowering `RangeError`:
  - 67374367a, afcb7c92f, 1f4b0ff3b, eb8e9e53f, c7a4e8910, 9ec21cc3b, d7393d5fc, de3fa7bed, bfe7fd949.
  - Filed as B1, B12/D238, B18, B52, B81, B102, B103 and B259 (open). Each new edge kind (fields, defaults, requirement calls, codecs, dispose, spawn outcome) was a separate escape.

### P10. Persistence, replay and host boundary (27+; 5 / 21 / 1)

- **Examples:**
  - 486e2829b: an ended call with a live handle in a snapshot.
  - 75f3eeb0d: a disposed object read back.
  - e7ce64048: a snapshot naming a missing object.
  - 94837c836 / e91f742e6 / b21ef7b01: a rerun segment re-taking arrivals.
  - 06b254ba1: transients in snapshots.
  - fbff81636 / fa0d2acec / fbd23f22d: seeds and serials across commits.
  - 74df7bf06 / 0ba931e76 / c3b0dbb7b / 2d951159e: integers vs. bigint across JSON.
  - 4133d6aeb / 3b62bcd63 / a0da0959a: outcome encoding.
- **Filed:** B80 (a call into another program version), B119, B120, B229, D48 (`crashEveryAwait` not persisted), D106.

### Next most frequent

- **Error recovery and cascades (31 + B35, B50, B113, B217).** A broken input crashes the checker or cascades into more diagnostics (764a64c4f, 16abd5577, 5923ec09d, 193ba5f08, a796713e1, d18ab9065, f65e929e0, a66fe7bbc).
- **Field loops, keyed reads and type loops (27; B109, B110, B192, B262).** Examples: aa5f2ee6d, 70d4e458b, 43fdc5bfc, eb6d06baa, f956221f9, 963c8dd2f, 479d4da82, f492b5480.
- **Identity by spelling, and incremental staleness (24).** Examples: 17c3557de, cc2154057 (B142), 65a8fffde, dcb437087, 356dd74e2, 5f8226b13, a2b20535d; also B79 and B94.
- **Probes that mutate (18).** Examples: 514639b44 (B124: roll back a failed probe), c8c19fa6c, b3b989088, 26ff94307; B190 and B191 (verdict depends on member order).

## 3. What test would have caught each class first

| Class | Earliest test | Level |
| --- | --- | --- |
| P1 holds and releases | Pairwise generator: {`&` param, handle write, element write, destructure, closure capture, async call running on, select case} × {read before last use, break/continue/block tail, panic unwind}. Check with the existing oracles (ownership verifier, heap check, copy-every-write) on every generated program, not only the corpus. | run |
| P2 new type form × consumer | **Form × consumer matrix**, generated. Forms: meet, difference, `any`, condition, `S[K]`, associated, recursive alias, union containing each. Consumers: field/item read, write, keys, pattern, exhaustiveness, fit, infer, `==`, field loop, method dispatch, JSON codec. Each cell checks and runs. Oracle: agreement with the same program written with the form reduced by hand, as in P4. | checker, then run |
| P3 async × cancel × dispose | Pairwise schedule combinations: {select loser, timeout, dispose, panic, context end, terminate, weak watch} × {nested async, widened async fn, context constant, cleanup with await}. Assert the spec's cleanup and order invariants. The `crashEveryAwait` and real-time sweeps already exist; extend their subjects. | run |
| P4 equivalent forms | **Metamorphic rewrite property** over the corpus plus generated programs. Apply meaning-preserving rewrites: sugar ↔ core, getter/operator ↔ call, `x.m()` ↔ `m(x)`, literal ↔ named `const` of the written type, lambda ↔ local `fn`, `_ =` ↔ `const _x =`, parenthesize, reorder named args, inline or name a temporary, alias ↔ its body. The verdict set (codes) and the run outcome must be equal. Catches at checker level, before any runtime test. | checker and run |
| P5 static lifetimes and copies | **Differential against the runtime**. Static "no cycle" ⇒ the counted runtime never leaks a cycle. Static "no copy needed" ⇒ copy-every-write observes no write through a shared clone. Run it on generated programs combining closure capture, futures, defaults, recursion, weak handles and requirement calls. `test/cyclic-programs` and `lifetimes/commute.test.ts` cover single constructs; QA found the misses only in pairs. | static vs. run |
| P6 recursive and associated types | Property: unfolding a recursive type k times gives the same key, verdict, union order and runtime variant. Spelling the same type two ways gives an identical Definition. A FormBuilder-shaped whole-program generator (recursive generic container, associated `Data`, mapped keys) is the best earliest catcher. | checker + lowering (Definition equality) |
| P7 literals × inference | Metamorphic (literal ↔ typed variable, permuted siblings, wrapped in tuple, array or optional) plus pairwise {literal kind} × {expected: generic, union, optional, meet, overload set}. | checker |
| P8 defaults | Pairwise: default kind {field default, parameter default, default typed by itself, default lambda} × {generic struct, recursion through another struct, async fn, mock, lifetimes, pattern on own struct}. Two oracles: "checker accepts ⇒ lowering completes", and "a default given explicitly ≡ left out". | checker and run |
| P9 generic ↔ instantiated | **Commute property**: check and run `f<T>` at `T = X` ≡ check and run the hand-substituted copy of `f`. Use degenerate instantiations that collapse cases: `T` = a literal already in the union, `Never`, `Unit`, an optional, a union member, a type meeting / not meeting `any(...)`. For endless instantiation: "checker accepts ⇒ lowering terminates", over generated generic recursion through each edge kind. The B35 property exists only over the corpus. | checker + lowering + run |
| P10 persistence | **Commute fresh ↔ persisted**: at every commit, snapshot → restore → continue ≡ continue, over generated programs holding {handles to ended calls, disposed objects, weak refs, context constants, transients, timers, bigint-range ints, JSON identity}. The golden snapshot round trip (4ecf289ba) and the shared-values property exist, but their subjects are narrow. | run |
| error recovery | Totality over `test/broken.ts` and `soup.ts`: no throw, plus "no diagnostic beyond the first per cut". Already partly in place; extend to every checker feature. | checker |
| field loops and keyed | Per-pass commute: a field loop ≡ its unrolled passes written by hand. | checker and run |
| identity and incremental | `revisions.sweep` (fresh vs. incremental) extended to generated edits over feature-dense programs. Add a "spelling-invariance of the Definition" property. | checker, Definition |

**General conclusions:**

1. **Pairwise combinations at the run level catch P1, P3, P8 and P10.** These end as wrong runtime behaviour, and single-feature checker tests can't see them.
2. **Commute and metamorphic properties catch P4, P6, P7 and P9 at checker level, cheaply.** They need no expected output, only two forms that must agree. This is the AGENTS.md test principle ("test commutation across transformations"), applied today in only a handful of files (`lifetimes/commute.test.ts`, `test/unions/*`, `test/computed/*`).
3. **Differential oracles catch P5 and P9's crash half.** Static analysis vs. the runtime oracle, and checker-accepts vs. lowering-completes, both exist but only run over the hand-written corpus. The leverage is a **generator of feature-dense programs**. The corpus is single-feature by folder (`test/corpus/<feature>/`), with one `combined/` folder of 7 files.
4. **FormBuilder-like whole programs found the deepest escapes** (B32, B91, B92, B109, copies p4e). A second realistic example app, or a generator of FormBuilder-shaped generic, recursive and keyed programs, is the earliest catcher for P6 and P9.

## 4. Classes that keep recurring (design problems)

1. **Two homes for one fact: the checker and lowering each derive what an instantiation needs.**
   - Endless instantiation escaped about 8 times, once per edge kind (B1, B12, B18, B52, B81, B102, B103, B259 still open).
   - Type tests, `==` fitting, dispatch and field positions are re-derived in lowering (D170, D215, 2390bfb80, 9544106f4, B122).
   - 63 fix commits touch both the checker and lowering.
   - Name: *reach and instance closure computed twice*. structural-fixes §B already says so.
2. **Open-ended type forms with per-consumer handling.** Every new type form (meet, difference, `any` with traits, conditions, `S[K]`, associated types, recursive aliases) is threaded through around 12 consumers separately. Bugs arrive one consumer at a time: 93 fixes in P2, clustered right after each proposal landed (type-algebra 11-21/22, conditions 12-05). Name: *no single "read through parts" seam*. A form × consumer matrix test is the cheap guard.
3. **A generic body judged once, instances reshaped later.** Instantiation collapses unions, merges members and empties meets. AGENTS.md's "contracts carry semantics, never premature layout" and "one representation per meaning" rules were written in response. Still open: B172, B174 and B233.
4. **Ownership has three models that must agree.** Static lifetimes, static copies and words, and the runtime's counting and holds. 64 static-analysis fixes, 41 of them in 3 December days during visible-copies, plus 141 fixes on holds and releases. QA keeps finding unsoundness in pairs (B86, B200, B201, B202, B258). Name: *no executable link between the static claim and the runtime truth*; the differential oracle above is that link.
5. **Standing decided by syntax kind, not by meaning.** `scope-protocol.ts` gives `Call` a standing that getters, operators and index don't get. Sugar is checked apart from its core (1e46a837e). This is the root of P4. Name: *sugar and core aren't one path*.
6. **Identity by spelling.** Display text goes into persisted keys, union order follows spelling, and stable keys carry counters (B92, B94, B142, 07f6bc5e2, cc2154057, 17c3557de). The result is wrong runtime variants and cross-revision staleness.
7. **Stateful search.** Inference and witness search probes leave notes or bindings behind (B124, B190), so a verdict depends on member order (B191). AGENTS.md's "probes do not mutate" rule came from this.

## Raw counts reference

- 790 fix commits:
  - By kind: 710 language, 58 editor, 22 infra/tooling.
  - Scopes: checker 352, runtime 51, lowering 51, lifetimes 40, run 20, language-service 20, patterns 17, inference 17, completion 16, algebra 16, copies 15, parser 13, binder 12, definition 11, compiler 10, formatter 9, syntax 8, flow 8; the rest ≤7.
- Tests added with fixes (commits; one may add several kinds):
  - Checker unit tests: 334
  - `test/` shared: 161
  - Other unit tests: 131
  - Corpus `.ista`: 118
  - No test: 89
  - Runtime unit tests: 75
  - Editor unit tests: 49
  - Golden: 26
  - Lowering unit tests: 20
  - Sweep: 13
  - `test/regressions`: 3
- Tracker: 447 B/D rows ever filed; 296 are bugs; 47 B rows open today.
