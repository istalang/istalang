---
description: debts language-docs makes or finds, each paid before the task is done
---

# Debts

- [x] `scripts/rewrite` does not reach `ista` examples inside docstrings (`.ista` sources), which P1b adds (found by P1 QA).
- [x] `withoutClashes` (`src/documentation/checking.ts`) makes an edit per name of a destructuring setup constant, not per declaration: a setup `const (a, b) = …` whose both names the example declares throws "Edits overlap" (found by P1 review).
- [ ] `ista run` doesn't exit when a host's answer wins a `select` over a longer timer: it prints the outcome, then stays alive until that timer fires (five days, for a five-day deadline). Reproduce: `case wait("x") as v` on a delegated `extern live async fn` answered at once, against `case time.delay(20s)`: the process ends after 20 s. With a shorter `delay` as the winner it exits at once. Found by P4; `node ../../dist/cli/main.js run main.ista --host host.mjs` in `website/programs/landing` shows it.
- [x] Whether a comment above a std declaration is shown to users hangs on a blank line, and `std.sweep.test.ts` catches a leak only when the comment has a `§`, a path or "native" in it. Simpler: `documentationOf` (`src/editor/language-service/reading/documentation.ts`) reads the comments above only where there is no docstring, which every public std declaration but aliases and constants now has; the blank lines and the rule in `docs/reuse/stdlib-and-natives.md` then go. It changes hovers, so the lead decides (found by P1b review).
- [x] The std pages print declaration heads with their default implementations, so readers see private names (`_waitUntil(_state, deadline)` in `std/testing`'s `FakeClock`, `trace: String = _trace()` in `std/types/result`; also `_Tracking`, `_Held`, `_Resolution`, `_SlotOperation`, `_ArgsOf`). The heads are `describeModule`'s. Found by P4 QA. Paid: such a default shows as `…`. A public field whose type is private (`_Held`, `_SlotOperation`) still shows it, since that is the field's type.
- [x] `website/programs/approval/leave.ista`'s banner ("the landing shows the part named leave") is shown to readers in the approval tutorial's finished program. Found by P4 QA.
- [x] `withoutPrivateDefault` (`src/editor/language-service/signatures/declaration-code.ts`) finds private names in a default with a regex over its text, so a string such as `"_x"` is elided too. The tree already says which are names: walk it with `nodesUnder` (`src/compiler/syntax/tree/traversal.ts`) and drop the regex (found by P4 review).
<<<<<<< HEAD
- [ ] A suite function whose test title interpolates an Int (``test(`amount ${amount}`, …)`` in a comprehension) is refused with 5951, "it can't call an extern", though `"amount " + amount` is accepted. Found by P5a, whose tests write the titles out.
=======
- [ ] The spec and the compiler disagree on a filter over a struct's fields: `[for _, v in ...x if v > 0: v]` is refused (2037), while 10.5's "With no `if` clause, the elements agree…" implies the array form takes one. The lead decides which is right (found by P5b review).
>>>>>>> docs/language-docs
