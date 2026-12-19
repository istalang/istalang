---
description: cold review of hosted-app P6 (host and link skeleton) — read before fixing P6 or starting P7
owner: reviewer
status: active
applies_to: examples/hosted-app/host
last_verified: 2026-12-19
last_updated: 2026-12-19
tags: [review, hosted-app, host, link]
---

REVIEW: phase 6 (fize)
VERDICT: changes required

This is a second witness, not an instruction: check each finding yourself and decide.

## QUALITY — must fix

1. **No double standards / Step back: the host's rules are checked in two ways.** An unbound extern
   panics its caller where it is written (`externs.ts` `refused`), but an illegal `runAt` (from a
   context) or `retire` (by a non-parent) is recorded, then refused *after commit* by `applyEffect`
   reporting to `failed`, and in a browser `runAt`/`retire` are bound and only refused later by
   `browserLink.moved/retired`. Both checks depend only on the caller's name and the arguments, so
   they can be decided inside the extern and panic there.
   - Consequence today: the offending instance carries on as if it moved (its later segments run on
     the server believing they are at a person, their `screen` messages undeliverable), and the
     failure surfaces detached from the code that caused it. Also diverges from messaging-design.md
     §3's table ("In the browser: refused" = panics with the key).
   - Fix shape (fewer lines): each extern checks, then panics or records a thunk; the outbox becomes
     `(() => void)[]`. This deletes `Effect`, `applyEffect` and its `{send, link, failed}` bag, the
     second `parentOf` call and the `parent: parentOf(name) ?? ''` sentinel (one meaning per value).
     `externs.ts` is at 79 lines against the design's 40; this is most of the gap.
   - cost if unfixed: every new host rule gets a third place to live (extern, apply, link), and
     misuse in appkit (P7) fails far from its cause.

2. **Interface segregation / Liskov: `Link` is one fat interface for two different sides.**
   `browserLink` implements `moved`, `retired` only to report "not supported", and `runsElsewhere`
   as a constant `false`; clean-dev names exactly this ("override that just throws 'not supported'").
   The sides differ in a capability (moving and retiring views), so express that as a capability
   the browser's host lacks, not as a method that fails: e.g. `Link { carry, runsElsewhere? }` plus
   an optional `views: { moved, retired }` on the server's; a host given none binds `runAt`/`retire`
   through the same `refused(key)` path (finding 1).
   - cost if unfixed: P7's page and platform code each learn which `Link` methods are real on which
     side.

## CORRECTNESS

3. **The one trust boundary trusts its input** (`host/link/http.ts` `serveLink`). A POST body is
   `decodeJson(text) as Frame` with no validation: malformed JSON, or `{"kind":"message"}` without
   an envelope, throws inside the async handler (`frame.envelope.from` in `server.ts` `received`),
   and the handler's promise rejects with nobody catching it: Node's default ends the whole server
   on an unhandled rejection. Identity is the only thing the host enforces, so this is where it must
   be robust. zod is already the examples' validation idiom and dependency.
   - Simpler at the same time (Step back): only `message` frames go up. Make the up direction an
     `Envelope`, not a `Frame` (`received(person, envelope)`), validated by one zod schema; the
     `frame.kind !== 'message'` branch in `server.ts` disappears.

4. **One failed POST stops every later frame** (`linkOverHttp`): `sent = sent.then(fetch…)`; once a
   fetch rejects, `sent` stays rejected, every later `.then` is skipped, and each frame becomes an
   unhandled rejection. A non-2xx answer (401) is also silently ignored, and `readFrames` loops on a
   401 stream every second without calling `broke`. Report a failed post to `broke` and keep the
   chain alive (`.catch` per post).

5. **`withSnapshot` puns `''` as "no snapshot"** (`server.ts`): a record without a snapshot is a
   broken invariant (a record is put only after its commit), and `''` would be adopted by a browser
   as a snapshot. Throw instead.

6. **`runAt` "once" is not enforced**: two `runAt`s in one activation put two records, the second
   overwriting the first's person; the first person's browsers keep a view no `retired` frame ever
   removes. Folded into finding 1 if the extern checks it (it knows whether it already ran for that
   instance in this activation; across activations the server already treats it as moved).

