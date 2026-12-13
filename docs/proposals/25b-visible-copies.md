---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write, in two stages: every heap value in one counted class with lazy counts, released at last use or, when its type may reach a disposable, at block end; one holder invariant over nodes, `clone` as an O(1) share marking each extra holder; two written parameter words, `mut` and `esc`; every other fact one inferred per-function summary over four named relations, with lambda summaries substituted at each call, computed over the whole program; `confined` as the written claim of "no ambient writes"; `&` one reference to a place, lends holding their containers; read before changing value semantics, `clone`, `&`, parameters, holders and counting, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, copy-on-write, clone, references, lifetimes, parameters]
---

# Proposal 25B: visible copies

**Motivation.** Today a write copies a value wherever something else still holds it (§7.2,
`docs/arch/definition.md` Places), so a reader can't tell what causes a copy. Making copies explicit
through static ownership (proposal 25A) takes a rule for every feature that can alias a value. This
proposal keeps copy-on-write as the runtime and makes the checker show where copies come from.

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone` written
in the source.** `clone` is an O(1) share, not a deep copy, and marks the *cause*; the copy is paid
at the first in-place write after it, on whichever side writes. The language server marks the
`clone`, and the paying write where the function's own flow shows it. Outside the guarantee: writes
copying bounded nodes (a struct's fields), so a recursive `&` walk down a shared
`struct Chain { v: Int, next: Chain? }` copies one node per step, unmarked; and building new values
(literals, spreads, slices, calls, §6.3's conversions). A wrong fact costs an unmarked copy, never meaning, except under a lend,
where it costs a panic at the lend's end (rule 7). Lowering's holds and let-gos are exact, and the
verifier checks them (rule 3).

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Stages

An implementation order:

1. **Runtime holders** (rule 3): one counted class, release by type, lazy counts. Keeps meaning.
2. **Places** (rule 7, with the widened `Summary` of rule 5 for its checks): `&` to an element or a
   handle's value refers to the place, the one change of meaning.
3. **Visible copies** (rules 1, 2, 4 to 6): parameter words and the checker's demands, which bring
   the guarantee. They come no earlier than places, since until elements and handle values are
   places, today's copy-in makes `m[k].push(e)` a copy event no `clone` could fix.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: ys.push below copies while xs still holds it; write clone(xs)
ys.push(4)
xs.push(5)

let zs = clone(xs)                # O(1): shares
zs.push(6)                        # copies here, caused by the clone above
print(xs)

fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))   # two holders leave: one clone

fn total(lines: Array<Line>) -> Int: …            # takes order->lines with no clone
fn rename(o: Order): o.owner->name = "x"          # writes a handle, not o's value: no word needed
fn store(esc o: Order, into: Archive): into->all.push(o)   # keeps o, never changes it
fn sorted(mut xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }   # changes xs; returning isn't keeping

batch.push(order)                 # push's x is esc: kept, never changed
log(order.id)                     # a read: no clone

const f = render(rows)            # render's async frame holds rows until it ends
await f
rows.push(r)                      # in place: the count dropped back to one

fn addLine(self: &Order, esc l: Line): self.lines.push(l)
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
```

## The model

Normative; every rule below is derived from it.

1. **Holders form a graph:** each node of a value has the holders that reach it. The runtime knows
   that graph exactly, by counts. Statically, a holder is a register or slot of the flow IR that the
   held-read predicate counts; every list of holders, of state the flow doesn't own and of code that
   may write a place, below, is examples of that one definition, not a second one.
2. **One flow analysis** over-approximates it statically: the held-read predicate, moved beside
   `flow-ir.ts`. Lowering runs it trusting no fact, so holds and let-gos are exact; the checker runs
   the same analysis with facts as permissions, so what it accepts is a subset of what the runtime
   does, *given sound facts*.
3. **Facts are summaries of the graph,** one per function, computed bottom-up over the whole
   program: packages are compiled together, so no boundary hides a body. They are the lifetimes
   analysis' existing `Summary`, over inputs (rule 5). Two are written, `mut` and `esc`: `mut`
   because it decides ownership at run time, and both because a signature, and a function type a
   value is stored as, must show them; every other fact is inferred. Each
   fact has one soundness line (rule 5): what the runtime could do that the fact must not hide. A
   fact may over-state what a function does, never under-state it.
