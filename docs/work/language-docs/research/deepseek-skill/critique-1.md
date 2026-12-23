---
description: DeepSeek's critique of the skill as Claude first wrote it, raw, with claims nobody checked — read before the skill's next edit
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [research, skill]
---

Read as the model that has only the root `SKILL.md`, the root teaches the core well but leaves several daily-use areas under-specified, and a few statements are wrong or too absolute. The largest problem is not the language core; it is the test harness, top-level declarations, and the boundary between “what a view creates” and “what it reads”.

## 1. What is missing, or I would guess wrong

### A. The test harness and driving an instance

The root’s only test import is:

> `from '/std/testing' import assertEq, FakeClock, idle, mock, Suite, Test, test, withClock`

That is incomplete and hides the most common failures.

- **`idle`, `reaches`, `waitingAt`, `state`, `expectPanic`, `FakeQueue`, `handle`, `spawnCrashingEveryAwait` are `/std/testing` functions, not fields or methods on `Instance`.** `Instance<R>` itself has `result()` from the prelude. A test must import `idle` by name and call `run.idle()`; outside a `.test.ista` file it is not available at all. This directly explains “`Instance<…>` has no field or method `idle`”.
- **`assert` is not imported.** The root uses `assertEq` in examples but the assumptions table tells the reader to use `assert` too. Import both from `/std/testing`. `assertEq` requires an `Encodable` type; use `assert(a == b)` for other values.
- **`withClock` is the intended setup.** There is no `FakeClock.create`; do not write `new FakeClock` (only a shared struct is built with `new`). Use `withClock` and its `clock.advance(...)`, or construct `FakeClock{start: …}` only if you also mock `time.now` and `time.at` yourself.
- **The order matters in fake-time tests.** The pattern must be: spawn or start the work, let it reach its wait (`await run.idle()`, or `await runtime.commit()` when the work is kept in the test), then advance the clock, then await the result. Advancing before the code has set its timer races the test.
- **`expectPanic` is missing.** A panic in a spawned instance fails the test unless the test awaits that instance’s `result()` and gets `Err`; `await expectPanic(fn(): …)` is the supported way to assert a panic.
- **`FakeQueue` is missing.** An app that calls a host queue through an `ista` wrapper needs `FakeQueue<Queue<T>, T>{make: handle}` and a mock of the program’s `ista` wrapper. A `runtime.delegate` job does not complete in a test; replace the `ista` function around the `live` call, not the `live` call itself.
- Add `reaches`/`waitingAt` and `@Waypoint` together: a test can wait for a named wait or inspect where it is stuck. Without this, tests time out or report “waits on nothing that can wake it”.

A better compact test import line would be:

```ista
from '/std/testing' import (
  assert, assertEq, expectPanic, FakeClock, FakeQueue, handle
  idle, mock, reaches, Suite, Test, test, waitingAt, withClock
)
```

and a sentence: “Import only the names you use; these are functions, not members of `Instance`.”

### B. Top-level declarations, `const` and `ista const`

The root says:

> “A file holds declarations only: imports, types, functions, `extern`s and `const`s. Nothing runs at the top level.”

That is too vague. A model can still write top-level statements, top-level `let`, or a top-level `const` holding a runtime value.

What should be explicit:

- No top-level statements, no top-level `let`, no top-level `await`, and no top-level call of `main()`.
- A plain top-level `const` is a compile-time value: literals, lambdas, named functions, other constants, constructed structs/arrays/maps, `annotation(...)`, or a call to an unmarked function the build can evaluate. It cannot hold a shared value, a future, or a running workflow’s state.
- **`ista const` is the exception for per-workflow state.** It is initialized once per context, at its first read, by ista code that cannot `await`. It is how a program makes one inbox, slot, or shared value for a workflow. A plain `const _box = Inbox.create()` is not equivalent.

This distinction is only shown by example in the root; it needs a rule. It explains top-level errors and the difference between a compile-time constant and a workflow-wide inbox.

### C. Syntax boundaries: headers, braces, indentation, labels

The root shows many correct examples but does not state the boundaries that models break first:

