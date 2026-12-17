---
description: refused-bounds final state — how inference keeps a destination its values convert into, and how every callee and receiver joins its call's inference; read before changing bounds, joining literals, branch agreement, or callee/receiver reading
status: active
last_updated: 2026-12-16
---
# refused-bounds design

Tracker Q246, Q247. Research: `research/q247-refused-bounds.md`, `research/q246-callee-receiver-joining.md`.

## Converting upper bounds (Q247)

**Today.** `[Stat{…}, Bad{…}, Respond{…}]` going into an `Array<any(Component<E>)>`: the literal's item variable `T` has lowers `Stat`, `Bad`, `Respond<E>`. The consumer's match asks `T ≤ any(Component<E>)`; `BoundStore.add` refuses it in `#compatible` (lower `Bad` doesn't fit) before storing it; the match then holds by converting each item (`ownConversion` → `entersAny`, pending). Nothing in the system names the destination, so a side channel tells the literal (`Scopes.destine` → `ScopeMember.destined`, `destineArguments`, the literal's closure-held `expected`).

**Final state.**

- **Shape.** `VariableBounds` gains `converting: readonly Bound[]`, beside `equal`, `lower`, `upper`: "this variable's values convert into D". A list, as a variable may flow into several destinations. It is a field of the bounds, so `copyInto`, `adopt`, `handTo`, `handBack` and `usesIn` carry it structurally; any that need explicit handling are listed in P1's report.
- **Write site — a positive fact, not a refusal.** Where conversion of an open variable into D holds (`ownConversion` → `convertedInto` / `rules.entersAny`, system/rules.ts), D is recorded as a converting bound. Conversion is tried only once the exact relation failed, so this is exactly where today's upper is refused, with no refusal detection. It is written inside the conversion branch that held, so it rolls back with that branch by construction ("Probes do not mutate"). If the implementer finds a path where the two rules (conversion held / exact refused) differ, that is raised, not guessed.
- A converting bound never refuses and is never checked against other bounds, and settling never reads it: it decides nothing.
- **Apart lowers stay distinct.** An apart lower (`isApart`) says the *items* share no type to agree on, so the ordinary upper is stored unchecked against them (`takes([Good, Bad], 1)` into `Array<Good>` keeps `T ≤ Good`); a converting bound says the *destination* is reached by conversion. They answer different questions and both survive; the bounds' banner says so.
- **One reading of a member's destination.** System-reading gains `destinationIn(type, reading)`: its `expectationIn` where that is defined, else its converting bound solved (the first, which is the consumer's), else undefined. `expectationOf` is unchanged, so its other readers (placeholder expectations in `ConstraintScope`, numeric preferences) don't see converting bounds: a lambda or numeric literal whose only destination is a conversion is outside this task.
- **One rule for what a joined member agrees on.** `agreementTarget` (constructs/agreement, beneath collections) decides, per agreed variable: the settled type where the variable has an expectation (`expectationIn`), or where its settled type holds every produced item; else its `destinationIn`; else nothing (the items agree alone, 5301 / 5005 as today). Both a joining collection literal's completion (`joining-literals.ts`) and a branch agreement's (`open-agreement.ts`) call it; neither keeps a rule of its own. The item or branch that doesn't fit is then the error where it stands (5101/5001), through today's `agreedElement` / `agreeOn`.
- Spec: §8.1's misfitting-item sentence names any destination a literal goes into, nested literals included; §10.1's branch agreement gains the same rule for a branch that fits not the type its `if`/`match`/`select` goes into. New conformance cases sit under those sections.
- Deleted: `Scopes.destine`, `ScopeMember.destined`, `ConstraintScope.#memberAt` and `destine`, `BodyScopes.destine`, `applied-call.ts`' `destineArguments`, `JoiningCollection.expected`, the `destination` closure, `destinedArguments`. `docs/reuse/calls-and-resolution.md` loses their line.
- Gains over the side channel: a literal nested in a literal or a branch (`takeAA([[Stat, Bad, Respond<Did>]], Did.Done)`, `Grid{rows: [[…]]}`) and `if`/`match` branches (`takeC(if c: Stat{…} else: Bad{…}, Did.Done)`) report the misfit at `Bad` alone.

## Every callee and receiver joins its call (Q246)

**Today.** Only a struct-literal callee or receiver joins its call's scope (`joinsItsCall`); every other is settled alone first (`context.settled` in callee-reads, `chains.target` in `readReceiver`), so `bag().put([])`, `bag()([1])` and `Bag{…}.chain([]).put([1])` give 5100 while `put(bag(), [])` checks.

### One owner per variable, one settle-now (P2)

Research: `research/settle-now-ownership.md`, `research/q246-try-catch.md` §2.

**Today.** While a constraint scope is open, a local's variable sits under one key in two systems: the locals' root and the scope's copy of it (`OpenLocals.copy` → `adopt`), handed back once at settle. `locals.settledNow` fixes only the locals' root, so it misses uses the open expression already made (`outer(g(&xs, "s"), xs[0].length())` → false 5300; `outer(g(&xs, none), xs[0] + 1)` → 5310 reading `Int`), and the scope's private fixing (`#judge`, `#reducedFirst`, `fixToward`, `fixDefaults`) settles a local's variable by the scope's rules, siteless (`apply(xs[0], fn x: 0)` then `xs.push(none)` → 5310 naming the wrong use). Settle-now exists twice (locals' and the scope's private), and two retries (`chooseCall`'s locals retry, `chosenCall`'s `fixDefaults`) share a shape with different parameters.