4. **Generic opacity is pessimistic only.** A type parameter or `any(Trait)` may contain, share and
   reach anything. A value passing through a caller-chosen function is tracked by substituting that
   function's summary (rule 5), never by opacity.

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each shared
node on its path, at that node's width. A node of an extern value struct declared
**`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width; a path is written in the
source, so every other write copies a bounded number of nodes, recursive types included.

> A write is a **copy event** when it opens an unbounded node through a path on which some node has
> a second holder.

- **Opening** means making an unbounded node writable, here and in every rule: assigning into it
  (`x.items[0] = 1`), passing it or a place in it by `&`, a `&self` call on it, or passing it to a
  `mut` parameter (rule 4). Writes to bounded nodes, a plain struct's fields, open nothing.
- **Not opening:** reassigning a variable or a handle's field (`h->items = []`), which lets go of the
  old value; a write to a bounded field opens only the unbounded nodes above it.
- **Write** means open, reassign or remove; *open* is the one kind that can copy. Rule 2 speaks of
  openings, rules 6 and 7 of writes.
- `@UnboundedSize` says, as one fact, that natives change the struct's values in place and that
  their width has no bound; only the two together exist, and `String` carries neither. `lifetimeOf` reads it from the type table; the `array` and `map`
  roles, which literals and indexing need, stay separate.

### 2. The holder invariant

> A write opens a node with two or more holders only where all but one of them came from `clone`.
> At most one holder of a value leaves a flow without `clone`.

- **Holders**, the one definition (the model, point 1), as a table; every rule cites it. A place
  passed by `&` is the same storage, not a second holder. Two holders count against each other only
  when their types *may share* (rule 5).

  | Holder | Ends | Other code reaches it |
  |---|---|---|
  | a variable | at its let-go (rule 3), and not before the last closure capturing it ends | no, unless captured |
  | a captured `let`'s cell | when the last closure capturing it ends; a lambda storing its argument there keeps it | yes, to code holding a closure over it |
  | a part of a local composite | when its composite ends | as its root |
  | a `&` parameter's place | flow-local between waits and calls that may write it other than through that `&` parameter itself (rule 6); at those points and at the exit, it is the caller's | at those points |
  | a call in progress, a plain parameter | when the call ends | no |
  | the result | handed to the caller, which tracks it through the summary (rule 5) | as the caller's |
  | a future or async frame | where the flow awaits it to its value or releases its last holder of it, unless it escapes; a `select` ends only the futures its own cases made, so a named future losing one lives on (§15.4) | yes, while running |
  | the sequence a `for` or comprehension iterates | when the loop ends (`for (k, v) in m: m.delete(k)` asks for `clone(m)`) | as its source |
  | a read through `->`, of a transient or of a capture | at its last use | yes |
  | a handle's state (any handle's, an input's or one the function created), a transient, a context constant, a global, an `esc` argument kept there | at no point the flow can see (**kept**): handle state is let go only by reassignment or removal, never when the handle dies | yes |
  | a constant, the constant pool, a pinned result (rule 3) | never: pinned | yes, read-only |


- **At most one holder leaves:** the holders that leave the function, kept or in the result, are
  counted on the state at each wait and at the exit, not at each store, so an in-place `swapAt` or
  `reverse` over a `&` parameter's place asks for nothing. `(xs, xs)` and pushing `o` twice into a
  returned `batch` need `(xs, clone(xs))` and `batch.push(clone(o))`. An `esc` argument the callee's
  summary keeps only in its `&` arguments' places becomes a part of those places' roots, flow-local
  when the root is: `seen.push(o)` into a local `seen` is a part of `seen`, like `[o]`. Two holders
  of one value inside the flow's own composites count as two: opening it through one while the other
  lives is a copy event. A value leaving a flow shares nodes only through `clone` or a relation its
  summary names, which lets the receiving flow trust "one holder"; `let (l, r) = xs.partition(p)`
  stays free.
- **State the flow reads but doesn't own** (any holder the table marks as reached by other code) kept, or passed to a callee that may keep it,
  is a second holder leaving, so the flow writes the `clone`. Through the result it is a relation
  instead, to the input part it was read from (`c->items` for `fn items(c: Cart) -> Array<Item>:
  c->items`): the caller that opens the result, or holds it across code that may open that part,
  writes the `clone`, so it sits in the flow whose write pays, and a caller that only reads pays
  nothing. A function value is checked where it leaves a flow (rule 5), while its body is still
  seen: it may return only parts of its parameters' values, never state read through `->`, a
  capture, a cell or a global, so a lambda returning state it reads writes the `clone` inside it. A
  result of unseen code is then trusted as far as its parameters go: `let rows = src.load();
  rows.push(r)` asks for nothing.
- **A `clone` counts only while the value it shares keeps another holder:** a `clone` at its
  source's let-go counts for nothing and gets the "unneeded" warning, so `let a = clone(xs)` at `xs`'s
  last use, then `let b = a; b.push(1); print(a)`, is an error at `let b = a`.
- **The demand** is made on the line where the extra holder appears, and the quick fix inserts
  `clone` there. While an extra holder lives, the flow may not open the value, nor stay live across
  **code that may open it** (rule 6).
- **Generic bodies** are checked once (§8.1), so a type parameter counts as *containing* an unbounded
  node, and generic code writes `clone` where `T` might be an array, at O(1). A `clone` the analysis
  finds unneeded, or of a handle, is a warning outside generic code.

### 3. Runtime holders: one counted class

Stage 1, and the base of the rest.

- **One counted class.** Every heap value not behind a seam is counted: `lifetimeOf`'s `inPlace`
  class joins `counted` (`definition/tables/type-facts.ts`), and today's sticky shared mark
  (`Lifetimes.#shared`) goes, so one mechanism answers "may this write happen in place".
