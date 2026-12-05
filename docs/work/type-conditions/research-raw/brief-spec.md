# Brief: spec inventory of type conditions

Why: proposal 22 (docs/proposals/done/22-type-conditions.md, not written yet) designs one consistent set of
type conditions for Istalang, starting from a new subtype bound `T extends U` ("any type fitting U").
The design must be available the same way everywhere a type condition appears and must be sound. The
author needs every place the spec states, tests or binds a type condition, with its exceptions.

Read `docs/spec/` (index: docs/spec/README.md) on this worktree, plus the spec changes on branch
`exit-outcomes` (`git diff main exit-outcomes -- docs/spec`), which are about to land.

Report, as evidence (file + heading, short verbatim quote), never as design advice:
1. Every position where a type condition or bound is written: type parameters of fns/structs/enums/
   traits/aliases/extern structs, associated types in traits, `infer` variables, type `match` cases
   (`case P:`, `case struct …:`, `case _:`), struct-constraint entries, packs, member parameters
   (`S in U`), trait type arguments (e.g. `DataKind<"live" | "simple">` meaning "any of"), mark and
   sendability parameters (§6.4, §9), defaults. For each: which forms are allowed (`is Trait`,
   `is struct {…}`, `in U`, `&`), and every stated exception ("takes no constraint", "no constraint
   beside it", "never a type", "only after is"…).
2. Every value-level type test: `x is T` patterns/operators (§11.3, §10.2, comprehensions), whether
   they accept traits / `any(…)` / struct constraints, and "conditions decided by types" (§11.1).
3. Every use of `in` with a meaning (member parameters, mapped types `[F in keyof(D)]`, field loops
   §11.2, `for … in`), and of `is`.
4. Fitting rules relevant to a subtype bound: does a declared struct's value fit a shape type `{…}`
   (§5.2, §4.1)? How `any(C)` relates to `T is C` (§8.3, §8.1 "below its constraints' any(…)s").
   Where inference uses upper bounds (§8.1 rules 1–5).
5. Inconsistencies, asymmetries or holes you notice between those positions (one form allowed in one
   place and not another; one concept spelled two ways; one keyword with two meanings).

Write your full report to
docs/work/type-conditions/research-raw/report-spec.md (front-matter: description, owner: tech-lead,
status: active, applies_to: istalang, last_verified/last_updated: 2026-12-02, tags) and return a
10-line summary. Do not edit anything else.
