---
description: P5a's report — the Learn half of the docs, its programs, and what the how-to, README and merge phases must assume — read before editing those pages or linking to them
status: done
---
PHASE P5a — done

SHIPPED:
- 22 pages of the outline's Learn half: five of Start, three tutorials, ten concepts, four of Coming from; the four P4 wrote are
  amended. None is a stub. `start/why-istalang` gives design.md's eight reasons, each with code and its limit, and when not to use it.
- Four packages in `website/programs/`: `greeting` (quickstart), `payment` and `agent` (moved from `landing/`, which quotes
  them), `expense` (a reactive form, a process and a web host with no framework).
- **Reopened for one debt: a program waits for a person at an inbox, never through a job.** Under a host that activates instances, the old
  approval sent no reminder, never expired and wasn't even saved while it waited. `approval`, `expense`, `agent`, `payment` and the
  landing's `purchase` and `snapshot` now have an inbox and a function that fills it. Under `ista run`, a live `passOn` in `main.ista` calls that function.
  The expense's form is `ista` too, so what is half typed survives a restart. `waiting.slow.test.ts` runs each in the shop's own host, days
  passing on fake timers, and each deadline also in a run that stays open. The tutorials, concept pages and landing sections say so.
- `programs.slow.test.ts` stops the quickstart, the agent and the expense halfway, runs them again on the same store, and checks that they carry on.

DEVIATED: none from the plan. Beside it:
- The site's link check opens this site's links only: a build failed on three docs sites that were up. Nothing
  notices an outside link that dies.
- `.dependency-cruiser.mjs`: the timer page's program isn't built in a fresh checkout, where the layer check failed; it is allowed now.
- `biome.jsonc`: a program's `.mjs` host may use the console, `process.env` and plain numbers.

PLAN IMPACT:
- P5c: `concepts/awaits-and-commits#outside-calls-are-the-exception` owns the rule on repeated calls and their keys; other pages keep a
  sentence and link. `how-to/idempotent-calls` is linked from seven pages, for passing an id and for reading the runtime's key.
- P5c: `how-to/node-host`, `deliver-events`, `retry`, `deploy`, `fix-frozen`, `limit-code`, `test-crashes` and `tools/editors` are
  promised by these pages; `deploy` must say how to find which versions still run, and `limit-code` must set both budgets.
- P5c, P6: `runtime.run(key) f()` starts `f` anew at each start of the program. A restartable `main` awaits an `ista const` (`greeting/main.ista`).
- P5c, P6: `assert` exists in test files only; show a result in a comment.
- P6, launch: `start/coding-agents` copies the skill from `node_modules/istalang/skills/`, so `skills` must be in the package's `files`.

DEFERRED: none.

DEBT FILED (debts.md), all open, for the lead:
- A suite's test title interpolating an Int is wrongly refused with 5951.
- The run-by-name example starts its work again in the std's docstring, the reference and the skill; would a std function that starts or rejoins named work remove the three-part idiom?
- A page's setup copies what the page shows, and nothing compares them.

QA: approve, at 04bd45826, after the reopening. "Redid the cold run from the built site: quickstart files unchanged, all 4 tutorials check and pass
their tests, agent kill/rerun matches the page, expense Try-it steps work in Chrome incl. both restarts; programs.slow 22 pass/2 skipped,
waiting.slow 11/11, site build+links ok. One note, not blocking: outline.md still asks interactive-form for a "live screen", but its form loop
is now ista." First pass, approve at f19c4ab27. "All 3 findings fixed; site build (examples + links) ok." Its first round: "Cold run of quickstart + all 4 tutorials works
(form in Chrome, incl. restart); programs.slow.test.ts 16/16; site build + links ok. [...] UNCOVERED: real npm install (unpublished; used npm pack
tarball); install.md's editor half points to tools/editors, still a P5c stub. ROOT CAUSE: only fences are compiled; prose rules on concept
pages are checked by nothing, and were summarised past their exceptions."

REVIEW: approve with debt, at 29afa6e07, after the reopening. "An inbox for people and a job for services is one rule, applied in the programs,
tutorials, concept pages and landing. I searched website/ for other waits for a person through a job and found none. [...] CORRECTNESS: no
findings." Its debt, that `passOn` is written in three mains, joined the run-by-name entry. First pass, approve with debt at f19c4ab27. "No new findings. I ran both new claims: 5 / 0 gives Infinity and div(5, 0) panics; `if known: 5 else: none`
is an Int?. The approval test output matches the page, and document examples pass 103/103. The two debts.md entries stay open for the lead."
Its first round's nine findings were resolved at beef2dc96.

RISK:
- An inbox keeps early answers: in the agent, an Enter pressed while the model works approves the draft that comes next. The page says how a web version avoids it.
- `ista run` itself is stopped and started again by tests, but its days can't pass: its deadlines are tested on the built program's own start, which keeps one open runtime as it does.
- Prose is checked by readers only. I ran the claims on cleanup, versions, messages and reactive state, not every sentence.
- `coming-from/workflow-engines` describes Temporal, Restate and Step Functions; three claims link to their docs, checked on 2026-12-22, and
  the table of words doesn't.
- Not run: `verify`, the whole quick and slow tiers.