- **Every declaration and control header ends with `:`**; `{` does not replace it. `fn f() { … }`, `if x { … }` and `for x in xs { … }` are wrong. After a colon, a body is either indented below, one statement on the same line, or a block expression `: { a(); b() }`.
- **Indent with spaces only**, with a consistent width. A tab in leading whitespace is a compile error. A dedent ends the block.
- **A one-line body is exactly one statement.** `if x: a(); b()` is wrong; write `if x: { a(); b() }` or indent. A semicolon directly after a one-line body is also wrong.
- **Commas separate list items; semicolons separate statements.** A comma between statements is a compile error.
- **A label `name:` is only for a `for` or `while` loop.** `retry:` followed by a block is wrong; write `retry { … }`. This is the source of “a label stands only before `for` or `while`”.
- **The short trailing form `g f(args)` is one call, all of it later.** It cannot contain a nested call, `await`, or `?`; use `g { f(g()) }` instead. The root uses `spawn trial("later")` and `runtime.delegate openAccount(...)` without stating this restriction.
- **A function result uses `-> T`, never `: T`.** The root’s lines

  > `fn boxed<E: Inert = Never>(title: String, child: E?): ()`

  are legal only because `()` is a one-line body returning `Unit`. They look like return annotations. A reader may copy that shape and write `fn f(): Int`, which is not a return type. Write `-> Unit` or put the body on an indented line.

### D. Reactive context: `ReactiveSetup` versus `ReactiveRunner`

The root says a view’s own lines “make states and `computed`s”, and that reading one there is an error, but it does not name the two contexts that cause the error.

- A function that **creates** states and computeds needs `using ReactiveSetup`.
- A function that **reads** a state or computed needs `using ReactiveRunner`.
- A computed’s evaluation provides `ReactiveRunner`; a view setup provides `ReactiveSetup` and cannot read. A handler, drawing, or `valueOf` call needs `ReactiveRunner`.
- A function writing no `using` clause infers its context from its body, but the two moments remain distinct. This directly explains errors such as “`found` needs a `ReactiveRunner` context, and the nearest `view` provided here is a `ReactiveSetup` context’s”.

Also add:

- Make all `state(...)` calls unconditionally at the top of the setup, in a fixed order, never inside an `if`, loop, or `computed`. Remounting restores states by order.
- A `computed` returns a value/component. If a UI library expects one component and not an array, write `computed { column {[ … ]} }`, not `column { computed { [ … ] } }`. `column` expects a function returning children, not a `Computed` value. The root’s bullet is right, but the error “expected `fn() -> Children<…>`, found `… Computed<Array<…>>`” shows it is easy to reverse.

### E. Type arguments, generic variants, and shape conditions for registration

The root has one good example, `Filter.First<Color>(3)`, but not the rule.

- Type arguments in an expression go after:
  - a generic function call: `f<Int>(x)`;
  - a function named as a value: `xs.map(Result.Ok<Int, String>)`;
  - a generic variant’s call: `Filter.First<Color>(3)`;
  - a generic struct literal: `Stack<Int>{}`.
- They do **not** go after a non-generic function, a variable, a field, a fieldless variant, or a type name used as a value. That is the “Only a function named as a value takes type arguments” error.
- A generic variant passed as an argument may need explicit type arguments if the outer call cannot yet infer all of them. Bare variants defer to the expected type; qualified variants do not always.
- Registration through a struct of fields needs the shape rule: a library may require `P: { [_]: Page }` or `P: { [_]: Service<Role> }`. Every field of the passed struct must meet that entry type; a `Service<String>` field cannot satisfy `{ [_]: Service<Role> }`. Add a short example such as:

```ista
struct Site<P: { [_]: Page }> { pages: P }
```

and say that this is how an `App:`/`Site:` value with `pages:` and `services:` is checked. The root currently has no shape condition at all, so app registration is guesswork.

### F. Handles vs values, `clone`, `esc`, `mut`, and `const`

The root’s sentence

> “**Values are copied, never shared:** changing a copy leaves the original.”

is true for structs, arrays, maps, tuples and enums, but wrong if read as a statement about all types. It needs a separate paragraph:

