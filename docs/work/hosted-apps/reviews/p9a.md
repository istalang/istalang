---
description: phase review of hosted-apps P9a (merge fixes: host and budgets) — read before re-reviewing P9a's fix commits
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [review, hosted-apps, runtime, budgets]
---

# Review: phase P9a

REVIEW: phase P9a (68e9704f..47bf6c2e)
VERDICT: changes required

This review is a second opinion, not an instruction. Check each finding yourself before acting on it.

Most of the phase is clean. `restore` has one call site now, and every invocation is built through
`invocationOf`. `HostEntry` is the one per-entry shape, and budgets are merged and checked in one place
(`mergedBudget`). `WorldProgram` has its own home, and `restore.ts` is at 337 lines. The fixes below are
small.

## QUALITY: must fix

1. **Local reasoning (temporal coupling).** `readBackCalls` (`host-answers.ts`) decides "panicked → nobody
   is answered" from the mutable `resident.status`. In `recovery.ts` `restored`, this only works because
   `committedRun` runs *before* `resident.status = { kind: 'active' }`. If someone swaps those two lines, a
   retry answers every host call a second time, and nothing warns them except one test.
   Direction: decide from the snapshot being read back (`committed.status.kind`), which already holds
   `panicked` on every path that reaches here (`commit` stores the panicked snapshot as `committed`). The
   order then stops mattering. The merge review's root cause applies here too: derive from persisted data,
   not from state kept beside it.
   cost if unfixed: an ordering rule that nothing names, guarding a double answer to the host.

2. **One cost rule, marked in the table (plan Q8).** `_popLast` (`stdlib/prelude/arrays.ts:68`) is still
   `fixed`, although it spends inside `context.changes(0)` like `push` and `setIndex`. The merge review
   listed it among the five. The marker is only useful if it is complete.
   cost if unfixed: `byContext` can't be trusted as the list of natives that spend through their context.

3. **The plan's contract (B.2): two deviations, both defensible, neither recorded.**
   - The AC says "`Resident.answers` is gone", but it was renamed to `callsAtCommit` and is still rebuilt at
     every commit. I think keeping it is correct: a rerun in the same world has to answer the callers of
     in-world `fromInstance` calls, whose answer closures can't be derived from persisted data. A call that
     ended during the failed segment is also gone from the replaced run.
   - The AC says "(`unanswered` on terminate)", but the code answers nothing on terminate, because the
     panic already answered every host call (§17.3 "Its answer … or the context's panic"). That matches
     the spec, and the tests assert it.
   Direction: amend plan §P9a and design §4, and give the reason. As things stand, the merge re-review will
   flag both again as unmet ACs.

4. **Derive, don't mirror (minor).** `host/index.ts` adds a `stored` Set beside the `byHash` memo, only to
   skip a write that the merge review called idempotent. Its comment ("whichever form of the program this
   runtime took first") also misleads, because a built module never writes anything.
   Direction: write on every Definition deploy and delete the Set and the comment. Or, if the write cost
   matters, say that in the comment.

## QUALITY: filed as debt

None. Every item above is small enough to pay in this phase.

## CORRECTNESS

1. **`log.write` can do unbounded work that fuel never stops** (`stdlib/log/natives.ts` `plainSize`).
   `plainOfJson` memoizes per composite node and returns "the same object for an array or map it met
   before", so the plain fields can be a DAG. `plainSize` walks it as a tree, with no visited set, and
   spends only once it has finished. A `Json` value built in n steps as `a = [a, a]` (n units of fuel) has
   2ⁿ tree nodes, so `log.info("x", a)` with n≈60 hangs inside the native, before `context.spend` is ever
   reached. Before this phase `log.write` didn't walk at all.
   Please confirm with a repro first, since I reasoned this from the code without running it.
   Direction: spend as it walks (`context.spend` per part, or in chunks), so an over-budget record panics
   early. Or count each shared node once, if a record should cost what the instance built rather than
   what the host will read. Add the DAG case to "charges a log record by its fields' size".

## Nits

- `strings.ista`: `self._between(0, offset).length()`, which turns a UTF-16 offset into a code-point
  position, is now written twice (`indexOf`, `lastIndexOf`). One private helper would replace both.
- Banner lines over 100 columns: `entries/hosting.ts` (the "Nothing of one call's world…" line) and
  `refusal.ts` (the "wrong length … non-negative integer" line).

## ARCHITECTURE DOC

`docs/arch/runtime.md` is accurate: `HostEntry`, `callsAtCommit` and `readBackCalls` are as built. Design §4
and §6 need the two notes from Quality 3.

## ROOT CAUSES

- **Cost rules written as walks over a tree, in a value model that shares.** Values and plain JSON are DAGs
  under copy-on-write. Every cost measure that walks a value has to state whether it counts nodes or the
  expanded tree, and it has to spend while it walks, never after. That stops this from coming back in the
  next native that charges by size.
- **The plan's direction was taken as the spec.** The merge review's direction ("delete the map",
  "`unanswered` on terminate") rested on premises that the code disproved. The implementer was right to
  deviate, but the deviation lives only in the code. When the code disproves a plan's premise, the fix
  includes amending the plan.
