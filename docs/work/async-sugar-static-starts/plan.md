---
description: plan of async-sugar-static-starts — two parallel phases: an unmarked async fn generic over its mark; statics and generic instantiations as starts
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [plan, marks, starts]
---

# async-sugar-static-starts

## Process

Two phases in parallel, each in its own worktree. They share no logic. The one place they meet is the start
shape (`foundation/language/starts.ts`, `declaredStartShapeOf` in `syntax/declarations/function-roles.ts`).
P2 owns both: it deletes `isStatic` and takes `isGeneric` out of `isStartable`. P1 changes nothing there, since
its implicit binder makes the shape generic through the tree. Each phase gets a cold reviewer and a QA agent,
since both are language rules with conformance surface. The merge review is mandatory because the phases run in
parallel. After the merge I run one e2e where the features meet, below. Target state: [design.md](design.md).
Each phase edits its own spec sections; there are no proposal docs.

## P1 · Unmarked async fn generic over its mark

Build design.md §1. First step: the parser synthesizes the implicit `in Persistence` binder and mark for
unmarked async top-level/static/method/requirement heads with no `<…>`. Readers that show a head as written
skip them. Reword diagnostic 5612 for the three forms still refused. Update §9.1, §9.2, §9.3, the cheat sheet,
and architecture.md's syntax-tree contract.

Criteria:
- `async fn pause() -> Int: await time.delay(1s); 1` checks, and runs when called from both `ista` and `live`
  code. Its timer takes the caller's kind.
- A trait requirement `async fn fetch(self: Self) -> Int` is met by an unmarked `async fn` implementation, and
  generic code calls it through the trait from both `ista` and `live` code. A `live` or `ista` implementation is
  refused, as for a written `K async fn` requirement. The sugar is exact. A requirement's mark binds to the
  calling generic code's `K`; the pre-existing 5607 on that call is fixed in P1.
- These stay errors, each a conformance case: `async fn f<T>(x: T)` (5612, new text), `extern async fn f()`, an
  `async fn() -> Int` type, and an unmarked async body calling a `live` function.
- A local unmarked `async fn` stays 5612, as on main (a local function is of its written kind).
- The formatter prints `async fn f()` back unchanged. Hover and signature help show the head as written.
- An unmarked `async fn main()` is not `main`. No other diagnostic changes.

## P2 · Statics and generic instantiations are starts

Build design.md §2. First step: check how a `V.render` value lowers in an instance (concrete entry or wrapper)
and fix it to the entry if needed. Then: delete `isStatic`, move genericity out of `isStartable` into the
instantiation a start names, key generic starts with their type arguments, and accept type arguments in
`--start` names. Names are checked as expressions through a new checker entry, "check this expression in module M" as live code;
instantiations come out of the checker's call inference (design.md §2). Whole builds stay non-generic. Update
§6.2, §8.1, §17.3, §19.2, and architecture.md's start-key wording.

Criteria:
- `ista build --start Approval.render` and `--start /pkg/views.Approval.render` build a module whose start
  `/pkg/views.Approval.render(/pkg/views.Approval, /pkg/views.Comment)` a host starts and gets the result from.
  A whole build lists it, and `--interface` describes it.
- `fn Box.of(x: Int) -> Box<Int>` on generic `Box<T>` is a start.
- `--start 'wrap<Int>'` for `fn wrap<T: Encodable & Decodable>(x: T) -> T` builds start `/pkg/m.wrap<Int>(Int)`.
  `--start wrap` fails with "name its type arguments". `fn wrap<T = Int>` starts with `--start wrap` at `Int`.
- `K async fn tick<K in Persistence>() -> Int` starts at `Live` with no arguments named, keyed `/pkg/m.tick</std/prelude.Live>()`. A whole build doesn't list it.
- `--start 'wrap<Socket>'` (fails the bound) fails with the checker's message.
- `--const app` with `Page{load: Home.load, view: show<Home>}` exports both keys and keeps both starts.
- `runtime.keyOf(V.render)` in `draw<V: View>` at `V = Approval` gives `Approval.render`'s key, and `none` when it
  isn't a start of the build. `runtime.keyOf(show<Home>)` gives that instantiation's key.
- Two starts sharing one key fail the build with a message naming both.

## After merge · e2e (lead)

An unmarked `async fn Home.load(v: Viewer) -> Home` is started by `--start Home.load` at `Live`, keyed
`/pkg/m.Home.load</std/prelude.Live>(/pkg/m.Viewer)`. With `--const` naming it, `runtime.keyOf(Home.load)` gives
that key.