- **Release by type.** A variable, or a `mut` or `esc` parameter, whose type may reach a disposable lets go at its block's end, as today (§16), since
  `dispose` is observable and guards rely on block scope (`const cleanup = onExit { … }`, a lock, a
  lease). Every other variable lets go at its last use, which includes the last use of every borrow
  and lend taken from it. The checker mirrors it; the error for `let more = jobs; more.push(next());
  print(jobs)` on an `Array<Future<…>>` offers `clone(jobs)` or `drop jobs`, naming why `jobs` lives
  to its block's end. Such a variable passed to a `mut` parameter at its last use still holds the value, so
  that call copies. **Handing over at the last use** is a move even for such a type when the receiver
  is released no earlier:

  | Receiver | Release |
  |---|---|
  | a `let` or `const` in the same block | at the source's place in the block's release order (§16) |
  | one in an enclosing block, or the function's result | later, never earlier |
  | a reassignment of the same variable | where the variable's next value is released |
  | a `mut` argument at its last use, when the same statement reassigns that variable from the call's result (`x = g(…x…)`) | at the callee's end, inside the same statement, a narrow change of order accepted, since the reassignment would release it there anyway |
  | a `mut` argument at its last use in a tail call, `return g(x)` or a body's last expression `g(x)` | at the callee's end, the same narrow change of order |

  So `reduce`'s `result = f(result, item)` copies nothing, and `let b = a;
  b.rows.push(r)` stays legal after `Batch` gains a `done: Future<Unit>` field. A plain parameter is
  borrowed: the call in progress is the holder, and the
  parameter is never at a let-go of its own, so passing it on to a `mut` parameter always needs
  `clone`.
- **One predicate for "may reach a disposable": not `Inert` (§7.4),** the spec's own definition, so
  `T: Inert` lets go at its last use; the checker's answer, an `inert fn` included, is
  carried into the Definition as a function type's `Send`, and `lifetimeOf` reads it.
- **Lazy counts.** A value carries a count only once it is shared: the first second holder installs
  it, a let-go decrements it, and at one it is dropped. A never-shared value pays one check per
  let-go. The count is a field reserved on every counted node, so nodes keep one shape, replacing
  today's `WeakMap` counts.
- **Pinned holders.** The constant pool, constants and `json.encode`'s memo (`WrittenJson`) pin their
  values: a pinned count is never dropped, so `let p = ORIGIN; p.x = 1` copies and the constant stays.
  A pinned result is state the flow doesn't own (rule 2). "No count" means exactly one holder on
  every creation path, natives' `adopt` and snapshot restore included. Literals reaching an
  unbounded node are built fresh.
- **The same machinery as disposables.** Counted values already have exact let-go on every path
  (register overwrite, block exit, unwinding, captures, async frames, natives); the widened class
  reuses it, its snapshot restore and its Definition verifier balance, which is extended so a
  borrowed register is read only while its source still holds on every path. A disposable's count
  must reach zero to run `dispose`, so §16's cycle rule applies to values reaching one; any other
  value needs its count to read one, never zero, so handle graphs stay legal.
- **Async frames** hold their by-value arguments until they end.
- **Handle state** is not counted through its handle (`lifetimeOf`: behind a seam), which is why the
  holder table (rule 2) keeps it for good: `fn wrapped(): const box = new Shared<…>{…}; box->value`
  writes `clone(box->value)`.
- **Snapshots** keep the sharing of every node that carries a count, so a `clone` before a wait
  stays O(1) across a commit.
- **Test builds** give each hold a token, released by its let-go, and record its cause, passed to
  each child a node copy shares: `owned()` fails when it copies an unbounded node with more than one
  live holder not made by `clone`.

### 4. Parameter words: written, because signatures must show them

A parameter says two independent things about the argument's own value: whether the callee may
**change** it, and whether it may be **kept** after the call.

| Written | Changes its own value | Kept after the call |
|---|---|---|
| `o: T` | no | no |
| `mut o: T` | yes | no |
| `esc o: T` | no | yes |
| `mut esc o: T` | yes | yes |
| `o: &T` | the caller's place (§7.3); takes no word | no |

- **Copy facts only.** Writing a handle reachable from a parameter changes no value, as §7.1's
  immutability stops at handles, so it needs no word: `fn rename(o: Order): o.owner->name = "x"` and
  `inbox.send(m)` compile as they are, and the summary (rule 5) tracks such writes.
- **`mut`** lets the callee change its own holder of the value: a copy event at the caller when the
  caller still holds the value, none when it passes its let-go (`sorted(zs)` sorts in place). §6.1's
  "a by-value parameter can't be changed or passed by `&`" holds for plain parameters only.
- **`esc`** means reachable after the call by anything but the result: kept, by rule 2's holder
  table (a handle's state, a transient, a context constant's state, a `&` parameter's place after
  the call, a closure that outlives it, a cell).
  Returning a parameter or a part of it is not keeping it, and a closure in the result *is* the
  result, related to the values it captures through the input "the closure itself", so `iterate`
  needs no `esc self`. Its own results follow rule 2, so `iterate`'s lambda returns
  `clone(self[position])`, an O(1) share per step, since a capture is state the cursor's caller
  doesn't own. A plain parameter kept is an error whose
  fix writes `esc x`, or `clone(x)`.
- **`esc` on a function-typed parameter** means *called after the call*, the result included: a
  closure in the result capturing a plain function parameter needs `esc f`, since calls through
  the returned closure come after the call. It says nothing of values, which the function's own
  type's words carry (below).
- **Destructured parameters** (§6.1) take one set of words, written before the pattern, for every
  part it binds (`mut esc Point{x, y}`).
- **For value types** (structs, tuples, enums, arrays, maps, type parameters, and unions with a
  value-type member): adding a field to a struct changes no signature. Primitives, handles, futures,
  and optionals and unions of them take neither word, since keeping or sharing them never copies; a
  function type takes `esc` only. Only the `clone` demand depends on the type: it arises only where
  a value *contains* an unbounded node, or is a type parameter; a lambda, which is no signature,
  keeping a parameter of another value type writes nothing.
- **Checked against the body,** and claimed by natives: `push`'s `item`, `op_setIndex`'s `value` and
  a map's new key and value are `esc`; `.ista` functions such as `put` and `send` have them checked.
- **A function type's words mean what they say, everywhere:** `fn(T)` is a function that neither
  changes nor keeps its argument, as a plain parameter, a stored type or an alias. A lambda that keeps
  its parameter where `fn(T)` is expected keeps a plain parameter, so it writes `clone` inside itself:
  `xs.forEach(fn(x): archive->all.push(clone(x)))`, an O(1) share in the caller's own code. A
  callback that changes what it is given must be allowed by the declared type,
  `reduce(mut initial: A, f: fn(mut A, T) -> A)`, since the higher-order function is compiled once
  and its own parameters are borrowed. A lambda's parameter takes its words from the expected type's
  item, or writes them (`fn(mut acc, r): …`).
- **Captured, a `mut` parameter is a cell,** as a captured `let` is (§6.4). §7.1's warning for a
  `let` never changed covers a `mut` parameter never changed nor handed over to a holder that changes
  it, and one for an `esc` parameter never kept; words a lambda inherits from its expected type are
  never warned about; `drop` (§16) applies to `mut` and `esc` parameters, which hold their values.
- **What the caller pays:** a `mut` argument the caller still holds afterwards needs `clone`, unless
  the callee opens that parameter only through calls to its function parameters and the lambdas
  substituted at this call open nothing there (`xs.reduce(seed, fn(acc, x): acc.concat([x]))` keeps
  `seed` unshared); `mut` still declares what the body may do; an
  `esc` argument is a kept holder (rule 2), so the caller needs `clone` when it later opens its
  variable, or stays live across code that may open the kept value, while the kept holder lives:
  `slot.put(order); order.lines.push(l)` asks for `slot.put(clone(order))`, and `batch.push(order);
  log(order.id)` needs nothing.
- **For an async function,** "the call" lasts until its future ends.
- **Function types record both words** before each item, as `Fn`'s `Args` records `&T` (§6.4):
  `fn(mut A, esc T) -> A`. A function doing less with its argument fits where one doing more is
  expected, through §6.4's wrapper: plain ≤ `esc` ≤ `mut esc`, and plain ≤ `mut` ≤ `mut esc`. A
  witness may do less than its requirement.
- `mut`, `esc` and `confined` are contextual: keywords only before a parameter, a parameter's type
  item or a function head, so identifiers with those names stay legal. None tells overloads apart
  (§6.3).

### 5. Summaries: the lifetimes analysis' `Summary`, widened

The facts are the `Summary` the lifetimes analysis already computes (`checker/rules/lifetimes/
summaries/summary.ts`), not a second model. It is stated over **inputs**, not just parameters:
parameters, captures and captured `let`s' cells, the closure itself, globals (context constants,
transients), what a handle watching values may give, the results of invoking a function input, and
the parts of any of these, read inside a value or through a handle. 25B widens its relevance from
values reaching a disposable to every heap value, and adds one item, **opens**: the input parts
whose unbounded nodes the function may make writable. A summary is a least fixpoint of "may"
items, and one consequence of the flow analysis refines it: **a relation ends where its holder lets
go.** A result or *gives* relation to an input part ends when the flow writes that part's holder
with no wait in between so that it no longer holds the value, by the flow's own relations: a
reassignment to a value not holding it, or a removal (`s->contents = [...s->contents]` still holds
every element, so nothing moves); the value then *moves*. A move is a relation kind of its own,
*moved from P*, never a deletion: relative to `P` after the call the result counts as fresh, while in
the caller it still shares with every holder the caller took of `P` before the call, so every item
stays a "may" and the fixpoint stays monotone. Composed into a caller's summary, it stays *moved
from P*, never plain fresh, so a recursive `drain` over `popAll` keeps the link. Where the analysis
can't see a path that hands a value out, it is a std claim: `Slot.take` settles waiting futures
through `_servedOnce`, reached by a `WeakRef`, so it claims `@Takes` for its *gives*; `Slot.read`
hands out a value the slot keeps holding, which the default relation already says. `const ps = inbox.pending(); const m = await
inbox.receive(); m.lines.push(l); print(ps)` asks for `clone`, since `ps` took the message before. So the std's `take`, which
reads `self->contents[0]`, reassigns `self->contents` and settles its future with the value, gives a
value no longer held by the slot, and `const m = await inbox.receive(); m.lines.push(l)` asks for no
`clone`, while `s.push(o); let y = s.pop() ?? Order{}; y.lines.push(l); print(o)` still does, since
`o` holds it. Natives, which have no body, claim the same with `@Takes`.

**Four relations, named once,** by type, and cited by name everywhere:

| Relation | Means |
|---|---|
| *contains*(T, U) | a value of `T` can hold a value of `U` by value: through fields, elements and variants, not through a handle |
| *may share*(T, U) | values of `T` and `U` may share a node: some unbounded-node type is *contained* by both, comparing types after every conversion §8.1 doesn't rebuild a value for (a literal type to its base, a function's sendability erased, and any other it leaves as it is) | (symmetric, so a wrapper and a sibling count) |
| *reaches*(T) | the handle types a value of `T` can reach, through handle state too: `type-facts/relations.ts`, at its declaration grain |
| *may alias*(H, K) | two handles may be one: `relations.ts`' declaration grain refined by unifying type arguments, type parameters counting as wildcards |

A type parameter or `any(Trait)`, at any depth, *contains*, *may share* with and *reaches* everything.

**What each item means for copies**, with its soundness line:

| `Summary` item | For copies | Soundness line |
|---|---|---|
| *opens* (new) | which input parts the function may open; for a parameter, `mut` writes it | a missed opening is a copy event the caller didn't see coming |
| effects | an input kept in another: in the result, a `&` argument's place, a handle's state, a global, a cell; `esc` writes whether, the effect where (natives: `@Keeps`) | a missed effect is a holder that outlives the flow unseen |
| result, gives | what the result, or a future's value, may hold of each input: nothing (fresh), parts below fresh top nodes, or the input itself | a missed relation is a holder the caller doesn't see |
| reassigns, effects on parts read through a handle | handle state written, named by the input part it is reached from, with its type | a missed write opens a node a caller holds a read of |
| calls, access, unseen | which function inputs it calls, and what code it can't see may reach | unseen code is assumed to do everything its access allows |
| conversions | witnesses of an `any` its instantiation names, checked at each call or lifted to its callers | an unchecked witness is unseen code |

- **Inferred, bottom-up, over the whole program** (packages are compiled together), recursion as the
  least fixpoint starting from the summary that does nothing (`emptySummary`), since every item is
  a "may". A caller's error names the opening, keep or write in the callee that causes it.
- **Ambient writes are typed.** A write to a global, a cell the function didn't create, or a handle
  reached from no parameter is an effect on that input, with its type, so a call writing a counter
  cell or an audit log doesn't count as writing a cart's items: *may alias* decides, as for writes
  through parameters.
- **Substitution follows `calls`.** A plain function parameter may only be called, or passed on to
  another plain function parameter, directly or through a lambda that captures it and only calls it;
  storing, returning or capturing it in an outliving closure needs `esc f`. So "only called" is
  syntactic, and a refactor moving a callback into a struct field (a stored type) asks for its words
  there. A plain function parameter has no summary of its own: the summary names its invocations, and each call substitutes the summary of what it passes
  (a lambda judged where it is written, one bound to a local `const`, a named function, or a wrapper
  lambda `fn(x): f(x)` that only calls its capture). So `orders.map(fn(o): o.lines)` has a result
  from `orders`' elements, `rows.map(fn(r): r.total)` a fresh one. Substitution carries results,
  writes and openings; keeping is no part of it, since a function type's words already say whether
  a callback keeps (rule 4). Inside the higher-order function's own body, a call to a plain function
  parameter keeps nothing it is given and opens only what its type's `mut` items allow; its writes
  and results are those of unseen code with that type, so `f(c->items)` holds `c`'s state across a
  call that may write it, and asks for `clone`, as the stress examples say. A trait's
  witnesses are substituted the same way, per instantiation, through conversions: `n->edges.sort()`
  uses the element type's `compare` summary.
- **One rule for code whose body isn't seen at the call:** a stored function value, `any(Trait)`
  without a claim, or a pack item is unseen code, judged by what its declared type states (its
  parameter words; plain function parameters excluded, as above) and otherwise assumed to do everything its
  access allows.
  Wherever such a value stands in for a known function, it must fit that function's summary:
  - **mocks** (§18): `mock(target, replacement)` checks at its call that the replacement does no
    more to the call's arguments than the target does, comparing only the items relative to
    arguments (openings, keeps, result relations), since the two summaries name different globals
    and captures. Its other writes count only where they write handle state (`->`), and are allowed
    where, by *may alias*, they reach only handle types private to the `testing` module or to test
    modules (`_Clock`, `_Inboxes`), so `mock(time.at, clock.at)` and a `FakeQueue`'s `send` fit. `Mock` records `clone`d arguments, and
    the std's fakes keep clones (`FakeQueue` stores `clone(message)`), an O(1) share that counts as
    a `clone` holder, so a recorded or faked call never makes a later write of the argument an
    unmarked copy;
  - **a function value leaving a flow** (stored, returned, captured by an outliving closure) is
    checked there, with its body still seen: it returns input state only through its parameters,
    and where a named function doesn't (a getter returning `c->items` stored as a `fn(Cart) ->
    Array<Item>`), the quick fix wraps it where it leaves, `fn(c): clone(items(c))`, rather than
    changing its body,
    and is judged afterwards by its declared type's words, so `fn listen(bus: Bus, esc f: fn(esc Array<Int>))` must
    write the inner `esc`, and a keeping lambda doesn't fit a plain `fn(T)` there;
  - **packs** (§8.1): a pack standing for a function's arguments carries their words, as `Args`
    does, and a forwarding wrapper's own `...args: A` takes its items' words (`logged`); one stored as values (`Array<A>` in a recorder) keeps its items, so it stores clones.
- **Host externs** (§17) get a fixed summary, since the host gets copies (§17.4) and never holds a
  language value: they open, keep and write nothing, and their result is fresh.
- **`confined` is the written claim of "no ambient writes":** `confined fn f(…)` makes the body an
  error if it writes any input other than its parameters and their parts. A trait requirement
  declared `confined` binds every witness, and a call through `any(Trait)` to it is confined; §8.4's
  requirements aren't, since a computed index or text may track reads through a transient
  (`examples/FormBuilder`). Without the claim, the fact is inferred like any other.
- **A call's result** is a holder of what its relations name: a handle among its fresh top nodes
  counts as created by the caller, so a function that creates its own inbox (`Inbox.create`, `Slot`,
  `holder()`, `onExit`) and writes it writes no ambient input; a handle related to a parameter counts
  as reached from that argument, so a getter (`o.cart().clear()`) writes through `o`; any other
  handle is a global input, so `clearCart(current())` writes one.
- **A call is atomic to its caller:** its summary is unordered, so no rule interleaves a callee's
  effect with the caller's own steps. A lambda storing its argument into a cell of its enclosing
  function keeps it, and writes `clone`: `xs.forEach(fn(x): byId[x.id] = clone(x))`, where the
  equivalent `for x in xs: byId[x.id] = x` needs none, being ordered in one flow. A function writing
  the transient its own outermost call made (a memo, §7.1) writes a global only for its own
  recursion.
- **Natives** take the result relations `nativeSummary` derives (a handle result holds its
  arguments; a factory with no arguments is fresh), with one refinement: a native whose *declared*
  result type is `@UnboundedSize` has a fresh top node, its elements parts of its arguments, so
  `xs.slice(1).push(x)` needs no `clone` (a generic `first()` returning `T` is an element, not
  fresh). They state the rest by claims: the parameter words, `confined`, `@Keeps`, and `@Takes`
  for a native returning what it removed. The
  `json.encode` memo belongs to the natives that read and fill it (`_written`, `_remember`): their
  summaries relate their results to a global input, the memo, which pins it (rule 3), and
  `json.encode`, written in `.ista`, clones the pinned result before returning it.

### 6. Code that may write a place

Derived once, from the flow analysis and the summaries; rules 2, 4 and 7 cite it. Rule 2 asks
whether it may *open* the place, as does rule 4's caller cost, and rule 7 whether it may *write*
it (rule 1):

- a call that may write the place: one taking it through a `mut` or `&` parameter; one whose
  summary writes an input part, through an argument or ambient, whose handle *may alias* the place's
  handle, or which is the place's global or cell;
- a release (reassigning, `drop`, a block exit, a temporary), judged as the call `dispose(x)`;
- the flow's own write of it;
- a wait (`await`, a `select`), since other executions run during one.

These are the cases the held-read predicate counts; lowering uses it trusting no fact.

### 7. `&` refers to the place

Stage 2. §7.3 changes: `&` on a variable, a field path, an element of an `@UnboundedSize`
container or a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`) is a reference to
that place. The callee changes it in place, and code reading the place during the call sees the
change, as `&` to a variable does today. The copy-in and write-back of elements and handle values go.

