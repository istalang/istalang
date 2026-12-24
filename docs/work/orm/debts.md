# Debts

- [x] Paid in P1b. Older than this task: `keyTypeText` (`src/definition/keys/extern-key.ts`) spells a function in a union without parentheses, so `(fn() -> A) | B` and `fn() -> A | B` share a key, though `operandText`'s comment says two types never do. Keys are persisted, so changing one is the lead's or the human's to decide.
