---
description: raw scout report for proposal 20 planning — deferred-call sites by head, which fail the one-call short form or send a `let`, std callbacks unable to take a trailing lambda, tests pinning today's semantics, and every doc line to edit; read when migrating code, tests and docs
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, research-raw, migration, stdlib, spec]
probed_commit: a233f1502
---

# Brief

Read docs/proposals/done/20-trailing-lambdas.md. WHY: size the migration and std/spec/doc edits, to
decide whether migration is its own phase and how to split. Findings that change the plan: sites
whose meaning silently changes, std functions that can't take a trailing lambda but are used with
deferred calls, tests pinning today's semantics. Asked: deferred-call sites by head (errors under
the one-call rule, `let` reads); std signatures whose callback isn't the last ordered parameter;
tests pinning 5640/5643/5022 and "computed now"; spec/reuse/arch lines to edit; quality flags.

# Report

Counted with regex plus a perl balanced-paren pass over `.ista` (src, test, examples), ista text in
TS tests (src, test, scripts), and docs/spec, docs/guide.md, docs/reuse, docs/arch; comment lines
skipped. Flagged when the call's arguments (after stripping `fn(...)` literals) contain `name(`,
`await`, `?`, `&`, or a `.m(`/`?` follows the call. "Reads a `let`" = an argument names a
`let`-declared variable of the same file. Heuristic.

## 1. Deferred-call sites

