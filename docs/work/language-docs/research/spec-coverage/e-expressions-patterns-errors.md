---
description: what spec sections 10, 11 and 12 (operators, control flow, patterns, errors) have and the docs outline lacks, with the sentence for each gap — read before writing the expression, pattern, narrowing or error pages
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, spec-coverage]
---

# Coverage: expressions, patterns, errors

A second opinion, not an instruction: check each point before taking it. Pages without a folder are under `reference/`.

Counts: covered 70, thin 22, missing 26, wrong 2, not for users 9 (129 rows). Gaps: must 12, should 26, skip 12.

| Spec | Rule | Verdict | Outline page | Weight |
| --- | --- | --- | --- | --- |
| 10.1 | A block's value is its last expression; a statement gives `Unit` | covered | blocks-and-conditions · last line; built-in-types |  |
| 10.1 | Branches agree on one type, checked, also where nobody uses the value | thin | blocks-and-conditions · `if` gives a value | must |
| 10.1 | Which branch an error is reported at | not for users | — message placement |  |
| 10.1 | A branch that leaves (`Never`) fits any type | covered | built-in-types · `Unit` and `Never` |  |
| 10.1 | `return` with an indented value, or bare | covered | indented-values · Where one can start; functions |  |
| 10.1 | A block in braces inside an expression, with its own variables | covered | blocks-and-conditions |  |
| 10.1 | Braces around one expression are refused | missing | blocks-and-conditions · On one line | should |
| 10.1 | One statement after `:`; `;` after it is refused | covered | blocks-and-conditions · On one line |  |
| 10.1 | `else` lines up with its `if` | missing | — the error is enough | skip |
| 10.2 | Operator to function to trait | covered | operator-functions · `+` is a function |  |
| 10.2 | `x += y` is `x = x + y`, for your own types too | thin | operator-functions | should |
| 10.2 | `x.k` read through a keyed `op_index` | missing | operator-functions · by key | should |
| 10.2 | `*x` read, `x->f` read and written, `const` handle stays writable | covered | shared-structs |  |
| 10.2 | `*x = v` writes the whole value | missing | shared-structs · The whole value | should |
| 10.2 | `x->a += f()` keeps what `f` wrote to other fields | missing | — as one would expect | skip |
| 10.2 | `x?->f` on an optional shared struct | missing | optionals | skip |
| 10.2 | One `op_compare` gives all four comparisons | covered | operator-functions · Ordering |  |
| 10.2 | Chained comparisons, each operand once | covered | operators |  |
| 10.2 | `in`: item, key, piece of text, number in a range | covered | operators |  |
| 10.2 | `not in`, `is not` | thin | operators · Comparisons chain | should |
| 10.2 | `as` reads at a wider type, never narrows or converts | covered | narrowing · wider type |  |
| 10.2 | No new operators, fixed precedence | covered | operator-functions |  |
| 10.2 | `s[k]` by a key: place, or one of several | covered | field-keys · `s[key]` |  |
| 10.2 | Which numeric constants a many-field key write takes | not for users | — rare inference rule |  |
| 10.2 | `x[k]`, `x[k] = v`, `op_setIndex` needs a `let` | covered | operator-functions; arrays; maps |  |
| 10.2 | An element of your own container is no place | missing | — the error is enough | skip |
| 10.2 | Slices: copy, negative ends, clamped, assigning splices | covered | arrays; ranges |  |
| 10.2 | A stepped slice takes exactly as many items | missing | arrays | skip |
| 10.2 | `==` by content, handles by identity, `NaN`, unrelated types refused, not overloadable | covered | operators; operator-functions |  |
| 10.2 | `div`, `%`, `floorDiv`, `mod` | covered | numbers |  |
| 10.2 | `**`: right, `-x ** 2` refused, negative `Int` power panics | covered | operators; numbers |  |
| 10.2 | Bit operators on `Int`; negative shift panics | covered | operators · Bits |  |
| 10.2 | `and`, `or`, `not`, `=` not overloadable | covered | operator-functions |  |
| 10.2 | Mixed operands: `Int`+`Float`, `Decimal`, text + anything printable | covered | numbers; text |  |
| 10.3 | The table by strength | covered | operators · All of them |  |
| 10.3 | Postfix `?` and `!` bind before `await`: `(await f())?` | missing | errors · Passing a failure on | must |
| 10.3 | `??` binds after comparisons: `(x ?? 0) > 3` | thin | operators; optionals | must |
| 10.3 | `??` beside `and`/`or` needs parentheses | covered | operators |  |
| 10.4 | `a?.b` and the rest of the chain, tuple parts, `?.[i]` | covered | optionals · Reaching inside |  |
| 10.4 | `f?.(x)` calls an optional function | thin | optionals · Reaching inside | should |
| 10.4 | `a ?? b`, right side only when needed | covered | optionals |  |
| 10.4 | `??` doesn't take a `Result` | missing | errors · Handling one | must |
| 10.4 | `a!` panics on `none`, warned outside tests | covered | optionals |  |
| 10.4 | `r!` on a `Result` panics with the error's text; same warning | thin | errors · Handling one | should |
| 10.4 | `?`, `??`, `?.`, `!` on what is never missing: warning | missing | optionals | should |
| 10.4 | A chain can't be assigned to | covered | optionals |  |
| 10.4 | `T??` is `T?` | covered | optionals |  |
| 10.4 | Boxed `none` in `any(…)`, generic `T` that may hold `none` | not for users | — corner of `any` and generics |  |
| 10.5 | Array comprehension, `if`, `is` in the filter | covered | comprehensions |  |
| 10.5 | The body is one expression; a block gives it more | thin | comprehensions; the page sends the reader to a loop | skip |
| 10.5 | Over a struct's fields, no `if` | covered | field-loops |  |
| 10.5 | Struct comprehension | covered | mapped-types · Building one |  |
| 10.5 | Named fields first, then the comprehension | missing | mapped-types · Building one | should |
| 10.5 | Over a type's keys: `struct{for K in keyof(S): …}` | thin | mapped-types | skip |
| 11.1 | `if` without `else` must itself give `Unit` | wrong | blocks-and-conditions · "Without `else` the body gives nothing" | must |
| 11.1 | A condition is a `Bool` | covered | blocks-and-conditions |  |
| 11.1 | Conditions decided by types: warned, branch not checked | covered | blocks-and-conditions · Tests the compiler already knows |  |
| 11.1 | A trailing lambda in a head | missing | — works as expected | skip |
| 11.1 | `match` is exhaustive, `case _:` | covered | patterns |  |
| 11.1 | One case per line | thin | patterns; select page has it | should |
| 11.1 | Guards don't count as covering | covered | patterns |  |
| 11.1 | `for`, `while`, `break`, `continue`, labels | covered | loops |  |
| 11.1 | A `while true` without `break` needs nothing after it | missing | loops · `while` | should |
| 11.2 | Header, `...`, name order, `...*x` | covered | field-loops |  |
| 11.2 | Each pass has its own types; `match` picks per field | covered | field-loops |  |
| 11.2 | `y[key]` can be written | thin | field-loops · Each field with its name | should |
| 11.2 | `for K in keyof(S)`, `S[K]`, `annotation` | covered | field-loops |  |
| 11.2 | `break`, `continue`, `await` | covered | field-loops |  |
| 11.2 | Over no fields; mistakes reported once | not for users | — checking detail |  |
| 11.3 | Call patterns: by position, by name, `...` | covered | patterns |  |
| 11.3 | A variant with fields named bare is warned: `Paid(...)` | missing | patterns · Variants | should |
| 11.3 | The rest field: `Group(title, ...children)` | thin | patterns | skip |
| 11.3 | Struct patterns: `field`, `as`, comparison, `is`, `...rest`; no `field: pattern` | thin | patterns · Variants, structs and tuples | must |
| 11.3 | A bare name in braces binds the field of that name | covered | destructuring; structs · Must warn |  |
| 11.3 | A lowercase name binds; constants through a guard; error 4025 | covered | patterns · A name binds |  |
| 11.3 | A qualified constant `limits.max` compares | missing | patterns | skip |
| 11.3 | `struct{…}` patterns, aliases | covered | destructuring; anonymous-structs |  |
| 11.3 | Literals, alternatives binding the same names | covered | patterns |  |
| 11.3 | `as` after a literal, after alternatives | covered | patterns · By type ("the whole of any pattern") |  |
| 11.3 | Array patterns, one rest | covered | patterns · Arrays |  |
| 11.3 | Range patterns, open ends | covered | patterns; ranges |  |
| 11.3 | A range pattern's bounds are written numbers | missing | patterns · Literals, ranges | should |
| 11.3 | Patterns that can fail aren't allowed in declarations | covered | destructuring |  |
| 11.3 | Type patterns on unions and `any` | covered | patterns; unions; any-types |  |
| 11.3 | Generic types in patterns; `Box<Int>{value}` on a union | thin | any-types has half | skip |
| 11.3 | `x is any(X)` | missing | any-types · Finding out what is inside | should |
| 11.3 | A case that can't match: warned, not run, covers nothing | missing | patterns · Every case, checked | should |
| 11.3 | Matching several members at once, collapse of unions | not for users | — generic corner cases |  |
| 11.3 | The last binder has the type that is left | thin | patterns · Every case, checked | should |
| 11.3 | `is` names: in the body, after `and`, in a `while`; not through `or` | thin | patterns · One test with `is` | should |
| 11.3 | `is not` names nothing | covered | patterns |  |
| 11.3 | What narrows: `is`, `==`, `match`; `and`/`or`/`not`, `else` | covered | narrowing |  |
| 11.3 | After an early exit | covered | narrowing |  |
| 11.3 | Stored fields and tuple parts narrow like names | missing | narrowing · A test changes | must |
| 11.3 | What doesn't: getter, `->`, index, call | covered | narrowing |  |
| 11.3 | A field read through a `&` parameter doesn't narrow | missing | narrowing · What can't be narrowed | must |
| 11.3 | An assignment teaches a `let` its new type | thin | narrowing · A variable forgets | should |
| 11.3 | A `let` a closure assigns never narrows | covered | narrowing |  |
| 11.3 | A lambda forgets a `let` assigned later | missing | narrowing · A variable forgets | should |
| 11.3 | Narrowing across loop turns, five widenings | not for users | — analysis detail |  |
| 11.3 | Writing through a narrowed `let` keeps it | missing | — works as expected | skip |
| 11.3 | Variant facts: fields read after a test, not changed | covered | narrowing · Reading a variant's fields |  |
| 11.3 | The variant that is left also counts: after `if r is Err(...): return`, `r.value` | missing | narrowing · Reading a variant's fields | must |
| 11.4 | Missing case named by example | covered | patterns |  |
| 11.4 | Unreachable case warned | missing | patterns · Every case, checked | should |
| 11.4 | Tuples checked part by part; two values matched together | thin | patterns · Variants, structs and tuples | should |
| 11.4 | How arrays, ranges and differences are counted | not for users | — the message shows it |  |
| 12 | `Result`, `Ok`, `Err`, `Error` | covered | errors |  |
| 12 | Building an `Error` takes both `message` and `code`; success without a value is `Ok(())` | thin | errors · A function that can fail | must |
| 12 | `?` on a `Result`; error type must take it | covered | errors |  |
| 12 | `?` on an optional | covered | optionals |  |
| 12 | `?` leaves only the lambda | covered | errors; trailing-lambdas |  |
| 12 | Inferred results of functions with `?` | not for users | — write the result |  |
| 12 | Several error types through a union | covered | errors · Your own error types |  |
| 12 | Taking them apart: `case Err(NotFound{id}):` | thin | errors · Your own error types | should |
| 12 | `try { … } catch`: value or handler's value | covered | errors |  |
| 12 | `await try`: the handler's `e` is `Error \| Cancelled` | thin | errors · `try` and `catch` | must |
| 12 | No `return` in the block; the handler can't wait; work that can't fail is refused | missing | errors · `try` and `catch` | should |
| 12 | Marks of work and handler; how `try` is declared | not for users | — library internals |  |
| 12 | Optional to `Result` and back is a `match` | covered | errors · Passing a failure on |  |
| 12 | Traces; empty in a release build | covered | errors |  |
| 12 | Adding context: `Error{...error, message: …}` | thin | errors · Where an error came from | should |
| 12 | A `Result` must be used | covered | errors; disposal |  |
| 12 | A `Result` can be sent | covered | sendable-values (enums of plain data) |  |
| 12 | Bugs panic, failures return; safe forms | covered | concepts/errors-and-panics; errors |  |
| 12 | A panic: nothing saved, frozen, no cleanup, retried or ended | covered | concepts/errors-and-panics; awaits-and-commits |  |
| 12 | Instances it spawned keep running | thin | concepts/errors-and-panics · A frozen instance | should |
| 12 | A wrong value from the host panics at the call | covered | externs; concepts/host |  |
| 14/6.1 | (outside my files, met while probing) `runtime.delegate charge(order.id, order.total)` with a plain `order: Order` parameter | wrong | jobs · Hand it over; One world of examples | must |

