# Review: proposals 24 (context parameters) and 25 (ownership), as one design

REVIEW: plan (language design) · VERDICT: **changes required**

This is a second witness, not a ruling: check each finding against the spec yourself and decide.
Severity: **blocker** (unsound, or the proposal's own example breaks), **major** (a contradiction or
a cost that changes the design), **minor** (wording, a missing case).
Rule references: `P24 §n` / `P25 rule n` are the proposals' rules; `§n` is `docs/spec/`.

---

## 1. Soundness holes

### S1 — blocker — A borrow outlives its call through a future (three ways in)

**Rule:** P25 rule 3 ("no borrow crosses an `await`" because async callees take owned values),
rule 6 (non-escaping = "only called or passed non-escaping"), rule 8 ("a borrow of a plain local may
span an `await`, since no other execution can reach a local"), P25 rule 3 last bullet with P24 §5
(context parameters are borrowed; an async frame keeps them).

All three assume a borrow ends when the call expression ends. An async call's real extent is its
future, which can outlive the statement.

(a) A non-escaping closure that awaits, through a generic result:

```ista
fn run<R>(f: fn() -> R) -> R: f()                  # f only called: non-escaping

ista async fn g() -> Future<Unit, Ista>:
  let xs: Array<Int> = [1]
  const later = run { await time.delay(1s); xs.push(2) }   # R = Future; captures xs by reference
  later                                            # g's frame ends; the block still holds &xs
```

(b) `&` to an async callee, which §7.3 allows for variables (its own `signContract` example):

```ista
ista async fn signContract(c: Contract) -> Array<Signature>:
  let sigs: Array<Signature> = []
  const a = collectSignature(&sigs, "alice")       # a pending execution now writes sigs
  const view = sigs                                # P25 rule 4: borrows sigs
  await a                                          # alice's push may reallocate sigs
  view.length()                                    # native runtime: reads a freed buffer
```

Rule 8's premise is false here: another execution reaches the local through `&`.

(c) A context parameter of an async function (P24 × P25):

```ista
struct Config { names: Array<String> }
ista async fn f() using(cfg: Config) -> Int:
  await time.delay(1s)
  cfg.names.length()                               # borrowed, across an await

ista async fn g() -> Future<Int, Ista>:
  let c = Config{names: []}
  const later = using(c) { f() }                   # the future escapes using's call
  c.names.push("x")                                # allowed: no call borrows c any more
  later                                            # g ends, c freed, f resumes on it
```

**Fix (one rule for all three):** define a *scoped call*: a sync call, or an async call awaited in
the statement that makes it (`await f(...)`). Borrows, `&` arguments and non-escaping closures may
go only to scoped calls. A lambda whose body awaits is escaping unless it is passed to a scoped
call. This replaces P25 rule 3's async bullet and makes rule 8's "a borrow may span an `await`"
true. It also covers §7.3's existing ban on `&` elements to async functions, which becomes one case
of it. Context parameters of async functions then need a Copyable type (see C3), or the call must
be scoped.

### S2 — blocker — Two `&` to one variable, plus a borrowing const

**Rule:** §7.3 "One variable may be passed by `&` twice in one call, and both refer to it", which
P25 keeps. P25 rule 4 checks a borrowing const only against writes of *its* variable.

```ista
fn f(a: &Array<Array<Int>>, b: &Array<Array<Int>>):
  const row = a[0]                 # borrows a's element in place
  b = []                           # same storage: row now dangles
  row.length()

fn g():
  let xs = [[1]]
  f(&xs, &xs)                      # accepted by §7.3
```

This was safe only because a const read copied (or was held, `definition.md` "Places": "a `&`
parameter's place" is one of the reads lowering holds today).
**Fix:** exclusivity covers `&` × `&` as Swift's does: one variable at most once per call, by `&`
or by borrow. Delete §7.3's "twice in one call" allowance.

### S3 — blocker — A borrowing const or pattern binding through `->`

**Rule:** P25 rule 4 ("`const a = place` … field or element path") together with rule 7, which limits
*passing* `h->v` to user code and owned positions, but not *binding* it.

```ista
fn f(h: Shared<Array<Array<Int>>>, refresh: fn()):
  const row = h->value[0]          # a borrow into the cell's storage?
  refresh()                        # refresh holds a copy of h: h->value = []
  row.length()                     # dangling; no static rule sees the alias
```

The same holds for `match h->state: case Busy(items): refresh(); items.length()` and for
`for x in h->items: userCode()`.
**Fix:** a borrow never starts at a path through `->`. A const, a pattern or a loop over one gets a
copy (`clone`, written) or is an error. Rule 7 should say this in one line: "a read through `->`
used past the next user code is a `clone`."

### S4 — blocker — "Functions are Copyable" while escaping closures own non-copyable captures

**Rule:** P25 rule 1 (functions are Copyable) with rule 6 (an escaping closure owns what it
captures).

```ista
fn make() -> fn() -> Int:
  const xs = [1, 2, 3]
  fn() -> Int: xs.length()         # escaping: owns xs (moved at last use)

const f = make()
const g = f                        # Copyable: an implicit copy. Who owns xs now?
```

A bitwise copy is a double free in a native runtime. A deep copy is an implicit copy, against
"every copy is written". Sharing needs a count, against "no ownership counts". The same applies to a
Copyable struct with a function field.
**Fix:** state the representation. Escaping captures are immutable (P25 already bans captured `let`s),
so a closure's environment can be shared and counted like a handle's cell. Then say so in "Why",
whose claim of "no runtime machinery" is then only true for collections.

### S5 — blocker — P24's own example is broken by its resolution rule

**Rule:** P24 §3 ("by exact type … a `View` never fills a `View?`" and "None found: a parameter of
optional type gets `none`").

In the Example, `_track` computes `const current = outer ?? View{…}`, a `View`, and runs
`using(View{...current, reader: node}) { node->refresh() }`. `using<T, R>` infers `T = View`.
`refresh` and the eval need `View?`. No `View?` is in scope, so they get **`none`**: every nested
read starts a fresh view, and no dependency is ever recorded. It compiles, and it is silently wrong.

**Fix:** fill a context parameter the way an argument is filled: any candidate that converts into it
(§4.2), with the nearest winning. Replace "optional gets `none`" by the existing default mechanism
(§6.1): `using(view: View? = none)`. That reuses one rule instead of adding a second, and the default
is visible in the signature (clean-dev: no double standards, DRY).

### S6 — major — Arguments evaluated after an earlier argument's borrow

**Rule:** §6.1 "Arguments are evaluated in the order they are written", with P25 rules 5 and 7
("decided at the call site, from the arguments alone"; natives "that run no user code").

```ista
shared struct Box { items: Array<Int> }
fn evil(b: Box) -> Int: { b->items = [1, 2]; 0 }
fn go(b: Box): b->items.push(evil(b))      # &b->items taken first; evil runs; push writes freed storage

fn local():
  let xs = [[1]]
  const reset = fn(): { xs = []; 0 }       # non-escaping: captures xs by reference
  use(xs[0], reset())                      # xs[0] borrowed, then reset() frees it
```

Rule 5's "another argument reaches" a closure doesn't clearly cover `reset()`, a *call* in an argument.
The native in `go` runs no user code, but its argument does.
**Fix:** either two-phase evaluation (every argument is evaluated before any place is borrowed or
referenced, as Rust's two-phase borrows), or make it an error when a later argument runs code that
may write a place an earlier one borrows. The first one has no new error. State it in §6.1.

### S7 — minor — A call to a by-reference closure must count as a write

**Rule:** P25 rule 4's liveness ("while `a` is used, the place's variable can't change").

```ista
let xs = [[1]]
const add = fn(): xs.push([2])     # non-escaping, captures xs by reference
const first = xs[0]                # borrows xs
add()                              # writes xs while first is live
first.length()
```

**Fix:** say that calling a closure counts as a write of each `let` it captures, at the call. This
also applies to closures reached through other non-escaping closures (`const h = fn(): add()`).

---

## 2. Contradictions and missing interactions with the spec

### C1 — major — Neither proposal fits §6.4's "One function type"

**Spec:** §6.4: every function type *is* `Fn<takes Args, gives Result, gives Kind, gives Send>`, and
every spelling is its sugar. A `&T` parameter is an item of `Args`.

**Proposals:** P24 adds a `using(...)` clause to function types. P25 adds `let` (owned) parameters
and `escaping` function parameters. None of them has a place in `Fn`. As a result:

- `using` as written can't take ista or live code. `fn using<T, R>(value: T, body: fn() using(T) -> R)`
  has `Kind = Never`, so `using(v) { await istaWork() }` doesn't fit. It needs
  `M fn using<…, M: Persistence>(…, body: Fn<(), R, M, …>)`, as `_presentOr` in `_attempts.ista`
  does, and `Fn` has nowhere for the clause.
- Generic wrappers can't forward the clause, a mode or `escaping`.
  `logged<...A, R, M, S>(f: Fn<A, R, M, S>)` given a `fn() using(V) -> T` doesn't fit (P24 §4 forbids
  that direction). Mocks (`mock(target: Fn<A, R, M>, …)`, §18) can't target a context function or
  one with `let` parameters.
- A function value's caller can't know whether its argument is borrowed or owned, or whether its
  function argument may escape, unless `Args` records it.

**Fix:** extend `Fn` once, for both proposals. Record the parameter modes in `Args` items as `&T` is
already recorded (`let T`, `escaping Fn<…>`). Add one parameter for the context
(`needs Context = ()`, a tuple). Fitting: fewer context items fit more. Then rewrite `using` with a
mark parameter.

### C2 — major — Trait requirements, externs, getters, `op_call` and `@AliasFor` aren't covered

**Spec:** §8.2 (witnesses), §17.2 (`extern fn`), proposal 13 (getters), §6.2 (`op_call`), §5.5
(`@AliasFor`), §18 (mocks and `rebound`).

Neither proposal says whether these may declare a `using` clause, `let` parameters or `escaping`, or
how a witness must match a requirement's modes. One case matters at once: a getter that reads a
computed needs `using(View?)`, and a getter returning a non-copyable field needs `clone`.
**Fix:** one line each. Witnesses match modes and clause exactly. Externs take no clause and no
`let` (the host gets copies anyway, §17.4). Getters and `op_call` may have a clause.

### C3 — major — "Context parameters are borrowed" contradicts "async parameters are owned"

**Rule:** P25 rule 3, last two bullets. An async function's context parameter is both. Owned would
need an implicit `clone` at the implicit pass, against P25's premise. Borrowed is hole S1(c).
**Fix (also a simplification):** a context parameter's type must be Copyable (handles included). The
motivating `View` is Copyable already (a handle, an `Int` and an optional handle). Every interaction
with P25 then disappears: no borrow, no clone, no escaping capture. Mutable context goes through a
handle, which is what `_metCalls` already does (`Shared<Array<A>?>`).

### C4 — major — P24's migration for `transient` state doesn't work under P25

**Rule:** P24 "What changes": "Code that used a transient for recursion-scoped state (a memo table, a
depth counter) passes it through a context parameter." A context parameter is immutable (P24 §1) and
borrowed (P25 rule 3), so §7.1's own `paths` example (`memo[n] = total`) can't be written that way.
**Fix:** say that such state is a `Shared<Map<…>>` passed as context, or explicitly. That follows
from C3.

### C5 — major — Built-in operations that copy without `clone`

**Rule:** P25 "every copy is written in the source". These still copy non-copyable elements
implicitly:

- spread into a literal (§3.1): `[...merged, ...left[fromLeft..], ...right[fromRight..]]`
  (`prelude.ista`, the merge in `sort`). A literal's element is an owned position (rule 2), so either
  every spread of a borrowed array is an error or it copies implicitly;
- slicing (`xs[a..b]`, §19.3) and any native building a new collection from a borrowed one;
- comprehensions (§10.5): `[for r in rows: r]`;
- `String`, a variable-length collection, is listed Copyable (rule 1).

**Fix:** decide and say it: either "natives and spreads copy elements (a written operator counts as
a written copy)" or require `...clone(xs)`. The first one is honest and quiet. Say what `String`
costs to copy (immutable and shared, so counted).

### C6 — major — `Iterable`'s cursor model (§8.4) and P25 rule 6

**Spec:** §8.4: "A cursor holds what it runs over as `iterate` was given it, a copy." In the prelude:

```ista
fn iterate<T>(self: Array<T>) -> fn() -> Step<T>:
  _cursor(self.length(), fn position: self[position])   # escaping, captures borrowed self

fn _cursor<T>(count: Int?, item: fn(Int) -> T) -> fn() -> Step<T>:
  let position = 0
  fn next() -> Step<T>:                                  # escaping, captures a let: an error
    ...
```

Under P25, `_cursor` doesn't compile (a captured `let`, and a non-escaping `item` captured by an
escaping closure). Fixed with `clone(self)`, **every `for` over an array deep-copies it.**
**Fix:** make `for` over a built-in collection borrow it for the loop (rule 4 then forbids changing
it in the body, a behaviour change to list). Keep the closure cursor for user `Iterable`s, with an
explicit `clone`. Update §8.4's "a copy" sentence.

