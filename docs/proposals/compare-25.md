# Comparison: static ownership (A) vs visible copies (B)

- **A**: `git show 896e7522b:docs/proposals/25-ownership.md`, as revised after review 24-25.
- **B**: `docs/proposals/25-visible-copies.md` (5acaa22df).

The goal both serve is that a reader can see where a value is copied. This is a second opinion:
check the programs below against the proposals and decide for yourself.

## 1. Verdict: B, with four fixes

B reaches most of the goal at a fraction of A's cost, and it can't be wrong in the dangerous
direction:

- **Where soundness comes from.** In A, soundness is a list of rules, one per aliasing channel.
  The revision closed the channels the review found and opened a new one (A1 below). In a native
  runtime, every channel A misses is memory corruption. In B, soundness comes from the runtime by
  construction, so a missed case in the checker costs a hidden copy, never a bug (clean-dev:
  contain complexity, with the risky part behind one wall).
- **Effect on existing programs.** B changes which programs compile and nothing else: "no program
  changes meaning". A changes meaning or forces a restructure in six places: captured `let`s,
  `&` to async calls, `f(&x, &x)`, `for` freezing its collection, `replace` dances, and `Shared`
  rewrites.
- **Growth path.** B is a stepping stone. Every `clone` and `let` that B demands is valid under A,
  so the project can tighten toward A later, one type or one feature at a time. Going from A back
  to B would mean unwinding semantic changes.

A remains the right design only if a native runtime without reference counts on collections is a
near-term, hard requirement. Even then A still counts `Int`, `String`, closures and handles.