An element or a handle's value lives in a slot its container can move or remove, so while one is
passed by `&` (**lent**):

> Nothing the call runs may write the lent place by any path that overlaps it: open it, reassign
> it, or remove it.

- **Overlap** is by path: two paths overlap when one is a prefix of the other, element steps always
  overlapping, and two paths through handles that *may alias* compare by the path after the handle.
  So `f(&p.a, &p.b)` is fine; `swap(&a[0], &a[1])`, `f(&xs, &xs[0])` and `f(&u->cart, &w->cart)` are
  errors. No two `&` of one call overlap, replacing §7.3's "one variable may be passed by `&` twice".
- **Arguments are evaluated first,** then the lend starts: it finds its slot (a missing key panics, as
  `op_index` does), opens the path by copying each shared node down to the slot, and holds every
  container on it.
- **What the call runs** is judged by rule 6 with the callee's summary: no other `&` argument, and no
  lambda capturing a place, overlaps the lent path; by-value arguments are holders like any other,
  evaluated before the lend starts, so `m[k].push(m[k][0])` is governed by rule 2; the summary may write through no argument, the lent one
  included, a handle that *may alias* one holding the lent root (`store->cart.checkout(store)` is an
  error; such back-reference lends are rejected by design; `n->edges.push(m)` and a comparator-driven
  `n->edges.sort()` write through no such argument, so recursive handle graphs mutate as today); and
  where the root is one other code reaches, by rule 2's holder table, the callee writes no ambient
  input that *may alias* it. A root reachable by this flow alone (an uncaptured
  local not passed by `&` to a running async call) needs only the overlap check, so
  `orders[id].ship(outbox)` lends even when `ship` logs to a context constant.
