---
description: what consuming a checker Type costs after proposal 21, what views exist, and how other compilers hide set-type kinds — the evidence behind the type-consumers plan; read before changing how code outside the type engine reads types
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [research, type-consumers]
---

# Type consumers — research

Full briefs and reports: `research-raw/consumer-catalog.md`, `views-inventory.md`,
`external-designs.md` (2026-11-21, at `type-algebra` 2822c1db).

**The code.** 219 production files outside the algebra dispatch on a `Type`'s kind; 28 name a meet
or a difference; about 130 test only concrete kinds, so a meet or difference falls silently into
their no. Insulation works at two edges: lowering (`concreteIn` strips meets and differences, its
type table calls them unreachable) and constraints (`knownConstraints` and siblings, kind-keyed
tables over `guaranteedTypesOf`). In between, each consumer picks a helper: five field routes that
disagree on a difference, two tuple-item routes, three "known per instantiation" predicates that
disagree on a meet, two answer collapses used side by side in exhaustiveness, four exported names
with two meanings, and a reuse doc that points at the raw helpers.

**Likely bugs found** (from reading, two scouts independently for 1–2): (1) `keysOf`/`fieldTypeOf`
have no difference branch and `keysOf` no meet branch; (2) completion lists no items of a tuple
difference and no fields of a meet's struct part; (3) downcast completion reads the raw kind;
(4) the flow builder reads tuple items without unfolding or stripping a difference; (5) inference
answers a definite no for a meet over an unsolved variable where a computed type answers not yet.

**Elsewhere.** No compiler hides every kind behind one view. An "apparent type" a consumer must
remember to call (TypeScript, Pyright, Go's core type) leaks: TypeScript calls each such helper at
20–30 sites, and Go removed its core type in 1.25 for "specific rules for specific operations".
What works: a fixed set of questions, one per operation, each returning an outcome (Elixir's
`map_fetch_key`, Kotlin's member scopes, Ceylon's view as a declaring type); kinds removed before
layout (Scala's erasure, Swift's type lowering); the three-valued answer collapsed at the edge into
may/must questions, a budget overrun turned into a diagnostic (rustc, TypeScript). Two leaks no one
removed: printing (needs the written form) and writes versus reads.

**Pattern coverage** (`research-raw/pattern-coverage.md`). No second model of which values a type
holds: every constructor split goes through `constructorsOf`. The double standard is what a case
takes: one walk yields a `surely` type and a `Shape` per head, built by separate rules and reconciled
only in `remainingOf`; and `outside-values.ts` `typeShape` re-derives how a difference's `minus`
splits a part, beside `differenceOf`, with gaps. Proposal 21 taught differences to the shape side in
four commits (~270 lines). Pattern space (shapes, witnesses, array lengths, guards) belongs in
`constructs/patterns`; the algebra cannot express variants or tested items as types.
