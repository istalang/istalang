---
description: raw report of the second review of proposal 6, its decisions and plan (2026-11-20, uncommitted tree on 0a394947) — read with ../second-review.md, which explains each finding and the action
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [review, proposal-6, proposal-19, proposal-20, raw]
---

# Second review of proposal 6: raw report

REVIEW: plan — proposal 6 (familiar forms): proposal, decisions, plan; working tree of main @ 0a394947
VERDICT: changes required

Severity: HIGH = settle before any batch forks; MED = settle before the batch it names forks; LOW = cheap text fix.
Earlier review (plan-review.md) findings are not repeated; everything below is new.

QUALITY — must fix

1. HIGH — No double standards / cohesion by feature. Rule 4 doesn't say where a primitive's functions live, and the plan's dependency graph rests on an answer nobody wrote down.
   - After Rule 4, `String`'s home is `strings`. But `length`, `at`, `includes`, `toString` and its operators stay in prelude.ista (909–917, 1128–1134), beside strings.ista's `trim`, `split` and `slice`. No rule says where the next String function goes.
   - The research's patch, "witness search keeps the prelude" (impl note 4), exists only because of that split. `witnessCandidates` (candidates.ts:261) searches the trait's module and the declaring modules. Once `declaringModule(String)` is `strings`, the prelude's `length` no longer meets a user trait.
   - The plan puts Aliases after home modules "since aliases live beside their targets". That is true only if `includes` moves to `strings`. As the proposal is written, every target (`some`, `every`, `includes`, `has`, `futures.any`/`all`) stays where it is today. Aliases then needs only the compiler quick wins' annotation placements on functions.
   - Fix: decide it in Rule 4.
     - (A, recommended) A primitive's functions move to its home: String's to `strings`, Int's and Float's to `math`. Witness search then needs no exception, and the Aliases → home modules dependency is real. Resize Rule 4.
     - (B) They stay split. Then state the placement rule, and make "the prelude is searched for witnesses" a general §8.2 rule (the prelude is what every module sees), not a fix for primitives. Drop Aliases' dependency on home modules.

2. HIGH — Two concurrent step-2 batches each add a seam into the compiler, and the plan doesn't specify it (an unspecified shared contract).
   - Literal types needs `Decimal` normalization at compile time "through a seam" (impl note 2). It can't skip it: extern constants compare by their payload's text (definition.md), and `_of` makes the one form.
   - Home modules and literals needs the regex check "through a function whoever builds the compiler hands it" (impl note 5).
   - Today the compiler takes a `Program` and nothing else, and every result is memoized on it (compile.ts). A function passed beside the Program breaks "memoize derived data, keyed by its immutable input". The one fitting home is `Program`/`ProgramOptions`, beside `roles` ("as the app supplied them").
   - Unspecified, each developer invents a shape and threads it through the CLI, the LSP and the test kits, and the second to land has to merge two seams.
   - Fix: specify it in the plan before step 2:
     - one interface, e.g. `ProgramOptions.std: { regexProblem(pattern), decimalOf(digits) }`;
     - required, not optional: an app that left it out would silently skip the regex check;
     - its file and its owner (the first batch to land);
     - the second batch only adds a member.

3. HIGH — Rule 18 doesn't say where `holder`, `start` and `onExit` are visible, and the answer may reorder the plan.
   - `holder` is declared in `lifetimes`, and today a module needs `import holder from 'lifetimes'` (lifetimes.test.ista:4, test/corpus/holders). `lifetimes` is a role, so it is always loaded, but a role's names aren't in scope.
   - `start` exists nowhere yet. `onExit` is `defer` renamed, and `defer` is in the prelude.
   - The lead example and every behaviour row write them with no import. If that is the intent, the prelude must re-export `holder` (and `start`) from `lifetimes`. That needs Rule 4's `export … from`, which lands in step 2. Lifetimes runs in step 1 and migrates about 170 `hold` sites, each of which would gain an import to remove again later.
   - Fix: Rule 18 says where each of the three is declared and whether code imports it. If the prelude re-exports them, Lifetimes waits for `export … from` (see 5).

4. MED — No double standards. Regex literals invent a second way for a literal to load its std module, and the reason given for it is false.
   - Rule 23, decision 54 and decisions.md ("decided by the tech-lead") say a module holding a regex literal loads `regex`, because the prelude importing it "would load `json` into every program".
   - `json` is already in every program. It is a role (foundation/language/well-known/index.ts: prelude, time, json, lifetimes, testing), and program.ts:145 queues every role as a root. `time`, also a role, imports `json` as well.
   - The established mechanism is a role: `time` is the one "whose `Duration` types every duration literal". Loading by literal means `program/` scanning trees for one node kind to add an edge, which nothing else does.
   - Fix: make `regex` a role, as `time` is for durations. Delete the load-by-literal rule and the reason in decision 54. A role is loaded and bound, but only what is used gets lowered.

