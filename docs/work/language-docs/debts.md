---
description: debts language-docs makes or finds, each paid before the task is done
---

# Debts

- [x] `scripts/rewrite` does not reach `ista` examples inside docstrings (`.ista` sources), which P1b adds (found by P1 QA).
- [x] `withoutClashes` (`src/documentation/checking.ts`) makes an edit per name of a destructuring setup constant, not per declaration: a setup `const (a, b) = …` whose both names the example declares throws "Edits overlap" (found by P1 review).
