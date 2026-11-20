---
description: the questions trailing lambdas and named tuples (proposal 20) raised while part of proposal 6, each with its example and the human's answer — read for why proposal 20 says what it says
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [proposal-20, trailing-lambdas, named-tuples, decisions]
---

# Trailing lambdas — questions and answers

The record of the questions asked while deferred calls and their block form were part of
proposal 6 (familiar forms), 2026-11-19 and 2026-11-20, and of the plan review's findings on them.
Every answer is folded into `docs/proposals/20-trailing-lambdas.md`, which is the contract; this
file keeps why.

## The block form

**Does `{` open the block? Answered: yes, with a targeted error on condition heads.** A `{` right
after a lowercase name opens a block the name's function runs, `retry { save(order) }`. That breaks
the habit people bring from Go, Rust and Swift:

```ista
if ready { go() }          # reads as: ready, given a block
```

So `if`, `elif`, `while` and `for` heads followed by `{` get an error saying that a condition ends
with `:`. And `retry:` followed by an indented block is an error suggesting `retry { … }`, since
proposal 6 removes block labels.

**A `&` argument inside a deferred call. Answered: allowed, as a lambda allows it.** Proposal 6
said a deferred call *is* a lambda, yet kept `retry push(&xs, 1)` an error (5643) while
`fn(): push(&xs, 1)` compiles. One rule and one error code go.

## Parameters of a trailing lambda (the human's rule)

A trailing lambda is a lambda whose parameters get their names from the callee's declared function
type. Using a name that hides one from outside is an error at the use. A declaration may leave its
callback's parameters unnamed; a trailing lambda can't use them then, and only a lambda,
`fn(e): …`, can.

```ista
xs.map { it * 2 }      # `it` is the name map's type gives its callback's parameter

let it = 5
xs.map { it * 2 }      # error: `it` is map's parameter here, hiding the variable `it`
```

The name "trailing lambda" is Kotlin's.

**Where the names are written. Answered: in the type.** A tuple type may name its items,
`(x: Int, y: Int)`, `(it: T,)`. `Fn`'s parameter tuple names the parameters that way, and the
short form takes names and a mark parameter: `M fn(it: T) -> U` is short for `Fn<(it: T,), U, M>`.
Because the names are part of the type, they travel wherever the type goes: through type
parameters, aliases, `where` clauses and function values. The tech-lead first proposed keeping
names out of `Fn<…>`, since every std callback can be written short; the human refused it, as a
type parameter may come from anywhere and a `where` clause may need the names.

```ista
M fn map<T, U, M in Mark>(self: Array<T>, f: M fn(it: T) -> U) -> Array<U>
M fn reduce<T, A, M in Mark>(self: Array<T>, initial: A, f: Fn<(acc: A, it: T), A, M>) -> A
```

**What the std names its callbacks' parameters. Answered: `it`,** as in Kotlin and Groovy.
Callbacks taking two name them by role: `acc, it` for `reduce`, `a, b` for comparing, `key, value`
for maps.

**`reduce`'s order.** `xs.reduce(0) { acc + it }` needs the initial value first. Answered: both
orders, as two overloads.

## Named tuples

**Named tuples. Answered: yes.** An item that has a name is read by position or by name: for
`t: (q: Int, r: Int)`, `t.0` and `t.q` are the same item. The spec's "no named tuples" rule goes.
The languages compared: C# (names compile-time only, read as `t.x` or `t.Item1`, different names
still fit), Swift (names part of the type, its function types carrying none), Scala 3, Julia and
Python's `namedtuple`; TypeScript only labels tuple positions.

**When two types name a position differently. Answered: positions decide fitting; names never
do,** as in C#. A tuple without names fits one with names and the other way round, and so does a
lambda.

**Names in a tuple value. Answered: only types name items.** `t.x` reads an item, but a literal
gives items in order only: `(1, 2)`, never `(x: 1, y: 2)`. Order decides fitting and names don't,
so a name written in a literal would mean nothing. A value takes its names from its type:
`const p: (x: Int, y: Int) = (1, 2)`, or a function's result type.

**A warning when names disagree. Answered: warn.** Since names don't decide fitting, a swap would
compile silently:

```ista
fn divmod(a: Int, b: Int) -> (q: Int, r: Int): (math.div(a, b), a % b)
const d: (r: Int, q: Int) = divmod(7, 2)    # d.q is the remainder: warning
```

Lambdas and functions named as values carry no names in their types, so `xs.map(fn(n): …)` and
`xs.map(double)` never warn. Function types follow the same rule.

**An item name starting with `_`. Answered: an error.** A `_` field is private to its module; an
item isn't a field, so it shouldn't look private while readable everywhere.

**Named arguments and structs.** The human asked whether a call's named arguments make the
parameter list a struct, so that structs convert to named tuples. Answered: no. A call's argument
list isn't a value: the compiler reads the declaration and builds the tuple. A named rest
(proposal 12) is one struct item of that tuple, `get(url: String, ...opts: RequestOptions)` typed
`fn(url: String, opts: RequestOptions) -> …`. A struct converting to a tuple would make names decide
something. The cost: through a function value, a named rest takes a whole struct,
`f(url, RequestOptions{retries: 3})`. A function's parameters are always one tuple, and the spec
says so once.

