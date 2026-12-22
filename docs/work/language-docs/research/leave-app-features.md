---
description: every language feature the leave app uses, sorted by where the skill teaches it — read before writing the skill, its references or a benchmark task
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [research, skill, hosted-app]
---

# What the leave app uses

Read from every `.ista` file of `examples/hosted-app/ista/leave`, plus the parts of `contract`, `appkit` and
`showcase` it calls or is tested like. These are the forms an agent writes daily.

## Root: the language

| Feature | As leave writes it | What an agent would assume |
| --- | --- | --- |
| Indented values | `App:` then `title: "Leave"` lines, nested structs built from the field's type | JSON-like braces, or commas |
| Line breaks separate items | arguments, fields and list items one per line, no commas | a comma is required |
| Imports, path first | `from './request' import Did, Request`; `/lib/`, `/std/`, relative | `import x from` |
| Struct literal and shorthand | `Balance{person, left}`, `Request{}` with defaults | `Balance(...)` as in Python |
| Enums with fields | `Did.Decided(Decision.Approve, "ok")`; `case Decided(Approve, comment)` | qualified names in patterns |
| `match` as a value | the function's last expression, or a view's child | needs `return` |
| Optionals | `row?.data.left ?? settings.yearlyDays`, `case None:` then `case row:` | `Some(x)` |
| `is` with a binding | `if note is String as shown: … else: none` | truthiness; conditions must be Bool |
| Last expression returns | `status` alone on the last line | implicit `None` |
| Trailing lambdas | `card("Rules") { leaveRules() }`, `changeLeft(person) fn left: left - days` | the lambda goes in the parentheses |
| A block giving a list | `stack {[ … ]}` | `{…}` is an object |
| One-parameter lambda | `rows.map(fn row: row.data)` | `lambda row:` or `row =>` |
| Comprehension, loop first | `[for line in lines: tableRow(line.person) …]` | Python's order |
| Async kinds | `ista async fn`, commits at each `await` | plain `async fn` |
| `select` as a value | `await select:` with `case ask(…) as acted:` | `Promise.race` |
| `spawn` | `_ = spawn run(viewer, request)`; captures are copied | a thread, or a shared closure |
| Ignoring a result | `_ = await tables.insert(…)` | dropping it silently |
| Local async function | `ista async fn load(): …` inside a function, passed by name | only lambdas nest |
| Externs as constants | `extern settings: LeaveSettings`, `extern balances: Table<Balance>` | environment variables |
| Durations | `2d`, `1d` | a number of seconds |
| Integer division | `div(a * 100, b)`; `/` gives a Float | `//` |
| Module-private names | `_leftOf` | `private` |
| Named arguments | `ask(to: …, view: approval)` | an options object |
| Method calls from a namespace import | `import * as tables, eq, patch`, then `balances.eq(…)` | methods come with the type |
| Tests | `@Suite` functions returning `[test("…", f)]`, `assertEq` | a decorator per test |

## Root, shorter: forms met when reading or extending an app

- Function types in parameters: `inert fn(Int) -> Int`, `sendable fn(DaysLeft) using ViewSetup -> Node<Never>`.
- A type parameter with a condition and a default: `panel<E: Inert = Never>(…)`.
- `&T` for a function that changes its argument, `&x` at the call (`showcase/purchase/request.test.ista`).
- Annotations: `@Waypoint{"approval"}` on a statement.
- `const` against `let`; a captured `let` can't cross a `spawn`.
- Package manifest: `Package:` with `links`, `Source.Path`, `Source.Symlink`.

## The kit: given with the task, never taught

The kit is example code, so neither the skill nor the docs explain its API (human, 2026-12-22). A benchmark task gives the
declarations it needs. What the skill's `references/apps.md` teaches is what lies under it:

| The kit's | The idea to teach, with the language and std alone |
| --- | --- |
| `run(app)`, `show`, `ask`, `follow` | a process that waits with `select`, and views as instances it spawns and messages |
| `state`, `computed`, `state.field("x")` | `/std/reactives`: states, computed values, reading one by calling it |
| `using ViewSetup` | context parameters: what a setup provides, and why a state can't be made in a `computed` |
| `serves`, `holds` | the process checks who may do what; a view is never trusted |
| tables | externs that the host provides, and a write that is safe to repeat |
| `App:` with `pages`, `services` | a library taking a struct with one field per item, through a type condition |

## References: not used by leave, still taught

Mapped types, `keyof`, type `match`, field loops (appkit uses them, apps don't), packs, `any(Trait)`, shared
structs, slots, `hold`, `drop`, `onExit`, `WeakRef`, resolvers, live code and `runtime.delegate`, `Decimal`, regex.
The root gives each at most one line and says which reference holds it.