The four fixes B needs are listed in section 4: B2 (closures and results that hold a borrowed
argument), B3 (rule 7's mismatch with the runtime), B4 (`readonly` costs more than it saves), and
B5 (the name `Shared`).

## 2. Pros and cons

| | A: static ownership | B: visible copies |
|---|---|---|
| **Soundness** | Static. It depends on the rule list being complete, and A1 shows it isn't yet. | By construction (copy-on-write). The checker only demands `clone`. |
| **Guarantee** | Strong and local to the line: a write never copies; `clone`, a spread or a slice is the copy, paid on its own line. | Weaker and global: every copy of an unbounded value traces back to *some* `clone`. That `clone` is O(1), and the copy is paid at a later write, possibly in a library body the caller never reads (B2). |
| **Learning** | About 12 rules: borrowing consts, exclusivity, two-phase evaluation, scoped calls, `escaping`, move-captures, handle reads, `Copyable` defined by cost, transients. Every error comes from a different rule. | One principle ("many readers or one writer, otherwise `clone`"), a four-row table, `let` parameters and `readonly`. Every error is fixed the same way: write `clone` there. |
| **Predictability** | Errors come from liveness and escape analysis; the fix is sometimes a restructure (`Shared`, `replace`). | Demands come from an analysis that over-approximates ("any call that isn't `readonly` once a closure writing it has escaped"), so a reader can't always predict them. They are always mechanical to fix. |
| **Noise** | Higher: `Shared<Bool>` cleanup flags, deep `clone` on reads through `->`, accessors, user `op_index`, `escaping` markers. | Lower: `clone` and `let` only, plus a `W` mark parameter on every std higher-order function, for `readonly`. |
| **Compiler and runtime work** | Large checker, plus two-phase argument binding and modes in `Fn`. The runtime loses its `owned` check and copy-on-write. Migration is semantic. | Moderate checker, plus `readonly` verification and a fifth `Fn` parameter. The runtime is unchanged (but see B3). Migration only inserts `clone`. |
| **Native runtime** | Higher ceiling: no count or uniqueness check on collections, borrows as raw pointers, and values can be laid out inline. Higher risk: a missed rule is a use-after-free. | Swift's proven model: non-atomic counts and an `isUnique` branch on each write. A checker bug costs performance, never safety. |

Effect on code in this repo:

| Code | A | B |
|---|---|---|
| `_attempts.ista` `_cancellable`, §16 `guarded` and `reserveAndShip` (an `onExit` reading a `let` flag) | rewritten with `Shared<Bool>` | unchanged |
| `prelude.ista` `_cursor`, §6.4 `makeCounter` | a move-capture plus `escaping` on `item` | unchanged |
| §7.3 `signContract` (`&sigs` passed to two pending calls) | rewritten with `Shared<Array<Signature>>` | unchanged; a read of `sigs` while a call is pending needs `clone` |
| `computed.ista` `node->reads.some(…)`, `self._cell->value` | `clone`, a deep O(n) copy on every read | `clone`, O(1) |
| Prelude generic functions storing a `T` (`filter`, `push` callers) | `clone`, a deep copy | `clone`, a share |
| Every std higher-order function (37 `Fn<` in `prelude.ista`) | modes in `Args` only | gains `W: Shared` beside `M` |

## 3. Where each one wins

### A wins

- **A cost you can read on the line.** In `let snap = clone(state); state.push(x)`, A pays O(n) at
  the `clone` and O(1) at the `push`. B pays O(1) at the `clone` and O(n) at the `push`, which sits
  on a line that doesn't say it.
- **Hot nested writes.** In `grid[i][j] = v` inside a loop, A writes in place directly. B checks
  uniqueness at each level of the path. The branch is cheap, but it stands in the way of
  vectorization and an inline layout.
- **Interop.** A native or host can receive an array as a plain pointer, with no copy-on-write
  header and no count.
- **No held reads.** Lowering's held reads (`flow/reads/held-reads.ts`) shrink to `Copyable` values
  under A. B keeps them, each with a count increment.

### B wins

- **`await all([f(xs), g()])` and `select` cases.** A calls `f(xs)` unscoped, since only `all(…)`
  is awaited, so it must write `f(clone(xs))`, a deep copy. B needs nothing: every holder ends with
  the statement.
- **A `clone` on a branch not taken.** `let ys = clone(xs)` is demanded because `xs` is used later
  on some path. When that path doesn't run, B copies nothing, while A always deep-copies.
- **Reads through handles.** `const snap = clone(h->items)` and getters reading `->` cost O(1) in B
  and O(n) on every call in A.
- **Accessors.** A user grid's `grid[i][j]`, getters and `Optional`/`Result` unwrapping on a
  borrowed value cost O(1) in B. A deep-copies until projections arrive, which it leaves for later.
- **Re-entrant observers of a handle.** A's rule 9 dance (`let v = replace(&h->v, empty); v.f();
  h->v = v`) means code that `f` reaches sees `empty` in `h->v`. Today, and in B, it sees the old
  value. A changes meaning here, silently.
- **Iteration.** In B, a `for` loop and a user `Iterable` behave alike: the cursor shares the
  collection. A has two semantics: built-in loops borrow and freeze the collection, while user
  cursors own their collection and deep-copy it (clean-dev: no double standards).

### A1: A's remaining hole (blocker for A)

A's rule 8 moves a `let` captured at its last use into the closure as its own mutable state. It
also says a function is `Copyable` unless it owns such state. But `Copyable` is a property of a
*type*, and both closures have the type `fn() -> Int`:

```ista
const c = makeCounter(0)          # owns its moved `count`
const d = c                       # fn() -> Int: Copyable or not? The type can't say.
```

Re-entrancy gets in even without a copy:

```ista
fn makeQueue(cb: escaping fn()) -> fn() -> Int:
  let items = [1]
  fn next() -> Int:
    const first = items[0]        # borrows the closure's own state
    cb()                          # cb holds next (passed back in), and its call does items = []
    first
  next
```

No rule covers this. Rule 5 counts a call as a write only for closures that capture *by
reference*, and `items` is owned by the closure. This is the same class of hole as transients and
handles, now opened by a new feature. It shows A's structural problem: every aliasing feature needs
its own rule, and closing one channel can open another.

## 4. Can each improve the other?

### From A into B

- **B1 — built-in `for` loops don't go through a cursor.** This is A's rule 5 idea. In B the
  cursor's share is harmless, but lowering a loop over `Array`/`Map` to indices removes a closure
  allocation per loop, and it makes "a write in its own loop's body" a plain liveness check.
- **B2 — closures and results that hold a borrowed argument (B's main guarantee gap).**
  `fn wrap(xs: Array<Int>) -> fn() -> Int: fn(): xs.length()` returns a share of `xs`. The caller
  then writes `const f = wrap(ys); ys.push(1)`, and the push copies with no `clone` the caller can
  see. If `wrap` writes `clone(xs)`, the guarantee holds only on paper: the copy traces back to a
  library body. `iterate` is exactly this case (`xs.iterate()` held while `xs` is written). Adopt
  A's position: a borrowed parameter that reaches an escaping closure or the result must be a `let`
  parameter. That is B's own rationale for `let` ("the copy shows where it is caused").
- **Statement-scoped futures.** B already has them (`await all`). State them as one definition, as
  A's "scoped call" did, and not as a row in the table.

### From B into A

- **`Copyable` by `UnboundedSize`.** B's definition folds recursion in, lets an annotation on a
  type decide instead of a list of built-in containers, and needs no claim about the cost of a
  representation. It is simpler than A's cost-based list.
- **`readonly` in place of "natives that run no user code".** A's rule 9 names built-in containers
  and "std natives without a function parameter". A `readonly` claim on functions says the same
  thing as a property of the function, and it covers user code too.
- **Copy-on-write as a fallback.** Keep counting and uniqueness checks only where A's rules give
  up: a handle's state, a closure's owned state (A1), transients. Everything else stays statically
  owned. This is A with B's wall around the hard part, and it is the likeliest shape of a native
  runtime that ends up being sound.

### B's own issues to fix

- **B3 — rule 7 doesn't match the runtime, and contradicts B's own principle.**
  - `runtime.md`: "An async call holds what it was given until it ends (`Execution.given`)". So
    after a callee that "lets go at its first `await`" suspends, the caller's write still copies,
    with no `clone` written. Rule 7 needs the runtime to release given arguments at the first
    suspension; B says the runtime is unchanged.
  - Rule 7 is inferred, while `readonly` is "written, never inferred, so editing a body can't
    silently change what its callers must write". Rule 7's inferred bit has exactly that effect.
  - **Fix:** drop rule 7. `clone` is O(1), so it buys only a little noise. Or make it written,
    like `readonly`.
  - Related: row 3 says "live until the end of the block", but a stored future
    (`h->f = process(xs)`) outlives the block, and so may `xs` in an enclosing scope. Hold until
    the end of `xs`'s scope instead.
- **B4 — `readonly` costs more than it saves.**
  - It adds a fifth `Fn` parameter, a mark parameter `W` threaded through every higher-order
    function in the std, verification, and extern claims.
  - It relaxes only one thing: reads through `->` and of transients passed to a readonly call. That
    is exactly where `clone` costs O(1).
  - The flagship case doesn't even benefit: `computed.ista`'s `node->reads.some(…)` calls
    `bringUpToDate`, which writes through `->`, so it needs `clone` anyway.
  - **Fix:** defer `readonly` until code shows the noise matters. B's own principle ("imprecision
    is free") argues for the simpler checker.
- **B5 — `gives Writes: Shared = Shared` reuses the name of the prelude's `shared struct
  Shared<T>`**, and cites proposal 23, which defines no such set. Pick another name (for example
  `Writing`).
- **Hidden copies outside the stated exceptions.** Either list them as exceptions to the
  guarantee or close them:
  - constant-pool literals, copied on their first write (`let xs = [1, 2, 3]; xs.push(4)`; A's
    "built fresh at an owned position" fixes this);
  - values that cross to another instance through `spawn`;
  - B2.
- **Help readers locate the copy.** Have the editor mark a write that may copy ("shared since
  `clone` at line N"). B then reaches A's line-local cost model in the editor, with no language
  rule.

## ROOT CAUSES

1. **Rules versus a wall.** A puts soundness into rules spread over every aliasing feature (closures,
   handles, `&`, async, transients, iteration), so each new feature reopens the proof. A1 is the
   latest instance. B keeps the risky part, aliasing, behind one wall (copy-on-write) and lets the
   checker be wrong in the cheap direction only. For a language still growing features, B's shape
   lasts.
2. **"Visible" was never pinned down.** A reads it as "the copy happens on this line"; B as "a
   `clone` exists somewhere upstream". B2 and the library-body `clone` come straight from this.
   Settle the definition first. A useful one: "a copy is caused by a `clone` in this function or a
   `let` argument it passes". That points B at `let` for captured and returned parameters, and
   needs nothing from A's machinery.
3. **Explicit versus inferred is decided case by case.** B writes `readonly` because inference
   would let a body silently change what callers must write, then infers rule 7, which does exactly
   that. A had the same split with `escaping`, written, versus non-escaping lambdas, inferred. Pick
   one policy for every claim that callers depend on.
