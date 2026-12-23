---
description: DeepSeek's critique of its own first edit, after seeing its failed answers, raw, with claims nobody checked — read before the skill's next edit
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [research, skill]
---

I read the root `SKILL.md` as the only text I get, against the spec and against what happened when I wrote code with it. Below is what I would change, in the order that prevents the most wrong programs.

## 1. What is missing, or what I would guess wrong

- **`idle` / `reaches` / `waitingAt` / `state` are usable as methods — after import.** The text says they are “not methods on `Instance`,” and the example calls `run.idle()`. I concluded they were ordinary free functions and wrote `idle()`, or forgot the import and wrote `run.idle()`. The spec (§18) declares them in `/std/testing` with the instance as `self`: import them, then `run.idle()`, `run.reaches("label")`, `run.waitingAt()`, `run.state()` work; `idle(run)` works too. Only `result()` is on the prelude.
- **Where every test/library name comes from.** `spawn`, `Slot`, `Future`, `clone`, `holder`, `onExit`, `Result` are prelude. `suite`, `test`, `mock`, `FakeClock`, `withClock`, `FakeQueue`, `assert`, `assertEq`, `expectPanic`, `idle`, `reaches`, `waitingAt`, `state(instance)`, `handle`, `spawnCrashingEveryAwait` are `/std/testing`. `state`, `computed`, `Computed`, `State`, `ReactiveSetup`, `ReactiveRunner`, `Editable`, `Reactive`, `valueOf` are only `/std/reactives` — never exported by a UI library. `time`, `delay`, `Duration` are `/std/time`; `runtime.commit`, `runtime.delegate` are `/std/runtime`.
- **An indented value can never be an argument.** `ask(\n  Ask:\n    title: …\n)` or `run(App: …)` is an error; I wrote both. Indented values open only after `=`, `return`, a field’s `:` or an item’s `-`; inside `(…)`, `[…]` or `{…}` they never open. Bind `const a = Ask: …` and pass `a`, or pass `Ask{…}`.
- **Reactive “making” vs “reading” contexts, with the error signatures.** I did not know that:
  - a view that calls `state(...)`/`computed { … }` must be `using ReactiveSetup` (or get it from the library’s view parameter) and must not read a state directly;
  - a `computed { … }` body and a handler provide `ReactiveRunner`, which is what `note()`/`form()` need;
  - error 5558 (“writes no `using` clause, and its calls need `view` as `ReactiveScope` and as `_Tracking`”) means one function both makes and reads — write `using ReactiveSetup`, move the read into `computed { … }`;
  - error 5554 (“‘computed’ needs a ‘ReactiveSetup’ context, and the nearest ‘view’ is a ‘ReactiveRunner’”) means a `computed` is being created inside a `computed`, a drawing or a handler — create it once in the setup and call it (`found()`).
