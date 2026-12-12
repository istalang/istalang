---
description: proposal 25A of docs/proposals (25B, visible copies, is the alternative) — explicit copies over unique ownership, replacing copy-on-write, built from five principles: owned roots move along visible paths, borrows judged by place-path overlap, one binding time, shared reaches borrowed only while closed code runs, and non-escaping functions as a `Send` class; with `let` parameters, written projections (`-> borrow T`), `clone` as the only deep copy, `for`/`for let`, capture cells and frozen captures; read before changing value semantics, parameters, closures' captures, references, transients or how values are copied
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [proposal, language, values, ownership, borrowing, copy]
---

# Proposal 25A: ownership and explicit copies

**Motivation.** Values have value semantics (§7.2). Today they are copied implicitly, and the
runtime hides the cost with copy-on-write, so whether a write copies depends on what else holds the
value at run time. A reader can't tell what a line costs. The compiler already reasons with borrowed
parameters, last-use moves and held reads (`docs/arch/definition.md`, Places); this proposal makes
those the language's rules.

**The result: a write to a mutable value never copies, and every deep copy is written in the
source** (`clone`, a spread, a slice). A variable owns its value uniquely, so nothing else sees a
write, and no runtime check is needed. State shared on purpose lives behind a **shared reach**: a
handle (`Shared<T>`), a capture cell, or a transient.

The model is Hylo's *mutable value semantics* (Racordon et al., 2022) with Swift's static
exclusivity. Proposal 25B (visible copies) is the alternative that keeps copy-on-write. Section
numbers refer to `docs/spec/`.

## The five principles

1. **Owned roots move along visible paths.** A binding takes its initializer's role: a `let`, a
   `let` parameter, a temporary and a `const` of a value own what they hold, and only they move,
   along field, tuple and variant steps; a `const` of a place borrows.
2. **Borrows are judged by place-path overlap.** One judgment covers locals, arguments and handles.
3. **One binding time.** Every borrowed or `&` place argument is bound at the call, after all
   arguments are evaluated; `Copyable` values are read where they are written.
4. **A shared reach is borrowed only while closed code runs.** Code the function sees is judged by
   overlap; a call, by its callee's written `closed`.
5. **Non-escaping functions are a `Send` class.** Fitting and threading are `Send`'s.

Everything else follows from these, `Copyable` (rule 1) and scoped calls (rule 4).

## Example

```ista
fn total(xs: Array<Int>) -> Int:              # borrowed: read-only, nothing copied
  xs.reduce(0, fn(a, x): a + x)

closed extern fn push<T>(self: &Array<T>, let x: T)   # x is handed over

fn build(seed: Array<Int>) -> Array<Int>:
  let xs = clone(seed)                        # the one copy, written
  xs.push(xs.length())                        # in place, always
  let rows: Array<Array<Int>> = []
  rows.push(xs)                               # error: xs is used later (next line); write clone(xs)
  rows.push(clone(xs))
  xs                                          # xs's last use: moved out

closed fn row(self: Grid, i: Int) -> borrow Array<Int>: self.cells[i]   # a projection; closed, so
                                                                          # it runs under h->grid's borrow

fn sum(xs: Array<Int>) -> Int:
  let acc = 0
  xs.forEach(fn x: acc += x)                  # non-escaping: writes acc by reference
  acc

fn makeCounter() -> fn() -> Int:
  let count = 0
  fn(): { count += 1; count }                 # escaping and written: count is a capture cell

fn drain(let rows: Array<Row>, out: &Array<Row>):
  for let row in rows: out.push(row)          # for let consumes: no copy
```

## Rules

### 1. Copyable types

A type is `Copyable` when a copy costs a bound its type sets, never the value, and nothing can
change what it copied. It is derived, never declared, as `Sendable` is:

- **Bit copies:** `Bool`, `Float`, `Unit`, enums without payloads, literal types.
- **Counted pointers to something immutable:** `Int`, `String`, extern value structs (§17.2),
  handles and capture cells, functions, and `Frozen<T>`.
