---
description: tree-inference final state — how a witness generic in a trait parameter relates in inference, and how literal callees/receivers join a call's inference
status: active
last_updated: 2026-12-16
---
# tree-inference design

## Every-instantiation proposals

A type whose witness is generic in a trait parameter the receiver doesn't name (`fn draw<E>(self: Stat)` for `Component<E>`) meets every instantiation of that parameter. Today `proposalOf` (met-instantiations) drops it ("neither found nor sought"), so `Stat` proposes nothing and relates into `any(Component<E'>)` as **no**.

- `ProposedInstantiation`'s trait-bound arguments become a union per position: a type, or *every* (the position is free). One representation for "any argument here"; never `errorType`, `undefined` or the witness's rigid parameter.
- `proposalOf` builds the free position instead of dropping the proposal.
- Relating through a proposal (`relatedThroughProposed` / `pairedTraitBound` / `pairsFit`) treats a free position as satisfied and bounds nothing there.
- Every reader of proposals handles the variant: the cache equality (`sameProposed`) and the type-`match` rule `boundThroughMet` (meets/traits.ts), which binds nothing at a free position.
- The concrete path (`searchMetInstantiation` → `meetsTraitAt`) and dispatch are unchanged.
- Spec §8.1 gains: a witness generic in the trait's parameter meets every instantiation of it, and relating it into an existential gives nothing for that parameter.

## The misfit diagnostic

A collection literal joining a constraint scope agrees its items, once the scope settles, on what its type parameters settled to where something bounded them. Where nothing did, it agrees them on its **destination**: the type it goes into, solved. Only with none do its items agree on their own (5301, naming the first item).

- Why not the bound: the destination's upper bound on the literal's item variable is refused by an item that can't relate (`Bad`), inside the exact-conversion probe, which rolls back; the match then holds by converting the items. So the system keeps nothing that names the destination.
- The destination is told, non-speculatively, by whoever decides it:
  - a struct literal's field: the `expected` its value is checked against, which a joining array or map keeps (it used to drop it in an open scope);
  - a call's parameter, once the call is chosen (never while candidates are probed): `Scopes.destine(argument node, parameter type open in the chosen call's inference)`, delivered to the scope member that is that node (`ScopeMember.destined`).
- Agreeing on it goes through the same agreement `checkArrayLiteral` and `checkMapLiteral` use with an expected type (`agreedElement` / `agreeOn`), its item types read by `collectionTarget`: the item that doesn't fit is the error where it stands (5101/5001), as for a literal outside a scope. One cause, one diagnostic.

## Literal callees and receivers

§6.2: `value(args)` is `op_call(value, args)` by ordinary resolution, and a receiver and its plain call choose alike. Today a generic struct literal as callee (`callee-reads`, `context.settled(callee)`) or as receiver (`readReceiver`, `chains.target`) is settled alone before the call, so its parameters can't be inferred from the arguments or the expected type (5100).

- A callee or receiver written as a struct literal (`joinsItsCall`) joins the call's scope, as a plain argument does. Its written name gives the type's head, so `op_call` and methods are found on an open `Panel<E'>`.
- The written forms and the `op_call(...)` / `f(x, …)` forms then share one inference.
- Rejected: every callee or receiver that would open a scope (any call) joining. A call's result may be a bare inference variable with no head to look members up by, so many existing calls break. Doing it would mean settling a scope variable mid-scope where the open type finds no member, which only locals can do today (`locals.settledNow`). So `bag().put([])` and a literal as a chain link (`Bag{…}.chain([]).put([1])`) still settle alone (tracker Q246).
