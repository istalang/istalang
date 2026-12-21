---
description: plan of orm-foundations — process and phases for field annotations in the interface, key-set parameters, calls in constants
status: active
last_updated: 2026-12-21
---

# orm-foundations

Three language/toolchain foundations a typed ORM for hosted-app needs (`design.md`; evidence
`research/`).

## Process
Three independent phases, run in parallel in their own worktrees: they share no files
(program-interface; checker key types; checker computation + compile pipeline). Each is a language
or boundary contract, so each gets a reviewer and qa. A merge review closes the task, since no phase
review sees the whole.

## P1 · Field annotations in the interface
- `design.md` §1: an `annotations` map keyed by declaration, field annotations by JSON key, struct
  declarations' too; one described-annotation seam; the leaves anchor widened.
- Spec §17.3, §5.5 and `docs/arch/boundary.md` updated.
- **Acceptance:** `program-interface.test.ts` cases: a field annotation (generic annotation
  `@References<User>` included) appears under its declaration and JSON key; a `@JsonSkip` field's
  under its name; a variant field's; a struct declaration's naming `T`; an interface whose only
  annotations are on fields builds; a function in a field annotation that is no start is a build
  problem; the schemas still validate (`program-interface-schemas.test.ts`).

## P2 · Key-set parameters (Pick, Omit)
- `design.md` §2: `K: keyof(R)` as a key set in mapped types, `R[K]`, `keyof(R) - K`; difference
  normalized to keys; union inference over several literal args; prelude `Pick` and `Omit`.
- Spec §8.1, §5.2, §4.2, §19 (prelude) updated; §21 entries narrowed.
- **Acceptance:** conformance cases under their sections: generic `pick(r, "id", "name")` runs and
  encodes `{id, name}`; `Omit<R, "id">` over a shape not naming `id` checks and runs; `keyof(R) - K`
  mapped type checks; a key outside keyof(R) is an error; a member parameter `K in keyof(R)` in a
  mapped key position stays 5135; research probes G2–G18 re-run with the expected outcomes listed in
  the phase report.

## P3 · Calls in top-level constants
- `design.md` §3: unmarked calls in top-level constants, evaluated at build through the
  `ConstantEvaluator` seam over the in-process backend with deterministic natives only.
- Spec §5.1, §13.2, §17.3 updated; hosted-app wishlist's stale "slots" and "one build" entries
  corrected.
- **Acceptance:** conformance cases: a constant from a generic call runs and is a compile-time
  value (usable in another constant and in `--const` export); calling `time.now`/`random`/a host
  extern in a constant is a build error at the call; a panic in it is a build error; a self-reaching
  call is 5027; a call returning a shared struct is refused by the checker; the LSP checks such a
  constant without evaluating it; a `package.ista` call is an error.