- Handles are copied as handles: `shared struct`/`new`, `Shared<T>`, `Slot<T>`, `Inbox<T>`, `Future<T, K>`, `WeakRef<T>`, `Instance<T>`, and `sendable`/`live` extern handles. Copying one shares the cell; `==` compares identity.
- A `const` is deeply immutable as a value, but writing through a handle is allowed: `const u = new Counter{n: 0}; u->n += 1`. You cannot take `&` of a `const`.
- `clone(x)` makes a second holder so the compiler can see the future copy. Put `clone` where the second holder is made, not at the write. `let ys = xs; ys.push(1)` is the error case; `let ys = clone(xs); ys.push(1)` is the fix. `clone` is not for handles and a useless clone warns.
- `esc` says the callee keeps the argument after the call; `mut` gives the callee its own copy to change. Without `esc`, a function may not store a plain argument in a field, handle, `&` place, or captured cell. Without `&`, the caller’s variable does not change. This is only hinted at in the `Stack` example, not stated as a rule.
- References are call-only: `&x` at the call, no conversion through `&`, no storing/returning/capturing, and no overlapping places (`&xs[i]` and `&xs[j]`, or an element/shared-field reference to an async function). These are frequent wrong guesses not covered in the root.

### G. Cleanup, `try/catch`, `holder`, `onExit`, `drop`

The root says:

> “When a block ends, what only it holds is cancelled, with no cleanup code.”

That is misleading. Automatic disposal is true, but registered cleanup still runs.

- `try { work } catch fn(e): cleanup()` is the way to handle a `Result`, a `none`, or `Cancelled` from a disposed call. The handler is ordinary sync code; it cannot `await`. `?` inside the work returns to the handler. A disposed future invokes the handler with `Cancelled` after the work’s own `onExit` cleanup.
- `onExit { … }` or `onExit f(x)` returns a `Deferred`; it runs on normal exit or disposal, but not after a panic. It cannot `await`.
- `holder()` is needed when a loop starts many calls that must all remain held until the enclosing block ends. A variable declared inside the loop is released each iteration.
- `drop x` releases early; a use after `drop` is an error.
- The root’s “no cleanup code” should become “automatically, unless you register cleanup with `onExit`/`try/catch`; registered cleanup runs”.

### H. `spawn`, `runtime.delegate`, and `select`

The root uses these but omits their constraints.

- `spawn` copies its captures into the new instance. They must be `Sendable`: no handles, no future, no captured `let` cell. Copy a `let` to a `const` first. `Instance<R>` is not must-use; `await instance.result()` gives `Result<R>`. `spawn` starts a new instance; it is not an async call to await.
- A `runtime.delegate` job runs after the segment commits, may run again after a crash, and its result crosses as JSON (`Encodable & Decodable`). Make the outside effect idempotent by a key passed to the host. It is for an answer that returns, not for a person who may answer days later; that is an inbox.
- `select` evaluates case expressions top to bottom and may suspend inside one before later cases exist. Only after all are evaluated is a winner chosen. Losers’ holdings are released before the winner body runs; a future made in a case expression is held by that case, while a future stored in an outer variable survives. A receive in a losing case does not consume. The root says the first-ready rule and “make the question in the case”, but not these ordering facts.

### I. Exact module paths and exports

- The module is `/std/reactives` (plural), not `/std/reactive`; `/std/testing` is importable only in `.test.ista`; UI libraries do not export `computed`/`state`, import those from `/std/reactives` even when a UI library uses them.
- Every top-level name is exported unless it starts with `_`. A test module can see `_` names of modules it imports in the same package, but ordinary code cannot. Hidden tests import exact names: do not omit or rename the declarations the task names. This explains “module exports no `importAll`” and missing-method errors.
- Declare or import every name used. There is no prelude `log`: `/std/log` exports `debug`, `info`, `warn`, `error`, not `log`. The root uses `log(...)` in snippets without declaring it, which invites “not declared” errors. Similarly `User`, `show`, `text`, `input`, `button` are placeholders; label them clearly or declare them.

## 2. What is there but unclear, dense, or easy to misread

Quotes and corrections:

- > “A file holds declarations only: imports, types, functions, `extern`s and `const`s. Nothing runs at the top level.”

  Correct as a runtime statement, but a top-level `const` may call an unmarked function at build time, and `ista const` initializes at first read in a context. Add the distinction.

- > “A `Result`, future or other value that must be used can't be dropped silently: write `_ = f()`.”

  Wrong for a future or disposable. `_ = e` is allowed for a `Result`/must-use value with no disposable payload; discarding a future, a disposable, or a type containing one is a compile error. Use `await`, store it in a variable, return it, or `drop` an owned variable. Say this explicitly.