- **A lend rooted at a `&` parameter, or into a function parameter,** is checked at each caller,
  where the types are concrete and the passed lambda's summary is known: `updateAt(&m, k, f)` calling
  `f(&m[k])` lends to its function input, so a caller passing a lambda that writes an aliasing
  input is an error, and `updateAll` calling `updateAt` inherits the fact through substitution.
- **No lends to async functions,** as today. A function passing a `&` parameter on to an async call
  has that effect in its summary, and a caller lending a place into that parameter is the error,
  so a sync function passing its `&` variable to an async call stays legal, as §7.3 allows.
- **The lend's holds** make a write the checker missed copy the container instead of moving the slot
  under the reference, so no reference dangles. Writes through the lent reference open from the root
  like any other write, the holds of every lend active on the path not counted (a nested lend, as
  `orders[i].addLine` lending `&self.lines`, included), so a container shared during the lend (a
  callee keeping `clone(state->orders)`) copies before the write instead of changing under the
  `clone`; the path is bounded, so this costs a few count reads per write. When such a write copies
  a container on the path, the lend's holds move to the new nodes and its slot to the new container,
  so the end check follows it. There is one write path.
- **At its end,** the lend finds its slot again from the root, and panics if it no longer holds the
  node the lend last stored there; a reassignment through the `&` or a copy-on-write copy stores a new
  node, which the check follows. The check stays in production, turning a callee's writes lost to an
  orphaned node into a panic instead of silent data loss.
