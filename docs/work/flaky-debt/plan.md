---
description: plan to fix the flaky tests and the checker-totality, completion, cut-name, recursive-closing and harness debt — read before working on any of tracker B24–B215 listed here
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky, debt, checker, completion, tests]
---

# Flaky tests and related debt

**Process.** Five partitions in parallel, one implementer fork each in its own worktree, all ff'ing the
integration branch `flaky-debt`; each gets a cold `reviewer`, QA where named; the tech-lead runs the
full verify after each merge and a merge review at the end. Reason: the five areas share no root
cause and almost no files (only `rules/computation/` is touched by P1 and P5), so nothing forces
sequence; P5b waits only for spec decisions.

**Bar.** Simplest fix that owns the cause; net lines near zero or falling, never a dramatic rise. DRY,
cohesion and no double standards first; every behaviour intuitive to the developer.

**Policy for flaky properties.** A random property that fails now and then is a property finding real
bugs: fix the bugs, keep random sampling, and prove zero failures once by a full sweep of every site
(recorded in the phase report, not added to the suite). Every fixed seed becomes a deterministic
example test from its shrunk text, never a seed alone.

Research per partition: `research-raw/g<N>-*.md` (root causes, files, red-first tests).

| Part | Items | Scope | QA |
| --- | --- | --- | --- |
| P1 cut names | B137 B167 B206 B211 | g1: R1 cuts only where the parser reports an error; R2 lambda parameter cut, R3 const cut, one "already reported" helper for the ~8 quiet-after-missing sites; R4 cut type arguments, one rule for expression and pattern `<` | no: cut-names property, full sweep of all cuts must find 0 |
| P2 recursive closing | B152 B164 B205 B212 | g2: `rebuiltFrom` builds recursion-free parts through the algebra's constructors; one shared `builtFrom` with `type-parts.ts`; drop the no-graph merge branch | no: closing properties plus the deterministic examples |
| P3 completion | B165 B207 B210 B104 B169 B64 | g3: R1 `for` opener in grammar-words / literal-field, test counts misplacement; R2 trailing-head callee; R3 variant-call expected type; R4 `stops()` in member lookup; R5 skip reported sites (shared helper); R6/R7; B64 unskipped as a document-sliced sweep; member test random seed; split `placeholder/index.ts` | yes |
| P4 harness + bare variants | B215 B179 B93 B24 B121 B34 | g5: CPU-time best-of-5 linearity; shared `test/garbage.ts`, collect-until-released; bench filter: modules that parse clean alone; bench inputs and preconditions run by an ordinary test (no experimental API), keys read from the program; B34 bare variants resolve only through the expected type (§5.3) in binder and checker | yes |
| P5a totality, independent | B204 B197 B35 B193 | g4: WS3 one proposals table with stand-in; WS5 canonical summaries; WS4 a misfit is its own step; B193 regression test | yes |
| P5b totality, cycles | B50 B198 B48 B199 B194 B188 | g4 WS1/WS2 as revised by [decisions.md](decisions.md): each declaration fact answered by one table with stand-in and cycle diagnostic, single entry point; defaults resolved lazily (self-naming legal); associated bounds allow one `Self` level; implied constraints keep body reading, its type-match re-entry gets a stand-in; named `answerOf` message; self-reference generator; spec §8.1/§8.2/§4.6 text | yes |

**Acceptance (all).** Each item's shrunk reproducer is a deterministic test that was red first and is
green; the property it came from passes a full sweep (P1, P2, P3) or 20 000 runs (P5); `npm run verify`
green on `flaky-debt`; each closed row removed from the tracker, B48 folded into B198.
