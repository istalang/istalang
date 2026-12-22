---
description: P5b's report — the reference pages, the rules left out as internal, and what other pages can rely on — read before linking to the reference or editing it
status: done
---
PHASE P5b — done

SHIPPED:
- The 39 reference pages and the glossary in `website/src/content/docs/reference/`, none a stub. Each opens with a
  program, gives its subject's rules and links on. Every example compiles; `npm run site` finds no dead link or anchor.
- About 150 of the pages' claims were also tried against the compiler or by running them. What was wrong was corrected.

DEVIATED: none.

PLAN IMPACT:
- P5a, P5c, P6: link to the reference instead of repeating a rule. Anchors to use: `awaiting/#work-that-touches-the-outside`,
  `programs/#contexts`, `programs/#spawning`, `marks/#sendable-values`, `externs/#values-as-json`,
  `disposal/#watching-without-holding`, `variables-and-constants/#copies-are-made-when-you-say-so`.
- P5c: the reference links to `how-to/` pages `node-host`, `own-store`, `limit-code`, `fix-frozen`, `idempotent-calls`
  and `deliver-events` for the host's side, and gives no host code itself.
- P5a (`why-istalang`), P5c (`idempotent-calls`): the host gets an effect key only for an extern a durable instance calls directly.
  A job's calls carry none, so a job needs an id of your own among its arguments (spec 17.3).
- P5c, `node-host`: a plain `extern fn` whose JavaScript throws fails the host's own call that ran the code. Nothing of that
  segment commits and the instance isn't frozen; `ista run` ends. A rejected promise, or an answer that doesn't fit its type, is a panic.

LEFT OUT AS INTERNAL, from the sections of `outline.md § reference`:
- 2.1, 3.3: how the parser tells an item from a continuation beyond the note on glued and spaced signs; map literals built through `default` and `op_setIndex`, named only in the traits' table.
- 3.4: the limit of a million digits of a Decimal; which representation numeric literals join to.
- 4.2, 4.3: how members merge and collapse on substitution, and two spellings of one set. No program shows the difference but by a type's printed form.
- 5.5: `Holds`, `Keeps`, `UnboundedSize`, `Takes`, `Sends`: the std's own.
- 6.1: how a caller's key is made; the hidden parameter of a context; the summary words are checked against.
- 6.3: the finer tie-breaks between two generic overloads. The page says what to write when a call is ambiguous.
- 7.2: which holder a write counts. The page says when a `clone` is asked for, and the compiler offers it in place.
- 8.1, 8.5: the order in which inference settles a type parameter, the limit of 256 alternatives, how a condition implies another, hints of canonical spelling.
- 8.2, 8.3: how the closest of several instantiations is taken; `Never` meeting a trait.
- 9.1, 9.2: how a mark is settled.
- 13.2: the lock's fields, the content hash, which fetched trees are refused.
- 14: what a unit of fuel is (P5c's `limit-code` may say more).
- 15.2: which of several resolvers decides, when they resolve in one event.
- 16: how holders are counted, and the holds of transients.
- 17.3: all but keys, for P5c's pages. 18: what the runtime gives and what is written in the library.

DEFERRED: none.

DEBT FILED: one, by the reviewer (`debts.md`): spec 10.5 implies a filter over a struct's fields, which the compiler refuses (2037).
It is the spec's, so the lead decides.

QA: skipped: every example is compiled by the suite, and the reviewer checked the rules against the spec (plan.md).

REVIEW: approve, at 1ef130c4e. "Every must-fix from my first round is resolved, and each listed missing rule is now on a page. The
report is committed. The repeated rules now have one home, with links. Checked again: 97/97 document checks pass; the `example()`
results still match (one still waits an hour). I ran most of the new or reworded claims [...] All hold. Not run by me: `npm run site`.
[...] For the lead, still open: spec 10.5 against 2037 (debts.md)". One sentence of `externs.md`, on a host function that throws, was
committed after it, and rechecked.

RISK:
- The checks prove the examples, not the sentences. Every wrong sentence found was one with "always", "never" or "only"; those that remain
  were read against the spec, and most, not all, were run.
- `npm run site` passes on this branch. Not run: `verify`.