- **Releases run when they happen,** as through `&` to a variable.
- **A user `Indexable`'s element has no place:** `&g[i]`, `g[i].f()` for a `&self` method, and an
  assignment that opens an unbounded node through it (`g[k].items[0] = v`) are errors whose fix
  writes `let e = clone(g[i]); e.f(); g[i] = e`. Assignments that open no unbounded node (`g[k].x =
  v`, `g[k] += 1`, §10.2) stay.

### 8. Externs and natives

No body can check a std native, so its claims are trusted, as `@Keeps` is (§5.5): `@UnboundedSize`
on an extern value struct; `mut` and `esc` on its parameters; `confined`; `@Keeps`; `@Takes`, also
on `.ista` std functions whose hand-out path runs through a `WeakRef` (`Slot.take`). Host
externs
(§17) take none: their summary is fixed (rule 5). One more claim is trusted with no annotation: a
native whose declared result type is `@UnboundedSize` returns a fresh top node (rule 5). Test builds'
token assertion covers natives' results too, so a native returning a cached array is caught. The `&` natives of an `@UnboundedSize` struct (`push`, `op_setIndex`,
`delete`) write through their `&` parameter only, the `dispose`s of what they release added per
instantiation.

## Worked example: prelude signatures

```ista
fn map<T, U>(self: Array<T>, f: fn(T) -> U) -> Array<U>          # result: fresh, below it f's result
fn filter<T>(self: Array<T>, keep: fn(T) -> Bool) -> Array<T>    # result: fresh, from self
fn find<T>(self: Array<T>, f: fn(T) -> Bool) -> T?               # result: from self
fn reduce<T, A>(self: Array<T>, mut initial: A, f: fn(mut A, T) -> A) -> A   # callbacks may change acc
fn sort<T: Comparable>(self: &Array<T>)                         # writes through self only
fn Inbox.create<T>() -> Inbox<T>                                # result: fresh, a new handle
ista fn send<T>(self: Inbox<T>, esc message: T)                 # inferred: writes through self only
confined extern fn push<T>(self: &Array<T>, esc item: T)         # keeps item in self's place
confined extern fn op_setIndex<K, V>(self: &Map<K, V>, esc key: K, esc value: V)
```

## Stress examples

Normative: each line's verdict is part of the proposal, and prose that disagrees with one is wrong.
They are the prototype's test oracle, with expected diagnostics, each from a review round:

```ista
let (a, b) = pair([1]); a.push(2)                      # fine: pair returns (xs, clone(xs))
batch.push(o); batch.push(o); return batch             # error: write batch.push(clone(o))
let seen = []; seen.push(o); seen.push(o); seen[0].lines.push(l)   # error at the second push (o made here)
const big = orders.find(isBig); orders.push(o); print(big)   # fine: big holds an element, not orders' node
slot.put(order); order.lines.push(l)                  # error: write slot.put(clone(order))
const items = cart->items; outbox.send(m); log(items)  # fine: send writes through an Outbox only
const items = h->items; await x; log(items)            # error: write clone(h->items)
const items = itemsOf(h); await x; log(items)          # error alike: extracting a getter changes nothing
for o in state->orders: await ship(o)                  # error: write for o in clone(state->orders)
const ps = inbox.pending(); ps[0].lines.push(l)        # error: pending takes the messages and keeps them again
state->cart.reset(state)                               # error: reset writes through state, which may alias the root's handle
f(&u->cart, &w->cart)                                  # error: the handles may alias
clearCart(current())                                   # fine, but the caller writes a global input
listen(bus, fn xs: archive->last = xs)                 # error unless listen's f is fn(esc …)
updateAt(&m, "a", fn(v): { m = [:]; v.push(1) })      # error: updateAt lends to f, which writes m
const f = render(rows); select: case await f: … case await time.delay(1s): …; rows.push(r)   # error: f may live on; offers drop f after the select
let active = users.filter(isActive); active.push(a)    # fine: filter's top node is fresh
let ls = orders.map(fn(o): o.lines); ls[0].push(l); print(orders)   # error: ls holds orders' lines
rows.reduce([], fn(acc, r): { acc.push(r); acc })       # fine: reduce declares mut initial
const lease = acquireLock(a); await record(lease); debit(a)   # fine: lease held to block end
let p = ORIGIN; p.x = 1                                # fine: pinned, the constant stays
n->edges.sort()                                        # fine: sort writes through self only
fn fold<T, A>(xs: Array<T>, mut acc: A, f: fn(A, T)) -> A: { const first = acc; f(acc, xs[0]); first }   # fine: fn(A, T) neither keeps nor opens acc; warning: mut acc never changed
fn each(c: Cart, f: fn(Array<Item>)): f(c->items)      # error: f is unseen code and may write c's state while holding it; write f(clone(c->items))
xs.forEach(fn(x): archive->all.push(x))                # error: the lambda keeps its plain x; write clone(x)
swapAt(&xs, 0, 1)                                      # fine: holders counted at exit, not per store
const items = cart->items; rows.map(fn r: r.total); log(items)   # fine: the lambda writes nothing
```

## Why

- **It fails safe where it can.** A wrong fact costs a copy, and a lend's holds copy a container
  instead of dangling; lowering's holds are exact and verified.
- **Two written words, one summary.** What a signature must show is written; everything else is the
  lifetimes analysis' existing `Summary`, over inputs and four named relations, with one
  substitution rule and one rule for code whose body isn't seen.
- **One invariant.** A node's extra holders come from `clone`, and one holder at most leaves a flow
  without it.
- **One machinery.** Every heap value is counted by the disposables' machinery; only values actually
  shared pay for it.
- **Little to write:** `clone` where a second holder is made, `mut` and `esc` where a parameter's
  value is changed or kept, and `confined` only as a claim.

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, or that leaves a
  flow beside another, not made by `clone`, is an error on its line.
- A value written in place stops being copied once its other holders let go.
- Code that holds handle state across a wait writes `clone`, even when it only reads it, since
  another execution may write it meanwhile: `for o in clone(state->orders): await ship(o)`.
- A parameter's own value is read-only by default: a function changing it says `mut`, and one
  keeping it says `esc`, for every value type.
- Editing a function's body can change what its callers need, since summaries are inferred over the
  whole program; the error names the callee's line.
- A disposable-reaching variable passed to a `mut` parameter copies, since it holds the value to its
  block's end.
- Adding a field that may reach a disposable (a future, a plain `fn`) to a struct moves its variables
  from last-use to block-end release; a hand-over at the last use stays a move (rule 3), and only a
  value kept alive to the block's end alongside a second holder asks for `clone`, the error naming
  the field and offering `inert fn` for a function field.
