---
description: kit-checker-gaps p2g (crash-mode re-runs) phase review — read when fixing or re-examining p2g
status: active
last_updated: 2026-12-18
tags: [review, kit-checker-gaps, p2g]
---
REVIEW: phase p2g (30aa4b6b6..33efb70fc)
VERDICT: changes required

A second witness, not an instruction: validate each point yourself and decide.

QUALITY — must fix
1. clean-dev:step-back (split braided concerns), clean-dev:srp — `HeldCall`
   (`src/runtime/run/instances/remote-calls.ts`) braids two protocols in one class: within one
   instance (same-event follow) and across instances (waits told as committed turns). `#within`
   branches in the constructor, `answerIn`, `done`, `cameToWait`, `release`, `#answeredWith`,
   `#settleFollower`, `#arrivedIn`; of its 9 mutable fields, `#taken/#watched/#told/#waitedHere`
   and the `#toHolder` turns exist only for the across case. The phase added that whole protocol
   into the shared class. Direction: ask first whether the within case needs a `HeldCall` at all
   (holder == caller: a plain call whose future is the caller's own); else give the across protocol
   its own unit. 3+3 cases, not 3×3.
   cost if unfixed: every future change to cross-instance following is read against both modes.
2. design contract ("nothing the run needs after a wait lives outside what a snapshot writes or
   derives, or outside the segment's arrivals") — `HeldCall.#waitedHere` and `#released` are
   holder-side state kept in a TS object shared by both instances and all their re-runs. Question,
   possibly load-bearing: a holder segment discarded after a "waits" turn on an answer future it
   made drops that turn (new `Arrivals.#queue` rule: id not read back), and the re-run's
   `answerIn` then reads the stale `#waitedHere === true` and serves at answer time, not at the
   turn's place in order. If the holder runs other code taking from the same slot between the two
   (two receives on one `FakeQueue`), the re-run may hand the message to a different taker — the
   opposite of the banner's "the holder's segment run again decides alike". Either derive it from
   the holder's arrivals, or write down why this ordering can't differ.
3. Plan rule "deletes its tracker row" — B301, B803, B805 are still in `docs/work/tracker.md`
   (lines ~240–242), each still naming opt-outs/files that changed.
4. Design rule "the phase states for each which state was lost and which side of the contract now
   carries it" — no `reports/p2g.md`; R1 in the design still reads "unconfirmed… likely". State
   B301's actual cause (my reading: the caller held the holder's *run* and *function* across a
   run replacement, now resolved by name per answer: `HeldFunction {holder, target}`, `boundIn`),
   B805's and B803's (`resident.end` applied in `#committedRun`).
5. Acceptance drift — plan.md § P2g still says "every `-crashEveryAwait` opt-out R3 names is gone";
   the design was amended in-phase (lead decision, §14 calls made again) to keep two and add two
   (`started-mocked`, `disposed-at-await`). Update plan.md's acceptance to the decided contract so
   QA and the merge review judge the same thing.
6. Leak — `HeldCalls.#following` drops an entry only via `tellWaits`, which iterates `#watched`;
   within-instance calls never become watched, so every within call ever made stays in
   `#following` for the run's life and is re-walked by every `succeededBy`. Fix falls out of #1.

QUALITY — filed as debt
none (phase debt is paid in-phase)

CORRECTNESS
1. Question: `testing.handle` now spends `run.instance.nextInSequence()` (§19.2), so a test that
   makes handles shifts its random draws. Deterministic across re-runs, which is the point; confirm
   sharing the random sequence is intended rather than a counter of its own.
2. Nit: `HeldCalls.succeededBy(next, readBack: (id) => unknown)` — type it
   `(id: number) => RunObject | undefined` (what `Arrivals.readBack` returns).

ARCHITECTURE DOC
Accurate for what changed (architecture.md mocks bullet, runtime.md function slots, reuse line).
Re-check runtime.md's function-slots paragraph if #1 or #2 changes the shape.

ROOT CAUSES
`HeldCall` is one mutable object standing in for a relationship between two instances' runs and
all their re-runs; state for both ends (and both modes) accrues on it, so it becomes a third store
beside snapshot and arrivals — the very thing the phase's contract forbids. Shaping the
cross-instance follow as messages each side derives from its own arrivals, and the within case as a
plain call, removes both #1 and #2.
Paid well: `outcomeJson` with its policy passed in (debt), `World.callIn` / `whenCommitted` over
the existing resident inputs/effects, `HeldFunction` by name, arrivals dropping turns on objects a
discarded segment made.

## Recheck (feacadc65) — VERDICT: approve

1. Fixed: `held-calls/within.ts` (`WithinFollow`, an invocation) and `across.ts` (`HeldCall`)
   apart; crossing and the holder's answer shared (`crossing.ts`, `answering.ts`).
2. Fixed: waits and releases reach the holder as inputs of its segment (`callIn` at the caller's
   commit); `answerIn` resets `#waitedHere`. Residual question (no change asked): a holder read back
   with the answer future kept (`readBack`) starts with `#waitedHere` as the discarded segment left
   it, until that segment's tell inputs replay; if the holder's ready queue can run before them,
   reset it in `readBack` or note why it can't.
3. Fixed (tracker rows gone). 4. Fixed (`reports/p2g.md`, design R1 stated).
5. Delegated to the lead: plan.md § P2g acceptance still says every opt-out is gone.
6. Reduced: only across calls never waited on and settled stay in `HeldCalls.#following`; nit.

## Recheck (cd9c626dd) — VERDICT: approve

Residual question closed: `#waitedAtCommit`, taken at the holder's commit through the new
`Invocation.committed` and restored in `readBack`, is the value the snapshot stands for, so a
read-back holder resumes from its commit and its replayed inputs redo the rest. Small, local, and
through the existing invocation seam.

## Recheck (16851d8d2, 7bd917c6c) — VERDICT: approve

Tests only, plus the report held back for QA: nothing structural. Nit: in mocked-takes.test.ista,
"…leaves the rest posted for the next receive, crashing or not" runs only the crashing case.