| head | .ista | TS-embedded | spec+guide | would error (short-form rule) | reads a `let` |
|---|---|---|---|---|---|
| `spawn` | 73 (+4 on PascalCase paths) | ~49 src, 19 scripts/rewrite | 7 | 2 .ista: `spawn takesBox(Inbox.create<Int>())`, `spawn Job{box: Inbox.create<Int>()}.run()` (test/corpus/concurrency/invalid-spawn.ista); 1 TS `'spawn Job{a}.run()'` (parser test) | 2: `spawn echo(xs)` (test/suites/aliasing.test.ista:61), `spawn grow(cart)` (test/corpus/concurrency/spawn-isolation.ista:21) → sendability errors; also invalid-spawn.ista:31 `spawn bump(&n)` |
| `runtime.run(runtime.id()) _main()` | 276 (boilerplate) | 161 | 4 | 0 (no args) | 0 |
| `runtime.run("k") f(...)` | 2 | 16 | – | 0 | 0 |
| `rt.call(...)` | 12 | 10 | 0 | 0 | 2, test/corpus/values/context-call-copies.ista: `rt.call("ctx") echo(callerXs)` (:32), `saveState(sent)` (:42) |
| `runtime.isolate` | 1 | 0 | – | 0 | 1 (aliasing.test.ista:62 `let xs`) |
| `runtime.delegate` | 1 | 27 (14 in src/stdlib/runtime/delegate.test.ts) | 9 | 1 TS `runtime.delegate orders().receive()` (src/cli/commands/run-host.test.ts:39); 2 docs: §7.3 `03-references.md:18` `runtime.delegate signatures(signer).receive()`, guide.md:68 | 0 |
| `hold` | 18 (5 `hold onExit …`) | 2 | 8 | 0 code; 5 docs: `hold reviewQueue(role).sendRevertible(req)` in 07/01-variables.md:33, 20-examples/01-purchase-approval.md:128,:148, 03-broadcast-with-expiry.md:26, guide.md:305 | several loop vars and `let k` (hold-scopes.ista); `hold` calls at once, behaviour unchanged |
| `onExit` | 8 | 4 | 6 | 3, test/corpus/holders/defer.ista: `onExit note(log, "held " + String(count))` (:16,:20,:24) | 2 read `let count` |
| `retry` | 2 (corpus deferred.ista) | 3–5 (parser test) | 5 | 1 TS `retry load(id).process()`; 1 in §6.5 | 0 |
| `start` | 0 (lifetimes.test uses `hold start(job)`) | 1 | 0 | 0 | 0 |
| others (`later`, `outer`/`inner`, `pool.submit`, `optional`, `eventually`, `run`, `send`, `twice`, `pair`, `kept`, `wrapper`, `test("t")`) | ~17 in test/corpus/deferred-calls/*.ista, test/suites/functions.test.ista, invalid-suites | ~15 (`keep`, `never`, `later`, `middle`, …) | – | deferred.ista:62 `later(log) load(log, 2).process()`, :64 `bump(note(log, "x ", 4))`, invalid-suites.test.ista:63 `test("t") check(fetch())` | – |

Bottom line: ~8 code sites and ~7 doc examples fail the short-form rule; ~6 code sites hit the
`let` sendability error. Most sites are simple.

Silent meaning changes when braced:
- defer.ista's outcome header pins `"held 3"`/`"last 5"`; with a shared `count`, `held` reads 5 (braces forced anyway by `String(count)`).
- `runtime.delegate verdicts(req.id).receive()` (guide) and `orders().receive()` (run-host.test.ts): today `verdicts()`/`orders()` runs in ista code; bracing the whole call moves it into the live job.

## 2. Std callbacks that can't take a trailing lambda
- **`reduce`** — the only public one: `M fn reduce<T, A, M in Mark>(self: Array<T>, f: Fn<(A, T), A, M>, initial: A)` (src/stdlib/prelude/prelude.ista:977). Uses: 3 calls in prelude.test.ista:39–42 `reduce(fn(sum, n): …, 0)`; docs 19/03-built-in-types.md:14 `reduce(f, initial)`, guide.md:133 `reduce(f, init)`.
- Private only: `_queueOf(opened, make, key)` (testing.ista:357), `_list`/`_run(suite, title, …)` (testing.ista:47, 52).
- Example code: FormBuilder `computed(self, eval, initial)` (examples/FormBuilder/computed.ista:51), never used deferred.
- Test fixture `pair(f, g)` in invalid-deferred.ista: still no ordered param left; error changes.
- Already fine: `retry(attempt, times = 3, backoff = 1s)`, `onExit(f)`, `start(job)`, `Holder.op_call(self, make)`, `test(title, body)` / `test(title, setup, body)`, `spawn(f)`, `delegate(job)`, `isolate(f)`, `rt.call(self, key, f)`, `runtime.run(key, f)`, `mock(target, replacement)`, `expectPanic(f)`, `withClock(body)`, `onCancel`, `subscribe`, `onMessage`, `map`/`filter`/…, `sort(self: &, order)`.
- Binder today: "first unfilled parameter taking nothing" (`bindDeferred`, src/compiler/checker/resolution/choosing/binding.ts:193); no live site depends on its difference from the new rule.

## 3. Tests pinning today's semantics
- 5640/5643: test/corpus/deferred-calls/invalid-deferred.ista (5643 ×2, 5640, 5641, 5642, 5644), test/corpus/concurrency/invalid-spawn.ista (5640, 5643, 5644 ×3).
- 5022: invalid-select.ista, invalid-closures.ista, guide row in src/compiler/checker/check.test.ts:313 — not deferred-specific.
- Whole-file "computed now": src/compiler/checker/desugaring/deferred-calls.test.ts (fast-check law `g f(args)` runs as `g((fn(x): fn(): f(x))(args))`, plus 10 tests incl. "captures what a variable holds now"), deferred-call-cores.test.ts (135 lines), src/compiler/parser/grammar/expressions/deferred-calls.test.ts.
- Corpus outcomes: deferred.ista ("load later | x inner…"), defer.ista, aliasing.test.ista `spawnCopies`, context-call-copies.ista, spawn-isolation.ista, invalid-suites.test.ista:62–66 ("a deferred call computes what it passes now", 5951).
- Snapshots: no vitest snapshots; goldens (test/golden) record outcomes/logs/host calls, not frame layout. Frame layout only in src/runtime/snapshot/read-back.test.ts, with no `let` read by a deferred call. No test found that changes because a durable `let` becomes a cell.

## 4. Docs to edit
- docs/spec: 06/05-deferred-calls.md (rewrite); 06/01-function-declarations.md:68; 06/02-methods-and-static-functions.md:15; 05/05-annotations.md:49; 09/01-marks-and-the-data-rule.md:24; 10/03-precedence.md:17; 07/01-variables.md:24,:33; 07/03-references.md:18; 14/00-persistence.md:22; 16/00-lifetimes-and-disposal.md:103,:105 (":105 `onExit f(x)` computes its arguments now … Pass a lambda to read…"); 17/01-program-structure.md:15,17,29,35; 17/03-host-interface.md:24; 18/00-testing.md:21; 19/02-standard-modules.md:23; 19/03-built-in-types.md:14 (`reduce`); 20-examples/01-purchase-approval.md:81,128,148; 03-broadcast-with-expiry.md:26; cheat sheet 00-cheat-sheet.md:172 ("req computed now"), :176.
- docs/guide.md: 40, 63, 68, 133, 287, 298, 305, 340, 380.
- docs/reuse: calls-and-resolution.md:61, :98 ("a closure over constants"); syntax-and-trees.md:60, :71; types-and-fitting.md:29.
- docs/arch: architecture.md:51, :407 (desugaring as `{ const v = x; fn(): f… }`); definition.md:187, 241, 242, 252.

## 5. Flags
- The proposal says "Error 5001's sendable message gains the const hint", but 5001 is the generic `typeMismatch`; capture refusals are 5644 (`captureBeyondSendability`). The hint needs its own wording path, not a 5001 change.
- Stale diagnostics: 5641 ("none of its parameters left unfilled is a function taking nothing") and 5643 ("computes what it passes now"); 5643 disappears.
- Migration tooling: scripts/rewrite/ has a token-run rewrite engine with a `deferred-calls` pass (defer-statement.ts, spawn-chain.ts, tested) — reuse rather than a new tool.
- 16 non-test files consume `DeferredCall` (formatter, binder, editor hover/semantic-tokens/completion, alias-rewrites, syntax chains/readings).
- The migration is small (~15 code edits + ~7 doc examples) and can ship with the semantic change; test rewrites (checker fast-check law, corpus headers) are the larger part.
