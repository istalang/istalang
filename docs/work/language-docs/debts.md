---
description: debts language-docs makes or finds, each paid before the task is done
---

# Debts

- [x] `scripts/rewrite` does not reach `ista` examples inside docstrings (`.ista` sources), which P1b adds (found by P1 QA).
- [x] `withoutClashes` (`src/documentation/checking.ts`) makes an edit per name of a destructuring setup constant, not per declaration: a setup `const (a, b) = …` whose both names the example declares throws "Edits overlap" (found by P1 review).
- [ ] `ista run` doesn't exit when a host's answer wins a `select` over a longer timer: it prints the outcome, then stays alive until that timer fires (five days, for a five-day deadline). Reproduce: `case wait("x") as v` on a delegated `extern live async fn` answered at once, against `case time.delay(20s)`: the process ends after 20 s. With a shorter `delay` as the winner it exits at once. Found by P4; `node ../../dist/cli/main.js run main.ista --host host.mjs` in `website/programs/landing` shows it.
- [x] Whether a comment above a std declaration is shown to users hangs on a blank line, and `std.sweep.test.ts` catches a leak only when the comment has a `§`, a path or "native" in it. Simpler: `documentationOf` (`src/editor/language-service/reading/documentation.ts`) reads the comments above only where there is no docstring, which every public std declaration but aliases and constants now has; the blank lines and the rule in `docs/reuse/stdlib-and-natives.md` then go. It changes hovers, so the lead decides (found by P1b review).
