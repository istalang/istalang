---
description: seni's merge review of hosted-app P5 (snapshot sync), verbatim — the fix list for P5's reopen
status: active
last_updated: 2026-12-19
---

# Merge review (seni, r18) — VERDICT: changes required

QUALITY — must fix
1. No punning (AGENTS.md "one representation per meaning") — appkit/views.ista `_event` tells an edit from a press by matching the error text "No input is there" from drawing.ista `edit`. The contract merged Edit/Press into `Input.Event`, so the library has to decide which one it got, and it should decide in one typed place: one `Mounted.input(path, value)` in drawing.ista that looks at a single `_now()` and acts on the input or button at that path. That removes the string match and the second `_now()` evaluation.
2. No double standards / Contain complexity — call failures are handled in more than one way. `startSlot`'s query path turns a throw into `Panicked`. `startAction` and `deliver` let it escape `post`, and by then the document version has already moved and the Patch push is queued. The tab gets an error for a post the server committed, and the outcomes of earlier calls in that post are lost. Fix it once: `runCall` (or `activate`) turns any throw into `Panicked`, and the query-only try/catch goes away.
3. Trust boundary — appkit/views.ista `_delivered` sets `taken = true` before the value is decoded; a malformed `Call.Deliver` uses up a `once` view. Check the value at delivery: give `_Door` a `takes: fn(json.Json) -> Bool` built where `E` is known (as `begin` is), and refuse before `taken`. Add the case to forged.slow.test.ts.
4. DRY — mirror/index.ts `door()` and server/running.ts `activate()` both build an activation call (fresh id, clock, externs, answer found by id). Put it in one function in program/world.ts that returns `{ outcome, spawned }` (with `outcomeOf`).
5. Deep modules / one codec — sync/document.ts `text` and `read` just pass through to `encodeJson`/`decodeJson`; delete the aliases and use `istalang/json` everywhere.

CORRECTNESS
1. appkit/views.ista `_step` `Answer`: a refused or panicked query keeps `asked[id]` and never reaches `results`, so it draws `Fetched.Loading` forever. Answer the failure into the results.
2. bridge/http/server.ts: a POST body that isn't JSON text throws from `read()` as a non-`Malformed` error → 500, not the documented 400.
3. bridge/contract.ts `Output.drawing: Json` vs contract/views.ista `drawing: Drawing? = none`; mirror/view.ts reads none as "unchanged". Pick one meaning, state it in views.ista, make the TS mirror match.
4. examples/package.json: pin `rfc6902` and `zod` exactly like the rest.

QUALITY — filed as debt (debts.md, f4f67875f)
1. A tab's resync (`current`) reopens the view, which for a page reruns `load`, `open`, `update` and a Props push just to read the document.
2. A stale Answer post drops the outcome of a call the server already ran.
3. Two ways to tell `Opened | Refused` apart (`'why' in` vs `_type`).
4. Question: `Place.Inbox` erases `Audience<R>`/`Remind` to `json.Json` inside the typed contract. Is that load-bearing?

INTEGRATION
- Bridge size: rough count ~972 against the amended 950; re-measure the way design.md §3 counts.

ARCHITECTURE DOC
- design.md §3 "Rules" public-module list is out of date (lead's).