- **A `computed` that draws must produce one component, not an array.** `computed { [ … ] }` is `Computed<Array<…>>`, which is neither a component nor `Children`. Use `computed { column {[ … ]} }` or `computed { match … }` where every branch is one component. A drawing callback (`fn() -> Children`, a table’s rows) may call a computed but cannot create one; if the library’s parameter is a plain `fn()` (no `using ReactiveRunner`), the callback cannot read a state/computed at all — the library’s parameter must be `Reactive`/`Computed` or `fn() using ReactiveRunner`.
- **A trailing lambda’s `{ … }` is a block: its value is the last expression.** `stack { textInput(…); numberInput(…); actions { … } }` renders only `actions`; the earlier children are dropped expressions. A component taking several children takes an array in braces: `stack {[ … ]}`. I had this in a code comment and still missed it when writing quickly.
- **A button answer that reads state is `responds(computed { … })`.** A bare `press: { Reply.Lend(comment()) }` or a lambda reading `comment()` in the setup needs the runner and fails 5558/5554. A fixed answer is `responds(Reply.Withdraw)`.
- **Headers take `:`, never `{`; there is no `else if`.** `fn f() {`, `if x {`, `for x in xs {`, `match x {`, `else {` and `else if c:` are errors; write `elif c:`. A one-line block must contain `;` (`if x: { a; b }`); a one-line body is one statement (`if x: a`).
- **`key: value` inside `{ … }` is a label, not data.** A label is legal only before `for`/`while` (2130). Data with keys is `struct{…}`, `T{…}` or an indented value after `=`.
- **`select` as a value with a `none` branch is an optional.** In a loop, `const outcome = await select:` with one case giving `Outcome` and one giving `none` has type `Outcome?`; `outcome ?? Outcome.Expired` answers immediately instead of waiting again. Make the select a statement when some case means “keep waiting,” and let that case end in a statement or `continue`.
- **Every value-producing branch agrees on one type.** `if`/`match`/`select` branches must all have the same type; a branch ending in `return`/`break`/`continue`/`panic` is `Never` and fits any type. An `if` with no `else` is a statement of type `Unit`. The root text implies this but never states it in one place.
- **`esc` is for anything kept after the call; `clone` at the second holder.** `self._items.push(item)` on a `&self` receiver keeps `item` in the caller’s structure: declare `esc item` or push `clone(item)`. `mut` only means the callee may change its own copy. When a value stays reachable where it was and you put it somewhere else, write `clone(x)` at the new place: `result.add(clone(item))` while `item` is still in the source collection; `let copy = clone(xs)` before changing it.
- **A mutating method needs a `let` receiver.** `const bag = Bag{}; bag.add(x)` is error 5207; `let bag = Bag{}`. Handles (`Shared`, `Inbox`, `Slot`, `shared struct`) can still be written through a `const` (`const u = new Lease{…}; u->n += 1`).
- **`sort`’s comparator returns `Int`, never `Bool`.** `fn(a, b): a < b` fails with “Expected Int, found Bool”; write `if a < b: -1 elif a > b: 1 else: 0` or `a - b`. Conditions are `Bool`: `x != none`, `s != ""`, `n > 0`; there is no truthiness.
- **`Err(e)` cannot be inferred when its `Ok` type is open.** Give it context or type arguments: `Result.Err<Int, String>(e)` or annotate the variable/return. Generic literals with no expected type also write their arguments: `Page<Role>{…}`.
- **`FakeClock` is built with braces.** `FakeClock{start: Time{value: 0}}` or use `withClock`; `FakeClock{}` is missing `start`, `FakeClock.create` does not exist, and `new` is only for `shared struct`.
- **A test with a setup takes the environment as the body’s parameter.** `test(title, withClock, async fn(clock: FakeClock): …)`; a body taking `clock` without `withClock` (or a `withClock` test with no parameters) is the “Expected ista async fn() -> Unit, found …(FakeClock)” error.
- **`mock`’s first argument is a declared function’s name**, never a lambda or a variable; bind the result (`const m = mock(f, …)`) because a bare `mock(...)` is 5025. A `runtime.delegate` job never completes in a test: mock the program’s `ista` wrapper around the `live` extern.
- **Only mark a function `ista` if it needs it.** A pure helper (`readOrder`, `totalCents`) is plain `fn`; marking it `ista` makes plain test bodies and live code unable to call it (5606).
- **Module paths are `/std/<name>` exactly.** `/std/reactives` (plural), `/std/testing`, `/std/time`, `/std/json`; never `/std/reactive`, `std:json`, or `/lib/std/…`.
- **Imports and method position.** Import every name you call (`stack`, `text`, `button`, `responds`, `actions`, `computed`); a missing import is 5103. `from '/x' import * as m` permits `m.f(x)` only; to write `x.f()`, import `f` by name (or have it declared beside `x`’s type). A library function whose first parameter is not named `self` is called `query(table)`, not `table.query()`.
- **Only places are assignable.** `a?.b = v`, `f().x = v`, and slices are not places; copy, change, write back.
- **One statement per line.** `let a = 1, b = 2` is not two declarations (2039); `,` never separates statements. `let a, b = (1, 2)` is destructuring and needs the tuple.
- **Top-level `test(...)` calls are not declarations.** They belong inside a `@Suite` function’s array. Files hold imports, types, functions, `extern`s and constants only.

## 2. What is there but unclear or easy to misread

- Quote: “`idle`, `reaches`, `waitingAt`, `state`, `expectPanic`, `FakeQueue`, `handle` are functions there, imported by name—not methods on `Instance`; `result()` is prelude.”  
  This is the single most damaging sentence. It contradicts the example `await run.idle()` and the spec. Replace with the precise statement: they are declared in `/std/testing` with the instance as `self`; import them, then call `run.idle()`/`run.waitingAt()`/`run.state()` (or `idle(run)`); they are not on the prelude’s `Instance`, so without the import you get “Instance has no field or method `idle`.” Remove `expectPanic`, `FakeQueue`, `handle` from that list — they are not instance methods at all.
- Quote: “Import `assert` too: `assertEq` needs `Encodable`.”  
  Reads as though `assert` is required for `assertEq`. `assert` and `assertEq` are separate functions, both in `/std/testing`, both must be imported if called; `assertEq<T: Encodable>` only requires `Encodable` on its two arguments. The example imports `assertEq` but not `assert`, so 43 root programs called `assert(...)` with no import.
- Quote: “Creating states and computeds runs in `ReactiveSetup`, reading them in `ReactiveRunner`.”  
  Too abstract to act on. Say what to write: a view that makes state writes `using ReactiveSetup` and never calls `note()` directly; the read goes inside `computed { … }` or a handler; a function that only reads takes `using ReactiveRunner`; and give the 5558/5554 diagnoses.
