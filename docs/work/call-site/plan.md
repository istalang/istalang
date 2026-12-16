---
description: plan of call-site — process and the single phase
status: active
last_updated: 2026-12-16
---
# call-site

Process: one phase, forked from the lead, with review and QA. `__caller` is sugar for a defaulted
parameter plus a caller key, one chain (reserved name and keying in the checker → passing in
lowering → `CallSite` in the std); splitting buys only branch overhead. The merge review is
skipped because the phase review sees the whole merged diff. Final state: `design.md`. Research:
`research/` (written for an earlier per-call-site design; its findings on calls, lowering, keys
and opaque std types still hold).

## P1 · __caller

Scope: everything in `design.md`, with spec, docs and tests (std suite in `runtime.test.ista`,
conformance under the sections stating each rule). Commits structural first: a golden fixture
(`test/golden/pipeline`) of a program with functions, lambdas, value calls and `any` calls,
committed before any feature code.

Acceptance criteria:
1. A function naming `__caller` called directly from function `A` reads `A`'s key; two calls
   from `A` read equal keys; calls from `A` and `B` read different keys; a method, a static, a
   trait-constrained call in generic code, and a generic caller's two instances all behave so.
2. The key is unchanged by an edit that keeps the caller's name and signature: lines inserted
   above, the body reformatted, other functions added, an overload of the same name inserted
   above it.
3. Lambdas: a lambda unique by type in its parent, one unique by type and body, and one nested
   in such a lambda each give a key that survives the edits of criterion 2 and differs from its
   siblings'; adding a same-type sibling moves a lambda to the type-and-body key (and re-keys the
   lambdas inside it); two lambdas equal in type and body give no key, nor does a lambda inside
   either, and a call from any of them to a function naming `__caller` warns and passes `none`.
   Naming `__caller` inside a lambda or local `fn` reads the enclosing named function's.
4. `none` is read through a function value, an `any(X)` value, a host start and a closure called
   by a native; `__caller` passed as a named argument forwards it; it survives an `await` and a
   commit and restore of a durable instance.
5. Declaring `__caller` as a variable, parameter, field or function fails to check.
6. `Caller` works as a `Map` key; round-trips through `json.encode`/`json.parse` and
   `toString`/parse; a non-canonical text fails to decode or parse; `Caller{…}` and a `String`
   where a `Caller` is expected fail to check; its text is equal across debug and release
   builds and is 16 hex digits.
7. The golden fixture is unchanged by the phase.
8. `npm run verify` passes.