**Final state.**

- **One owner at a time, by a borrow chain.** A variable is owned by exactly one system at any moment. A scope opened while another is open (a settled read inside a call's argument: `xs[0]` in `outer(g(&xs, "s"), xs[0].length())`) starts as a copy of the innermost open scope's system, its lender (else of the locals' root), solves only its own variables, holds every borrowed one open, and hands back to its lender. Locals' operations (settle now, `exactly`, a bound, opening a new local) act on the innermost lender, so a new local lands in its owner directly and `includeLocals` / `shareWith` mostly go. `Scopes.holds` keeps one meaning, "open while this expression is, settled later": a scope's own variables and a local's lent to it, never a lender scope's; `Locals.holdsOpen` answers "decided by a local's uses". Every caller of `holds` asks the first question (fitsLater, abandon, recording, agreement, assignments, postponed). Rejected: `holds` for a scope's own variables only, which would make each of its ~20 callers choose between two questions none of them asks (tried in P2: 20 failures in 12 files). Candidate systems stay isolated by copy: they are probes, not owners. Rejected: a borrow chain only where the body holds open locals (whether a nested scope sees its lender's variables would then hang on an unrelated `let xs = []`); dropping ownership from the task (leaves the false 5300/5310).
- **The policy follows the variable, not the system.** A variable carries its settling policy: a local's (§7.1: from its uses so far, fixed at the choice's node, 5300/5100/5310 reported there, settled to the error type where undecidable), a scope's (§8.1). Whichever system owns it settles it by that policy, so the scope's private fixing (`#judge`, `#reducedFirst`, `fixToward`, `fixDefaults`) holds a local's or a borrowed variable open, standing for itself, and never fixes it.
- **One settle-now.** `settledNow(type, site)`, one entry the body offers (a callee, a receiver, a decided condition, a use site all ask it; no caller picks locals or scope), settles what `type` holds in its owner:
  1. judges every placeholder the type waits on, in settling's order, ready or not (a bare variant call, a postponed lambda);
  2. fixes the type's variables to their joint solution, not one at a time (a per-variable fix commits a default before a deferred relation, such as a lambda's `?` exits, reaches the variable);
  3. reports, by its policy (5300 / 5100), and settles to the error type only what the joint solve couldn't settle; nothing derived beside it is reported (`id(missingFn())[0]` reports only the missing function).
  The "fix, then read fixed" pattern has this one home.
- **One retry after settling.** "Not chosen: settle what the arguments hold, choose again" is one rule; which variables it settles comes from each variable's policy (a local's by its uses so far, a scope's only where a default alone decides it, §8.1). The report of a retried choice names the settled types (one representation of the arguments: `'+' isn't defined for Int? and Int`, not `T`).
- **Structural, behaviour-preserving:** whether a link continues an optional chain is decided from syntax (`isOptionallyChained`) or after its target is read, never before (`b?.inner().get()` is guarded by a test); a callee is read one way (`calledBy`'s unreachable `default:` and `checkValueCall`'s default-parameter read `calleeType = context.expression(callee)` go).
- architecture.md's scopes/locals text states ownership and the settle-now protocol.

### Joining (P3)

**Final state.**

- **Prerequisite (a bug on main):** a member type parameter (`K in Persistence`) accepts an open variable whose own bound holds only members of its union; whether it is one member is judged once it settles. `await op_call(try { await lengthLater("") }, fn(): catch fn e: 0)` checks (5380 on main). Any open variable is not enough: that made overload clashes order-dependent (`clashes.test.ts`).
- **Every link target joins what reads it.** A callee, a receiver, and a field, index, tuple-element or `->` target (Q248: `bag().label`, `make()[0]`) that opens a scope joins the scope of the expression reading it, as any argument does; `joinsItsCall`'s syntax-keyed exception and `chains.target`'s settled read of a non-optional link are gone. A chain is one scope up to its first `?.` link; `?.` links keep `chains.target` (it records the chain's base).
- **Settling now where the open type can't answer.** Where a joined target's open type finds no member (a bare variable: `same(xs, ys).includes(none)`; an open type argument a method's `self` constrains: `self.map(f).flat()`), holds a computed type its scope still holds (what left the `try {…} catch` lookup ambiguous), or as a callee can't be called as is (`logged(area)(2, 5)`, an open mark), it goes through P2's `settledNow` at that node, then lookup runs again over fields, getters and methods alike.
- Spec: §8.1 "One expression, one inference" generalizes the struct-literal sentence to every callee, receiver and link target; §6.2 states that a receiver and its plain call choose alike; §7.1's "a choice made now" extends to a scope's variables a member lookup settles.
- architecture.md: callees, receivers and link targets are scope members.
- Not covered: `id(Bag{…}).put([1])`, which would need only the head settled (todo proposal; fails today too).