- `orders[id].ship(outbox)` on a root other code reaches (`state->orders[id]`) is an error when `ship`
  writes an ambient input that may alias it; the error offers `let o = clone(state->orders[id]); o.ship(outbox);
  state->orders[id] = o`.
- `&` to an element or a handle's value changes it in place; overlapping `&` in one call, by path or
  through handles that may alias, and an argument whose summary writes through a handle that may alias the lent root's are errors. `&` to a user
  container's element, and assignments opening an unbounded node through one, are errors.

## Spec changes

- §6.1: `mut` and `esc` as contextual parameter words for every value type; a by-value parameter
  changed or passed by `&` only when `mut`; a `&` parameter takes no word; the error for keeping a
  borrowed parameter offers `esc` or `clone`. §6.3: overloads. §6.4: `Args` items with `mut` and
  `esc`, and their fitting. §2.2 and the cheat sheet: `mut`, `esc`, `confined`.
- §7.2: copy events, the holder invariant, `clone` as the cause, summaries. §7.3: one `&`; lends,
  overlap by path and through aliasing handles, the lend's start, holds and end check; the async
  ban; user containers' elements. §10.2: an element of `Array` and `Map` is a place, no longer read
  with `op_index` and written back.
- §8.2: requirements written `confined`. §9: `confined` beside the marks.
- §14: a snapshot keeps the sharing of counted nodes. §16: every heap value counted; release by
  type; pinned holders; the cycle rule only for disposables. §18: test builds assert the guarantee.
  §18: `mock`'s fit check and recorded clones. §8.1: a pack of a function's arguments carries their
  words. §5.5: `@UnboundedSize`, `@Takes`; §16: a relation ends where its holder lets go, so a removed
  value moves. §17: host externs' fixed summary; std natives claiming `confined`,
  `mut` and `esc`.
  §19: `clone`, stated up front as an O(1) share.

## Implementation notes

- **Stage 1:** `lifetimeOf`'s `inPlace` class joins `counted`, reading `@UnboundedSize` and a function
  type's `Send` (a Definition format version bump); `Lifetimes.#shared` goes; codegen's `holders.ts`
  emits let-go at last use (borrows and lends included), or at block end for disposable-reaching
  types; lazy counts, pinned holders, test-build tokens and causes in
  `runtime/run/holders/lifetimes.ts`; the Definition verifier extended to borrowed registers;
  literals built fresh; the snapshot format keeps the sharing of counted nodes, which
  `snapshot/format.ts` drops today (a format version bump).
- **Stage 2:** the held-read predicate beside `flow-ir.ts`, the one flow analysis both lowering and
  the checker run; `checker/rules/lifetimes` widened to every heap value, computing the summaries of
  rule 5 bottom-up over the whole program, `Summary` gaining *opens*, typed writes and moves at let-go, with
  the four relations as one module (*reaches* being the declaration graph, `type-facts/relations.ts`); element place steps in the
  Definition (a format version bump); lends that open their path and hold its containers; the slot
  checks.
- **Stage 3:** `mut` and `esc` checked against bodies; the clone demands; `mock`'s fit check and
  recording clones; the language server marking a caller's paying write through a callee's `clone`
  effect, as well as the `clone` itself. The checker's time on the corpus and the sweeps is watched,
  since nearly every summary becomes non-empty.
- **Testing:** stage 1's exit runs fast-check generated programs twice, once copying on every write
  and once counted, and requires identical results, since a missed hold writes in place silently
  where the old sticky mark copied; test builds also audit a sample of in-place `owned()` calls
  against a walk of the node's referrers. Then the
  stress examples; then the test-build token assertion over fast-check
  generated programs, since a hole in a fact derivation is cheap to generate and silent otherwise;
  golden tests pin the std's summaries.
- **Migration:** `clone` across the std's `.ista`, the examples and the corpus; `mut` on functions
  changing a parameter's own value, `esc` on ones keeping it; `@UnboundedSize`, `mut`, `esc` and
  `confined` on the std's natives; `testing`'s fakes keeping clones; the prelude's `iterate` lambdas
  returning `clone(self[position])` through `_cursor`, and every `Iterable` witness alike; loops
  over handle state across waits iterating a `clone`.

## Left for later