- > “`inert fn(…)`: holds plain data only. `sendable fn(…)`: may move to another process; it captures no `let`.”

  Both clauses need correction. `inert fn` may capture an inert handle and a captured `let` cell of an inert type; it must capture nothing that can reach a disposable. `sendable fn` moves to another **instance** via `spawn`, never to the host or through JSON; it captures only sendable values and therefore no captured `let` cell. Sendable implies inert.

- > “`const sent = mock(...)  # held by a variable, or the mock ends at once`”

  A bare `mock(...)` is a must-use error, not a mock that quietly ends. Bind it to a variable and keep it for the test’s duration; `drop` releases it.

- > “When a block ends, what only it holds is cancelled, with no cleanup code.”

  Registered `onExit`/`try` cleanup and `dispose` still run. Reword.

- > “**Values are copied, never shared:** changing one copy leaves the original.”

  Correct for value types, not handles. Add the handle list and `==` by identity.

- > `fn boxed<E: Inert = Never>(title: String, child: E?): ()`

  `: ()` is a one-line body, not a result type. This is confusing; write `-> Unit:` with an indented body, or state that a function result uses `->`.

- > “A `computed` in a view gives one component, never a list: put several in one, `computed { column {[ … ]} }`.”

  This is a UI-library/uikit convention, not an Istalang restriction. Label it as library-specific. The language allows `Computed<Array<...>>`; the library’s `column` parameter is what requires a `fn() -> Children`, not a `Computed`. Also clarify that `column { computed { … } }` returns a `Computed` where children are expected, whereas `computed { column {[ … ]} }` is the intended nesting.

- > “A view’s own lines run once, before anything is typed: they make states and `computed`s, and reading `note()` there is an error.”

  Correct for a function in `ReactiveSetup`, not every function called “view”. Name `ReactiveSetup`/`ReactiveRunner` and the two-moment rule.

- > “`T has no method 'f'` means `f` isn't imported.”

  Often true for a method declared in another module, but not for `idle` on `Instance`: `idle` is a function in `/std/testing`, not a method at all. It can also be a typo or a keyed-index/field ambiguity. Say “often means the function isn't imported or visible” rather than “means”.

- > “A person or an outside event is waited for on an inbox, never by a job: while a job runs, the workflow’s timers may not fire.”

  This is host-dependent operational advice, not a language rule. Jobs are for live work that should answer within the activation; a host may cut a job off and rerun it. Keep it as guidance, cite §14/§17.3, and avoid “never”.

- > “A view gets its data as one argument, a struct of plain data.”

  Also a convention, not a language rule. Fine in an apps section if labelled.

- The root’s `log(...)` calls are undeclared and there is no prelude `log`. Use `log.info(...)` after importing `/std/log`, or declare the project function. Do not let them look like prelude names.

## 3. What takes room and gives little

- The large “Apps: a process and its views” sample invents `show`, `text`, `input`, `button`, `column`, `_review`, `_progress` with a signature that does not match the appkit the tasks actually expose (`run`, `show`, `ask`, `follow`, `query`, `serves`, `holds`). It teaches useful reactive patterns, but many lines are disposable, and models may copy the names and signatures. Keep the process/`select`/`state`/`computed` shape, but say the UI names are placeholders and force the reader to read the task’s declarations.
- “Forms you will meet” contains several snippets that are illustrative but undeclared (`settings`, `Counter`, `User`, `log`, `Filter` etc.). Some are useful; some duplicate the assumptions table. Remove or shorten examples that use undeclared names, and spend the room on tests, top-level rules, and shapes.
- The “What you would wrongly assume” table repeats points already made in examples and spends lines on Python/TypeScript basics (`def`, `var`, `class`, `throw`). Keep the high-confusion rows (`{a:1}`, `Waiting`, optionals, `case _`, `Filter.First<Color>`, imports, map/array literals) and compress the rest.
- The `from '/std/testing' import ...` line has a comment “and what it tests” but not an actual import for the code under test; it reads as if the test can call `invite` and `deliver` without importing them. Make the import explicit or show it in the snippet.
- The root uses `log(...)` in ordinary examples in `for`/`if` lines, which gives the false impression of a prelude helper. Use a declared extern or `/std/log` names.

## 4. Errors prevented, and how, ranked

