---
description: kit-checker-gaps design, Constants (P1b, `checker/rules/computation`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Constants (P1b, `checker/rules/computation`)

- **C4 (refactor).** `enclosing` / `closingIn(enclosing)` is computed once for `#namedFunction` and
  `#defaultValue`. [5026, quality 3]
- **C1.** The constant walk takes a named function value by closing it inside its enclosing owner
  (`closedInside(named, closing, checker)`, the closing lowering uses) and accepts it when that gives a
  `function` call, which it emits as `{kind: 'named', call: closed}`. An `any`-type, union or
  function-type-parameter requirement stays open and refused. Lowering, start listing and `--const`
  export are unchanged. Verified: repro checks, builds, runs, `--const` lists `Home.load`; nested
  default and annotation forms check. [5026 §fix]
- **[spec] §5.1.** Replace "a trait's requirement named on a type parameter dispatches at run time, so
  it is no compile-time value" with: "a trait's requirement named on a type parameter is the function
  its instance's witness gives, where the instance is known, as in a field default at a construction
  (§17.3, §19.2); elsewhere it dispatches at run time, so it is no compile-time value."
- **C2 (root-cause first).** A variant constructor and a struct literal with the same field default
  follow one rule for 5606. The phase first finds why the struct literal doesn't report (research:
  likely `callsMadeWith`, `surface/calls/call-walks.ts`, counts every witness of a constructor call)
  and routes variants through the struct literals' path. `callsMadeWith` has three consumers
  (`call-kinds.ts`, `rules/reach/index.ts` — whose invariant is "what one counts the other makes" with
  lowering's closing — and `data-kinds.ts`); if the fix must change what it counts rather than route
  variants, the phase stops and raises it. A default that calls a witness (`= P.make()`) still counts
  as a call. [5026, quality 1; consumers from plan review]
- **C3.** A sync witness of an async requirement, closed at a known instance, is the value
  `const f: live async fn(Int) -> Home = Home.load` already makes: `{converted, from, to, value: named
  witness}`. The constant walk resolves the `members` dispatch `closedGiven` returns on a known type with
  `memberWitness` (what lowering uses), and types the witness through the one rule `valueTypeOf`
  (`named-functions.ts`) states, refactored so both call it. `closedInside` and its consumers are
  unchanged: a `ResolvedCall` variant would touch every switch on that union for one case only the walk
  needs. [p1b, approved deviation 2026-12-17]
- **I1.** A placeholder (`struct{…}`, `isPlaceholder`) has no type of its own: its bound gives way to
  bounds from typed sources and never conflicts with them; with no other source it still settles the
  parameter. At matching this is `judgedArgument` (`applicability.ts`): a `TypeBinder` conflict the
  placeholder's match brings is that argument's misfit, reported through `explainMisfit`'s placeholder
  path (`expectSettled`). Conflicts between typed sources keep 5100. Verified: D1 gives 5014/5013 and
  the String/Int 5001; the 31 conformance files expecting 5100 unchanged. [D §D1 fix]
- **I2 + [spec] §8.1 rule 3.** At settling, the same rule: a placeholder lower bound the others' join
  doesn't take is built at that join (`settling/settle.ts`), so `same(Params{…}, struct{nmae})` settles
  `T = Params` and the literal reports its fields. Rule 3 gains: "a `struct{…}` given (§5.2) takes the
  join of the others, where they have one, and is then judged against it." [D §still open]
- **I3.** §6.4: an overloaded function named as a value is chosen by its parameters and what its result
  gives. It reuses the existing chooser (`loneFunction` / `chosenFor`) over candidates narrowed by arity
  and the known result; `takesCount` stays the arity step, with no second filter beside it. [D §side
  observation]
- **I4 (dropped, human 2026-12-17).** Bare self-first functions stay nameable as values
  (`ps.map(double)` works today; Rust, Kotlin and Swift allow it). The `take` clash resolves by I3: the prelude `take` gives a future.
- **I5.** 5507 and 5100 say the expected parameter types are still open when they are, rather than
  printing a type that isn't known yet (`reportUnchosen`, `closures.ts`); 5507 means no candidate
  fits. A named value that stays ambiguous after I3 reports 5503 naming every candidate that fits
  where it is declared, a prelude method included. No side attribution in
  `between`: which side refuses depends on bounding order. [D quality notes; attribution rejected in D]
