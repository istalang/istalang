---
description: merge review of kit-checker-gaps wave 1 (p1a, p1b, p1c, p1e, p1f, p1g, p1h, p1i and the p1b/p1g reopens) — read before fixing its findings or closing the wave
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [review, kit-checker-gaps]
---
# Wave 1 · merge review

REVIEW: merge (wave 1)
VERDICT: changes required

This is a second opinion, not an instruction. Check each finding against the code yourself before
you act on it, and decide for yourself. Where a finding is a question, a load-bearing reason may
already exist.

Scope: the first-parent phase merges 19daef939, 5d5dd117c, ee05e0330, 9b2ccdf16, 5ce25f710, 74e64a046,
51775489b, 9ad0b4d2e, 06c85bc25 and 55628d5df, read together, plus design.md and the spec. The main
merges were not examined.

## QUALITY — must fix

1. **Reduce to an existing feature / Contain complexity. A placeholder's rule that it "gives way" is
   written four times, a different way each time, beside a strength model built for this job.**
   (p1c)
   - Where: `resolution/choosing/binding/applicability.ts:336` (`isStructLiteral`),
     `types/inference/system/bounding/bounds/index.ts:324` (`#compatible`, for the `equal` role
     only), `types/inference/settling/settle.ts:232` (`settlingLower`) and
     `types/inference/system-reading.ts:333` (`typedSiblingType`, plus the new `SiblingsTelling`
     mode).
   - The rule: design I1/I2 says an anonymous struct's bound "gives way to bounds from typed sources
     and never conflicts with them". Each site encodes that with its own ad-hoc
     `isAnonymousStruct(bound)` test, and the policies differ:
     - bound compatibility exempts it only from an `equal` bound;
     - settling drops it only when a typed lower bound stands beside it;
     - `typedSiblingType` drops it always, and also drops every still-open bound. That is a policy
       unlike `siblingType`'s, which closes open bounds through guides and the tentative type. So
       the inference system now has two "join the siblings" rules.
   - The existing model: `variable-bounds.ts` already has `strengths` ("settling sets the weakest
     aside in turn, and a bound being added is judged only against those as firm"). That sentence
     is I1 itself.
   - Question for the lead: can a placeholder's lower bound be a strength below the typed sources'
     (a `BoundSource`/`Strength` of its own), so that `atLeast` and settling's set-aside order carry
     the rule? Then the four sites and the third siblings mode would disappear. If strengths can't
     express it, give the rule one named home and have the four sites call it.
   - Cost if unfixed: the next construct that "has no type of its own" (an empty literal, a bare
     variant, a lambda placeholder; see the p1c debt about the lambda's `Never` result) adds a fifth
     test. The four policies already disagree on upper bounds and open bounds.

2. **Single source of truth. `InvokedArgument.passing` is a stored copy whose join keeps whichever
   value came last, and whose equality ignores it.** (p1a)
   - Where: `rules/lifetimes/summaries/summary.ts:182` (`same`: `sameValue` never compares
     `passing`) and `:219` (`joinedInvocations`: `passing: value.passing`, last wins). The same
     spread-and-copy also appears in `canonical` and `mapped`.
   - Failure scenario:
     1. One function input `p` is invoked at several sites whose passings differ: a direct
        `p(x)` takes it from `p`'s type, `calledBack` gives `plainValue` or `undefined`, and a
        substituted callee's invocation carries the callee's input words, which `mapped` keeps.
     2. `joinedInvocations` keeps the last one. When that is `read` and an earlier one was `kept`,
        `keepsParameter` (`words/kept.ts`) misses the `esc`, and the answer depends on the order of
        the sites.
     3. And since `same` ignores `passing`, a summary whose passing alone changed compares equal, so
        the fixpoint can stop before the change reaches callers.
   - Fix: make the join keep the stronger reading (`kept` over `unsaid` over `read`, the lifetimes
     safe side). Compare `passing` in `same`. Give `GivenValue` plus `passing` a field of its own
     (an `invokedArgumentField` over `valueField`) instead of three spreads.
   - Cost if unfixed: an order-dependent W3 result, which is the bug class W3 exists to close.

3. **Normalize at construction / Stable dependencies. `Segment` is built incomplete and patched
   afterwards by `seal`, behind a type that hides it.** (p1g and its reopen)
   - Where: `syntax/tree/positions.ts`, `parser/segment-places.ts:60`.
   - What happens: `Segment` is a root contract; every span holds one. It now declares
     `readonly spelling: string`, but is a getter that throws `unreachable` until `seal` runs. And
     `seal` "keeps none" for a segment `spellingsOf` doesn't reach. So the throw happens far from
     its cause, with a message ("read before its parse ended") that is wrong for the second case.
   - Failure scenario: a header or body segment that recovery creates and `spellingsOf`'s walk
     (module items, trait members, separate bodies) never visits is read by `typeKeys`.
   - Fix options: build the spelling where the segment is built, or derive it at key time from the
     tree. If two-phase is load-bearing (the banner's rejected alternative explains why a start
     offset won't do), let the type say so, and make `seal` refuse a segment it can't spell, at
     parse time.
   - Also stale: `docs/reuse/syntax-and-trees.md:105` still cites `Segment.spelling()` as a method.
   - Cost if unfixed: a latent crash in key spelling on recovered trees, in the editor first.

## QUALITY — filed as debt (debts.md)

1. **Cohesion / DRY: `argumentTaking` has the wrong home, and its "one reading" claim is false.**
   (p1a)
   - The function is a pure reading of `Passing`, yet it lives in
     `rules/lifetimes/analysis/calls/unseen-given.ts`, so the words rule reaches into lifetimes'
     internals (`words/kept.ts`).
   - The direct `passing.kind === 'value' && passing.esc` readings it should replace remain in
     `surface/flow/flow-graph.ts:113`, `rules/lifetimes/summaries/declaration-summaries.ts:162` and
     `:398`, and `rules/lifetimes/type-facts/externs.ts:107`.
   - Move it beside `Passing` (`types/type/functions/passing.ts`) and route those sites through it.
2. **Double standard: one outcome conversion, two failure policies and two depth rules.** (p1e)
   - `starts.ts:63` `jsonOut` refuses (`noJsonForm`) and checks no depth.
   - `answering.ts:115` `outcomeJson` panics, and its caller first checks `tooDeepToPersist`.
   - Both are `plainOfJson(encoded, jsonTypeOf(types))`. Either one function with the policy passed
     in, or a line saying why a start's outcome may nest deeper than an instance's.
3. **Probes do not mutate (AGENTS.md). `writtenElementType` is a probe made through the full
   `applyCall` → `completeCall`.** (p1b)
   - Where: `resolution/calls/collection-functions.ts:76`.
   - Its contract says "records and reports nothing", but that path reports (`explainedCaptures`,
     `instantiate` through a body site) and may settle scope variables (`settledToChoose`). Today
     the `holdsOpen` guard and deduplication at one place hide it.
   - Choose through `chooseCall` only and read the slot from the application, or state why a probe
     that reports is safe here.
4. **Data mirrored in the IR. `callValue.async` is a stored boolean.** (p1e)
   - Where: `surface/flow/flow-ir.ts:207`.
   - It is derived from the callee's type when the flow is built, while `isAsyncCall` answers a
     `call` from its declaration: one question answered two ways.
   - Acceptable while flow consumers can't read value types. Note it as such, or pass the reading
     into `isAsyncCall`.
5. **DIP seam. `stdModuleSourcedAt` calls `realpathSync` on a project path, past `ProjectFiles`.**
   (p1f)
   - Where: `project/toolchain-files.ts:56`.
   - The `files.isFile` guard covers unsaved buffers. Still, the identity of a project file is
     decided outside the files seam. Low risk; route it through the seam when `ProjectFiles` gains
     a real path.

## CORRECTNESS

1. The order-dependent join of `passing` (quality 2). This is the one item here likely to give a
   wrong verdict today.
2. Plausible, narrow: two header segments with identical run text under one holder spell alike
   (`segment-texts.ts` `spellRuns`: `${holder}/${hash(text)}`). So `placed()` keys collide for,
   say, duplicated trait or generic declarations in one module, which is an error case already
   reported. Before p1g, every header at the same offset collided, so this is a strict improvement.
   An ordinal among siblings of the same text would close it.

## INTEGRATION

- **Seams that hold:**
  - p1b's `functionValueType` (`resolution/choosing/function-values.ts`) is the one rule both the
    checked value (p1c's `named-functions.ts`) and the constant walk use. C3 is met without a
    second `ResolvedCall` shape.
  - p1i made patterns and expressions read `name<…>` by one rule (`nameTypeArguments`). The
    pattern-only `continuingOperators` copy is deleted. This is the kind of reduction the wave
    should be doing more of.
  - p1g extracted `segment-texts.ts`, so reuse comparison and spelling share one text rule.
  - p1e's `tooDeepToPersist` is shared by the snapshot writer and the outcome path.
  - p1e's `emitConstant` replaced a private `emitConstantInt`.
- **Process artefact:** p1b's `isFieldsFunction` exemption in `callsChosenBy` and the open p1b debt
  ("the call rule judges every witness a generic call carries as called") are one root cause, seen
  from two phases. The exemption is a branch that keeps the edge case. The debt's general fix
  (per-callee "calls vs names" data) should delete the exemption, not sit beside it. The debt
  should say so.
- **Process artefact:** p1c's arity and result narrowing (`takingCount`, `meantFunctions`) and the
  pre-existing p1c debt about defaulted parameters both run through `chooseAsValue` with untyped
  arguments. When that debt is paid, fix it in `argumentsOf` and nowhere else.
- I found no duplicated helper across the phases that couldn't see each other, and no naming drift
  beyond the stale `spelling()` doc line.

## ARCHITECTURE DOC

Still accurate (p1f updated it for `diagnosticsReachedIn`). The only stale line is in the reuse
index: `docs/reuse/syntax-and-trees.md:105`, `Segment.spelling()`.

## ROOT CAUSES

- **A meaning written as a flag that each consumer tests, instead of a variant the system
  dispatches on.** "No type of its own" (`isAnonymousStruct`), "may run async" (`callValue.async`)
  and "how an input takes an argument" (`passing` copied onto each argument) are each answered
  where they are needed, by ad-hoc reads. AGENTS.md's "one representation per meaning" and
  "normalize at construction" point the other way: put the meaning in the type that carries it
  (a bound strength, the invoked input's signature, a segment built whole), and the scattered
  checks disappear.
- **Fixes landed at the narrowest unit that made the repro pass, not at the layer that owns the
  rule.** Examples: the fields-function exemption beside the general witness-call debt, a
  placeholder exemption in each inference stage, and `argumentTaking` placed where its first
  caller lives. Each phase is locally correct, and each leaves the general rule with no home.
  The wave's phases were cut by symptom (items), so no phase owned the inference or summary model
  as a whole. A follow-up that consolidates (findings 1 and 2) is cheaper now than after p2.