The counts below are the root-column counts in the error table (mostly the DeepSeek root run; Claude root is nearly zero) plus the listed root failures. Prevention is qualitative.

| Rank | Change | Root errors/failures addressed |
|---|---|---|
| **1** | **Overhaul the testing section**: import `assert`, `expectPanic`, `reaches`, `waitingAt`, `FakeQueue`, `handle` as used; state that `idle` and friends are `/std/testing` functions, not `Instance` methods; use `withClock` only and no `FakeClock.create`/`new`; give the commit → advance → result order; explain `expectPanic`, mock propagation to spawned instances, `FakeQueue` for host queues, jobs never ending in tests. | `5214` 60, `5103` 43 (partly), `5104` 7, `5014` 4, `5025` 1, and the `write-the-tests` failures (“waits on nothing”, timeout, `idle` missing). Highest because tests drive many app failures. |
| **2** | **Declare the top-level and export rules**: no statements/`let`/top-level `await`; plain `const` is compile-time; `ista const` is once per context; `_` private, public names exported; hidden tests import exact names; declare/import every name; no prelude `log`/`assert`/`show`. Fix illustrative examples that use undeclared names. | `4000` 45, `2013` 21, `4009` 11, `5103` 43, `3000` 10, hidden-module failures (`json-intake` missing export, missing `count`). |
| **3** | **State syntax boundaries**: colon after every header; no `fn f() {` or `if x {`; spaces-only indentation; one-line bodies exactly one statement; `;` statements vs `,` lists; labels only on loops; short trailing form restrictions; result type uses `->`. Add “conditions are `Bool`, no truthiness for strings/arrays/numbers”. | `2001` 25, `2008` 16, `2130` 10, `2010` 7, `2039` 6, `5001` 18, plus the app-list syntax errors (`Expected ':', found 'if'`). |
| **4** | **Teach reactive contexts and shape/type-argument rules**: `ReactiveSetup` creates, `ReactiveRunner` reads; states unconditional and ordered; computed returns one component and nesting is `computed { column { … } }`, not `column { computed { … } }`; library shape `{ [_]: Entry }`; exact type-argument placement and explicit arguments for generic variants. | `5508` 4, `5134` 6, `5100` 10, the `5554` context failure in `app-list`, the `5001` computed/children failure, and the `app-registration` failures. |
| **5** | **Clarify values vs handles, `clone`, `esc`, `mut`, and `const`**: handle list, identity, const writable through handles, clone at the second holder, no clone of handles, `esc` kept/`mut` own copy, `&` call-only and non-overlap. | `5230` 3, `5207` 3, plus many semantic wrong programs that otherwise compile or fail later. |
| **6** | **Add cleanup/concurrency rules**: `try`/`catch` rows and sync handler, `onExit`, `holder`, `drop`; `spawn` captures sendable and copies; `Instance` result; `delegate` reruns and JSON result; `select` case evaluation/loser ordering and future reuse. | `app-approval`/`app-change`/`deadline` behavioural failures, and wrong cleanup/worker code that the current root’s “no cleanup code” misleads. |
| **7** | **Fix module paths and discovery**: `/std/reactives` plural, `/std/testing` only in tests, import `computed`/`state` from `/std/reactives`, not a UI library; a function declared in a type’s own module is found automatically, one in another module must be imported by name; testing helpers are imports. | `3000` 10, `4009` 11 (overlaps rank 2), `5103`/`5214` partly. |
| **8** | **Correct function-type words**: `sendable` means other instances, never host/JSON; `inert` includes inert handles/cells and excludes anything reaching a disposable; sendable implies inert. | No large root count, but wrong signatures and closures otherwise pass a shallow reading. |
| **9** | **Minor precision**: `_ =` not for futures/disposables; `mock` is must-use; `assertEq` only `Encodable`; `FakeClock` construction; `log` is not a prelude function; `T has no method` is not always an import. | `5011`/`5025` and a few one-off errors; prevents repeated confusion. |

The first two changes alone would remove the majority of root-column failures: the `Instance.idle`/testing cluster and the undeclared/top-level cluster. The syntax section then removes the “expected `:`/line/end, found `{`” family. The reactive and shape rules are the highest-value additions for app tasks, because the root currently gives no shape condition and only hints at `ReactiveSetup`/`ReactiveRunner`; those gaps produce compile failures before any app behaviour is tested.