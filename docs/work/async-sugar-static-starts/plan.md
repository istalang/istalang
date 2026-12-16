---
description: plan of async-sugar-static-starts — two parallel phases: an unmarked async fn generic over its mark, static functions as starts
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [plan, marks, starts]
---

# async-sugar-static-starts

## Process

Two phases, running in parallel, each in its own worktree. The two features share no logic. They touch one file
in common, `foundation/language/starts.ts` and the shape builder in `syntax/declarations/function-roles.ts`:
P1 owns `isGeneric` there, and P2 owns `isStatic`. A conflict is settled by `herd phase update`. Each phase gets
a cold reviewer and a QA agent, because both are language rules with conformance surface. A merge review is
required because the phases run in parallel. The target state is in [design.md](design.md). Each phase edits
its own spec sections; no proposal docs.

## P1 · Unmarked async fn generic over its mark

Build design.md §1: an unmarked `async fn` head with no own type parameters gets an implicit mark parameter,
added where the checker builds the head. Externs, function types and heads with type parameters stay errors.
Remove std/test `K` marks that this makes redundant: a sole type parameter `K` named only on the head. Update
§9.1, §9.2, §9.3 and the cheat sheet.

Criteria:
- `async fn pause() -> Int: await time.delay(1s); 1` checks, and runs when called from both `ista` and `live`
  code. Its timer takes the caller's kind.
- A trait requirement `async fn fetch(self: Self) -> Int` is met by both a `live async fn` and an `ista async fn`
  implementation, and each is called through the trait in its own kind.
- These stay errors, each a conformance case: `async fn f<T>(x: T)`, `extern async fn f()`, an
  `async fn() -> Int` type, and a body calling a `live` function directly.
- An unmarked `async fn main()` is not `main`, and `ista run` reports the missing `main`. An unmarked
  `async fn` is never a start (`ista build --start` on one fails).
- No other diagnostic changes: the full suite is green apart from tests that assert the removed error.

## P2 · Static functions are starts

Build design.md §2: statics admitted by the start rule (except statics of generic types), keyed
`module.Owner.name(params)` through the existing extern-key spelling. Make them nameable by `--start`, kept by
whole builds and `--const`, listed in the interface, and given keys by `runtime.keyOf`, also through a type
parameter. Update §6.2, §17.3 and §19.2. Remove example-app workarounds that exist only because statics weren't
starts.

Criteria:
- `ista build --start Approval.render` and `--start /pkg/views.Approval.render` build a module whose start
  `/pkg/views.Approval.render(/pkg/views.Approval, /pkg/views.Comment)` a host starts and gets the result from.
- A whole build lists that start. `--interface` describes it.
- `--const app` with `Page{load: Home.load}` exports the key and keeps the start.
- In generic `draw<V: View>`, `runtime.keyOf(V.render)` gives `Approval.render`'s key for `V = Approval`, and
  `none` when the static is not a start of the build.
- A static of a generic type is not a start, and naming it fails the build.
- Two starts with one key (a dotted module name against a static) fail the build with a message naming both.
