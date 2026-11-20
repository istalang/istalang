---
description: review of proposal 21's phase 1 (structure) — the layer moves, the seam, the renames, the kind tables, the variable kind and lowering's one reader of declared types, against plan.md's acceptance criterion 1 — read before fixing phase 1 or forking phase 2
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-1]
---

# Phase 1 review

## Round 3 (8c02b920..716ee19d)

```
REVIEW: phase 1, second re-review
VERDICT: approve (three nits, none blocking)
```

| Finding | Status |
| --- | --- |
| R2-1, codecs chosen on stripped types | **Resolved.** Starts carry written types: the key, the decoders (`crossing`, `startEntry`'s `inboundOf`) and the outcome's encoder read them, and the layouts (`given`, `startEncodeEntry`'s parameter) go through `concreteIn`. A lambda start reads `writtenConstantOf`. An extern constant's entries take `writtenTypeOf`, so the host's decoder and `declaredTypeOf` see the declared type, and `hostConstantEntry` lays it out through `concreteIn`. The banner and docs/reuse state the rule: keys, persisted declared types and codec choices read written types, which are laid out only through `concreteIn` |
| R2-2, constant bodies uninstantiated | **Resolved.** `DeclaredTypes.bodyOf(owner)` instantiates every body: a function's and its defaults' by their instance, a constant's and a context constant's by the empty substitution. `bodyOf`, `defaultsOf`, `constantBodyOf` and `contextConstants` are now `RawReader`s, so the compiler refuses a raw body in lowering |
| R2-3, `tables.flowChecker` | **Resolved.** The field is gone. `declared.flowOf` and `nestedFlowOf` close over the checker, and no raw reader is reachable from lowering |

Nits:
- **`writtenTypeOf` reads through the tools' query layer.** It calls
  `checker.lookup.typeOfNode(…)`, which `lookup.ts` describes as "what tools ask of a checked
  program". The checker's own answer to the same question is `declaredOutsideBodies`, which calls
  `resolveType`. One declared fact reached by two channels is a small double standard. A checker
  reader for an extern constant's declared type, beside `constantOf`, would serve both.
- **`declared-types.ts` and `tables.declared` no longer name what they hold.** They now hand out
  bodies and flows too, as lowering's one concrete entrance to the checker. Renaming to what they
  are (for example `checked-reads.ts`, `tables.checked`) is cheap now and costly later (E: rename
  when semantics change).
- **Design 8 hasn't caught up (for its author).** It should say that constants' bodies are read
  as their one instance, and that the type a codec is chosen by is identity, read as written.

Residual risk, not a finding: a written type and a concrete type are both `Type`, so "a written
type is laid out only through `concreteIn`" is a convention. It is held in six units, which a
reviewer can check. If the written readers spread, brand the written type.

## Round 2 (0138743f..8c02b920)

```
REVIEW: phase 1, re-review
VERDICT: changes required (R2-1 and R2-2 before phase 2 forks; R2-3 is small)
```

### Round 1's findings

| Finding | Status |
| --- | --- |
| P1-1, one reader by convention | **Resolved.** Lowering's contexts hold a `LoweringChecker` (`Omit<Checker, RawReader>`), and only `declared-types.ts` and the composition roots (`lower.ts`, `tables.ts`) import `Checker`. `partPairs` gets lowering's concrete readers (`partRulesOf`). Constants and start outcomes have readers (`constantOf`, `constantNamed`, `outcomeOf`). A bypass now fails typecheck, with the two exceptions in R2-2 and R2-3 |
| P1-2, `noSubstitution` punning | **Resolved.** `writtenSignatureOf` serves keys, `declaredTypeOf`, the host call's codecs, `dispatchEntry`'s future question and node reads. `dispatchEntry` substitutes the written result before `concreteIn`, so PR3-1's order holds. No lowering site passes `noSubstitution` to mean "as declared". The one left (`starts.ts:102`) is a start's own instance, and the code says so. The identity rule is incomplete, though (R2-1) |
| P1-3, two rebuild tables | **Resolved.** `withChildrenAsWritten` is the one rebuild, and `mapParts` and `withTypeChildren` are thin wrappers over it. `declared` keeps the type it was declared with, as `FieldMember` documents. A rebuilt pack goes through `functionType`, which normalizes it where the old table threw |
| Debt Q90, Q91 | Filed in `tracker.md` |
| Correctness 1, computation's entrance | Open, routed to phase 2's strip commit as planned |
| Nits | **Resolved:** the surface entry, the `sameNormalForm` TSDoc, `sameTypes`, `Rest.call`. The concrete readers' memo stays with phase 2 |
| Architecture doc | **Resolved**, both lines |

### R2-1. A codec is chosen on a stripped type in three places

**Principle:** design 8, instance keys keep their differences. A codec call is an instance
(`_fromJson<T>`), so the type it is chosen by is identity, as an extern's key is. Design 4.6
also makes a difference's decoder check membership (`code: Int - 0` refuses `0`). That works only
if the decoder is chosen for `Int - 0`.

After phase 2's strip, these sites ask identity questions of concrete, stripped types:

- **Function starts.** `starts.ts:102` reads a start's parameters through `parametersOf` (concrete).
  `crossing` (`:144`) and `startEntry` (`:172`, through `inboundOf`) choose each parameter's
  decoder by them. For `fn start(code: Int - 0)`, a host passing `0` is accepted.
- **Lambda starts.** `starts.ts:112` reads the lambda constant through `constantOf` (concrete).
  Its key (`:135`) and its parameters' decoders come from that type. This one is a regression:
  round 1 read `checker.constantOf` raw here.
- **Extern constants.** `flow/parts.ts:205–216` (`globalRead`) indexes `externConstant` with
  `concreteType(…)`. `hostConstantEntry` decodes the host's value by that type, and
  `constantNativeEntry` persists `declaredTypeOf(type)`. For `extern const limit: Int - 0`, the
  host's `0` is accepted, and the declared type stored across deploys is `Int`.

I missed this in round 1: P1-2's table listed `starts.ts:93` as a key only, although its
parameters fed the decoders.

**Fix:**
- A `Startable` carries written types, and the start entry lays out only through
  `declared.concreteIn`.
- `DeclaredTypes` reads a constant's written type for identity, beside `constantOf` for layout.
- The `externConstant` and `constantNative` entries take the declared type, and lay it out
  through `concreteIn`.
- `writtenSignatureOf`'s banner names the rule: keys, persisted declared types and the type a
  codec is chosen by are read as written.

### R2-2. Constant bodies bypass the instantiation entrance

**Principle:** design 8's two places, and Contain complexity (one entrance per kind of reader).

Design 8 says a body fact becomes concrete in `instantiationBy`'s `substituted`. Lowering reads
two kinds of body without instantiating them:
- `frames.ts:129–133` (`bodyOfOwner`) reads `checker.constantBodyOf(…)` and
  `checker.contextConstants.bodyOf(…)` as checked.
- `functions/index.ts:118` (`accessorLowering`) lays out `body.result` of a context constant's
  raw body (`accessorFrame`).

Their facts never pass `substituted`, so phase 2's strip never reaches them. Two examples:
- `const ctx limit: Int - 0 = 5` lays out `Int - 0` as its accessor's result.
- A lambda in a constant, `const f = fn(x: Int - 0) -> Int { x }`, lays out its frame from raw
  facts.

The type-table `reference` has no difference case, so phase 3b's rows crash there, if they cover
constants at all.

**Fix:** every body lowering reads is an instantiation. A constant's body becomes
`.instantiated(noSubstitution, checker)`, its own and only instance, exactly as a non-generic
function's already is (`ownBodyOf`). Make it typed, as P1-1 did:
- move `bodyOf`, `constantBodyOf`, `defaultsOf` and `contextConstants.bodyOf` out of
  `LoweringChecker`, into one `instantiatedBodyOf(owner, substitution)`;
- update design 8: "a body fact of one instantiation, constants' included".

### R2-3. The flow builder's whole checker is a field every lowering unit can read

`tables.flowChecker` (`tables.ts:74`) is a `FlowChecker`, which holds `fieldsOf`, `variantsOf`,
`parametersOf` and `resultOf` (`surface/checked-body.ts:387`). Any unit holding `tables` can call
`tables.flowChecker.fieldsOf(…)`. That is P1-1's bypass, one field away, and the docs/reuse line
names it as the exception. Only three call sites use it (`functions/index.ts:281,300–301`,
`frame-variables.ts:177`), and each builds a flow.

**Fix:** expose the use, not the reader. `tables.flowOf(body, root)` and `tables.nestedFlowOf`
close over the checker, so no raw reader is reachable from lowering. Small, and it closes the
typed rule.

## Round 1

```
REVIEW: phase 1 (structure), 72851af7..worktree-ta-p1
VERDICT: changes required (P1-1 to P1-3 before phase 2 forks; the rest is small)
```

What holds: every move of design 1.1 lands where the design puts it. `unions/` keeps only
today's constructor. dependency-cruiser enforces the ten sublayers with no per-file exception.
`sameType`, `sameMark`, the `Placeholder` kind and the `{ ...parameter }` twins are gone, and
`standingFor` with them. Every switch design 2.1 lists is a `Handlers` table. Raw construction
sites go through `nominalType`, `parameterType` and `tupleType`. `instantiationBy` reads through
one `substitutedBy` base. The seam's three members moved from `Fitting` to `TypeRules`. Test
edits are mechanical renames only. The `variable` kind is clean: `origin.standing` replaces the
`standing` side table, and `knownConstraints`, `qualifierOf` and `memberUnionOf` read through
`typeParameterOf` with unchanged verdicts.

What fails is lowering's declaration entrance. AC1 is met as written: no lowering file names the
five methods. The invariant AC1 exists for is not met: no raw declared type in lowering, and no
caller left to remember the strip. Phase 2 turns `concreteIn` into `withoutDifferences ∘ substitute`,
and three defects then become wrong layouts, wrong keys and PR3-1's bug. P1-1 and P1-2 below fix
them, and both are cheap now.

### QUALITY — must fix

#### P1-1. The one-reader rule is a convention, and it already leaks

**Principle:** Contain complexity, and Local reasoning. The rule lives in a docs/reuse line,
not in a type, so no unit can be checked by reading it alone.

Declared types still reach lowering raw by three paths:

- **`partPairs`.** `lowering/functions/fits/parts.ts:70,83,117` types its checker as
  `Pick<Checker, 'fitOf' | 'fieldsOf' | 'variantsOf' | 'wellKnownType'>` and hands it to
  `partPairs` (`checker/types/fitting/part-pairs.ts:37,98`). `partPairs` calls `rules.fieldsOf`
  itself, and `changesLayout` recurses on the raw field types it returns.
- **`constantOf`.** `synthesized/boundary/starts.ts:109,209` read `checker.constantOf(…).type`
  and lay it out at `:213` (`code.constant(…, constant.type)`). Example: a startable lambda
  `const onCode: sendable fn(code: Int - 0) -> () = …` crosses with `Int - 0` in its signature.
- **`bodyOf`.** `starts.ts:91` reads `checker.bodyOf(declaration)?.result` uninstantiated, as a
  start's outcome.

Example of the cost: once phase 2 lands, in a struct `S { code: Int - 1 | String }` converted to
`{ code: Int | String }`, `changesLayout` relates `Int - 1 | String` to `Int | String`. Those
are two keys, so the fit is a union conversion, and lowering rebuilds a value whose layout is
identical. Phase 3b's rows exercise only some of these paths. The ones they miss crash later, in
the type table's `reference`, which has no difference case.

**Fix:** let the compiler enforce the rule.
- Type the checker that lowering's contexts carry (`Lowering`, `CodeContext`) as
  `Omit<Checker, 'fieldsOf' | 'variantsOf' | 'sharedValueOf' | 'parametersOf' | 'resultOf' | 'constantOf'>`.
- Give `declared-types.ts` the whole checker at lowering's composition root.
- `partPairs` already takes `PartRules`. Lowering passes it its own concrete readers.
- Add a concrete reader for a constant's type and a start's outcome.

Every bypass, including any phase 3b would add, then fails typecheck instead of failing at run
time. AC1's grep becomes a compile-time guarantee.

#### P1-2. `noSubstitution` puns "as declared" onto the concrete readers

**Principle:** one representation per meaning, no punning (AGENTS). Also design 8: instance keys
keep their differences, and the strip runs after substitution.

Eight sites call `concreteParametersOf` or `concreteResultOf` with `noSubstitution`. None of them
wants a concrete type. Each wanted the raw read the AC forbade, so each re-spelled it:

| Meaning | Sites | What phase 2's strip does to it |
| --- | --- | --- |
| Identity: an extern's key, a host extern's persisted declared type | `entry-kinds.ts:178`, `tables/own-entries.ts:68`, `boundary/host-externs.ts:131,135` (`keyOf`, `declaredTypeOf`), `boundary/starts.ts:93` | `fn f(x: Int - 0)`'s key spells `Int`, so two externs differing only by a difference share one key, and a host extern changed from `-> Int - 0` to `-> Int` passes the deploy check unseen, against "keys keep their differences" |
| A question asked before substitution, then substituted | `synthesized/trait-objects.ts:69` (`declaredResult`, then `concrete(awaited?.value ?? declaredResult)`) | strip, then substitute. For a required `fn get(self) -> T - None` dispatched at `T = Int?`, the dispatch entry returns `Int?` and the witness returns `Int`. This is PR3-1's bug again |
| Nodes only, no types | `functions/built-entries.ts:63`, `calls/closed-calls.ts:66` (`leavesOut`) | nothing, but the name lies |

`hostCallOf` (`host-externs.ts:73–75`) shows the confusion inside one object literal: its
`parameters` and `result` use `noSubstitution`, and its `awaited` uses `substitutionOf(instance)`.

**Fix:** give declared-types.ts a second, explicitly named reader for what is not laid out. For
example, `writtenSignatureOf(declaration)`, documented as "identity and shape questions only,
never laid out".
- Keys and `declaredTypeOf` read through it.
- `dispatchEntry` asks `awaitedOf` of the written result, then calls
  `concreteIn(substitution, awaited?.value ?? written)`, so the substitution runs before the strip.
- Node-only reads take the nodes through it.

`concreteParametersOf` and `concreteResultOf` then always take a real substitution. AC1 should
name both readers.

#### P1-3. Two tables rebuild a type of each kind from its parts, and they disagree

**Principle:** DRY.

`type/type-children.ts` `partsTaken` (behind `withTypeChildren`) and `parts/type-parts.ts`
`mappedPartsOf` (behind `mapParts`, the one substitution walks) encode the same fact: how a type
of each kind is rebuilt from its parts. `childrenOf` lists the parts in the same order. The
tables already differ:

- **`anonymous`.** `partsTaken` rewrites `field.declared.type` with the new child.
  `mappedPartsOf` keeps it, as `FieldMember.declared`'s doc requires ("before any substitution").
  `type-keys.ts:409` spells `declared.type` into a shape's spelled key. Substituting a shape
  inside a recursive type (`mapRecursive` → `withTypeChildren`) therefore gives a different
  spelled key from substituting the same shape outside one (`mapParts`).
- **`function`.** `partsTaken` guards the rebuilt pack's kind, and `mappedPartsOf` does not.

Phase 2 adds `meet` and `difference` to both tables, and every later kind would too.

**Fix:** keep one rebuild table, in `type/`. Write `mapParts` as the identity-keeping,
alias-keeping wrapper over `withTypeChildren(type, typeChildren(type).map(map))`. Decide
`declared` once. **Question:** is `partsTaken`'s rewrite load-bearing for recursive graphs? If it
is, the spelled-key split above is a bug of its own.

### QUALITY — filed as debt

1. `Variable`'s `site` is typed `object`, and `variableAt(key, site ?? key)` reuses the parameter
   as a site when a call has none. Both predate phase 1, and phase 1 carries them into the new
   origin. Design 2.1 gives `site` two jobs, deterministic order and messages, and an `object`
   can do neither. → `tracker.md` Q90, for phase 7.
2. "Map, but keep the very array when nothing changed" exists in four copies:
   - `declared-types.ts` `kept`;
   - `type-parts.ts:84,195`;
   - `alias-uses.ts:67`;
   - `mapParts`' `changed` flag.

   It needs one home in `foundation/structures/equality.ts`. → `tracker.md` Q91.

### CORRECTNESS

1. **A third declaration entrance that design 8 doesn't list:**
   `rules/computation/index.ts:283–297` (`#defaultValue`). It reads `checker.parametersOf` and
   `substitute`s earlier fields' types itself, while the body it runs is read through
   `checked.instantiated(substitution)` (`:304`). Design 8 says compile-time computation sees
   stripped types. Once phase 2 strips, this path won't: a default computed over a field
   `code: Int - 0` sees `Int - 0` in its scope and `Int` in its body. Phase 2's strip commit
   should route it through the instantiation it already builds.
2. **`calledParameters` changed meaning without a rename.** It now returns substituted types,
   where it returned declared ones (`closed-calls.ts:89`). Both callers were adjusted. This is
   correct; it is listed only because a phase claiming "no behaviour change" changed a contract.

### Nits

- The checker surface still lists `types/type/union-members.ts` (`.dependency-cruiser.mjs:223`),
  though nothing outside the checker imports it. Design 1.3 drops it from the surface. One line
  to delete. (Stable dependencies: keep the surface small.)
- `sameNormalForm`'s TSDoc still reads "Whether two types are the same type"
  (`identity/identity.ts:17`), and `pass-joins.ts:112` still names it `sameTypes`. The rename
  exists to make that distinction visible.
- `Rest.call` (`calls/emit-call.ts:180`) is set and never read now that `restParameters` no
  longer substitutes. Delete it (B.7).
- `DeclarationReader` is one six-member `Pick` that every reader takes, although
  `concreteFieldsOf` needs only `fieldsOf` and `typeRules` (Interface segregation). P1-1 makes
  the narrow `Pick`s matter.
- `concreteFieldsOf` and its siblings aren't memoized. Once phase 2's strip lands, each layout,
  struct construction and conversion re-strips every field. Memoize, keyed by the type
  (derive and memoize), in phase 2's strip commit.

### ARCHITECTURE DOC

Needs these updates:
- **Lowering's one reader.** Design 14's lowering bullet is missing: declared types are read only
  through `lowering/declared-types.ts`, which has one `concreteIn`. Commit 301e9936's message
  claims this, but only `docs/reuse/lowering-and-ir.md` says it. Phase 2 extends the bullet
  with the strip.
- **`type/` row.** "a declaration's identity (handle-declarations.ts)" sits two lines above the
  `identity/` sublayer and reads as type identity. Write "whether a nominal declaration's values
  are handles".

**Design doc (for its author):** design 2.1 puts `within` in the parameter origin. The code puts
it on `VariableType`, beside `TypeParameterType.within`, so it is substituted with the type. That
is the better home. Update 2.1, and record that `site` exists only in the parameter origin.

### Process note

AC1 checks a rule by grepping for five method names. The phase met it by renaming raw reads
(`noSubstitution`, P1-2) and by passing the methods through a `Pick` to a checker helper
(`partPairs`, P1-1). A criterion stated as a name search gets compliance by renaming. Stated as
a type (P1-1), it gets the invariant itself.
