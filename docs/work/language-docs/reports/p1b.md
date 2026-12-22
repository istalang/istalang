---
description: P1b's report — std docstrings, what later language-docs phases must assume — read before using the std's text or writing its docs
status: done
---
PHASE P1b — done

SHIPPED:
- Each of the 20 public std modules opens with a docstring for its users and a compiled example, and each public declaration
  says what it does and what surprises. An operator speaks only where it surprises (`/` on ints, `%`, `**`, indexing), an alias need not.
- `src/documentation/std.sweep.test.ts` (slow tier) lists what is silent, what names the spec, the toolchain or a native, and
  what example doesn't check.
- `scripts/rewrite` reaches the examples in docstrings; one whose fences don't read is skipped with why.

DEVIATED:
- A declaration's docstring is shown alone; the comment above it only where there is none (hover, completion, `describeModule`).
  Approved by the lead. Spec 2.3 says tools show docstrings and nothing of comments, so it agrees.
- Docstrings don't count toward the 400 lines (AGENTS.md). Approved by the lead.
- Added to P1's contract: an example titled `….test.ista` is checked as a test module, the one kind that may import `testing`.
- `src/stdlib/prelude/prelude-fragment.test.ts` compared the prelude's raw source with spec 19.1, so it now sets docstrings
  aside as it did comments. No `.ista` test changed, and no golden did.

PLAN IMPACT:
- P3, P4, P5: `describeStd()` has the text; don't rewrite it. Fix a wrong or unclear line in the std itself.
- P5: a page's example of a test needs `title="….test.ista"`.
- P3, P5: easy to get wrong, each checked by running it: an unused `Result`, `Future`, `Revertible` or `Deferred` is a compile error
  (5025); a second copy to write needs `clone` (5230); `!` warns outside test modules (5411); a function's short form
  (`spawn f(x)`) takes no nested call (2140); a type is no function value, so not `xs.map(String)` (5011).
- Launch: the `package` example says `ista: "^0.1"`, which today's 0.0.0 toolchain refuses, so publish as 0.1 or later.

DEFERRED: none.

DEBT FILED: one, by the reviewer (a blank line decided what was shown), paid here. P1's (`scripts/rewrite` and docstrings) is paid too.

QA: skipped: it changes only text, and the docstrings' examples are compiled.

REVIEW: approve, at 5d6f6f896. "VERDICT: approve, no open debt from my review. A docstring now documents its declaration alone, with
comments only where there is none; hover and describeModule share that one rule, and the tests, architecture and reuse docs match. In
the std the commit removes only the 47 blank lines. I scanned for public declarations with no docstring that now touch a comment: only
decimal op_add, whose comment suits users. src/documentation, scripts/rewrite, src/stdlib and src/editor tests pass (10386); lint and
typecheck are clean. Not run: verify." Its first round's six findings were fixed at a3f73c560 ("All six findings are fixed [...] No new
findings").

RISK:
- `test:std` has one red test, "lets go of an entry whose key is disposed after a snapshot" (collections). It fails the same way in the
  language-docs worktree, where the std is unchanged. `test/run-path.test.ts` is red as P1 reported.
- The sweep proves an example compiles, not that prose is true. I ran dozens of the claims, not every one.
- Spec 15.3's example discards a revertible send with `_ =` and says it is held until the block ends; the compiler refuses that (5025).
  Nothing checks that example. Not changed: it is the spec's.
- Not run: `verify`, the whole quick tier, the corpus sweeps.
