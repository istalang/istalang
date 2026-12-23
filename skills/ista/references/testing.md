# Tests in depth

Run `ista test`, or `ista test some.test.ista --filter "part of a title"`. A test module sees the private names of the modules it
imports. Each test runs in a workflow of its own, on a random seed that never changes.

## Replacing what the program calls

`mock(target, replacement)` replaces a function everywhere, in what the test spawns too, for as long as its value is held.
`.calls()` gives the arguments of each call as tuples, `(a,)` for one parameter.

```ista title="orders.test.ista"
from '/std/testing' import *
from '/std/time' import * as time

extern fn charge(card: String, cents: Int) -> Result<String>

ista async fn buy(card: String, cents: Int) -> String:
  match charge(card, cents):
    case Ok(receipt): receipt
    case Err(e): `failed: ${e.message}`

@Suite{"buying"}
ista fn buying() -> Array<Test>: [
  test("pays", pays)
  test("says why it failed", tellsWhy)
  ...[for cents in [1, 100]: test("pays " + cents, async fn(): await paysAny(cents))]    # a table of cases
  test("panics on a bug", async fn(): {
    const said = await expectPanic(fn(): _broken())
    assert(said.includes("broken"))
  })
]

fn _broken(): panic("broken")

ista async fn pays():
  const charged = mock(charge, fn(card, cents): Ok("r-1"))
  assertEq(await buy("4242", 500), "r-1")
  assertEq(charged.calls(), [("4242", 500)])

ista async fn paysAny(cents: Int):
  const charged = mock(charge, fn(card, cents): Ok("r-2"))
  assertEq(await buy("4242", cents), "r-2")

ista async fn tellsWhy():
  let tries = 0
  const charged = mock(charge, fn(card, cents): {
    tries += 1                                       # a replacement may keep state
    Err(Error{message: "no funds", code: "declined"})
  })
  assertEq(await buy("4242", 500), "failed: no funds")
  assertEq(tries, 1)
```

- `assertEq(actual, expected)` shows both; anything else is `assert(condition, "why")`.
- `Int.parse("12")!` takes a value a test expects. Outside tests, `!` is warned about.
- An `extern` nobody replaced panics its caller. A job (`runtime.delegate`) never ends in a test: replace the `ista`
  function that makes it. An extern constant can't be replaced: pass what it holds as a parameter.

## Time

`withClock` as a test's setup replaces time everywhere with a `FakeClock` that moves only by `clock.advance(1d)`. A `FakeClock` you
make yourself changes nothing until its `now` and `at` are mocked in, so use `withClock`.

Before you advance, let the code reach its wait: `const run = spawn work()`, then `await run.idle()`, then `clock.advance(…)`, then
`await run.idle()` or `await run.result()` (`Ok(value)`, or `Err` after a panic). For a call kept in the test itself,
`const waiting = work()`, a few `await runtime.commit()` (`from '/std/runtime' import * as runtime`) let it go on. `Slot` and `spawn`
need no import; `idle` and `reaches` do, from `/std/testing`.

- `await run.reaches("approval")` waits until it stands at `@Waypoint{"approval"}`; `run.waitingAt()` lists where it waits.
- `spawnCrashingEveryAwait(fn(): work())` runs every step twice, as after a crash: it finds outside calls that aren't safe to repeat.

## An answer that comes in through an inbox

The inbox is an `ista const`, so a call kept in the test and the function that fills it share it. A spawned instance has an inbox of
its own, which the test can't reach.

```ista title="tasting.test.ista"
from '/std/inbox' import Inbox
from '/std/runtime' import * as runtime
from '/std/testing' import *
from '/std/time' import * as time

ista const menus = Inbox.create<String>()
ista fn menuPicked(menu: String): menus.send(menu)         # what the host calls

ista async fn menuFor(couple: String) -> String:
  await select:
    case menus.receive() as menu: `${couple}: ${menu}`
    case time.delay(14d): `${couple}: the chef's choice`

@Suite{"a tasting"}
ista fn tasting() -> Array<Test>: [
  test("takes the menu they pick", async fn(): {
    const waiting = menuFor("Ada and Max")
    menuPicked("spring")
    assertEq(await waiting, "Ada and Max: spring")
  })
  test("leaves it to the chef after two weeks", withClock, async fn(clock): {
    const waiting = menuFor("Ada and Max")
    await runtime.commit()                                 # its timer is set
    clock.advance(14d)
    assertEq(await waiting, "Ada and Max: the chef's choice")
  })
]
```

## Setups

```ista title="setups.test.ista"
from '/std/testing' import *

extern fn send(to: String)
struct Env { clock: FakeClock, sent: Mock<fn(String) -> Unit> }

ista async fn withEnv(body: ista async fn(Env)):
  await withClock async fn(clock): await body(Env{clock, sent: mock(send, fn(to): ())})

@Suite{"with a setup"}
ista fn suite() -> Array<Test>: [
  test("starts with nothing sent", withEnv, async fn(env): assertEq(env.sent.calls().length(), 0))
]
```

`skip(test)`, `only(test)`, `failing("why", test)` and `group("title", [ … ])` mark and gather tests.
