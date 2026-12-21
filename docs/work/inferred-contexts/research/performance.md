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
within the run-to-run noise of a shared, loaded machine. The largest median differences are an
edit inside a body whose clause infers, +9.9% (38 ms, checked twice), and `test-app`'s whole check,
+7.9% (45 ms). Re-solving callers after a callee's clause changes costs nothing measurable. Memory
is unchanged. In the profile, what inference adds (the
second pass and the solve) is about 3% of a hosted-app check.

## Setup

- **Baseline:** `056bdf775` (main before P1), unpacked with `git archive` and built with
  `npm run build`. Its examples still write their `using` clauses and import the old way.
- **Head:** the task branch at `0f56ca34a` (P3 merged), built the same way.
- Each tree checks its own examples and std, which is the real before and after for an author.
- **Workloads:** `scripts/profile/check-workloads.ts` and `inputs.ts`:
  - `hosted:<package>`: one hosted-app package checked, as `ista check` loads it;
  - `edit:<name>`: an editor's re-check after one of `inputs.ts`'s `leaveEdits`;
  - `fb-warm`, `std-tests`, `every-std`, `corpus`: the existing checks.
- **Run on head:** `npm run profile:check -- <out> cpu <workload…>`. It prints each repeat's
  milliseconds; the medians are below.
- **Run on the baseline:** copy `check-workloads.ts`, `inputs.ts` and `from-dist.ts` into its
  checkout, then run the same command after `node --import ./scripts/ista-text-hook.ts --import
  ./scripts/profile/from-dist.ts`.
- The whole checks below were taken with an earlier scratch harness of the same shape, before these
  workloads existed: warm, the median of the runs given. `profile:check -- <out> cpu hosted:ista/leave …`
  reproduces them.
- **Memory:** `/usr/bin/time -l`, the maximum resident set of one cold check per process.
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

## Editor re-check after one edit

Each `edit:<name>` workload:
- opens hosted-app's `leave` in a `Workspace` (`projectProgramLoader`), as the language server does;
- toggles one edit 20 times, each sample being new text to the edited module's diagnostics.

The cells give the medians of three interleaved rounds, in ms, under `cpu` mode's profiler. The
inference-only path is `clause` against `body`: the same function, edited with and without changing
its inferred clause.

| Edit | What it exercises | Baseline | Head | Δ |
|---|---|---:|---:|---:|
| `caller`: `teamView`'s text | a body whose clause infers: checked twice on head | 387.4 | 425.8 | +9.9% |
| `plain`: `daysMeter`'s product | a body using no context: one pass | 220.3 | 223.2 | +1.3% |
| `body`: `_note`'s literal, `0` ↔ `1` | a callee of `teamView` keeping its clause | 397.3 | 419.6 | +5.6% |
| `clause`: `_note` with and without `state(0)` | the callee's inferred clause changing between none and `{view: Scope}`, so `teamView`'s solve runs again | 380.9 | 390.5 | +2.5% |

- **Re-solving costs nothing measurable.** On head, `clause` (390.5) is no slower than `body`
  (419.6), the same callee's edit that changes no clause. On the baseline, `clause` reports 5553 at
  `_note`, which writes no clause there. It is a timing reference only.
- **`caller`'s +9.9% is the second body pass,** not invalidation: `teamView`'s body uses contexts,
  so it is checked twice. The rounds spread widely (head 387–426 ms, the first round's 1,512 ms
  dropped as load; baseline 348–389 ms).
- A first, unprofiled measurement of `caller` and `plain` gave +6.6% (339.8 → 362.3 ms) and +0.2%.
- `_note` is added by the workload itself (`inputs.ts`): a call to it first in `teamView`, and its
  declaration at the end. Both of `clause`'s texts check clean on head.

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

So the hotspots the plan names together cost at most about 3% of a check: the first pass, the
second check and the solve. Incremental invalidation, the `clause` edit, adds nothing measurable
over an edit keeping the clause. None is worth a change: the cheapest candidate is the second pass,
and it is 0.4%.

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
scope. It is filed as tracker P76.
