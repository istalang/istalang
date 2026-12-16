---
description: plan of call-site — process and its two phases
status: active
last_updated: 2026-12-16
---
# call-site

Process: two sequential phases, forked from the lead, each with review and QA. P1 ships the whole
feature for callees lowering knows (end to end, shippable alone); P2 adds the type-level part on
top, so the checker change is examined on its own. Sequential: P2 builds on P1's parameter and
lowering. Merge review runs, since no phase review sees both. Final state: `design.md`. Research:
`research/`.

## P1 · callSite for known callees

Scope: `design.md` except its "in function types" section: `CallSite` and `callSite()` in
`runtime.ista`, the reading scan, `$callSite` in lowering, the Definition and codegen, the
`CallSite` constant form, the digest and spelling reuse, spec (§19.2 row, §17.4 row, §6.1),
`docs/arch/definition.md` and `codegen.md`, the reuse index, tests (std suite in
`runtime.test.ista`, conformance under §19.2). Calls through function values pass nothing in this
phase. Commits structural first: a golden fixture (`test/golden/pipeline`) of a program with
functions, lambdas, value calls and `any` calls, committed before any feature code.

Acceptance criteria:
1. Two call expressions of one site-reading function are two sites, and calling one expression
   again gives an equal site, in each of these cases: on one line, in one function, in two
   `match` arms, in chained calls `a.f().f()`.
2. The site is the caller's expression in each of these cases: a direct call to a function,
   method or static; a trait-constrained call in generic code; a call to a generic function from
   two type arguments at one expression, giving one site; a call inside a top-level constant's
   initializer; a default parameter `key = runtime.callSite()`; a struct field default, giving
   the struct literal; after an `await` inside the callee; and across a commit and restore of a
   durable instance.
3. The unknown site is given for a call through a lambda or a function value, a call on an
   `any(X)` value, a host start, a closure called by a native, and `runtime.callSite()` read
   directly in a top-level constant.
4. `CallSite` works as a `Map` key. It round-trips through `json.encode`/`json.parse` and
   `toString`/parse. A non-canonical text fails to decode or parse. `CallSite{…}`, a `String`
   where a `CallSite` is expected, and `runtime.callSite` named as a value fail to check.
5. A program's site texts are equal across a debug and a release build of one source, are 16
   hex digits, and contain no module path or line.
6. The golden fixture is unchanged by the phase.
7. `npm run verify` passes.

## P2 · callSite through inferred function types

Scope: `design.md` "in function types": carrying in the checker's function types, inference,
substitution, joins, type text, and lowering's value calls passing the site; spec §6.4; tests.

Acceptance criteria:
1. The site is the caller's expression through `const g = f; g()`, through an item of an
   inferred `Array<T>` of site-reading functions, and through a site-reading lambda bound to an
   inferred variable.
2. The unknown site is given through an annotated variable, a parameter `fn() -> X`, a written
   `Fn<…>`, a field, an `any(X)` call, and a join where one part does not read the site.
3. A site-reading function fits every function type a plain one fits, with no new diagnostic; a
   trait impl method reading the site conforms; reassigning a variable inferred as carrying with a
   plain function, an async function and an extern function checks and runs.
4. A hover on `g` in `const g = f` shows `fn($callSite) -> …`.
5. P1's golden fixture is still unchanged.
6. `npm run verify` passes.
