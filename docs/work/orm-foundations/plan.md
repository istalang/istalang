---
description: plan of orm-foundations — process and phases for key-set parameters (Pick/Omit), side programs and calls in top-level constants
status: active
last_updated: 2026-12-21
---

# orm-foundations

Two language foundations a typed ORM for hosted-app needs: key-set parameters and calls in
top-level constants (`design.md`; evidence `research/`). Field annotations in the interface
(`research/field-annotations.md`) went to veto's field-annotations task.

## Process
P1 and P3a run now, in parallel: they share no files (checker key types; checker constant
computation against a stubbed evaluator). P2 waits for veto's field-annotations task (it moves the
leaves program veto touches), then P3b joins P2 and P3a. P2 is structural and kept apart so its diff
is behaviour-preserving. Every phase gets a reviewer and qa but P2, whose qa is skipped (the
interface and `--const` suites cover the move unchanged). A merge review closes the task.

## P1 · Key-set parameters (Pick, Omit)
- `design.md` §1: `K: keyof(R)` as a key set in mapped types, `R[K]`, `keyof(R) - K`; key
  differences as the general `difference` type, `KeysType.without` removed; union inference through
  the existing settling; prelude `Pick` and `Omit`.
- Spec §8.1, §5.2, §4.2, §19 (prelude) updated; §21's key-filter entry narrowed.
- **Acceptance:** conformance cases under their sections:
  - generic `pick(r, "id", "name")` runs and encodes `{"id":…,"name":…}`;
  - `Omit<R, "id">` over a shape not naming `id` checks and runs (research G12, was 5162);
  - `{ [F in keyof(R) - K]: R[F] }` with `K: keyof(R)` checks;
  - a key outside keyof(R) given to `K` is an error;
  - `keyof(S) - "x"` written and printed are one type (a written one fits the printed one);
  - research probes, outcomes after P1: G4/G8 with `K:` ok, with `K in` still 5135; G5/Q1 with `K:`
    infer and accept `"id" | "name"`, with `K in` still 5100/5891; Q3 ok; G12 ok; G18 ok;
    G2 still 5001 and G7 still 5830 (a type-parameter projection target is out of scope);
    G15 still 5140 (`keyof(R) - keyof(P)` out of scope); every probe passing today still passes.

## P2 · Side programs
- `design.md` §3: `compiler/lowering/side-programs/` (request, lowering, `SideProgramRunner`),
  `runtime/side-program.ts` its implementation; the interface leaves program moved onto it; the
  dependency-cruiser rule on `in-process.ts`.
- Structural: behaviour unchanged; the refusing binding and the budget come in P3b.
- **Acceptance:** `program-interface*.test.ts` and the `--const` tests pass unchanged; the lint
  rule fails a probe import of `in-process.ts` from elsewhere; `architecture.md` states side
  programs and the runner seam.

## P3a · Constant calls in the checker
- `design.md` §2: the `ConstantEvaluator` seam; `Computation` accepts calls of unmarked functions
  and asks it; static refusals by result type; a manifest call is an error; a compilation without
  an evaluator reports the call as needing one. Tests use a stub evaluator.
- **Acceptance:** checker tests with a stub evaluator: a constant from a generic call gets the
  stub's form and is readable by a body, another constant and map-key dedup; a call returning a
  future, a shared struct or a kinded type is refused; a marked callee is refused; a self-reaching
  call is 5027; a stub failure becomes a diagnostic at the call and dependents report nothing;
  a `package.ista` call is an error; no evaluator → the "needs an evaluator" diagnostic.

## P3b · Constant evaluation
- `design.md` §2–3: the evaluator over side programs; the refusing binding (clock, random, log)
  and the `Budget` with a build option; Value → form; wired at every composition root, `ista lsp`
  included.
- Spec §5.1, §13.2, §17.3 and `architecture.md` updated; hosted-app wishlist's stale "slots" and
  "one build" entries corrected.
- **Acceptance:** conformance cases:
  - a constant from a generic call runs and is a compile-time value (in another constant, in
    `--const` export);
  - `time.now`, `random`, `log` or a host extern in a constant's call is an error at the call;
    zone data is allowed;
  - a panic is an error at the call with its message; a call that never ends is the fuel error;
  - a result holding a named function round-trips; one holding a lambda the call made is refused;
  - an `any`-typed part round-trips;
  - the LSP shows a constant's panic as a diagnostic.