## Conformance (§10 / acceptance)

7. Tests named in §10 that are missing: *the outbox applied only after commit* (a discarded
   segment's `send` never leaves; the host's central safety claim), *a snapshot of another build is
   dropped* (one assertion on the prefix), *one activation at a time*. The `§12` verdicts and the
   line count belong in a phase report (`reports/p6.md` is absent); §12.7 (a view reads no extern
   constant) has no test or statement yet. The count (≈564 by non-blank, non-comment lines vs 515)
   is only in the edited design table.

## QUALITY — test code (must fix, small)

8. **DRY, test kit**: `http.slow.test.ts` rebuilds a browser by hand (store, `browserLink`,
   `createHost`, the `screen` listener, `failed`, a second `seed`), duplicating `browserOf`. Let
   `browserOf` take the transport (`up` and how it connects) so the HTTP test passes
   `linkOverHttp`. The `failed` lambda is written three times; one `world.failed` in `worldOf`.
   `heldClock` beside the toolchain's `ManualClock` is load-bearing (ManualClock jumps, the test
   needs time held): keep it, and say so in its comment so nobody "fixes" it.

## QUALITY — filed as debt

9. -> debts.md (Review P6, fize)

## ARCHITECTURE DOC

`boundary.md` and `runtime-and-persistence.md` are updated for `istalang/directory-store`; still
accurate. messaging-design.md §4–5 were edited to match the build; after findings 1–3 its externs
table, the browser row and `Link`/`Frame` need the same pass.

## ROOT CAUSES

- **"Same host on both sides" was taken as "same interfaces on both sides".** The sides differ by a
  capability; forcing symmetry produced methods that only fail (2) and refusals in the wrong layer
  (1). Asymmetry should be an absent capability, decided once, where externs are bound.
- **Deferring decisions that are already decidable.** Checks that need only the call were moved to
  after commit along with the effects, which is what made a data union plus a dispatcher necessary.
  Record effects late; decide rules early.
- **The trust boundary was coded like an internal seam** (3, 4): casts and happy-path promise chains
  are fine between our own units, not where a browser talks to the server.

## Recheck (05169f836)

VERDICT: approve with debt. Findings 1–8 and the four debts are paid: rules decided in the extern,
the outbox holds thunks, `Moving` is the server's capability only (browser binds `runAt`/`retire`
refused), the up direction is a zod-parsed envelope with 400 on non-JSON, the post chain survives a
failure, the `''` sentinel throws, `runAt` once is enforced, the missing tests exist (probe,
frames, one-at-a-time), `browserOf` takes a transport, and p6.md carries §12 and the count (604 vs
515; the human's call per the plan). One question filed in debts.md: effects of an activation's
committed segments are dropped when a later segment panics.

## Recheck (5ad797c30, 406e8f4cc, a0a4772b3)

VERDICT: changes required, for one blocking defect.

1. **`host/build/` is not committed.** `examples/hosted-app/.gitignore` has `build/`, which matches
   `host/build/`, so `build.ts` and `on-disk.ts` exist only in this working tree
   (`git ls-files examples/hosted-app/host/build` is empty; 5ad797c30 deletes `host/build.ts` and
   adds nothing in its place). On a clean checkout every executor, server, browser and test import
   of `../build/build.ts` fails. Rename the folder (e.g. `host/app-build/`) or anchor the ignore
   (`/build/`), then commit it.
2. Question, not blocking: a panic may be reported twice, once by the runtime's `reports.panicked`
   (`deployed`) and once by the `answers` loop in `activate`. The `answers` loop also falls back to
   `''` when an answer has no message. If one report per panic is intended, keep one path.

The rest of the restructure is a simplification and holds up: one executor per side, the server's
`MovedViews` as its only moving capability, `Link`/`Frame` gone in favour of hono routes and one
`views` event, identity checked at the POST (403), and the browser's posts surviving failures.
a0a4772b3's acceptance of dropping a panicked activation's effects is reasoned (a panicked instance
is frozen for good); the debt question is settled.

## Recheck (66ce5004e)

VERDICT: approve. `host/build/` is committed and the ignore anchored to `/build/`; a panic is
reported once (a heard one from its answer, the rest by the runtime), with no `''` fallback.
