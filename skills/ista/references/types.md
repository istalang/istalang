# Types in depth

## Unions and narrowing

```ista
type Phase = "draft" | "sent"                        # literal types; `Phase` is also a String
type Id = Int | String

fn shown(id: Id?) -> String:
  match id:
    case None: "nobody"
    case Int as n: `#${n}`                            # a type pattern
    case text: text                                   # what is left: String

fn advanced(phase: Phase) -> Phase: if phase == "draft": "sent" else: phase

fn length(x: String?) -> Int:
  if x == none: return 0
  x.length()                                          # x is a String from here on
```

- Branches of different types are an error unless a union is expected: annotate, `const x: Int | String = if …`. Only `none` joins by
  itself: `if known: 5 else: none` is an `Int?`.
- A value fits a wider union by itself. Unlike in TypeScript, two structs with the same fields are different types.
- `x is Ok(v) and v > 0` tests and binds; `is not`. `!` takes the value or panics, and is warned about.

## Patterns

`case Sent(on)`, `case Refused(by: "legal", ...)`, `case Point{x, y == 0}`, `case Point{x as left, ...}`, `case [first, ...rest]`, `case []`,
`case "a" | "b"`, `case 0..=9`, `case (a, b)`, `case Some if cond`. `const struct{title, ...rest} = form` and `const (a, b) = pair` take apart.

## Copies, `clone`, `esc`, `mut`

Arrays, maps and structs are values. The compiler makes every real copy visible:

```ista
struct Entry { text: String, tags: Array<String> = [] }
struct Log { entries: Array<Entry> = [] }

fn append(self: &Log, esc entry: Entry): self.entries.push(entry)     # `esc`: kept after the call

fn withEntry(log: Log, entry: Entry) -> Log:
  let longer = clone(log)            # log is still the caller's: say where the copy is made
  longer.append(entry)
  longer

fn sortedCopy(mut xs: Array<Int>) -> Array<Int>:     # `mut`: its own, which it may change
  xs.sort()
  xs
```

- `esc x`: the function keeps `x` after it returns, in something the caller has or a closure; putting it in the result isn't
  that. It goes on arrays, maps, structs, enums, functions and `T`, never on a `String`, a number or a `Bool`. The compiler
  names a missing one and an unneeded one.
- `&x` stands only before a call's argument. A reference can't be stored, returned or captured.
- A closure shares a captured `let`, and copies a `const`.
- `shared struct Counter { n: Int }`, `new Counter{n: 0}`: one thing, many handles, `c->n += 1`; `*c` is a copy of its fields.
  `new Shared{value: x}` is the ready-made one. Never write `c.n`.

## Generics, traits and shapes

```ista
trait Figure:
  fn area(self: Self) -> Float
  fn Self.unit() -> Self                              # a static function

struct Square { side: Float }
fn area(self: Square) -> Float: self.side * self.side
fn Square.unit() -> Square: Square{side: 1.0}

fn covered<T: Figure>(shapes: Array<T>) -> Float: shapes.reduce(0.0) fn(sum, one): sum + one.area()
fn twice<T: Figure & Sendable>() -> Float: 2 * T.unit().area()

trait Drawn { fn draw(self: Self) -> String }
fn draw(self: Square) -> String: "square"
fn all(items: Array<any(Drawn)>) -> Array<String>: items.map(fn item: item.draw())    # mixed types: any(Trait)

fn titled<S: { title: String }>(form: S) -> String: form.title                         # a shape: any struct with the field
```

- The functions that meet a trait stand in the type's module or the trait's, never a third one.
- `Array.sort()` needs `op_compare(left: T, right: T) -> Int`; a value in a template, `` `${x}` ``, needs `toString(self: T) -> String`; `x in c` needs
  `includes`; `for` needs `iterate(self: C) -> fn() -> Step<T>`, most simply `self.items.iterate()`.
- `==` compares values by their fields. A type can only make it build something else, never decide otherwise (below).
  Type arguments: `Stack<Int>{}`, `json.parse<Entry>(text)`.
- `<E: Inert = Never>` is a condition and a default. `Inert`: plain data; `Sendable`: may go to another workflow;
  `Encodable`, `Decodable` (`/std/json`): to and from JSON, which every struct and enum of such fields is by itself.

## Operators that build a condition

```ista
struct Filter<T> { text: String }

fn op_equal<T: Stringable>(self: Filter<T>, value: T) -> Filter<Bool>: Filter{text: `${self.text} = ${value}`}
fn op_and(self: Filter<Bool>, other: Filter<Bool>) -> Filter<Bool>: Filter{text: `${self.text} and ${other.text}`}

fn chosen(shelf: Filter<Int>, row: Filter<Int>, wanted: Int?) -> Filter<Bool> | Bool:
  wanted == none or shelf == wanted and row == 2      # `true`, or "shelf = 4 and row = 2"
```

- `op_equal`, `op_less`, `op_lessOrEqual`, `op_greater`, `op_greaterOrEqual`, `op_and`, `op_or`, `op_not`, in the type's own
  module, taking it first. `!=` is `not ==`; `3 == shelf` is `shelf == 3`. Once a type has one, the others don't compare
  it: declare each one used.
- The result is never a `Bool`, so such a condition can't stand in an `if`. A `Bool` on the left of `and` or `or` still
  decides alone, and the whole is `Bool | Filter<Bool>`.
- `fn op_setIndex<S: {}, K in keyof(S)>(self: Edit<S>, key: K, value: S[K])` makes `edit.title = "New"` a call, as a keyed
  `op_index` makes `edit.title` one.

## Types computed from a struct

```ista
struct Form { title: String, count: Int }

type Patch<S: {}> = { [F in keyof(S)]: S[F]? }        # a struct with each field optional
type Name = keyof(Form)                               # "title" | "count"
type Titled = Pick<Form, "title">                      # only these fields; `Omit<Form, "title">`: all but these
type Inner<T> = match T:
  case Array<infer U>: U
  case _: T

fn read<S: {}, K in keyof(S)>(form: S, key: K) -> S[K]: form[key]

fn names<S: {}>(form: S) -> Array<String>: [for name, _ in ...form: name]
fn cleared<S: {}>(form: S) -> Patch<S>: struct{for name, _ in ...form: [name]: none}
```

A field loop, `for name, value in ...form:`, runs once for each field, `value` at that field's own type. A library that takes `pages: { … }`, a
struct with a field per page, reads it so: give it an indented value, one field per item.
