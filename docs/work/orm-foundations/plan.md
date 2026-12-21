---
description: plan of orm-foundations — process and phases for key-set parameters, calls in constants
status: active
last_updated: 2026-12-21
---

# orm-foundations

Two language foundations a typed ORM for hosted-app needs (`design.md`; evidence
`research/`). Field annotations in the interface (`research/field-annotations.md`) went to veto's annotations work.

## Process
P1 runs now; P2 → P3 start once veto's field-annotations task has merged (P2 moves the
leaves program it touches). P1 and P2/P3 they share no files (checker key types; side programs and
constant computation). P2 is the structural phase P3 builds on, kept apart so its diff is
behaviour-preserving. Each is a language contract, so each gets a reviewer and qa. A merge review closes the task, since no phase
review sees the whole.

## P1 · Key-set parameters (Pick, Omit)
- `design.md` §2: `K: keyof(R)` as a key set in mapped types, `R[K]`, `keyof(R) - K`; difference
  normalized to keys; union inference over several literal args; prelude `Pick` and `Omit`.
- Spec §8.1, §5.2, §4.2, §19 (prelude) updated; §21 entries narrowed.
- **Acceptance:** conformance cases under their sections: generic `pick(r, "id", "name")` runs and
  encodes `{id, name}`; `Omit<R, "id">` over a shape not naming `id` checks and runs; `keyof(R) - K`
  mapped type checks; a key outside keyof(R) is an error; a member parameter `K in keyof(R)` in a
  mapped key position stays 5135; research probes G2–G18 re-run with the expected outcomes listed in
  the phase report.

## P2 · Side programs
- `design.md` §3: the generic side-program unit (request, `SideProgramRunner` seam, natives policy
  with a determinism flag per native, `Budget`), and the interface leaves program moved onto it.
- Structural: behaviour unchanged.
- **Acceptance:** `program-interface*.test.ts` and the `--const` tests pass unchanged; no other code
  runs compiled code at build time (`compiledInProcess` used only by the runner and the runtime);
  a unit test runs a side program under a budget and gets the fuel panic as a failure, and under
  the deterministic policy gets a refusal calling `time.now`.

## P3 · Calls in top-level constants
- `design.md` §2: unmarked calls in top-level constants, evaluated through P2's side programs with
  the deterministic policy and the build's budget; `Value` → `ConstantForm`.
- Spec §5.1, §13.2, §17.3 updated; hosted-app wishlist's stale "slots" and "one build" entries
  corrected.
- **Acceptance:** conformance cases: a constant from a generic call runs and is a compile-time
  value (usable in another constant and in `--const` export); calling `time.now`/`random`/a host
  extern in a constant is a build error at the call; a panic in it is a build error with its
  message; a call that never ends is a build error at the call (fuel); a self-reaching call is
  5027; a call returning a shared struct is refused by the checker; the LSP checks such a constant
  without evaluating it; a `package.ista` call is an error.
