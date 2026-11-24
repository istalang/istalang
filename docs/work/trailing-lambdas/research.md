---
description: digest of the implementation research for proposal 20 (trailing lambdas) at a233f1502 — what exists, what the work replaces, sizes, risks; read before planning or implementing it, then the raw reports in research-raw/
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [proposal-20, trailing-lambdas, research]
---

# Trailing lambdas — implementation research

Probed at `a233f1502`. The scouts' briefs and full reports are in `research-raw/`: `parser.md`
(syntax, formatter, editor), `checker.md` (checker, binder, closures), `migration.md` (sites, std,
tests, docs). Paths are under `src/`.

## What exists

- **Deferred calls** parse as `DeferredCall { taker; call }` (`parser/grammar/expressions/deferred-calls.ts`,
  any expression after the taker) and are desugared in the checker
  (`checker/desugaring/deferred-calls.ts`, 275 lines) into `Call.given`: a lambda over hoisted
  constants. All their errors (5640–5643) are the checker's. 16 non-test files read the node.
- **`{` after any name** is a struct literal today, whatever its case (`postfix.ts`
  `structLiteralParselet`); `retry { … }` and `if ready { … }` give 5012 "not a struct". `fn` is
  prefix-only. Heads report a generic 2001 for a missing `:`. `retry:` + block gives 2130 (labels).
- **The one-line `;` rule** (2012, `parseBlockExpression`) applies to lambdas' braces too.
- **Argument binding** has one home (`checker/resolution/choosing/binding.ts`, `bindDeferred`:
  first unfilled parameter taking nothing). Function values' arguments (`value-calls.ts`) ignore
  `given`.
- **Lambda arity** is the written parameters' (`postponed.ts` `lambdaAccepts`), which also filters
  overloads; nothing handles candidates disagreeing on a callback's arity.
- **Names** resolve in the binder (scope) and linker (module, imports, prelude); parameters are
  declared there and again in the checker.
- **`ReturnScope`** refuses `return` and `?` together off one flag. A lambda is async only by its
  written qualifier (5022 otherwise); its kind comes from the expected type.
- **A captured `let` sent through `spawn`** falls to 5001's generic mismatch; 5644
  (`explainedCaptures`) covers only captures beyond the sendability.
- **Lowering** has nothing deferred-specific; no golden or snapshot pins frame layout.

## Sizes and migration

- About 8 code sites and 7 doc examples fail the one-call short form; about 6 send a `let`.
  `runtime.run(runtime.id()) _main()` (437 sites) is unaffected. Silent changes: `defer.ista`'s
  pinned outcome; `runtime.delegate x().receive()` moves `x()` into the job once braced.
- Only `reduce` among public std callbacks breaks the trailing-lambda rule.
- Tests pinning today's semantics: the checker's desugaring tests (459 lines, a fast-check law),
  the parser's, `invalid-deferred.ista`, `invalid-spawn.ista`, corpus `deferred.ista`, `defer.ista`,
  `context-call-copies.ista`, `spawn-isolation.ista`, `invalid-suites.test.ista`.
- Docs: about 25 spec lines across 14 files, 9 in `guide.md`, 5 in `docs/reuse`, 6 in `docs/arch`.

## Risks

- Files over or near 400 lines where the work lands: `checker/.../lambdas.ts` (456),
  `syntax/expressions/index.ts` (420), `applicability.ts` (414), `calls.ts` (401),
  `local-binder.ts` (398), `postfix.ts` (335).
- Duplicates to remove, not extend: two `startsDeferredCall` (parser, editor), two arity checks
  (`takesNothing`, `lambdaAccepts`), `isDeferred` threaded through four files.
- The formatter's block printer always breaks a one-statement block: trailing blocks need their own.
