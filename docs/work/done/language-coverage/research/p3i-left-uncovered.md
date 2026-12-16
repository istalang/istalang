---
description: the ch19 rules p3i's research found thin or missing that p3i left without a new test, each with why (untestable at language level, a spec question, or left thin) — read with the three p3i research tables, whose status columns show the state before p3i
owner: tech-lead
status: active
applies_to: test/conformance/19-standard-library, src/stdlib
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [testing, language-coverage, p3i]
---

# p3i: thin or missing rules left without a new test

The research tables (`p3i-prelude-and-built-in-types.md`, `p3i-pure-modules.md`,
`p3i-runtime-modules.md`) show the status before p3i. p3i added a test for every thin or missing
row except those below. Row ids are the tables'.

## Untestable at language level

- **Intro I4, I5** (no std module reaches I/O; the outside world only through externs): a property
  of the natives' code, enforced by dependency-cruiser (`stdlib` has no Node layer) and the
  `live-reaches-node` rule, not by a program's behaviour.
- **time T27** (zone rules are the host's data, two hosts can disagree): needs two hosts with
  different time-zone data.
- **crypto C4** (`timingSafeEqual` takes the same time): timing is no observable result.
- **random Rd2** (uniform) and **Rd8** (unpredictable enough for tokens): statistical and security
  properties. Bounds and reachability are covered by `std/random/natives.test.ts`.
- **lifetimes L6, L10** (`@Keeps` on a std function with a body; the prelude imports the
  annotations): std-only annotations, shown by `checker/rules/lifetimes/type-facts/externs.test.ts`
  through an extra std module.
- **log G5–G7** (a record's instance and start time; it reaches the host at commit; a discarded
  segment logs nothing): the host's log sink only (`src/cli/commands/run.test.ts`).
- **runtime R3, R5, R9** (a live run's id as its host started it; `version()` fixed across a
  redeploy; `keyOf` among the build's starts): need a host start by key, two deploys over one store,
  or a build with `--start`. R3 is the golden scenario `start-by-key`'s. R5 and R9 have no test
  yet: a host-level test beside `src/runtime/host/` (R5) and `src/cli/commands/build` (R9) would
  hold them.

## Spec questions instead of tests (`spec-questions.md`)

- time **T18** (which texts `DateTime.parse` reads): Qp3i-9.
- math **M12** (`clamp`'s first of equal arguments): Qp3i-7.
- decimal **D10** (`d == 1`): Qp3i-8.
- strings **S11** (`trim`'s whitespace): Qp3i-14.
- Prelude/built-in types issues 1–15 of `p3i-prelude-and-built-in-types.md` §5 that need a
  decision: Qp3i-1 to Qp3i-6, Qp3i-21.

## Left thin

- decimal **D17** (`Float(d)` the nearest float): two cases, no property against `Number(text)` over
  long digit strings.
- strings **S18** (Unicode default case mapping): two inputs. More would pin the host's ICU tables
  rather than a rule.
- regex **R3** (RE2's syntax): no differential test against RE2's accept/refuse set; the repo has
  no RE2 oracle.
- time **T28** (the module's code example): checked clean as a spec example, never compared with
  `time.ista`.
- lifetimes **L11** (a holder used by both kinds failing mark inference): not written.
- runtime **R19** (a disposable held by an isolated instance disposed on its panic): the golden
  scenario `instance-ends` only.
- collections **W10** (an entry released after the segment disposing its key): the snapshot
  variant only.
- futures **F5** (`first` among futures resolved by one event): through `select` only.
- rpc **P7, P11, P13** (waiting callers don't keep the method alive; a dropped server takes no later
  call; one reply per call): implied by neighbouring tests, not asserted on their own.
- fanout **B1** (a bus is disposable like an inbox): through `drop bus` only, no `WeakRef`.
