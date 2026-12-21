---
description: P4's measurements of what inferred `using` clauses cost the checker — baseline 056bdf775 vs the task branch after P3, whole checks, editor re-checks, memory, and the profile's inference share; read before changing how function contexts are solved or how bodies are checked twice
owner: inferred-contexts
status: active
applies_to: checker
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [performance, contexts, inference]
---

# Inference performance (P4)

**Result: no inference-caused slowdown over 10% on any target; nothing to fix.** Every target is
within the run-to-run noise of a shared, loaded machine, the largest median differences being
+7.9% (45 ms) and +6.6% (22 ms). Memory is unchanged. In the profile, what inference adds (the
second pass and the solve) is about 3% of a hosted-app check.

## Setup

- **Baseline:** `056bdf775` (main before P1), unpacked with `git archive` and built with
  `npm run build`. Its examples still write their `using` clauses and import the old way. **Head:**
  the task branch at `0f56ca34a` (P3 merged), built the same way. Each tree checks its own examples
  and std, which is the real before and after for an author.
- **Harness:** a script under `node --import ./scripts/profile/from-dist.ts`, so it runs the built
  `dist`, as the profiling scripts do (`docs/work/perf/README.md`). It warms every workload once
  before timing it.
  - **Whole checks:** `loadProject` + `diagnose`, as `ista check` runs them, on:
    - each hosted-app package;
    - FormBuilder;
    - the std test modules;
    - a program importing every std module (each std module checked whole);
    - every conformance file, loaded one per program.
  - **Editor re-check:** a `Workspace` over `projectProgramLoader(leave)`. An edit is toggled 25
    times; each sample is new text to the module's diagnostics, and the median of the last 20 is
    kept. Two edits:
    - in a caller, `teamView` (`balances/team.ista`), whose clause head infers;
    - in a callee, `daysMeter` (`balances/days-left.ista`), a plain function.
- **Memory:** `/usr/bin/time -l` maximum resident set of one cold check per process.
- **Noise:** other agents share the machine through `herd queue`. Where a number moved, the run was
  repeated, the trees interleaved, and the medians are given.

## Whole checks, warm (ms)

| Target | Baseline | Head | Δ |
|---|---:|---:|---:|
| hosted-app `uikit` | 37,591 | 34,500 | −8% (1 run each) |
| hosted-app `appkit` | 37,401 | 36,990 | −1% (1 run each) |
| hosted-app `kitchen` | 36,828 | 37,429 | +2% (1 run each) |
| hosted-app `leave` | 36,676 | 36,631 | 0% (1 run each) |
| hosted-app `showcase` | 37,831 | 37,599 | −1% (1 run each) |
| hosted-app `views-test-app` | 37,811 | 37,956 | +0.4% (median of 3) |
| hosted-app `contract` | 398 | 398 | 0% (median of 3 × 5) |
| hosted-app `test-app` | 568 | 613 | +7.9% (median of 3 × 5) |
| FormBuilder | 17,085 | 17,085 | 0% (1 run each) |
| std test modules | 4,866 | 4,778 | −1.8% (median of 3 × 5) |
| every std module | 4,268 | 4,283 | +0.4% (median of 3 × 5) |
| conformance, every file | 202,770 | 209,924 | +3.5% (1 run each) |

Cold, one process per check, showcase gave 79.7 s once on head against 43.8 s on the baseline.
Repeated three times interleaved, it gave head 41.5 / 46.3 / 42.6 s and baseline 53.2 / 42.6 /
38.7 s: a median of 42.6 s for both. The single run was load.

## Editor re-check after one edit (ms, median of 3 runs of 20)

| Edit | Baseline | Head | Δ |
|---|---:|---:|---:|
| caller body (`teamView`, inferred clause on head) | 339.8 | 362.3 | +6.6% |
| callee body (`daysMeter`) | 194.6 | 194.9 | +0.2% |

The caller's increase is the expected one: a body using contexts is checked twice. Its spread
across runs (head 348–412, baseline 333–376) overlaps the baseline's.

## Memory (maximum resident set, one cold check)

| Package | Baseline | Head |
|---|---:|---:|
| `leave` | 1,707 MB | 1,703 MB |
| `showcase` | 1,878 MB | 1,856 MB |
| `uikit` | 1,830 MB | 1,809 MB |

## Profile: where a hosted-app check goes

These are V8 CPU profiles of one cold check of `leave`, on each tree. They are read with
`node scripts/profile/analyze.ts <dir> leave`, with the `--subsystem` and `--children` options
named below.

Inference's own work on head, as inclusive share of the 33.6 s active time:
- `body-passes` (both passes of every function body, the ordinary body check included): 5.1%.
  - The provisional pass, where nearly every body is checked: 2.8%.
  - Final passes that check a body again because an inferred context mattered: **0.4%** (149 ms).
    Every other final pass reuses the provisional body (`readsNoInferred`).
- The solve, `contextParameterOf` → `functions/contexts/`, `closed-sets`: **2.7%**. This
  includes the provisional body checks it triggers, so it overlaps the 2.8% above.
- Recording needs and edges (`contexts/body/`): 0.0%.

So the hotspots the plan names (the first pass, the second check, the solve, incremental
invalidation) together cost at most about 3% of a check. Incremental invalidation shows as the
caller edit's +6.6%. None is worth a change: the cheapest candidate is the second pass, and it is
0.4%.

### Not inference: the overload-clash check

Both trees spend about 70% of a hosted-app check in one place, `checkClashes`
(`constructs/declarations/functions/clashes.ts`). It calls `choose` → `takesContext`/`applicationOf`
→ inference-system probes, with emptiness and algebra under them:

| Tree | `checkClashes` inclusive | `memo` self | Active time |
|---|---:|---:|---:|
| Baseline | 69.8% | 16.4% | 34.9 s |
| Head | 68.9% | 16.7% | 33.6 s |

This is why every hosted-app package takes 35–40 s to check, and why the hosted-app slow tests
press their 120 s limits under load (tracker B917). It predates this task and is outside its
scope. It's reported for a todo item.