- A mutable accessor for user containers (Swift's `_modify`), giving their elements places.
- A `confined` claim on function types, so a stored callback (an observer field, an `esc f`) can run
  under a lend on reachable state; until then, stored callbacks are unclaimable, and such a lend
  takes the value out and puts it back.
- Skipping holds for registers lowering proves unique, once the extended verifier covers it.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible; `clone` is an O(1)
  share marking the cause.
- Every heap value is counted with the disposables' machinery, and the sticky mark goes; counts are
  installed only once a value is shared; permanent holders pin; the cycle rule only for disposables.
- A variable lets go at its last use, or at its block's end when its type may reach a disposable.
- Three stages: runtime holders keep meaning; places bring `&` changing elements in place; visible
  copies bring the guarantee, no earlier than places; no stage waits on
  measurements, since no production code exists to measure.
- Two written parameter words, `mut` and `esc`, orthogonal copy facts, contextual, for every value
  type (handles, futures and primitives take neither), checked; `mut` is declared, never conditional.
- Packages are compiled together, with no boundary: every other fact is the lifetimes analysis'
  existing `Summary`, over inputs, inferred over the whole program, with no new syntax; `confined` is
  its written claim of "no ambient writes".
- `@UnboundedSize` stays written; recursive types aren't copy events.
- `&` is one reference to a place; overlap is by path and through aliasing handles; a lend opens its
  path and holds its containers; a user container's element has no place.
- Proposal 25A (ownership) is the alternative.

## Rejected and reverted, with reasons

Kept so that later reviews don't reopen them.

- **Package boundaries hiding bodies: removed.** Packages are compiled together, so the written
  forms and conservative defaults that existed only to cross a boundary go: cross-package result
  defaults, written `confined f` on function parameters, the signature-only reading of "only
  called", the std trusted as a special case, and the cross-package dead end for getters and
  factories.
- **One boolean fact per counterexample: replaced** by one per-function summary over four named
  relations with one substitution rule. Conditional `confined`, `confined f`, the handle-touch fact,
  "only called" and conditional `esc` were each a partial summary; the handle-touch fact counted
  reads, which made a comparator-driven `n->edges.sort()` an error.
- **"Reach" for four relations: split** into *contains*, *may share*, *reaches* and *may alias*. One
  direction of containment let wrappers and siblings slip past conditional `esc`.
- **Generic opacity used optimistically: removed.** A type parameter in a result counting as unable
  to hold a callback let `orders.map(fn o: o.lines)` copy with no `clone`; values through callbacks
  are tracked by substitution.
- **Two `&` through handles compared only by path: replaced;** handles that may alias compare by the
  path after the handle, as §7.3's handle rule did.
- **Merging `@Keeps` into the "kept" parameter word: rejected** (three times proposed). The parameter
  word says a callee *may* keep an argument, which is all a copy needs; `@Keeps` says *which handle
  parameter* holds which parameter, which §16's cycle analysis needs. It is the natives' form of the
  summary's effects.
- **`let` and `const` as parameter words: replaced** by `mut` and `esc`. They mixed writing and
  keeping, and `const` parameters reaching through handles would have meant something `const`
  locals don't.
- **`const fn` as the function-level word: rejected;** `confined` stays.
- **Parameters mutable by default, with a marker to promise read-only: rejected.**
- **`~`, `keep` and `escaping` for the "outlives the call" word: `esc` chosen.**
- **Letting go at last use for every type: reverted for types that may reach a disposable.**
  `const lease = acquireLock(a); const audit = record(lease); await audit; debit(a)` would release the
  lock before `debit`.
- **Three stages: merged into two.** Until elements and handle values are places, today's copy-in
  makes `m[k].push(e)` a copy event no `clone` can fix.
- **Unmarked functions keeping any argument: reverted.** Only `esc` parameters are kept.
- **Skipping holds for registers lowering judges unique, in stage 1: removed.**
- **Diagnostics only, with no `clone`: rejected.** It gives up the guarantee in the source.
- **Deferring user-written `confined` to a std claim: rejected.**
- **Removing owned parameters: rejected;** `mut esc` keeps them.
- **Counting only values containing an unbounded node, keeping the sticky mark for the rest: replaced**
  by one counted class.
- **Disposing at last use for disposables: rejected.** Guards are held only for their lifetime.
- **A runtime borrow count instead of static checks: rejected.** Errors would reach users at run
  time.
- **The `Effects` reshape of `Fn`, per-type and per-path `confined`, `isolated`, `op_modify`, and
  `replace`/`takeOut`/`swapAt`:** removed or left for later.
- **Deriving `@UnboundedSize`: rejected;** it stays written.
- **Flipping `confined`'s default (writers marked): rejected;** inference removes the burden instead.
- **`@Opaque let`, then `const` parameters, for "kept, never changed": replaced** by `esc`.
- **`mut` covering writes to handles reachable from a parameter: reverted.** It charged callers a
  `clone` for `rename(o)`, which only writes `o.owner->name`, and contradicted §7.1.
- **`esc` including "returned" and stores into local composites: reverted.** Returning is the result
  summary; a part of a local composite ends with it.
- **Conditional `mut`: reverted.** A higher-order function is compiled once and its parameters are
  borrowed, so a lambda changing what it is given would copy with no `clone` site.
- **`confined` forbidding every handle write: replaced** by typed writes in the summary, through
  arguments or ambient.
- **Parameter words scoped to types containing an unbounded node: replaced** by words for every value
  type, so adding a collection field breaks no signature.
- **"A `mut` parameter changed only through callbacks costs callers nothing", unconditionally:
  dropped;** its conditional form, judged by the lambdas substituted at a call, stays (rule 4).
- **Result facts written as `-> fresh T` and `-> from(a) T`: removed** (the human's choice: no new
  syntax); they are inferred. `@Fresh` and `@From` as std annotations: removed too, since
  `nativeSummary` already derives natives' result relations.
- **`clone` renamed: not taken.**
- **"The callee must be confined" for every lend: narrowed** to roots other code can reach.
- **A `select` ending a named future's hold: reverted.** A losing named future lives on (§15.4).
- **Parameter words on handles and futures: removed.** Keeping them never copies.
- **Restoring copy-in for user `Indexable` elements as sugar: not taken;** the human dropped copy-in
  so `&` has one meaning, and a mutable accessor is left for later.
- **Exporting inferred facts in a compiled package interface: not applicable;** no such interface
  exists, since packages are compiled together.
- **A second summary model in prose: replaced** by the lifetimes analysis' existing `Summary`, over
  inputs. The per-parameter tables missed captures, witnesses, typed ambient writes, host externs and
  wrapped callbacks, all of which that `Summary` already names.
- **Mocks and packs with no rule: replaced** by one rule for code whose body isn't seen at a call,
  checked wherever such code stands in for a known function.
- **Conditional `esc` (a keeping lambda fitting a plain `fn(T)`, charged at the call): reverted.** It
  gave `fn(T)` two meanings and decided keeping both in the higher-order body and at the caller; a
  keeping lambda now clones inside itself, in the caller's own code.
- **Two stages: split into three again,** in a different order: places before the demands. The old
  merge only needed places no later than demands, and the split isolates the one change of meaning.
- **Getters cloning handle state for their callers: replaced** by a result relation to the input
  part, so the caller whose write pays writes the `clone`; the callee-side clone existed for callers
  that couldn't see the body.
- **"Only called" inferred from the body: replaced** by a syntactic rule on plain function
  parameters.
- ***takes* as a claimed item with "the caller is its only holder": replaced** by a consequence of
  the flow: a relation ends where its holder lets go, and a removed value moves, keeping its other
  relations. The shortcut erased holders the runtime still counted, and missed the `.ista` `take`.
- **A checker-time budget as stage 3's exit criterion: not taken;** no stage waits on measurements,
  so the checker's time on the corpus and the sweeps is watched instead.
- **Moves deleting the relation: replaced** by a *moved from P* relation kind, monotone, so a caller's
  earlier holders of `P` still share the moved value.
- **"At most one holder leaves" counted per store: replaced** by counting at waits and the exit, with
  one holder table as the single definition.
- **A `->` read held across a wait as a copy cause of its own: dropped,** under the human's
  condition. An extracted getter (`itemsOf(h)`) held across the same wait asked for `clone` while
  `h->items` didn't, a refactor changing the demands: the corner case the condition named.
- **A lambda's store into its enclosing function's cell as that function's own: dropped.** A call is
  atomic to its caller, so the higher-order function, checked on `fn(T)` keeping nothing, would open
  what the lambda kept (`touchAll(&orders, fn(o): seen.push(o))`).
- **Writes through a lent reference skipping the lend's held containers: replaced** by one write path
  from the root; a container shared during the lend changed under its `clone`.
- **Result relations below fresh top nodes are one level deep,** an accepted over-statement:
  `xs.map(fn(a): a.slice(0))[0].push(…)` may ask for a `clone` it doesn't need.
