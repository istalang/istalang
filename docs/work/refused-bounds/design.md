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

- A variable's bounds gain a **converting upper**: "this variable's values convert into D". It is recorded where an exact upper bound on an open variable is refused and the match holds by conversion into the same type instead. It is written in the conversion branch that held, so it rolls back with that branch: no probe leaves it behind ("Probes do not mutate").
- A converting upper never refuses and is never checked against other bounds (as an apart lower is never checked against uppers), and never makes settling fail. It is one more variant of what a variable's bounds hold, not a flag on an ordinary upper (one representation per meaning).
- `expectationOf` / `expectationIn` (system-reading) read it as the variable's expectation after its ordinary uppers: it is *the* destination of a member, read from one place.
- Completion of a joining collection literal and of a branch agreement (`open-agreement.ts`) agree on that expectation where nothing else settled the variable: the item or branch that doesn't fit is the error where it stands (5101/5001), as with an expected type outright. Same path as today's `agreedElement` / `agreeOn`; only the source of the destination changes.
- Deleted: `Scopes.destine`, `ScopeMember.destined`, `ConstraintScope.#memberAt` and `destine`, `BodyScopes.destine`, `applied-call.ts`' `destineArguments`, `JoiningCollection.expected`, the `destination` closure, `destinedArguments`. `docs/reuse/calls-and-resolution.md` loses their line.
- Gains over the side channel: a literal nested in a literal or a branch (`takeAA([[Stat, Bad, Respond<Did>]], Did.Done)`, `Grid{rows: [[…]]}`) and `if`/`match` branches (`takeC(if c: Stat{…} else: Bad{…}, Did.Done)`) report the misfit at `Bad` alone.

## Every callee and receiver joins its call (Q246)

**Today.** Only a struct-literal callee or receiver joins its call's scope (`joinsItsCall`); every other is settled alone first (`context.settled` in callee-reads, `chains.target` in `readReceiver`), so `bag().put([])`, `bag()([1])` and `Bag{…}.chain([]).put([1])` give 5100 while `put(bag(), [])` checks.

**Final state.**

- A callee or receiver that opens a scope joins its call's scope, as any argument does; `joinsItsCall`'s syntax-keyed exception is gone. A chain of method calls is one scope up to its first link that isn't a call or is a `?.` link.
- `?.` links keep `chains.target` (it records the chain's base). Whether a link continues an optional chain is decided from syntax (`isOptionallyChained`) or after its target is read, never from state not yet set: `b?.inner().get()` checks as on main.
- **Settle now, one rule.** Where a joined callee's or receiver's open type finds no member (a bare variable: `same(xs, ys).includes(none)`; an open type argument a method's `self` constrains: `self.map(f).flat()`), or a callee's open type can't be called as is (`logged(area)(2, 5)`, an open mark), the variables it holds are settled at that node, then lookup runs again over fields, getters and methods alike. Settling now:
  1. judges first the postponed lambdas whose result decides them (else a variable is fixed to `Never` too early),
  2. fixes each by §8.1's steps as an equality at the node,
  3. reports and settles to the error type one nothing bounds (5300 / 5100, as locals do).
- That rule has one home serving a local's variables and a scope's alike (`locals.settledNow` and the scope's become one protocol behind `Scopes`/`Locals`); `methodsFor`'s retry, the callee's and the receiver's go through it.
- Spec: §8.1 "One expression, one inference" generalizes the struct-literal sentence to every callee and receiver; §6.2 states that a receiver and its plain call choose alike; §7.1's "a choice made now" extends to a scope's variables a member lookup settles.
- Not covered: `id(Bag{…}).put([1])`, which would need only the head settled (todo proposal; fails today too).