- Quote: “Where a library takes one component, a `computed` gives one component, never a list: `computed { column {[ … ]} }`, not `column { computed { [ … ] } }`.”  
  Right, but it did not cover the case I actually wrote: `rows: computed { [ … ] }` and a `computed { [ … ] }` used where `Children`/a component is expected. Add that a computed of an array is not `Children`, and that a `fn()` drawing callback that does not declare `using ReactiveRunner` cannot read a computed at all.
- Quote (in a code comment): “`{[ … ]}`: with `{ … }` alone, only the last line would be shown.”  
  Buried where it is not read. Make it a bullet before the example: a trailing lambda’s braces are a block whose value is its last expression; several children need an array in braces.
- Quote: “After `=`, `return` or a field’s `:`, a type name and `:` open an indented struct; a nested one opens on its field’s line.”  
  Missing the negative that caused most of the “not declared” errors: it never opens after `(`, `[`, `{` or `,` — not as a call argument, not inside a list. Bind a `const` first or use `T{…}`.
- Quote: “Every header ends with `:`—`fn f() {` and `if x {` are errors; a one-line body is one statement; a `name:` label only precedes a loop.”  
  Correct, but the reader still needs `else if` → `elif`, and that `{ … }` inside a block holds statements, so `key: value` there is a label (2130).
- Quote: “A trailing lambda's braces are the lambda's, not a block expression's, so `xs.map { it * 2 }` needs none.”  
  This made me think braces are not a block with a last-expression value; they are. Say: it is a block that returns its last expression.
- Quote: “A `computed` gives one component…” and “What decides a button's answer when pressed goes in a `computed`; a fixed answer needs none.”  
  Good, but add the exact shape `responds(computed { … })` and that a handler reading state must be a computed, not a bare block/lambda in the setup.

## 3. What takes room and gives little

- The tail of the “What you would wrongly assume” table (`str(n)`/`int(s)`, `a // b`, `math.max`, the package link line) is low-frequency compared with the reactive/setup and import rules; if space is tight, cut those rows first.
- The final std method summary (Array/Map/String methods) duplicates `references/std.md`; tests never hinged on it. Keep the two traps (`some` not `any`, `sort` in place) and drop the rest.
- The “Forms you will meet” code block is useful (it shows `using ReactiveSetup`, type parameters with defaults, a type-argument-needed variant), but some of it duplicates the language examples; keep the reactive and conditional-type lines, trim the rest.
- The long “Durable code” and “Apps” examples earn their room — the deadline/loop failure and the missing-children failure both came from them not being explicit enough. Do not shorten those; add the rules around them.

## 4. Ranked changes, and the errors each would have prevented

Counts are the root-column errors plus the failed answers where the same cause appears.

1. **Rewrite the test-helper paragraph and example.** State the `/std/testing` exports, that the four instance inspectors are imported functions called as `run.idle()` etc., that `spawn`/`Slot`/`Future`/`clone`/`holder` are prelude, and that `assert` and `assertEq` are separate imports. Add `assert` to the example import list or a second line showing it.  
   Prevents: 5214 “Instance has no field or method `idle`” (60 root, plus 4 in one task), 5103 “No function `assert`” (43 root), 5004 “`idle` takes 1 argument, found 0”, and the 4009 “module exports no `spawn`” errors when `spawn` is imported from testing.

2. **State the import rule and exact std paths.** One short paragraph: every std module is `/std/<name>` (list them; `reactives` plural); `/std/reactives` owns `computed`/`state`/`Reactive*`; import every name you call; a namespace import does not make methods (`m.f(x)` only; `x.f()` needs `f` imported or beside the type); a library function is `f(x)` unless its first parameter is `self`.  
   Prevents: 4009 “exports no `computed`” (11 root, 118 total), 3000 “No module `/std/reactive`” (10 root, 92 total), the 5103 cluster for UI helper names (`stack`, `text`, `responds`, `actions`, ~16 root), 5214 “`Table` has no method `query`/`eq`” where the function is `query(table)`, and 4009 for wrong module paths.

3. **State the indented-value restriction.** Add the negative rule and two bad/good snippets: `ask(\n Ask:\n …)` and `run(App: …)` are errors; write `const a = Ask: …` then `ask(a)`, or `Ask{…}`.  
   Prevents: 4000 “`name`/`title`/`catalog` is not declared” (45 root, plus 6+6+3 in one task), 2001 “Expected `,`, a line break or `)` found `:`”, and the 2039/2010 follow-ons.