### C7 — major — Pattern bindings on a temporary vs §16's release

**Spec:** §16: "the temporaries of a header, such as … a `match` subject, are released when it has
been evaluated, before the body runs". P25 rule 4: "Pattern bindings borrow the matched value."
`match load(): case Ok(rows): rows.length()` borrows a released temporary.
**Fix:** a temporary is always at its last use, so its bindings own their parts by a move. Say it in
rule 4 and in §16.

### C8 — minor — Rule 2's "no partial moves" vs rule 4 at a last use

`const items = order.items` with `order` at its last use moves a field out: that is a partial move.
**Fix:** "a path at its variable's last use moves that part and drops the rest."

### C9 — minor — Overloading on modes is unspecified (§6.3)

§6.3 tells `g(x: S)` from `g(x: &S)` by the `&` at the call. `g(x: S)` vs `g(let x: S)` has no
call-site marker, so the pair must clash; likewise for `self`. P24 says the clause takes no part. P25
says nothing.
**Fix:** one line in §6.3: modes other than `&` don't tell overloads apart.

### C10 — minor — Spec sections the change lists miss

- P24: §16 (a transient's holders, and the cycle rule's "every async call's future holds every
  transient", `drop`'s "transients cannot be dropped"), §2.2 (`transient` modifier), §6.4 Captures
  ("a captured `let`'s cell" in `Send`), cheat sheet, `docs/guide.md`.
- P25: §6.4 "A closure is sugar" and `makeCounter`, §6.5 ("a captured `let` is shared … assignable
  inside", `hold onExit { if not shipped: … }`), §7.4 (`spawn work(n)` for a `let n`), §16 (`guarded`,
  `reserveAndShip`, "Copying a value that contains a disposable handle adds a holder"), §4.5 and §6.1
  ("each name holds a copy of its part"), §10.4 (`?`/`??` on a borrowed non-copyable value: implicit
  copy or error?), §12 (`?` moving an `Err` out of a borrowed `Result`).

### C11 — minor — Disposal is user code, and rule 7 doesn't say when it runs

`h->items = []` releases the old items. If they hold the last `Deferred` or future, a disposal runs
user code. Rule 7 is safe only if that code runs after the native or store returns.
`runtime.md` already defers it ("collected apart"). **Fix:** add disposal, `onExit` and resolver
callbacks to rule 8's list of re-entrancy sources, and state the ordering.

### C12 — minor — Rule 7 depends on today's natives, not on a rule

Nothing today takes `&self` and a borrowed argument of the same type. A future `appendAll(&h->xs,
w->xs)` with `h == w` would be unsafe, and §7.3 only bans two *`&`* through handles.
**Fix:** say that a call may take at most one place through `->` when any of them is `&`.

---

## 3. Double standards, DRY, and simpler rules

### D1 — major — Is P24 needed? A handle already is the trackable primitive

The proposal's one motivating case, `computed.ista`, needs a per-graph current view. That fits the
`Graph` handle (`graph->view`), set around `refresh` and reset by the outermost read. P25 rule 7
already makes handle state checkable, `_View` is Copyable, and evals stay `fn(): price.read()` with
**no** clause in any signature. P24's cost ("every function an eval passes through must name the
context type") disappears, and so do C1–C4 and S5.

A second alternative removes even less: keep `transient`, but restrict it to Copyable types.
Copyable state can't be borrowed under P25, which is the only reason P25 needs transients gone.
Then `_metCalls` needs no open-question type feature.

The human's decision was "a trackable primitive". This raises once that the existing handle may
already be it. If P24 stays, adopt C1, C3 and S5.

### D2 — major — `&` through an element: two semantics by container

P25 makes `&xs[i]` in-place on a built-in `Array`/`Map`, and keeps copy-in/out for user
`op_index`/`op_setIndex`. Rule 5 still allows a closure to *read* a variable that another argument
references:

```ista
f(&xs[0], fn(): xs[0])             # built-in: the read sees the new value; user type: the old one
```

That is an observable difference for one syntax (clean-dev: no double standards).
**Fix:** rule 5 forbids any access, read included, to a variable another argument references by `&`
(Swift's rule). After that the difference is unobservable, and §7.3's "during the call the container
still holds the old value" can go.

### D3 — minor — `const` means two things

`const a = place` borrows and freezes its source, while `const a = expr` owns. One keyword's meaning
depends on the shape of its right-hand side (project principle: no punning). Open question 2 already
asks this. If borrowing stays, a short explanation for the reader beside the rule would help.
Example: "a const of a place is a name for it, like a parameter".

### D4 — minor — One derivation for derived markers

`Copyable` becomes the fourth derived marker beside `Sendable`, `Inert` and `DataKind`, each with its
own prose list of rules (§7.4, §8.4). **Fix:** one table in §8.4 of how each derived trait treats
primitives, handles, functions, type parameters and recursive types. `clone` should reuse the
type-directed traversal behind `==` and map keys (`foundation/language/values`), and not grow a
second walker (DRY).

### D5 — minor — Rule 1's enum wording

"enums" are listed as Copyable outright, but a variant with an `Array` field isn't.
**Fix:** "enums whose variants' fields are Copyable", which is the struct rule.

---

## 4. Ergonomics

### E1 — major — Captured `let`s in cleanup and in the cursor: the spec's own idioms break

The P25 rule-6 ban (an escaping closure can't capture a `let`) together with rule 3 (async
callees' function parameters escape) rejects these:

- `_attempts.ista` `_cancellable`: `let finished = false; const cancelled = onExit(fn(): if not
  finished: …)`;
- §16 `guarded` and `reserveAndShip` (`let shipped` read by `onExit`); §6.5 `hold onExit { if not
  shipped: … }`;
- `prelude.ista` `_cursor` (`let position`, C6); §6.4 `makeCounter`;
- any `await retry { attempts += 1; … }` or `await try { …; count += 1 } catch …`.

Each one becomes `const x = new Shared<Bool>{value: false}` and `x->value`. That is a lot of noise in
cleanup code, which is the code that most needs to be read easily.
**Fix:** S1's scoped call makes `await retry {…}` and `await try {…}` non-escaping, so they work again.
For `onExit`, a `Deferred` lives exactly as long as its block, so its lambda's captures can't outlive
the variables either: give `onExit`/`hold` a *block-scoped* parameter mode (it may outlive the call
but not the caller's block) that captures by reference. That one mode serves every holder.

### E2 — major — Accessors clone on every read

P25 rule 3: returning part of a borrowed parameter needs `clone`. P25 "Left for later" defers
projections. Every accessor then deep-copies a non-copyable item: `at`, `get`, getters, user
`op_index`, `Optional`/`Result` unwrapping. Reading one cell of a user-defined grid copies a row
(`grid[i][j]`). With COW today these cost O(1).
**Fix:** bring a minimal projection into scope now, not later: a function returning a part of a
borrowed parameter returns a *borrow* the caller may bind to a const (rule 4's liveness already
bounds it). This is Hylo's `subscript` without `yield`. Or accept the copies and say so in
"What changes".

### E3 — minor — `clone` at every async hand-off and escaping capture

`ista async fn process(order: Order)` takes `order` owned, so a caller that still uses `order` writes
`process(clone(order))`. Mocks write `recorded->value.push(clone(arguments))`. Every escaping lambda
capturing a non-copyable parameter needs `const o = clone(order)` first. This cost is honest, and
S1's scoped calls remove most of it (`await process(order)` borrows).

### E4 — minor — A context dropped silently in a helper

With an optional context, a helper that forgets the clause silently starts a new view:

```ista
fn subtotal(items: Array<Computed<Int>>) -> Int:      # no using(View?)
  items.map(fn c: c.read()).sum()                     # each read: none, untracked
const total = graph.computed(fn(): subtotal(lines))   # never recomputes
```

S5's explicit default doesn't remove this. Kotlin and Scala have no defaulted context.
**Fix:** either no default (the driver writes `graph.view { total.read() }`), or a warning when a
function calls a defaulted-context function from a body that has no candidate and is itself reached
from a lambda that has one. D1 avoids the question entirely.

### E5 — minor — Escaping lambdas freeze the context lexically

A stored lambda without a clause captures its creator's context (P24 §3, "enclosing … lambdas"), so a
later call reports to a stale view. **Fix:** an escaping closure captures no context implicitly. It
declares the clause or captures a value by name.

---

## ROOT CAUSES

1. **Function signatures grow while the function type stays fixed.** Both proposals add facts about
   a parameter (context, owned, escaping) but extend only *declarations*, while §6.4 makes `Fn` the
   one type of every function. C1, C2, `using`'s missing mark, the wrappers that can't forward and
   the mocks all come from this. Design the `Fn` extension first, and the rest follows mechanically.

2. **A borrow's extent is assumed to be a call expression, but an async call's extent is its
   future.** S1(a), (b) and (c), E1's `retry`/`try` noise, and P25 rule 3's blanket "async parameters
   are owned, async function parameters escape" all come from this one assumption. One concept, the
   *scoped call*, fixes the holes and removes most of the noise.

3. **P25 lists its rules from the language outward, not from the holds it removes.** `definition.md`
   ("Places") already lists every read that lowering can't prove stable and so *holds*: a write of the
   variable, a `&` argument, a release, a shared cell, **a `&` parameter's place**, **a handle's state**,
   anything running code. P25 removes the hold, so each item needs a static rule. The missing ones
   are exactly S2 (`&` place), S3 (handle state), S6 (code running in arguments) and C11 (release).
   Derive the rule set from that list, item by item, and check it is complete.

4. **"Copyable" is defined by what a value holds, not by what copying it costs.** Functions (S4),
   `String` (C5) and closures over owned captures are Copyable by the definition, but copying them
   is a deep copy or a count. Define Copyable as "a copy is a bit copy or a handle's identity", and
   let each remaining type say its representation.

5. **Two features where one constraint might do.** P25 needs transients gone only because a
   transient may hold a borrowable (non-copyable) value. P24 is a whole resolution system built to
   remove that. Both C3 ("context types are Copyable") and D1 ("Copyable-only transient, or a
   handle") point to the same smaller move: constrain the shared value's type, and the borrow
   checker never meets it. Weigh that before building P24.

6. **The examples weren't type-checked against the rules.** S5 (P24's flagship example gives
   `none`), C6 (the prelude's `_cursor` no longer compiles) and E1 (§16's own cleanup idioms) would
   each surface by hand-checking one existing file. Before the next revision, port `computed.ista`,
   `_cursor` and `_cancellable` on paper under the rules, as the acceptance check.