## Gaps

Every fact and example below was compiled with `ista check`.

### Must

**`reference/blocks-and-conditions` · `if` gives a value** (wrong). Replace "Without `else` the body gives nothing" by:
> Without `else` the last line must give nothing itself: `if full: items.pop()` is an error, since `pop` gives a value; write `_ = items.pop()`. A `for` or `while` body has no such rule. Branches must agree even where nobody uses the value: `if full: items.pop() else: items.push(x)` is refused too. The same holds for the cases of a `match`.

Messages: 5006 "An 'if' without 'else' must have type Unit, not Int?."; 5005 "Every branch must agree on one type".

**`reference/jobs` · Hand it over, then wait**, and "One world of examples" (wrong for the shop's `Order`). With `items: Array<Item>` in `Order`, this is refused with 5180 ("'order' is kept after the call … write 'esc order'"), since the block remembers the whole `order`:

```ista refused
ista async fn pay(order: Order) -> Result<String>:
  await runtime.delegate charge(order.id, order.total)
```

It compiles with an `Order` of plain fields only, so the trap is easy to miss. Say in the block:
> The function that hands the job over takes the plain values, `askCard(id: String, total: Int)`, not the order: the block after `delegate` remembers what it uses, so an `order` with a list in it would need `esc order` (link to parameter-words).

```ista
ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)
```

The same form on `concepts/durable-and-live`, `concepts/host` and in how-to pages needs the same care.

**`reference/errors` · Passing a failure on**. Add:
> Of awaited work, put the `await` in parentheses: `(await askCard(id, total))?`. A `?` binds before `await`, so `await askCard(id, total)?` asks the future, not its result: a warning (5406), and an error further on. `!` is the same.

**`reference/errors` · A function that can fail returns a `Result`**. Add:
> An `Error` is built with both its fields, `Err(Error{message: "…", code: "no-order"})`; `trace` fills itself. A function that only succeeds or fails returns `Result<Unit>` and ends with `Ok(())`.

**`reference/errors` · Handling one**. Add to the table's `try` row, and one sentence below:
> A value in its place: `try { Int.parse(text) } catch { 1 }`. `??` is for a missing value and doesn't take a `Result`: `Int.parse(text) ?? 1` is refused.

**`reference/errors` · `try` and `catch`**. Replace the sentence about awaited work by:
> Of awaited work, the handler's `e` may also be `Cancelled`, so `e.message` alone is refused: tell the two apart.

```ista
await try { await askCard(id, total) } catch fn(e): match e:
  case Cancelled: "called off"
  case Error as error: error.message
```

**`reference/operators` · All of them**, and one clause in **`reference/optionals` · A value in its place**:
> `??` comes last of all, after `>` and `+`: write `(discount ?? 0) > 10` and `(discount ?? 0) + 1`. Without the parentheses, `discount ?? 0 > 10` means `discount ?? (0 > 10)` and is refused.

**`reference/patterns` · Variants, structs and tuples**. Say what may stand in a struct's braces:
> In a struct's braces: `id` names a field, `customer as buyer` names it otherwise, `total == 0` or `total > 100` tests it, `customer is Customer{…}` looks inside, `...rest` takes the others; fields not named are ignored. There is no `total: 0`, a syntax error; in a variant's parentheses it is right: `Paid(by: "Sam", ...)`.

```ista
match order:
  case Order{total == 0}: "free"
  case Order{id, customer as buyer} if buyer.name == "Sam": `${id} for Sam`
  case Order{customer is Customer{email is None}}: "no email"
  case _: "other"
```

**`reference/narrowing` · A test changes the type below it**. Add:
> A stored field counts as a name of its own: after `if customer.email is None: return …`, `customer.email` is a `String`; so does a tuple's `.0`.

**`reference/narrowing` · What can't be narrowed**. Add to the list "a field of a `&` parameter, `self: &Cart` included", with the fix as its example, since every method that changes its value meets it:

```ista
fn noteLength(cart: &Cart) -> Int:
  const note = cart.note          # testing cart.note itself wouldn't be remembered
  if note is None: return 0
  note.length()
```

**`reference/narrowing` · Reading a variant's fields after a test**. Add:
> Ruling the others out is enough: after `if read is Err(...): return 1`, `read.value` is the `Ok`'s value. `is not Ok(value)` can't do this, since `is not` names nothing.

```ista
fn quantity(text: String) -> Int:
  const read = Int.parse(text)
  if read is Err(...): return 1
  read.value
```

### Should

**`reference/blocks-and-conditions` · On one line**
> Braces around a single expression are refused: `if urgent: { alert() }` is `if urgent: alert()`.

**`reference/operators` · Comparisons chain**
> The opposites are `not in` and `is not`: `if name not in names: …`.

**`reference/operator-functions` · `+` is a function**
> `+=` comes with it: `sum += price` calls `op_add` and stores the result.

**`reference/operator-functions` · Reading and writing by key**
> With a key that is one of a few names, `fn op_index<K in "low" | "high">(self: Band, key: K) -> Int`, `band.low` reads `band["low"]`; it can't be assigned, and another name is refused with the list of names.

**`reference/shared-structs` · The whole value**
> `*visits = struct{count: 0}` replaces all fields at once, for every copy.

**`reference/optionals` · Reaching inside**
> An optional function is called with `?.(…)`: `button.onClick?.("now")`.

**`reference/optionals`**, after **When you are sure**
> `??`, `?.`, `?` and `!` on a value that is never missing do nothing and get a warning, often because a test above already ruled `none` out.

**`reference/errors` · Handling one**
> `f()!` takes the value and panics with the error's text; outside tests it gets a warning.

**`reference/errors` · Your own error types**
> `match` takes the error apart in the same case: `case Err(NotFound{id}): …`, `case Err(Declined{reason}): …`.

**`reference/errors` · `try` and `catch`**
> The block has no `return`, which would seem to leave the function; the handler can't `await`; a block that can't fail is refused.

**`reference/errors` · Where an error came from**
> To say more on the way up, copy it: `Err(Error{...error, message: "Amount: " + error.message})`; the copy keeps the code and the trace.

**`reference/loops` · `while`**
> A function that ends in a `while true:` without `break` needs no value after it, since only a `return` leaves it.

**`reference/patterns` · Every case, checked**
> Each case stands on its own line, its value after the colon or indented below. A last `case other:` names what is left, with the type that is left: after `None` and `Int`, the `String` of an `Int | String | None`. A case that nothing can reach, a second `case Expired:` or a misspelled `"snet"` on a `Status`, gets a warning.

**`reference/patterns` · Variants, structs and tuples**
> A variant with fields is written with them: `case Paid(...):`, also after `is`; a bare `case Paid:` gets a warning. Two values are matched together as a tuple:

```ista
match (first, second):
  case (Expired, _) | (_, Expired): "late"
  case _: "fine"
```

**`reference/patterns` · Literals, ranges and alternatives**
> A range's ends are written numbers, never names: for a constant write `case n if n < limit:`.

**`reference/patterns` · One test with `is`**
> The names hold in the body and after an `and`, also in `while stack.pop() is Int as top:`; never after the `if`, nor through an `or`.

**`reference/narrowing` · A variable forgets when it is assigned**. Its title says half; add:
> An assignment also teaches: after `found = 5`, an `Int?` reads as an `Int`; after `found = none`, as `None`. A lambda doesn't count on a test of a `let` that is assigned after it.

**`reference/any-types` · Finding out what is inside**
> `if x is any(Notifier) as n: n.send("…")` asks whether the value inside meets another trait.

**`reference/field-loops` · Each field with its name**
> `result[name] = value` writes it, where `result` is a `let` of the same type.

**`reference/mapped-types` · Building one**
> Fields of your own come first: `struct{extra: 1, for name, value in ...order: [name]: value}`.

**`concepts/errors-and-panics` · A frozen instance loses nothing**
> The instances it had spawned go on.

## What lies behind them

- **Blocks list forms, not what happens when two forms meet.** Most must gaps are such meetings: `await` with `?`, `??` with `>`, `match` with a `Cancelled`, `delegate` with an order that holds a list. Compiling each page's example with the shop's own declarations, before writing, finds the rest.
- **Narrowing is told by what fails.** The block lists what isn't remembered and never says what is; one positive sentence (names, and stored fields of names) makes the exceptions few.
- **Error handling is split over optionals, errors, cleanup and jobs.** `reference/errors` needs one complete durable example, `(await …)?` and `await try`, since that is how most failures are met.
- **Worth a look in the language, not the docs:** `if full: items.pop()` refused while `for …: items.pop()` isn't, and `delegate charge(order.id, …)` keeping all of `order`, are both surprises that a page can only warn about.