5. MED — One batch holds two independent features, and one subsystem is split across two batches. The serialization this creates is unquestioned, and the riskiest work starts last.
   - Home modules and literals (~2.55k, one developer, sequential) bundles Rule 4 with Rules 5, 14 and 23.
     - Rule 23 needs nothing from Rule 4. research-raw/names.md:90: "needs `regex` loaded with no import, which Rules 4a/4b don't provide". A literal is typed through `well-known`, not through a name in scope.
     - Split it in two: home modules (Rule 4, ~1.2k, after the rename only) and literals (Rules 5, 14, 23, ~1.3k, after the compiler quick wins' escapes).
   - Rule 13 (compiler quick wins) and Rules 3 and 20 (literal types) edit the same constant subsystem: `ConstantForm`, `Computation` and `lowering/tables/constants.ts`. That shared code is the plan's only reason literal types waits.
     - Two partitions working the same subsystem to the same depth are one partition. Move Rule 13 into literal types, and literal types then waits only for the rename.
   - Uncertainty is back-loaded. The biggest unknowns all start in steps 2 and 3, after the low-risk quick wins:
     - Rule 3's overload rank across the prelude's mixed operators;
     - Rule 4's binder bootstrap (prelude ⇄ `strings`/`math`) and witness search;
     - Rule 23's context-sensitive scanner;
     - Rule 2's `ista fmt` needing a checked program.
   - With both splits, home modules and literal types can start in step 1. The quick wins and operator semantics fill later slots, under the same cap of four.

6. MED — Contain complexity; structural before behavioural (B.5). The refactors the research found aren't scheduled as their own steps.
   - Each batch's behaviour depends on a structural move:
     - one reader of a module's exports replacing 7 direct reads (Rule 4);
     - `writtenLiteral` becoming "compile-time literal" across about 10 callers (Rule 20);
     - `_ =` using must-use's holding predicate (Rule 18);
     - one point where a field is named (Rule 17).
   - Rule 17 is the risky one. Impl note 3 calls for "one visibility check where a field is named (access, literal, pattern, place, key, keyed index, completion)": one guard, called from about 8 sites, which field loops, `keyof` and decoding must not call. The next site that names a field will forget it, and a private field leaks with no error.
   - Field lookup today runs through several helpers above `checker.fieldNamed`: `structFieldOf`, `fieldOf`, `namedFieldRead`, `keyedFieldRead`, `declaredFieldOf`, `itemField` and `structFieldStep`.
   - Fix: each batch's scope names its structural commit, and that commit comes first.
     - For Rule 17: one resolution, "a field named in source from module M", that every naming site goes through and that alone reports privacy.
     - Keep it separate from the root that loops, `keyof` and decoding use.

7. MED — Two concurrent step-2 batches share an unspecified lexical contract: `//`.
   - Rule 6 (operator semantics) removes `//` but keeps `a // b` as an error that names `math.div` and `math.floorDiv`.
   - Rule 23 (literals) opens a regex at a `/` that comes "after … an operator".
   - If Rule 6 drops `//` from the punctuators, `a // b` scans as `a /` followed by a regex opened by the second `/`. The result is an unterminated-regex error, and `a // b / c` reads as `a / (/ b /) c`.
   - Fix: `//` stays one punctuator, matched before the regex decision, and the parser reports Rule 6's error on it. Rule 6 owns the token; Rule 23 relies on it.

QUALITY — filed as debt
none. Every finding is a change to the proposal or the plan, to make before forking.

CORRECTNESS (contract)

8. MED — Fractional literal types have no canonical form, which makes the decided-test rule unsound.
   - The proposal says `const p = 12.50` "has the type `12.50`", and impl note 2 says `FloatLiteral` "keeps its digits".
   - A `Decimal` has one form, with trailing zeros dropped (decimal.ista:3–5, `_of`). `12.50` and `12.5` are therefore one Decimal and one Float. A type keyed by the written digits makes them two types for one value.
   - Rule 20 leaves a test decided by disjoint literal types unchecked and unrun. But two distinct literal types can be equal at run time as Floats:
     - `12.50` and `12.5`, if the type is keyed by its text;
     - even keyed by exact decimal, `0.1` and `0.1000000000000000055511151231257827` round to the same Float.
     - So `if p == q:` is decided "always false" and dropped, yet true at run time: a silent miscompile.
   - Fix: a fractional literal type's identity is its exact decimal in Decimal's one form, normalized at construction. An `==` between two fractional literal types compared as `Float`s is decided by their `Float` values, never by type disjointness. Or fractional literal types never decide a test.

9. MED — `@AliasFor` lets an alias's defaults differ from its target's, yet calling the alias "calls that overload … lowering calls the target". The alias's defaults are written and never used.
   - Example: `@AliasFor{"slice"} fn sub(self: String, start: Int = 1, …)` would silently run with `slice`'s `start = 0`.
   - The reverse case: an alias that leaves out its target's defaults can't be called with fewer arguments, though its target can.
   - Fix: an alias's header writes no defaults and takes its target's, or its defaults must equal the target's.

10. LOW — Rule 18's lead example doesn't compile under Rule 18's own text.
    - Lines 23–24: `const hold = holder()`, then `hold start(job)`.
    - A mark nothing fixes settles to simple (§9.2), and simple code makes no future (§9.1). So a `holder()` without a mark argument can never keep a started future: error 5616 at `hold start(job)`, far from the declaration.
    - Fix the example.
    - Question for the human (a decided rule, not a defect): the one form that exists to keep futures needs a mark argument nobody would guess. Is a §9.2 case worth it, letting a call with no arguments settle to its caller's bound?

11. LOW — Rule 21's `\0` followed by a digit.
    - In Python and C, `\012` is an octal escape: a newline. JavaScript's strict code refuses it.
    - Under Rule 21 it silently reads as NUL then "12", in a rule that cites those three languages.
    - Fix: `\0` followed by a digit is a compile error.

12. LOW — Rule 3 leaves research risk 9 open.
    - Nested joins: `[[1], [2.5]]`, `[(1, "a"), (2.5, "b")]`.
    - A fractional literal into `Float | Decimal`: "takes neither" covers integers only.

13. LOW — Rule 23 doesn't say how a backslash pairs.
    - "`\/` is read as a `/`" leaves open whether `\\/` ends the literal.
    - JavaScript reads a backslash and the character after it as one unit. Say the same.

14. LOW — Rule 2 doesn't say what `ista fmt` does on a module that fails to check, or outside a project.
    - Its output is now a function of the tree plus the checked program, so `fmt --check` in CI and the editor can disagree.
    - Fix: state that renames apply only to the uses that resolved, and nothing renames where there is no program.

PROCESS

15. LOW — The closing step's "review of the whole feature against main" names no diff. Every batch will already have merged to main, beside proposals 19 and 20 and other work.
    - Fix: name the base (the commit step 0 forks from) and the batch merges the closing review reads.

16. LOW — Step 0 says "reviewer only: it changes no behaviour", but Rule 19's row `fn add(x: Int, y: Int)` (today 5105 then 5003, after: an ordinary function) is a behaviour change.
    - Fix: the batch carries that row's test, red before and green after.
    - Also say whether step 0 renames `floorDivide` or leaves it for Rule 6 to delete.

17. LOW — Acceptance is "every behaviour-table row of its rules", but the table has no rule column, and several rows span rules.
    - Fix: add a Rule column.

18. LOW — The plan doesn't say how proposals 19 and 20 fit around it.
    - Do their batches count against the cap of four?
    - Which proposal 6 batches must land first? Proposal 20's block forms need Lifetimes. Proposal 19 turns Rule 11's errors into warnings and shares 5421 with literal types.

19. LOW — Single source of truth (D). The proposal is "the one contract", but its Decisions section keeps superseded entries, unmarked where they stand:
    - 29: `none` prints `""`;
    - 20 and 30: `@Guard`, `Held`, `fnName.onExit`;
    - 23 and 24: `_` operator names, `implements`;
    - 5, 7, 9 and 10.
    - A developer who reads decision 29 alone reads the wrong rule.
    - Fix: mark each one "(superseded by N)" in place, or move the history to decisions.md.
    - Also: `last_verified: 2026-11-05` is stale, and the front-matter description runs about 1,000 characters.

ARCHITECTURE DOC
The plan's list stands. Add:
- the std seam on `Program` (2);
- `regex` among the roles, if 4 is adopted;
- the field-naming resolution point (6), in docs/reuse.
definition.md needs nothing from literal types: a compile-time Decimal is an extern constant, a form it already describes.