- **Structs, tuples, unions, enums and packs of `Copyable` parts,** as a least fixed point. A type
  whose cycle runs only through non-copyable parts is never `Copyable`; a cycle through `Frozen` or
  a handle is cut. `any(Trait)` is `Copyable` when its trait requires it.

A type parameter is copyable only under `T: Copyable`. Adding a collection field to a public struct
can make it non-copyable, a breaking change accepted as it is for `Sendable`. A copyable value is
copied at owned positions and at a call's binding, and is otherwise borrowed; the move and borrow
rules below don't concern it.

**`Frozen<T>`** is a counted, immutable value, not a handle, `Sendable` and `Inert` when `T` is
(its row in §7.4's table). `freeze(let x: T)` makes one;
`f.value` borrows its contents anywhere. `==` compares contents, comparing each pair of `Frozen`
nodes once, so a shared DAG costs its node count; its hash is cached in the existing hash memo
(`foundation/language/values/`). Snapshots and messages keep its sharing (rule 9). It shares a config
among closures, and makes recursion cheap to copy (`next: Frozen<Node>?`). Identity-keyed caches
(hashes, written JSON) are kept only for values nothing writes: `Frozen` nodes, map keys and
constants.

### 2. Owned roots and moves

- **Owned roots** are a `let` local, a `let` parameter, a temporary, and a `const` bound to a value
  (`const c = make(); return c` moves `c`). Each owns its value, and its parts along field, tuple
  and variant steps. A `let` pattern owns what it binds; a `const` or `match` pattern on a place
  borrows.
- **Nothing that isn't an owned root moves:** elements and projection results, `&` parameters,
  captures inside a closure's body, a `const` of a place, constants and transients; §16's `drop`
  cites the same definition.
- **One principle.** A value expression's result is owned (a temporary). A place read where an owned
  value is needed moves if it is an owned root's path at that root's last use; otherwise it is an
  error, "`x` is used later (line 12); write `clone(x)`", pointing at the later use. An element or a
  projection result in an owned position always takes `clone` or a consuming API (`remove`,
  `replace`, `for let`).
- **Owned positions:** a `let`'s initializer or assignment, a `let` parameter, an argument of an
  unscoped call (rule 4), a literal's part, a comprehension's element, a `return` or body's last
  expression, a send, a store through a field, element or handle, an escaping capture (rule 7), and
  a conversion that rebuilds a non-copyable value, which §4.2 lists by name (a collection widened
  into `any`, a struct into another shape), so `notifyAll(emails)` into `Array<any(Notifier)>`
  moves `emails` or asks for `clone`.
- **Spread and slicing are written copies:** `[...xs]` and `xs[a..b]` copy the elements they take,
  as their syntax says.
- **Last use** follows control flow, back edges included; in a loop, the error says "moved in an
  earlier iteration". Calling a closure that captures a variable is a use of it. Assigning to a
  variable ends its old value.
- **Bindings never move by themselves.** `const a = place` and a pattern on a place borrow (rule 5);
  only an owned position moves.
- **Parts.** When a path of a root moves, the rest stays held and is released at the root's block's
  end. `replace(&place, value)` swaps a part out (Rust's `mem::replace`); `takeOut(&place)` is
  `replace(&place, T.default())`.
- **Temporaries.** A temporary a borrow may come from lives as a hidden local until the borrow's
  last use, as Rust extends a temporary bound to a reference: `table.get("users") ?? []`,
  `makeGrid().row(0)`. Pattern bindings of a call's result own its parts.
- **Branches** of `if`, `match`, `??` and `?:` borrow in a borrowing position and own in an owned
  position.
- **`drop x`** is a move.
- **Disposal follows the owner (§16):** a value is released when its last owner ends, a variable, a
  hidden temporary or a callee's `let` parameter.
- **`clone(x)`** is the only deep copy: the runtime's value walk beside `==` and map keys, one
  traversal. It copies non-copyable parts and shares `Copyable` leaves, handles, cells, functions and
  `Frozen`s, adding holders as §16 says.
- A variable that may have been moved can't be used until assigned again, by the checker's data
  flow, as definite assignment is.

### 3. Parameters and results

| Written | Mode | The body may | The caller passes |
|---|---|---|---|
| `x: T` | borrowed | read | any value |
| `let x: T` | owned | read, change, move | an owned root's last use, a temporary, or `clone(…)` |
| `x: &T` | reference (§7.3) | read, change the caller's place | `&place` |
| `-> borrow T` | projection | return a place path of a borrowed parameter | holds a borrow of those arguments |

- **Function types record modes:** `Args` items are `T`, `let T` or `&T`; the result is `R` or
  `borrow R`. For a `Copyable` type, `let` and `borrow` normalize away when the `Fn` is built.
- **Fitting follows calling conventions.** A function borrowing `T` fits where one taking `let T` is
  expected: the wrapper (`definition.md`, a function value widened) releases the argument after the
  call. One returning an owned `R` fits where `borrow R` is expected: the call's result becomes the
  caller's hidden temporary (rule 2), and calls through function values and `any` carry an "owned"
  bit to say so. Not the reverses.
- **Projections** are written, and the body is checked to return a place path of a borrowed
  parameter, or a projection of one; its branches may also give any `Copyable` value, `none`
  included, so `-> borrow V?` needs no rule of its own. The caller holds a borrow of every argument
  the result may come from (both, for `max(a, b)`). The result never moves.
- **Destructured and receiver parameters:** `fn f(let Point{x, y})` owns the parts; a method taking
  `let self` consumes its receiver.
- Modes other than `&` don't tell overloads apart (§6.3). Witnesses match a requirement's modes and
  result (§8.2): `op_index` returns `borrow V`, `op_setIndex` takes `let value`, and lookups (`get`,
  `at`, `first`, `last`, `find`) return `borrow V?`.
- **Externs:** a host extern (§17) takes no `let`. A std native declares `let` where it stores,
  `borrow` where it projects, and `@Releases` where it replaces or removes elements (rule 8).

### 4. Scoped calls

A **scoped call** is a sync call, or an async call that is the direct operand of `await`. Its extent
ends before anything after it runs.

- Borrowed arguments, `&` arguments and non-escaping closures go only to scoped calls.
- Every other async call is unscoped (`const later = f(x)`, a `select` case, a future passed to a
  combinator), and owns its arguments.
- Across an `await`, a scoped call may borrow a local or a part of one, since other executions
  never reach a frame's mutable locals (rule 10). An async callee takes `&` only of a whole local,
  as §7.3 has it.
- A non-escaping async function value is called only in a scoped call, since its future would
  outlive its by-reference captures; `lifetimes.start` and `hold`'s operator take `escaping` jobs.

### 5. Borrows and exclusivity

- **`const a = place`** and a pattern on a place borrow it, as a parameter does.
- **Places are compared by path,** as the IR's are (a root and field, tuple and variant steps); an
  element or `->` step counts as its whole container. Two handles may be one when their types may
  unify, type parameters counting as wildcards (`Shared<T>` and `Shared<Array<Int>>` may be one);
  cells of different variables are never one, nor a cell and a handle.
- **While a borrow is used, nothing writes an overlapping place:** `const items = order.items;
  order.status = Shipped` is fine, `order.items.push(x)` there isn't. This is decided within the
  function by liveness; a borrow never outlives its function, so no lifetime is written.
- **One binding time.** Arguments are evaluated in written order, including a path's index
  expressions, and a `Copyable` place is read there, as today (`log(n, bump(&n))` logs the old `n`);
  then every borrowed or `&` place argument is bound at the call. A later argument's write is
  therefore seen by an earlier borrowed argument, as with `&` today: `xs.push(xs.length())`,
  `add(&count, count)`, `render(h->state, time.now())` and `f(xs, grow())` are all fine.
- **Bindings in one call must not overlap a `&`,** nor may a borrow overlap a non-escaping closure
  argument that writes it: `f(&x, &x)`, `f(&x, x)`, `f(&x, fn(): x[0])` and `f(x, fn(): x.push(1))`
  are errors for a non-copyable `x`. Disjoint fields don't overlap (`swap(&p.left, &p.right)`); two
  elements of one container do (`a.swapAt(0, 1)` is the std's answer). This replaces §7.3's "one
  variable may be passed by `&` twice".

### 6. Loops

- **`for x in place` borrows; `for let x in place` consumes.** Syntax picks; liveness never does.
- **`Sequence<T>`** (`length()`, `elementAt(self, i: Int) -> borrow T`) and **`Entries<K, V>`**
  (`size()`, `keyAt`, `valueAt`, each `-> borrow`) have requirement names of their own, since
  conformance is structural (§8.2). `for x in` over a `Sequence` and `for key, value in` over
  `Entries` borrow through those projections, over a place or a temporary whose life extends to the
  loop's end. `Array` meets `Sequence` (`elementAt` is the native behind `op_index`); `Map` meets
  `Entries`; `String` meets neither.
- **One borrowing traversal for everything else.** `Traversable<T>` requires `each(self, visit:
  fn(T) -> Flow)`, `Flow` being `Continue` or `Break`; `visit` is non-escaping and borrows. A tree, a
  linked list or a user set implements it recursively, and `for x in c` over any non-`Sequence` type
  desugars to it, with `break`, `continue` and `return` lowered through `Flow`. `Sequence` and
  `Entries` types meet it by derivation, so generic read-only code bounds by `Traversable<T>` and
  borrows, with no copy. `Sequence` stays the fast indexed path.
- **`for let`** consumes, so the place is at its last use or takes `clone`. Over a `Sequence` or
  `Entries` root, the compiler lowers it as an indexed loop that moves each element out of the
  consumed root, the only place elements move; elements a `break` leaves are released when the loop
  ends. Over another type, it runs the type's cursor, `iterate(let self)`, which owns what it runs
  over, so a user cursor holds owned elements or clones them in its own written code. `Iterable`'s
  requirement is `iterate(let self)`; generic consuming code bounds by it.
- A one-name loop over `Entries` has no borrowing form: `for e in m` is an error whose quick fix
  writes `key, value` or `for let`. Over a `Copyable` place or a temporary, `for x in` may also run a
  cursor directly.

### 7. Closures

- **`Scoped`** is a class of `Fn`'s `Send` (§6.4), above `Captures`: a closure capturing a local by
  reference, or capturing a `Scoped` function, is `Scoped`, by the union of its captures' classes.
- **One positional default.** A function type that doesn't write its `Send` admits `Captures |
  Scoped` as a parameter's type (optionally `?`), as an `Args` item, or as a local `const`'s
  annotation, and `Captures` everywhere else. `escaping` on a parameter is sugar for `Captures`, as
  in Swift.
- **`Scoped` lives only in parameter positions.** Written `Scoped`, or a `Send` type parameter
  admitting it (`twice<S: Captures | Scoped>(f: Fn<(), Unit, Never, S>)`), appears only where the
  default admits it, so `id<S: Captures | Scoped>(f: Fn<…, S>) -> Fn<…, S>` is an error. A type
  parameter standing for a value's type never holds `Scoped`, so `keep<T>(x: T)`, `clone` and
  `T: Copyable` can't carry one out.
- **Packs** (§8.1) are within `Captures` by default. A pack standing only for a function's
  arguments may opt in (`...A: Captures | Scoped`, as `Setup` and `_joined` do); a value whose type
  mentions an opted-in pack counts as `Scoped` wherever `Send` is checked. `mock` opts in, so any
  function can be mocked (§18), and records calls only when `A` is within `Captures`, a type
  condition under which `calls()` exists.
- So a `Scoped` value is only called (an async one only in a scoped call) or passed to a parameter
  admitting it; every escape is a `Send` fitting error.
- **A lambda or local `fn` is non-escaping** when its function only calls it or passes it
  non-escaping. It captures **by reference**, and calling it reads and writes what its body does
  (rule 5), so `const first = xs; const add = fn(): xs.push(1); add(); first.length()` is an error.
- **An escaping closure's captures are owned positions:** a borrowed parameter needs `clone`, and a
  `&` parameter can't be captured, as with Swift's `inout`. A capture never moves inside the
  closure's body, so an owned position on it there takes `clone`.
- **A `let` an escaping closure captures** is a **capture cell** (an implicit `Shared<T>`, read and
  written with plain syntax) if anything writes it after the capture, the closure included, by
  control flow; otherwise it is **frozen** at the capture (an implicit `freeze`). `makeCounter`'s
  `count`, `_cursor`'s `position` and §16's cleanup flags are cells, as today. Errors a cell causes
  point at the write that made it one. Closures compare frozen captures by contents and cells by
  identity (§6.4); since the frozen-or-cell choice depends on later writes, adding one can change
  a closure's equality, which is accepted and named by the language server.

### 8. Shared reaches and `closed`

A shared reach (a handle's state through `->`, a capture cell, a transient) can be reached by code
the function doesn't see, so its borrows follow principle 4.

- **A borrow of a shared reach** is allowed while the code running during it can't write an
  overlapping path:
  - **the function's own statements** are judged by overlap (rule 5): `for t in self->pending:
    self->done.push(t.id)` is fine;
  - **a call** is judged by its callee: it must be `closed`.
- **`closed`** is the first declaration-only modifier (beside §2.2's modifiers), always written and
  checked. A
  closed function dereferences no shared reach, can't suspend, calls only closed functions, and
  releases only values whose `dispose` is closed (§9.1: a release is an implicit call).
  - A call is closed when its callee is and each function argument is a lambda written there or
    bound to a local `const` or local `fn` (judged as code the function sees), a named closed
    function, or a closed function's own function parameter.
  - Type parameters' witnesses, and releases of `T` in a generic body, are judged at the concrete
    instantiation (§9.2), the caller getting an error that names the witness.
  - A call through `any(Trait)` is opaque unless its requirement is declared `closed`. Callbacks
    from fields, `let`s or wrappers (`logged(visit)`) are opaque.
  - The std declares `closed` on `log.debug`, `info`, `warn` and `error`, with a trusted claim on the
    host extern `write` (§17), and on `assert` in tests.
- **Otherwise,** the author writes the copy or the swap: `clone(h->reads).some(…)`,
  `let v = clone(h->v); v.f(); h->v = v`, or `replace(&h->v, empty)` where an empty value is cheap.
  The error names the call that isn't closed and offers `clone`, or `closed` on a local function.
- **Releases.** A native that replaces or removes elements (`@Releases`: `op_setIndex`, `delete`,
  range splicing; a trusted claim as `@Keeps` is) hands the released values back, and the caller
  drops them right after the call, as its own implicit call of `dispose`. So `h->sessions[id] = s`
  stays one line, and releases keep today's timing.
- **Panic safety.** A native that calls a user callback while it borrows a place (`sort` with a
  comparator) keeps the place valid at every callback, so termination's disposal after a panic
  (§12) never meets a torn heap.
- **Mocks.** A replacement for a closed function may dereference shared reaches, so stateful fakes
  (`FakeClock.now`) stay possible. In test builds only, a borrow marks its path lent, and writing a
  lent path panics, as does any access to a path lent by `&`. Programs keep no runtime exclusivity
  check (§18).

This replaces §7.3's copy-in and copy-out for shared structs' values.

### 9. Transients, sending and snapshots

- A `transient let` (§7.1) of any type is a shared reach.
- Sending and persisting take owned values (§14, §15). **A snapshot or a message preserves
  sharing:** handles, capture cells, transients, `Frozen` and counted `Copyable` values, and whatever
  a suspended frame refers to in another frame (a local lent by `&`, a by-reference capture, a borrow
  held across an `await`), encoded as a frame, a root and a path; the runtime keeps the resolved
  native path beside each borrow that may cross an `await`, so a borrow through a user projection
  persists too. This is a versioned format change (`definition/formats/`). The host boundary (§17) copies, as today.

### 10. What single-threading gives

An instance runs on one thread, and other executions run only at an `await` (§15). Data races are
gone; re-entrancy remains, which rules 5, 7 and 8 exist for.

- **The invariant:** other executions reach a frame only through shared reaches and immutable shared
  values, never its mutable locals. A local borrowed across a scoped `await` is safe for that
  reason, and every borrow of a shared reach ends before a suspension, since closed calls can't
  suspend.
- Counts on `Copyable` values are plain integers; `Sendable` (§7.4) stays about crossing instances.

## Why

- **A visible cost model:** a write never copies, and every deep copy is written, with no exception.
- **Signatures carry what callers rely on:** modes, `borrow`, `escaping` and `closed` are written;
  syntax picks borrow or move in bindings and loops.
- **One judgment each:** one overlap judgment, one binding time, one set of places that never move,
  and non-escaping as an existing lattice's class.
- **Built-ins aren't special:** projections and `Sequence` let the std's `.ista` and user types pay
  what natives pay.
- **Less runtime machinery:** no uniqueness check and no copy-on-write in a native runtime
  (`docs/work/linker/native-binary.md`).

## What an author writes day to day

`clone` where a copy is meant, `let` on a parameter a callee keeps or changes, `for let` where a
loop hands its elements on, and `escaping` on stored callbacks. `borrow`, `closed`, `Sequence`,
`Entries` and `Frozen` are written mostly in the std and libraries.

## What changes in behaviour

- Implicit copies of non-copyable values become errors that say where `clone` goes, with a quick
  fix.
- Elements and projection results never move; owned positions take `clone` or a consuming API.
- `&` to an unscoped call, `&` of an element or a handle's value to an async call, and overlapping
  `&` bindings are errors; disjoint fields are fine. §7.3's `signContract` keeps its signatures in a
  `Shared<Array<Signature>>`.
- Borrowed and `&` place arguments are bound after every argument is evaluated, so a later
  argument's write is seen; `Copyable` reads keep today's order.
- A non-escaping function can't be stored, cloned or passed as a type argument; `start`, `hold`,
  `mock`'s replacement and `_bind` take `escaping` functions; an escaping closure can't capture a
  `&` parameter.
- `for` borrows, through internal iteration where a type has no index; consuming loops write
  `for let`; one-name map loops write `key, value`.
- Reads through `->`, of cells and of transients follow rule 8; stored or wrapped callbacks under
  such a borrow need `clone`.
- Accessors returning part of a borrowed value are written `-> borrow T`. `&g[i]` on a user indexable
  is an error offering `let v = clone(g[i]); v.f(); g[i] = v`.
- Disposal follows owners; extended temporaries release after the borrow's last use.
- Transients may hold any type again.

## Spec changes

- §7.2 around ownership, owned roots, `Copyable`, `clone`, `Frozen<T>` and shared reaches. §7.3:
  elements of `Array` and `Map` in place; one binding time; exclusivity by path; `&` to async callees
  only of whole locals; user indexables' `&` an error.
- §2.2 and the cheat sheet: `closed`, `borrow`, `for let`. §6.1: modes, `let` parameters, binding
  time. §6.3: modes don't distinguish overloads. §6.4: `Args` modes, `borrow` results, `Scoped` and
  its positional default, pack bounds, captures, cells and frozen captures. §9: `closed` beside the
  marks.
- §4.2: rebuilding conversions are owned positions. §7.1: borrowing consts; transients of any type.
  §7.4: `Copyable` in the derived-traits table. §8.2, §8.4: witnesses' modes, `op_index -> borrow V`,
  `op_setIndex(let value)`, `Sequence`, `Entries`, `Traversable` and `Flow`, `iterate(let self)`;
  §4.2 lists the rebuilding conversions. §10.2, §10.4,
  §12: projections and branches. §11: `for let`.
- §14, §15: owned sends; sharing-preserving snapshots. §16: owned roots and the never-moving set,
  one release sentence, `drop` as a move. §17: `@Releases`, `log`'s `write` claim. §18: mocks. §19:
  `clone`, `replace`, `takeOut`, `freeze`, `Frozen`, `Sequence`, `Entries`, `Traversable`, `Flow`.
- `docs/arch/definition.md` Places, the cheat sheet and `docs/guide.md`.

## Implementation notes

- **Prototype first:** run the checker over the std, the corpus and `examples/`, and count the
  `clone`s it demands, the calls of stored callbacks under a borrow, the `closed` and `borrow`
  annotations the std needs, and the mocks left without `calls()`. Test packs holding by-reference
  lambdas wherever the checker assumes a type parameter holds no `Scoped`.
- **Checker:** owned roots and moves, path overlap, binding time, scoped calls, projections, loops,
  `Scoped` in `Send`, captures, `closed` beside `inert`, `Copyable`, modes in `Fn`, sharing the body
  data flow (`docs/reuse/types-and-fitting.md`).
- **Lowering:** place arguments bound after evaluation; moves and borrows onto the existing
  `move`/`copy`/borrowed-parameter instructions; `held-reads.ts` shrinks to `Copyable` values;
  projections return borrowed registers; the "owned" bit on results through function values; indexed
  loops, `for` over `Traversable` lowered with `Flow`, and `for let` moving elements out of a
  consumed `Sequence` root.
- **Runtime:** `clone` beside `==`; the `owned` check and copying along a written path go
  (`runtime/run/holders/lifetimes.ts`); natives with `@Releases` return what they release; the
  test-build lent paths.
- **Migration:** `clone` across the std, the examples and the corpus; `escaping` on stored
  callbacks; `let`, `borrow`, `closed` and `@Releases` on natives; `for let`; `key, value` loops;
  user `iterate(self)` cursors take `let self`; pass-through higher-order functions widen
  `S: Captures` to `Captures | Scoped`; `Setup` and `_joined` opt their packs in.

## Left for later

- Partial moves out of a root that lives on (beyond `replace`).
- A mutable projection for user indexables (Swift's `_modify`), so `&g[i]` works in place.

## Decisions (the human's)

- Parameters are borrowed by default; locals are mutable owners; `clone` is the written copy; moves
  are implicit at an owned root's last use, and the error points at the later use.
- No runtime exclusivity checks; shared reaches are checked statically through `closed`.
- Owned roots alone move; elements and projection results never do.
- One binding time for borrowed and `&` place arguments, after all arguments are evaluated;
  `Copyable` values are read where written, as today.
- `for` borrows, through `Sequence`, `Entries` or `Traversable`'s internal iteration; `for let`
  consumes, the compiler moving elements out of a consumed `Sequence` root. The headline has no
  exception.
- A binding takes its initializer's role: a `const` of a value owns, a `const` of a place borrows.
- Captured variables may be written: by reference while non-escaping, through a capture cell once
  escaping; a capture nothing writes afterwards is frozen.
- `closed` is written on declarations only; `Scoped` is a `Send` class with one positional default.
- Transients are shared reaches of any type; proposal 24's context parameters stay not taken.
- A type recursive only through non-copyable parts is never `Copyable`; `Frozen<T>` shares cheaply.
- One proposal, rewritten from five principles after nine review rounds.

## Rejected and reverted, with reasons

Kept so that later reviews don't reopen them.

- **Merging `@Keeps` into `let`: rejected.** `let` says a callee owns and may keep an argument;
  `@Keeps` says *which handle parameter* holds which parameter, which §16's cycle analysis needs.
  They stay apart.
- **A runtime borrow count per shared reach instead of `closed`: rejected.** Errors would reach users
  at run time; exclusivity stays static.
- **Escaping closures owning a moved `let` as mutable state: reverted.** A function's `Copyable` is per
  type, its state per value; written captures become capture cells instead.
- **Read-only captures in non-escaping closures: rejected.** Writing captured variables is ordinary;
  non-escaping closures write by reference, escaping ones through cells.
- **Every written capture a cell, non-escaping ones too: reverted.** Accumulating then returning
  needed `clone`; only escaping captures become cells.
- **`Opens` in `Fn`, and `closed` inferred for unexported functions: removed.** `closed` is written on
  declarations only; function values from fields or wrappers are never closed.
- **Per-lend tags for exact dispose timing: reverted twice.** A tag that disposes at once needs a
  matching flow-sensitive checker fact; releases through a lent place are calls of `dispose` instead.
- **Liveness choosing borrow or move in loops and bindings: reverted.** `for` borrows, `for let`
  consumes, bindings never move by themselves.
- **Binding `Copyable` reads late with the rest: reverted.** `log(n, bump(&n))` must log the old `n`.
- **A cloning derived `iterate` as the headline's one exception: removed** by `Traversable`'s internal
  iteration.