## Decided by the tech-lead, unchallenged

- Names exist only at compile time; a named tuple runs, compares, prints and goes to JSON as the
  same tuple without names. Keys stay positions; patterns stay positional.
- A call of a function value stays positional: `f(it: 3)` is an error.
- A tuple may name some items and not others; a name given twice is an error.
- Overloads differing only in names clash. Where two types meet, a position keeps its name only if
  both agree.
- An item named like a method of tuples follows the rule for a struct field named like a method.
- `g expr` stays short for `g { expr }`, so `xs.map double(it)` sees the names; `xs.filter it > 0`
  is `(xs.filter it) > 0`, an error suggesting braces.
- A trailing lambda may ignore its parameters. Nested trailing lambdas naming the same parameter
  are an error at the inner use. A hidden name never used is fine.
- Overloads are chosen by the other arguments first; if those left name the parameters
  differently, the trailing lambda is an error asking for a `fn(…)`.
- Kotlin's `xs.map { x -> x * 2 }` is an error naming `it` and `fn(x): x * 2`.
- No std callback names a parameter like a prelude function.

**What may start a deferred call's operand. Answered: approved (2026-11-20).** After
the name, a token that can continue an expression keeps that meaning: `(` a call, `[` an index, and
the binary operators that can also start one (`-`, `*`, `&`, `/`, `..`, `..=`, and `not` before
`in`). Any other token that can start an expression starts the operand: `later not ready`. Only
`(`, `[` and `-` had been settled; this extends their rule to the rest.

## From the plan review of 2026-11-20

The review was of proposal 6's plan, while this work was part of it. Its raw report is
`../familiar-forms/research-raw/plan-review.md`; these are its findings on this work, with the
human's answers.

### Named tuples need a rule for type identity

**Found.** The compiler decides whether two types are the same by computing a key for each type
(a canonical text) and comparing the keys (`checker/types/identity/type-keys.ts`). Every cache
keyed by a type uses that key, and 58 files compare types this way. Named tuples add names to a
type, and the plan doesn't say whether the names are part of that key. Each choice has a
consequence:

- **Names in the key.** Then `(x: Int, y: Int)` and `(Int, Int)` are different types. But the human
  decided that names never decide fitting, and that overloads differing only in names clash. Every
  comparison would need a second notion, "the same apart from names". That gives two kinds of
  sameness.
- **Names not on the type at all**, only in the source. Then a name is lost as soon as the type
  passes through a type parameter or an alias. `t.q` and a trailing lambda's `it` then can't be
  found, against the human's answer that names travel with the type.
- **Names on the type, but not in its key.** The compiler already does this for aliases: with
  `type Point = (Int, Int)`, a `Point` keys exactly as `(Int, Int)`, yet error messages print
  `Point`, because the type also carries how it was written. Names would be part of that "how it
  was written".

**Approved.** The third choice, written into `architecture.md` before this work starts:

- Names are part of how a tuple is written, never of its identity.
- One constructor builds every tuple type with its names, and rejects a name given twice. Every
  path that makes a tuple (writing one, substitution, inference) goes through it.
- Where two tuple types meet (`if`/`else` branches, an array literal's items), a position keeps its
  name only if both name it the same.
- The risk to manage: a cache keyed by identity could hand back the names of the first tuple it saw.
  If it worked out something for `(q: Int, r: Int)` and is then asked about `(a: Int, b: Int)`, the
  answer comes back with `q` and `r`, and `t.a` fails. Any cache whose answer depends on names must
  include them in its key. The work finds those caches and tests that case.

**May an item's name start with `_`? Answered: no, an error.** A `_` field is private to its
module (proposal 6, Rule 17); an item isn't a field, so it shouldn't look private while being
readable everywhere.

### The migration wasn't counted

**Found.** The rule changes what every existing deferred call means:

```ista
spawn charge(load(id))    # today: load(id) runs now. After: it runs in the new instance
```

- The repo has 73 `spawn` calls written this way in `.ista` files, plus more in TS tests, `retry`
  and `delegate`. Each must be checked for whether computing its arguments later changes anything.
- A `let` read inside one is now shared, not copied, so `spawn` refuses it, since a shared variable
  can't cross to another instance. Each such site needs a `const` copy first. Today's error for this
  ("Expected sendable …") doesn't say so and needs rewording.
- In durable code, a `let` a deferred call reads is now kept in a shared cell. That changes how its
  frame is stored. It isn't a bug, but the snapshot tests change.

**Approved.** Part of this work, about 400 lines more.

### Splitting the block form from named tuples

The reviewer suggested two batches: deferred calls with the block form, and named tuples with
parameter names. Not taken: the human asked for the block form and how its parameters get their
names to be one task.

### Two correctness notes

- `?` refused inside a deferred call must also cover `?` on an optional (proposal 6, Rule 11), which
  returns `none`. Whichever of proposal 6's compiler quick wins and this work lands second owns it.
- The spec must list which tokens can start a deferred call's operand. Only `(`, `[` and `-` were
  settled (they keep their meaning: a call, an index, a subtraction); Rule 1 now gives the rule
  for the rest, approved by the human (above).

**Split out of proposal 6 (2026-11-20).** The human moved deferred calls, their block form, its
parameters and named tuples into a proposal of their own: the design is almost final, the plan not
yet made.
