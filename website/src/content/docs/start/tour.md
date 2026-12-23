---
title: A tour of the language
description: Everyday Istalang on one page, from variables to waiting for days. Enough to read any program in these docs.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
---

If you know Python, TypeScript or Kotlin, most of this will look familiar. Each section ends with a link to the exact rules.

## Values and variables

```ista statements
const limit = 500            # never changes
let count = 0                # can change
count += 1

const name = "Sam"
const text = `Hello ${name}, ${count} of ${limit}`
const waits: time.Duration = 5d
```

Types are worked out from the values. A number with a unit, such as `90s`, `2h` or `5d`, is a length of time. More in [Variables and constants](/reference/variables-and-constants/).

## Lists and maps

```ista statements
let names = ["Sam", "Dana"]
names.push("Lee")
const first = names[0]                     # stops the program if there is none
const tenth = names.at(9)                  # none if there is none

let ages = ["Sam": 31, "Dana": 44]         # a map, in square brackets
ages["Lee"] = 28

const long = [for n in names if n.length() > 3: n.toUpperCase()]
```

An array or a map is a value, as a number is. Giving one to someone gives them their own, so nobody changes yours behind your back. More in [Values and handles](/concepts/values-and-handles/).

## Structs

```ista
struct Expense:
  what: String
  amount: Int
  currency = "EUR"           # a default

const lunch = Expense{what: "Lunch", amount: 18}
const dinner = Expense{...lunch, what: "Dinner"}   # a changed copy
```

On several lines you can leave out the commas, or lay a value out by indentation:

```ista
const trip = Expense:
  what: "Train"
  amount: 90
```

More in [Structs and tuples](/reference/structs-and-tuples/).

## Enums

An enum lists the forms a value can take. Each form can carry fields:

```ista
enum Decision:
  Approved(by: String)
  Rejected(by: String, reason: String)
  Expired

fn text(decision: Decision) -> String:
  match decision:
    case Approved(by): `approved by ${by}`
    case Rejected(by, reason): `rejected by ${by}: ${reason}`
    case Expired: "nobody answered"
```

`match` must cover every form, or the compiler says which one is missing. More in [Enums](/reference/enums/) and [Patterns](/reference/patterns/).

## Functions

```ista
fn total(expenses: Array<Expense>, extra = 0) -> Int:
  let sum = extra
  for expense in expenses:
    sum += expense.amount
  sum                        # the last value is what it returns
```

A function whose first parameter is `self` is called with a dot:

```ista
fn isLarge(self: Expense) -> Bool: self.amount > 500

fn check(expense: Expense) -> String:
  if expense.isLarge(): "ask someone" else: "fine"
```

`if` and `match` give a value, so there is no `? :`. More in [Functions](/reference/functions/).

## Functions as values

```ista statements
const amounts = [120, 900, 40]
const doubled = amounts.map(fn n: n * 2)
const large = amounts.filter { it > 100 }     # one parameter: it
```

Braces after a call are a function given to it. More in [Closures](/reference/closures/).

## Something that may be missing

`String?` is a `String` or `none`. You must deal with `none` before you use it:

```ista
fn greeting(nickname: String?) -> String:
  const shown = nickname ?? "there"           # a fallback
  `Hi ${shown}`

fn initial(nickname: String?) -> String:
  if nickname is not None: nickname[0]        # a String in here
  else: "?"
```

More in [Unions and optionals](/reference/unions-and-optionals/).

## Something that may fail

A function that can fail returns a `Result`. `?` takes the value, or returns the failure to your caller:

```ista
fn parseAmount(text: String) -> Result<Int>:
  const amount = Int.parse(text.trim())?
  if amount <= 0:
    return Err(Error{message: "The amount must be positive.", code: "amount"})
  Ok(amount)
```

There are no exceptions. Ignoring a `Result` is a compile error. More in [Errors and panics](/concepts/errors-and-panics/).

## The world outside

A program can't reach anything by itself. It declares what it needs, and your application provides it:

```ista
extern fn sendEmail(to: String, text: String)
extern live async fn askModel(prompt: String) -> String
```

The second one takes a while, so it is `async`.

More in [The host](/concepts/host/).

## Waiting

This is the part other languages don't have. An `ista async fn` is saved at every `await`, so it can wait for as long as it takes:

```ista
ista const answers = Inbox.create<Decision>()

ista fn answer(decision: Decision): answers.send(decision)

ista async fn review(expense: Expense, manager: String) -> String:
  const summary = await runtime.delegate askModel(`Summarize: ${expense.what}`)
  sendEmail(manager, summary)
  const decision = await select:
    case answers.receive() as given: given
    case time.delay(5d): Expired
  text(decision)
```

- `select` waits for several things and takes the first. The others are cancelled.
- An `Inbox` is for what comes from people, whenever they like. Your application calls `answer` when the manager decides.
- `runtime.delegate` is for a call that answers by itself. The running process makes it, and its result is saved.

More in [Awaits and commits](/concepts/awaits-and-commits/) and [Durable and live code](/concepts/durable-and-live/).

## Several things at once

Call an async function without `await` and it runs alongside you:

```ista
ista async fn both(a: Expense, b: Expense) -> Array<String>:
  const first = review(a, "dana")      # already running
  const second = review(b, "lee")      # alongside it
  [await first, await second]
```

`spawn review(a, "dana")` starts it as an instance of its own, which goes on after you return. More in [Instances and messages](/concepts/instances-and-messages/).

## Files

A file holds declarations. Everything in it can be imported, unless its name starts with `_`:

```ista
from '/std/time' import * as time          # the standard library
from '/std/runtime' import * as runtime
from '/std/inbox' import Inbox
```

Your own files are imported by path: `from './expense' import Expense`. More in [Modules](/reference/modules/).

## Next

The [glossary](/reference/glossary/) explains the words these docs use. Put it together in [An approval workflow](/tutorials/approval/).
