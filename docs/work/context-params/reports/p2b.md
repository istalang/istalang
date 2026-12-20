---
status: done
---
PHASE P2b — done
SHIPPED:
- **Syntax.** `using` clause on functions, lambdas, local `fn`s and function types, in three forms: braces, a shape name, or a type parameter. Each form may take `as c`. Formatter, VS Code grammar, and type text (`fn() using{ g: G } -> R`).
- **Hidden context parameter.** Named `__context` or the `as` name. It binds the braces' fields and `__caller`. A block lambda takes one from its expected type.
- **Clause typing.** Braces are a struct type, a shape gives the struct of its entries, and a type parameter is its own type. Diagnostics 5550/5551.
- **Providers by name.** The nearest frame providing the name wins. Errors: 5553 unprovided, 5554 mistyped. The checker records each call's provisions (`BodyFacts.provisionsAt`), and flow carries them as `ContextFill`. Lowering fills the context, each field fitted to its type.
- **Struct spread fills a context.** The binding's `context{spread}` source carries it, for declared and value calls. `spreadArgumentType` alone decides what a spread is: a pack, a context struct, or items. Errors 5556, 5557.
- **One fill rule.** `unfilledFields` serves the wrap, the spread and the providers.
- **`Using<S>` provider.** `Using` and its `op_call` live in `/std/_contexts`; the prelude re-exports `Using`. `op_call` follows the caller's mark, so blocks may call ista code. `Fn` gained an invariant `Context` slot.
- **Boundaries.** An extern or `main` writing a clause is an error (5552). A function with a clause is never a host start.
- **Spec.** §6.1 context parameters, §6.3 clash, §6.4 fitting, §17.3 starts, §19.1 `Fn`/`Using`. The reuse index and `architecture.md` are updated.
DEVIATED: Each is recorded in decisions.md by the lead.
- Bare field binding only for brace clauses. A named shape or a type parameter is reached through `as c`, and a `Using` block only provides.
- A declared struct with own fields (`Range`) still spreads its items. Only anonymous structs, key-known type parameters and `X<S>{...S}` structs fill a context.
- The plan's "rest-kind decision in one place" was done as the single spread decision (`spreadArgumentType`). The array-versus-pack parameter checks in signatures and nested functions were left as they are.
PLAN IMPACT: none
DEFERRED: none
DEBT FILED: none
QA: nozode (r12)
- First: "VERDICT: fail. 1. §6.1 and plan P2b ('a written clause on a start or an extern is an error'): `main` with a `using` clause is accepted. It should draw 5552 … cause: `isMainShaped` requires `isStartable`, and P2b made `isStartable` false whenever `usesContext` is set … 2. Minor: a duplicate field in a declaration's clause … reports 4005 twice … UNCOVERED: §6.1 says 'no host starts a function writing one (§17.3)', but §17.3 doesn't state it."
- Then: "nozode (r12) recorded approve on p2b."
REVIEW: vihamo (r11)
- First: "VERDICT: changes required." The findings:
  1. The plan's rest-kind step was skipped. `mayFillContext` is a fourth decision, and a pack spread is misread as a context spread.
  2. The by-name fill rule lives in three places.
  3. `FunctionScope.recorded` re-records after a late capture.
  4. The value call's hidden slot travels outside the binding: a `fillsContext` flag and `slice(0,-1)`.
  5. and 6. Two narrowings were made silently.
  It also listed nits.
- Recheck: "APPROVE. (1) One spread decision in spreadArgumentType (pack | context struct | items), bound as ParameterSource context{spread} … (2) unfilledFields is the one per-field rule … (3) FunctionScope.recorded hack gone; captureProviders captures eagerly … (4) fillsContext flag and slice(0,-1) gone; flow carries one ContextFill. (5) and (6) now in decisions.md. Nits fixed."
- Final: "APPROVE. callable() split keeps main recognised so its clause gets 5552 instead of main vanishing; dedup of repeated field names leaves the report to the braces, one home."
RISK:
- `captureProviders` captures over every candidate's context names when the call is checked. An overloaded name can over-capture, which makes a lambda less sendable.
- Deferred provision (`whenSolved`) stays for a frame whose context type is still open. Its late `noteUse` would miss a record, because the re-record hack is gone. No test hits it now.
- An implicit call (an operator or `op_*`) to a function with a context runs no provision. No std function has one.
