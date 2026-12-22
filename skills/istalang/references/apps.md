# Apps in depth

## The shape of an app

- **One durable function per thing that happens**: a request, an order, a page someone has open. It alone holds the state,
  checks who may do what, writes the tables and decides. `spawn` starts one that outlives its caller.
- **A view is a function of plain data** that draws and answers. It can't read a table or call the host: it is given its
  data, or asks its process for it by a function the process serves.
- **Rules are plain functions** in a module of their own, tested without a process: `fn left(balance: Balance, days: Int) -> Int`.
- A project's libraries decide the names. Before you write, read the declarations of what you import, and one file of the
  project that does something like it.

## A person decides, with reminders

```ista
from '/std/runtime' import * as runtime
from '/std/time' import * as time

enum Answer { Yes(comment: String), No(comment: String) }
enum Outcome { Approved(comment: String), Refused(comment: String), Expired }

extern fn notify(person: String, text: String)
extern fn hasRole(person: String, role: String) -> Bool
extern live async fn answerOn(id: String) -> (String, Answer)
extern live async fn save(key: String, id: String, outcome: Outcome) -> Bool

ista async fn _answered(id: String) -> Answer:
  while true:
    const (person, answer) = await runtime.delegate answerOn(id)
    if hasRole(person, "manager"): return answer          # checked here, whatever the screen showed
  panic("unreachable")

ista async fn _reminding(person: String, id: String):
  while true:
    await time.delay(1d)
    notify(person, `${id} waits for you`)

ista async fn decide(id: String, manager: String) -> Outcome:
  const reminders = _reminding(manager, id)                # stops by itself when decide returns
  const outcome = await select:
    case _answered(id) as answer: match answer:
      case Yes(comment): Outcome.Approved(comment)
      case No(comment): Outcome.Refused(comment)
    case time.delay(5d): Outcome.Expired
  const key = `${id}-decided`
  _ = await runtime.delegate save(key, id, outcome)        # may run twice: the key makes that harmless
  outcome
```

- **Read before you write.** Between showing a value and acting on it days passed: read the row again, and refuse what no longer
  fits.
- A process that goes back a step is a loop: `let did = await asked()`, `while did is Hold(note): …`.
- Every day at a time: compute the next `Time`, `await time.at(next)`, spawn the work, repeat.

## Reactive state

`state` and `computed` work like Vue's `ref` and `computed`, read by calling.

```ista
from '/std/reactives' import (
  computed, Computed, Editable, Reactive, ReactiveRunner, ReactiveSetup, state, State, valueOf
)

struct Form { email: String = "", people: Int = 1 }

struct Screen { form: State<Form>, price: Computed<Int>, problem: Computed<String?>, send: inert fn() using ReactiveRunner }

fn screen(rate: Int) using ReactiveSetup -> Screen:
  const form = state(Form{})
  const price = computed { form().people * rate }             # reads other states and computeds
  const problem: Computed<String?> = computed { if form().email.includes("@"): none else: "An email is needed." }
  fn send() using ReactiveRunner:                             # a handler: reads and sets
    if problem() == none: form.set(Form{})
  Screen{form, price, problem, send}

struct Input { label: Reactive<String>, value: Editable<String> }
fn emailInput(form: State<Form>) -> Input: Input{label: "Email", value: form.field("email")}
fn labelOf(self: Input) using ReactiveRunner -> String: valueOf(self.label)    # a plain value, a state or a computed
```

- **Two moments.** The function's own body is the setup: it runs once, makes `state`s and `computed`s, and can't read them. A
  `computed`, a drawing and a handler read them, and can't make them. The wrong one is a compile error about `view`.
- So what depends on a state is a `computed`: `text(computed { `Total: ${price()}` })`, or, for parts that come and go,
  `computed { if form().people > 5: text("A group") else: text("") }`, both branches giving a component.
- `state`s are matched by their order when a view gets new data: never make one in an `if` or a loop.
- `form.set(Form{...form(), people: 2})` replaces it. There is no field assignment on a state.
- An input gets the state or the field, never `form().email`, which is only what it holds now.
- `Reactive<String>` as a parameter takes `"text"`, a `State<String>` or a `Computed<String>`.

## Context parameters

`using` hands a value down without naming it at each call, as React's context does, checked at compile time.

```ista
struct Theme { color: String }
shape Look { theme: Theme }

fn title(text: String) using Look as look -> String: `${look.theme.color}: ${text}`
fn header(text: String) using { theme: Theme } -> String: `${theme.color}: ${title(text)}`      # passed on by itself

fn page() -> String: Using{theme: Theme{color: "blue"}} { header("Leave") }                     # provided here
```

A function that writes no `using` gets one inferred from what it calls. Write one where a type must say it, as in
`sendable fn(Props) using ReactiveSetup -> Node`. "Nothing provides `view`" means the call stands outside a setup, or a handler.

## Registering many things

A library that takes "one field per item" gets a struct, best as an indented value:

```ista
struct Page { title: String, open: sendable ista async fn(String), roles: Array<String> = [] }
struct Site<P: { [_]: Page }> { title: String, pages: P }

ista async fn home(person: String): ()
ista async fn desk(person: String): ()

fn site():
  const app = Site:
    title: "Library"
    pages:
      home: Page{title: "Home", open: home}
      desk: Page:
        title: "Desk"
        open: desk
        roles: ["staff"]
  app.title
```

Functions are passed by name, without `()`. Where the item's type has a parameter nothing fixes, name it: `Page<Role>{…}`.