4. **Write the two reactive contexts and the two error signatures.** “Making (`state`, `computed`) needs `ReactiveSetup`; reading (`note()`, `label()`) needs `ReactiveRunner`. A view that makes state writes `using ReactiveSetup` and reads only inside `computed { … }` or a handler. 5558 = same function makes and reads: add the clause and move the read. 5554 = `computed` created inside a computed/drawing/handler: create it once in the setup and call it.” Add the `computed` of an array rule and the plain-`fn()` callback rule.  
   Prevents: 5558 in app-approval (5 rounds), 5554 in app-list (7 rounds), “Expected `Children<Node<…>>`, found `Computed<Array<Node<…>>>`” (3+), “Expected `fn() -> Children`, found `Computed<…>`”, and the “needs ReactiveRunner, nearest is ReactiveSetup” failures.

5. **Make headers, blocks and labels explicit.** “Only `struct`/`enum`/`trait`/`shape` and a struct literal take `{` at the head; `fn`/`if`/`for`/`while`/`match`/`select`/`else`/`case` take `:`. No `else if`; write `elif`. A one-line block needs `;` and at least two statements. A `name:` line in a block is a label, legal only before `for`/`while`; `key: value` there is not data.”  
   Prevents: 2001 “Expected `;`, a line break or the end, found `{`” (25 root), 2001 “Expected `:`, found `if`” (`else if`), 2130 “A label stands only before `for` or `while`” (10 root), 2012, and much of the 2008/2010 indentation tail.

6. **State that a trailing lambda’s block returns its last expression and that several children need `{[ … ]}`.** Replace the buried comment with a bullet and show both `stack { a; b }` (shows only `b`) and `stack {[ a, b ]}`.  
   Prevents: the form whose page contained only the last action/button and none of the inputs (app-form, “Nothing to fill is labelled ‘Room’”, and similar render failures), and the “Expected `Children<…>`” errors for blocks that give a single expression.

7. **Add the branch-type rule and the select-as-statement rule.** “All value-producing branches of `if`/`match`/`select` agree on one type; `Never` branches fit. An `if` with no `else` is `Unit`. In `while true:`, if one select case gives `none` to mean ‘keep waiting’, the select is `T?` and `??` stops the loop — make it a statement and end that case with a statement or `continue`.”  
   Prevents: 5005 “Every branch must agree on one type” (Bool/Unit, Status/Did), 5001 “Expected `Outcome`, found `Outcome?`”, the deadline task’s “found `null`”/premature `Expired`, and the `select`-join failures in app-approval/app-list.

8. **Teach `esc` and `clone` with concrete shapes, and `let` for `&self`.** “Stored into `self`/a field/a collection/an escaping closure ⇒ `esc` or `clone`. `mut` = own copy may change. A second holder while the original is still reachable ⇒ `clone` at the new place: `out.push(clone(item))`, `let copy = clone(xs)` before changing, `kept = clone(v)` while `v` is read. Moving on the last use, returning, or passing to `esc` needs none. Calling `push`/`sort`/`add`/any `&self` method needs a `let`.”  
   Prevents: 5180 “`item` is kept after the call … write `esc item`” (5 in generic-container), 5230 second-holder errors (17 across tasks, 4+3+3 in generic-container), 5207 “is a `const`, so no part of it can change” (3 root).

9. **Give `Err` and generic-literal type-argument rules, and the comparator/condition rule.** “`Result.Err<Int, String>(e)` or annotate when the `Ok` type is open; `Page<Role>{…}` when a generic literal has no expected type. `sort`/`order`/`op_compare` return `Int`; conditions are `Bool`.”  
   Prevents: 5100 “Can’t infer `T` for `Result.Err`” (10 root) and “Can’t infer `R` for `Page`” (8 in app-registration), 5001 “Expected `Int`, found `Bool`” (18 root), and “Expected `Bool`, found …” condition errors.

10. **Fix the FakeClock story and the test-with-setup shape.** “`FakeClock{start: …}` or `withClock`; no `create`/`new`. `test(title, setup, body)` → body’s one parameter is the setup’s environment; `withClock` → `async fn(clock: FakeClock)`.”  
    Prevents: 5104 “FakeClock has no static function `create`” (7 root, 117 total), 5014 “FakeClock needs a value for `start`” (4 root, 30 total), 5001 “Expected `ista async fn() -> Unit`, found …(FakeClock)” (3 in write-the-tests).

11. **Small but cheap additions in the assumptions/notes:** `mock(f, …)` target is a declared function, bind it; a job never completes in a test; plain `fn` for helpers that do not await (5606); top-level `test(...)` calls belong in a suite (2013); one declaration per line, comma is not a statement separator (2039); assignment only to places (2018); `Node<Never>` means no answer, a button sending a value gives `Node<E>`; `spawn` is prelude.  
    Prevents: 2013 “Only declarations can stand at the top level” (21 root), 5606 “calls ista … declare it ista fn” (the json-intake hidden-test compile failure), 5952 “a mock’s target must name a function” (4), 5018/5001 branch mismatches around `Node<Never>` vs `Node<E>`, 2018, 2039.