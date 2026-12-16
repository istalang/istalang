---
description: plan of call-site — process and the single phase
status: active
last_updated: 2026-12-16
---
# call-site

Process: one phase, forked from the lead, with review and QA. The work is one chain (type → hidden
`$callSite` parameter in the checker → lowering → codegen), each step testable only once
the one before exists. It changes the calling convention and the Definition format, so both
examiners run. The merge review is skipped because the phase review sees the whole merged diff.
Final state: `design.md`. Research: `research/`.

## P1 · runtime.callSite

Scope: everything in `design.md`: `CallSite` and `callSite()` in `runtime.ista` with their
natives, the `$callSite` parameter in the checker's function types, lowering, the Definition and codegen,
the spec (§19.2 `runtime` row, §17.4 row), `docs/arch/definition.md` and `codegen.md`, the reuse
index, and tests (std suite in `runtime.test.ista`, conformance under §19.2).

Acceptance criteria:
1. Two call expressions of one site-reading function are two sites, and calling one expression
   again gives an equal site, in each of these cases: on one line, in one function, in two
   `match` arms, in chained calls `a.f().f()`.
2. The site is the caller's expression in each of these cases: a direct call to a function,
   method or static; a trait-constrained call in generic code; a call to a generic function from
   two type arguments at one expression, giving one site; a call through a variable, constant or
   field whose type is inferred from a site-reading function or lambda; `fn apply<F>(f: F): f()`
   given one; a default parameter `key = runtime.callSite()`; a struct field default, giving the
   struct literal; after an `await` inside the callee; and across a commit and restore of a
   durable instance.
3. The unknown site is given for a site-reading function called behind an explicit type (an
   annotated variable, a parameter `fn() -> X`, a field of a written function type), a call on an
   `any(X)` value, a host start, a closure called by a native, and a top-level constant.
4. `CallSite` works as a `Map` key. It round-trips through `json.encode`/`json.parse` and
   `toString`/parse. A non-canonical text fails to decode or parse. `CallSite{…}` and a `String`
   where a `CallSite` is expected fail to check.
5. A program's site texts are equal across a debug and a release build of one source, and
   contain no module path or line.
6. A function that does not call `runtime.callSite()`, every call to it, and every call through
   an explicit function type or an `any` value emit the same JavaScript as on main (a codegen test
   over a fixture).
7. `npm run verify` passes.
