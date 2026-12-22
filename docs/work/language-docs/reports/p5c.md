---
description: P5c's report — how-to and tools pages, the shop and its Node.js host, the runtime fix for frozen instances, which host rules are on which page — read before changing those pages, a host, or what a frozen instance keeps
status: done
---
PHASE P5c — done

SHIPPED:
- The 22 how-to pages and 5 tools pages, none a stub. Every example compiles, every test a page shows was run, and most claims of the
  text were run too, as tests or against the CLI.
- `website/programs/shop`: an order, a SQLite store, a host class and a web server, which `node-host`, `deliver-events`,
  `fix-frozen`, `deploy`, `own-store` and the test pages quote. Also `timer` (a program in a page), `prices` and `till` (a linked package).
- Each command and output of `node-host`, `deliver-events` and `fix-frozen` was compared with a run from the packed npm package.

DEVIATED (each approved by the lead):
- **A runtime bug is fixed here**, `fix(runtime): a frozen instance keeps the call that froze it until its operator acts`. For the human:
  a frozen instance was saved again whenever something reached it, a later call or just the program's job loop, and that save dropped
  the record of the call that had failed. A retry then ran nothing, or the wrong call: a payment was lost. A call into an *ended*
  instance also turned it back into a frozen one. Now an ended instance is never written again (`instances/commits.ts`).
  Tests: `src/runtime/host/entries/frozen-instances.test.ts`; all of `src/runtime` passes, quick and slow.

PLAN IMPACT:
- P6, and whoever writes on hosts: **no timer of an instance fires while one of its jobs runs**, since an activation fires what is due
  as it begins. Waiting days for a person belongs in an inbox. The approval tutorial and the landing's purchase race a deadline against
  such a job: they work under `ista run` only (debts.md).
- The browser needs `buffer` and `util` installed and `process.env.NODE_DEBUG` defined. `how-to/browser` says so; nothing in the package does.
- The VS Code extension installs only from a clone; `tools/editors` says "isn't in the marketplace yet". Change it when it is published.

RULES OF 17.3, and where they are:
- `tools/runtime-api`: starting, activating, inspecting, watchers, retry and terminate, spawned instances, budgets, logs and that they aren't
  kept, effect keys, resolvers, what may be started, refusals, timers waiting for jobs. `reference/externs`: keys, JSON.
- `tools/cli`: `ista run` with `--store` and `--host`, `ista build` with each option, the interface's parts.
- `how-to/node-host`, `fix-frozen`, `limit-code`, `own-store`, `deploy`: the same rules at work.
- Left out as internal: how a key spells a function type, since no function a host starts or provides takes one; how a build settles a generic start's omitted mark or default; how a function in an annotation or a constant is
  kept as a start, and which parts of a constant can't be exported (the build's error says so); the interface's `held` parts, and in
  which direction each named type is described, which its readers see in the file.

DEFERRED: none.

DEBT FILED:
- The host's loop is written by hand three times; should the package ship one? (P5c review)
- The approval tutorial, the landing's purchase, `expense` and `agent` wait for people through jobs (above).

QA: pending.

REVIEW: pending.

RISK:
- Not run: the PostgreSQL code of `own-store`, and the Neovim and Helix settings of `tools/editors`: none of the three is on this machine.
- `npm run cohesion` fails on `src/documentation/index.ts` (11 exports, 10 allowed), as it does on the task branch since `summarized` was added there: not this phase's.
- Not run: `verify`, the whole quick and slow tiers.
