---
title: Tests
description: Tests are functions in files that end in .test.ista, listed by a suite and run by the ista test command. They check a program without its host and without waiting.
references:
  - docs/spec/18-testing/00-testing.md
  - src/stdlib/testing/testing.ista
next:
  - reference/testing-instances
---

A test calls your code and compares what comes back with what should. It is written in Ista too, with functions from `/std/testing`.

`orders.ista` has two functions worth testing:

```ista title="orders.ista"
fn total(items: Array<Item>) -> Int: items.reduce(0) fn(sum, item): sum + item.price

fn priceOf(items: Array<Item>, name: String) -> Int:
  const found = items.find { it.name == name } ?? panic(`There is no ${name}.`)
  found.price
```

The tests stand beside it in `orders.test.ista`. The constants `lamp` and `cable` are two items, for 40 and 10 euros:

```ista title="orders.test.ista"
from '/std/testing' import *

@Suite{"orders"}
fn orders() -> Array<Test>: [
  test("adds the prices", fn(): assertEq(total([lamp, cable]), 50))
  test("stops at an unknown item", async fn(): {
    const message = await expectPanic(fn(): priceOf([lamp], "Chair"))
    assertEq(message, "There is no Chair.")
  })
]
```

`ista test` runs both and prints a line for each:

```text
✓ orders › adds the prices
✓ orders › stops at an unknown item
2 passed, 0 failed, 0 skipped.
```

## A test file and a suite

Only a file whose name ends in `.test.ista` can import `/std/testing`, so a stand-in made for a test never gets into your program. It imports what it tests like any other file, `from './orders' import total`, and may import private names too, those that begin with `_`.

A **suite** is a function with `@Suite{"title"}` above it, which gives a list of tests. `test` takes a title and a function, the test's body. A body that waits is an `async fn`. `group("reminders", […])` puts several tests under a title of their own.

The suite only makes the list. It isn't `async`, calls no `extern` and makes no inbox, because it is called again for every test. Each test then runs alone, with its own memory and its own store, so no test depends on another.

## Checking

| Call | Fails the test when |
| --- | --- |
| `assert(condition, message)` | the condition is false. The message may be left out |
| `assertEq(actual, expected)` | the two differ. It shows both, as JSON |
| `await expectPanic(fn(): …)` | the function doesn't panic. Otherwise it gives the panic's message |

- **Without JSON.** `assertEq` needs values that [can be written as JSON](/reference/json-values/). An `Int | String`, for example, can't, so compare with `assert(a == b)`.
- **A value you are sure of.** `Int.parse("12")!` takes the value out of a `Result` or an optional, and panics if there is none. In a test that is right, because a panic fails the test.
- **Instances.** A panic in an instance that the test started fails the test as well, unless something waits for that instance's `result()`.
- **The function given to `expectPanic`** runs in an instance of its own. It can't use a `let` of the test, so copy that into a `const` first.

A test passes when its function returns. An instance that still waits then is dropped.

## Setting something up

A **setup** is a function that prepares for a test, runs it, and tidies up after it. It takes the test as a function and calls it in its middle:

```ista title="shop.test.ista"
from '/std/testing' import *

struct Shop { items: Array<Item> }

ista async fn withShop(body: ista async fn(Shop)):
  await body(Shop{items: [lamp, cable]})        # before it: prepare; after it: tidy up

@Suite{"the shop"}
ista fn shopSuite() -> Array<Test>: [
  test("has two items", withShop, fn(shop): assertEq(shop.items.length(), 2))
  test("reminds after three days", withClock, async fn(clock): {
    const reminder = spawn remind("17")
    await reminder.idle()                       # it waits for its timer now
    clock.advance(3d)
    assertEq(await reminder.result(), Ok("order 17 is still open"))
  })
  test("uses both", setups(withShop, withClock), async fn((shop, clock)): {
    clock.advance(1d)
    assertEq(total(shop.items), 50)
  })
]
```

- **The setup stands between title and body,** and the body gets what the setup passes on.
- **`withClock`** is a setup of the library. Its [clock](/reference/mocks/) moves only when told, so three days take no time.
- **`setups(a, b)`** joins up to six, and the body gets a tuple. The first prepares first and tidies up last.

This suite is an `ista fn`, because a clock belongs to [durable code](/reference/marks/). A suite that uses `withClock`, or another setup that passes on something durable, is refused without the mark (error 5609).

## Many cases from a list

A [comprehension](/reference/comprehensions/) makes a test for each value, and `...` puts them among the others:

```ista title="cases.test.ista"
from '/std/testing' import *

@Suite{"cases"}
fn cases() -> Array<Test>: [
  ...[for price in [10, 500]:
    test("adds an item of " + price, fn(): assertEq(total([Item{name: "Lamp", price}]), price))
  ]
]
```

## Skipping, focusing, known failures

Each of these takes a test or a whole group:

| Written | Does |
| --- | --- |
| `skip(test(…))` | leaves it out |
| `only(test(…))` | runs only what is marked so. `skip` still wins |
| `failing("reason", test(…))` | expects it to fail, for a bug you know of. Once it passes, it is reported as failed, so you take the mark off |

## Running them

`ista test` runs all tests of the package. `ista test orders.test.ista billing` runs those in one file and one folder.

- **`--filter "adds"`** runs the tests whose whole title has this text. A whole title joins suite, group and test: `orders › adds the prices`.
- **A stuck test fails** and names where it waits. If nothing can wake it, that is at once, else after 5 seconds. `--timeout 20000` allows 20.
- **Random values** are the same on every run, so a failure can be repeated.

| Sign | The test |
| --- | --- |
| `✓` | passed |
| `✗` | failed. The message and the place follow |
| `-` | was skipped |
| `x` | failed, as `failing` expects |

The exit code is 0 when every test that ran passed. It is 1 when one failed or none ran, and 2 when a path or an option is wrong. An error in any test file stops all tests, before the first one runs.
