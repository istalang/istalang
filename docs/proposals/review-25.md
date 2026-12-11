# Review: proposal 25, visible copies (commit 5acaa22df)

```
REVIEW: plan (language proposal)
VERDICT: changes required
```

This is a second witness, not a verdict to apply as-is: validate each finding against the spec and
the code yourself before acting on it.

Evidence read: the proposal; every chapter of `docs/spec/` the proposal touches or that aliases a
value (§5.2–5.5, §6.1–6.4, §7, §8.4, §9, §11, §14–17, §19); `docs/arch/definition.md` (Holders,
Places, Values); `docs/arch/runtime.md` (Holders and disposal); `src/runtime/run/holders/lifetimes.ts`;
`src/compiler/lowering/flow/places/index.ts`; `src/stdlib/**/*.ista`; `examples/FormBuilder`.

Ranked by cost over time. Severity: blocker, major, minor.

---

## A. Soundness: copies no `clone` causes

### A1. blocker: the runtime's "shared" mark is sticky, so "lowering and runtime unchanged" is false

- **Rule:** the Guarantee, rule 3 ("At run time this is exactly when copy-on-write copies"), and
  Implementation notes ("Lowering and runtime: unchanged").
- **Fact:** in-place values (`Array`, `Map`) aren't counted. A second holder marks them "shared,
  for good" (`runtime/run/holders/lifetimes.ts` banner; `runtime.md` "in-place values are marked
  shared on a second holder"). A value that has ever been shared copies at every later write,
  even after its other holder is gone.
- **Example (the proposal's own):**
  ```ista
  let ys = clone(xs)
  ys.push(4)          # copies: fine, the clone caused it
  xs.push(5)          # the proposal says "in place"; the runtime copies again, since xs's node stays marked
  ```
  It also breaks without any `clone`. A `for x in xs:` loop's cursor captures `xs` (prelude
  `iterate`: `_cursor(…, fn position: self[position])`), so `xs` stays marked after the loop and
  the next `xs.push(…)` copies, with no `clone` written and none demanded. Confirm by test before
  you rely on it; the mechanism is the documented one.
- **Fix:** state the runtime change. In-place values need a real count, or a mark the last let-go
  clears, as counted values already have. Then update `runtime.md` and `codegen.md`. Without it,
  `let` parameters ("sorts in place") and the example's comments are false.

### A2. blocker: `&` copy-in/copy-out is a second holder that no rule lists

- **Rule:** rule 4's table has no row for §7.3's copy-in/copy-out.
- **Fact:** §7.3 says an element or a handle's value passed by `&` is copied into a cell, and
  "during the call the container, or the handle, still holds the old value". Lowering does this:
  `places/index.ts` copies into a cell for an element, which is never a place step, and for a
  handle's value passed to code. So the callee's write always finds two holders.
- **Example:**
  ```ista
  let groups: Map<String, Array<Int>> = [:]
  groups["a"] = []
  for i in 0..10_000: groups["a"].push(i)     # op_index shares the element; push copies it: O(n²)

  shared struct Bag { items: Array<Int> }
  fn add(self: &Array<Int>, x: Int): self.push(x)    # user code, not a native
  bag->items.add(1)                                  # cell copy beside the handle's value: copies
  ```
  Neither line writes or is demanded a `clone`.
- **Fix:** pick one of two. (a) Make the copy-in a **move**: the container or handle holds a
  placeholder during the call, which changes §7.3's "still holds the old value" semantics. (b) Add
  a rule-4 row that demands a `clone` there. (b) would put a `clone` on the most common mutation in
  the std (`self->waiting.push(…)`: 25+ sites in `prelude.ista`, `inbox.ista`, `testing.ista`), so
  (a) is the only realistic choice. It is a spec change to §7.3 that the proposal must list.

### A3. major: what a call's result shares is undefined

- **Rule:** rule 4 row 1's "source" is defined only for variables. Rule 8 trusts natives.
- **Example:**
  ```ista
  const rows = [[1, 2, 3]]
  let r = rows[0]          # op_index (a native) returns rows' element, shared
  r.push(4)                # copies; is rows the "source"? The rules don't say
  let s = rows.at(0)       # `at` is .ista: its body must write `return clone(self[position])`
  ```
  This is a double standard. A user accessor (`at`, `get`, `first`) must `clone` what it returns
  under "return clone(param)", while the native `op_index` returns the same share freely. If a
  native's result counts as fresh, `r.push(4)` is a hidden copy.
- **Fix:** one rule for both. A call's result **may share its borrowed arguments** unless its
  signature says otherwise: inferred for code, declared for externs. The demand then lands at the
  caller, where the second holder appears. Drop "return clone(param)" from callee bodies. This
  removes `clone` from every std accessor (see D2).

### A4. major: a pending async call's borrow is assumed to end at "the end of the block"

- **Rule:** rule 4 row 3.
- **Example:**
  ```ista
  let xs = [1, 2, 3]
  if cond:
      self->pending = process(xs)   # the future escapes the if-block; process still reads xs later
  xs.push(4)                        # the borrow "ended" with the if-block: no demand; the runtime copies
  ```
- **Fix:** the simplest sound rule needs no escape analysis. A parameter an async callee reads
  after its first `await` **is a `let` parameter**: the call moves or clones the argument. Row 3
  and half of rule 7 then fold into rule 5 (see C3).

### A5. major: `readonly` ignores implicit calls

- **Rule:** rule 6, "calls only `readonly` functions".
- **Gap:** §9.1 already lists the implicit calls a mark must cover: operators, `iterate` and the
  cursor, and the `dispose` a release runs. Rule 6 doesn't say whether they count. A `readonly fn`
  whose local disposable is released at block end runs a `dispose` that may write through `->`
  (`h->items.push`). Its borrowed `h->items` then copies, though rule 6 allowed no `clone`.
- **Fix:** define `readonly` over the same set of calls §9.1 judges marks by, citing it. That
  gives one list of implicit calls, not two.

### A6. minor: the guarantee overclaims

- Sending, `spawn` captures, extern arguments, `delegate` results and `json` copy unbounded values
  by design (§7.2, §17.4; `definition.md` Values: "what it got is a frozen copy"). So do `+=` on
  `String` and spreads `[...xs]`.
- **Fix:** scope the guarantee to copy-on-write copies inside an instance, and say that crossing an
  instance boundary is itself the visible copy.

---

## B. Intuitiveness

### B1. major: reassigning is treated as writing

- **Rule:** rule 3 counts every `let` as a "writable holder", and rule 4 row 1 demands a `clone`
  when it gets a value used later. Copy-on-write copies only on an **in-place** write; reassigning
  `x = …` releases the old value and copies nothing.
- **Example (`prelude.ista` `reduce`):**
  ```ista
  let result = initial                        # demanded: clone(initial), a borrowed param
  for item in self: result = f(result, item)  # never written in place
  ```
  The same holds for `examples/FormBuilder/forms/checks.ista:135` (`let out = tr`, then
  `out = out.replaceAll(…)`).
- **Fix:** key "writable" on §7.1's existing definition of **mutated**: a field or element
  assigned, passed by `&`, or a `&self` method called. That definition already exists for the
  never-mutated warning. A `let` that is only reassigned is a read-only holder. The same applies
  to `->`: `h->f = []` releases; only `h->f.push(…)` and `h->f[k] = …` write.

### B2. major: the principle and the table disagree

- **Rule:** rule 3 says "a second holder beside a writable one, both live, must come from a
  `clone`". Rule 4 demands a `clone` only where a holder **may be written** while both live.
- **Example:** `let xs = load(); const n = xs; print(n); print(xs)`. The principle demands a
  `clone`; the table doesn't.
- **Fix:** state the principle as the table applies it: "a holder written in place while another
  is live must come from a `clone`". A newcomer predicts from the principle, so it must be the
  real rule.

### B3. major: rule 7 contradicts rule 6's own reason for `readonly`

- **Rule:** rule 6 says `readonly` is "written, never inferred", because editing a body mustn't
  change what callers write. Rule 7's bit is inferred and recorded in the signature, so moving one
  read below the first `await` makes every caller's code fail to compile with a demand for `clone`.
- **Also missing:** whether the bit is in `Fn`'s type. A call through a function value or a trait
  requirement can't know it.
- **Fix:** take A4's fix (an async parameter read after the first `await` is a `let` parameter)
  and delete rule 7. If it stays, make it written, as `readonly` is.

### B4. major: `readonly` lambdas: "never inferred" makes `h->items.some(fn x: x > 0)` demand a `clone`

- **Rule:** under rule 6, a lambda's `Writes` must be written. §6.4 already **infers** a lambda's
  mark from its expected type and body.
- **Fix:** a lambda infers `Writes` as it infers its mark (§6.4). "Never inferred" applies to
  declarations only, where it is justified.

### B5. minor: a hidden move through method notation

- `push`'s `x` is `let`, so `rows.push(xs); print(xs)` fails with nothing at the call site to
  show it. Allowing `let self` would make `xs.consume()` move `xs` invisibly.
- **Fix:** forbid `let self`, and have the diagnostic name the callee's `let` parameter.

### B6. minor: rule 4 is four rows of exceptions; a newcomer can't predict row 4

- Whether `const x = h->items` needs a `clone` depends on whether **every later call** in the
  function is `readonly`, which is a fact of callees out of sight.
- **Fix:** with B1's refinement plus C1's merge, row 4 shrinks to "a value read from a cell other
  code reaches is written in place while that cell may be written".

---

## C. Contradictions with the spec, and missing interactions

### C1. major: `Writes: Shared` collides with the prelude's `Shared<T>`

- **Rule:** rule 6, "`Fn` gains a fifth parameter, `gives Writes: Shared = Shared`".
- **Conflict:** `Shared<T>` is the prelude's shared struct (§5.4, §19.1). Types share one
  namespace per scope (§7.1).
- **Fix:** another name, or C2's merge.

### C2. major: `W fn` takes the mark's head position

- **Rule:** rule 6, `W fn some<T, W: Shared>`.
- **Conflict:** §9.2 says "a head naming anything else [than a mark] is a compile error". A function
  generic over both its mark and its writes has no syntax (`M W fn`?). Every std higher-order
  function already carries `M fn … Fn<(T,), U, M>`. Each would gain a second forwarded parameter,
  and its `Fn` would need `Captures` written out to reach the fifth position.
- **Fix:** fold `Writes` into the existing effect set. `Kind` is already "what the code may
  touch". Add a `Writes` member to the set that marks range over, so one `M` forwards both and
  `readonly` becomes a head word like `live` or `ista`. That keeps one mechanism for "code's
  effects, forwarded by a parameter", not two parallel ones.

### C3. major: `let` parameters versus §6.1, §6.4 and §16

- §6.1 says "Parameters are immutable" and §7.3 says "a by-value parameter can't change at all";
  both need the `let` exception. The proposal lists §6.1 but not §7.3's justification.
- **§6.4 captures:** "A by-value parameter is … captured as a copy". Is a `let` parameter captured
  as a cell, like a `let`, or as a copy? Unstated, and the answer changes §7.4: a cell isn't
  sendable.
- **§16 `drop`:** a move into a `let` parameter is exactly "a use reached from a drop is an error
  (5704) until the variable is assigned again". Reuse that rule and its diagnostic; don't invent a
  second "moved" state.
- **Constructors:** §5.2 and §5.3 struct literals, `new X{…}`, and variant calls (`Ok(xs)`) store
  their arguments, and §6.1 makes a variant's fields its parameters. Rule 4 never says they are
  `let` parameters. Say so once, since the IR already lowers them as a function's parameters.
- **Parts:** can a field path at its last use be moved (`rows.push(o.items)`)? Unstated.
- **Fitting:** "fitting compares them exactly" is stricter than needed. A borrowing `fn(T)` is
  safe where an `fn(let T)` is expected, the callee releasing what it was given. Exactness rejects
  `rows.map(sorted)`-style code for no reason.

### C4. major: `UnboundedSize` doesn't stop at handles

- **Rule:** rule 1, "a recursive type, or a type with a part that has it".
- **Example:** `shared struct Node { next: Node? }` (§5.4) is recursive. `Shared<Array<Int>>` has
  a part that has it. Copying either copies a handle, which costs O(1), so every handle type would
  become non-`Copyable` and `const h2 = h` would demand a no-op `clone`.
- **Fix:** parts end at handles (§7.2's list), as §7.4's `Inert` already reasons about handles.
  Also say that `any(Trait)` (§8.3) and an unconstrained `T` have `UnboundedSize`.

### C5. minor: two meanings of "holder"

- §16 defines holders for disposal counting; rule 3 redefines the word with a different list
  (adding parameters, pending arguments and loops) and a read-only/writable split.
- **Fix:** define holders once in §7.2. §16 then counts the same holders, and its list of implicit
  holds becomes the shared one.

### C6. minor: spec sections the list leaves out

- §2.2 needs the new modifier `readonly` and its order among `live`/`ista`/`async`.
- §7.3 needs A2's change.
- §16 needs C5.
- The cheat sheet (§0) needs the new syntax.
- §10.2 needs `op_setIndex`'s `value` as `let`; rule 8 names only `push` and `put`.
- `inbox.send` stores its message, so the std's `.ista` code changes too, not only its natives.

---

## D. DRY, double standards, simplifications

### D1. blocker: the demand analysis duplicates lowering's held-reads

- `definition.md` Places: "Lowering decides, per flow, which reads something may change before
  their last use (a write of their variable or of a part of it, a `&` argument, a release; where
  other code reaches it, a cell a closure shares, a `&` parameter's place, a handle's state …),
  and makes those hold" (`lowering/flow/reads/held-reads.ts`).
- That is rule 4's question ("may be live, may be written"), over the same flow IR
  (`checker/surface/flow/flow-ir.ts`, which lowering consumes). The proposal plans a **second**
  implementation in the checker. Two homes for one fact will disagree, and the guarantee holds only
  while they agree. A1 and A2 are what their disagreement already looks like.
- **Fix:** one analysis over the flow IR, consumed twice. The checker reports each held read of an
  in-place value that is then written in place and wasn't produced by `clone`; lowering places
  holds exactly there. A Definition verifier check ("every share of an in-place value that is
  later written comes from a `clone`") would then catch any drift, as the verifier already fails a
  dropped or doubled hold.

### D2. major: `UnboundedSize` duplicates lowering's lifetime classes

- `definition.md`: "a backend reads its lifetime class off [types] (`lifetimeOf`: counted, in-place
  or plain)", and in-place is Array and Map by `role`. `@UnboundedSize` restates the same fact on
  the same two declarations.
- **Fix:** make one the source of the other. The annotation feeds `lifetimeOf`, replacing the role
  test, or `Copyable` derives from the lifetime class. Not both.

### D3. major: three derived-marker derivations

- `Sendable`, `Inert`, and now `UnboundedSize` each restate "a struct, tuple or union has it when
  a part does; a recursive type unless its cycle …".
- **Fix:** one derivation rule in §7.4, with one leaf table per trait.

### D4. minor: rows 2 and 4 of rule 4 are one rule

- "A closure writing it has escaped, then any non-`readonly` call" (row 2) and "read through `->`
  or a transient, then a non-`readonly` call" (row 4) are the same case: a cell that other code
  reaches. `definition.md` already names that set in one phrase.
- **Fix:** one row.

### D5. minor: `let` beside `@Keeps` on externs

- The human's decision keeps the two apart for users. On an extern, though, `push` would carry
  both `let item` and a `@Keeps` naming `item`, the same fact twice on one declaration.
- **Fix:** for externs, derive one from the other.

---

## E. Existing code the rules make noisy

Measured on `src/stdlib/**/*.ista` and `examples/`. "Needless" means no copy would ever happen.

| Pattern | Sites | Example | After B1 / A3 / swap |
|---|---|---|---|
| swap-out of a handle's field, then calls | 6 in `prelude.ista` (105, 110, 387, 449, 481, 502) | `const cancels = wait->cancels; wait->cancels = []; for c in cancels: c(true)` needs `clone(wait->cancels)`: needless, the field was just released | B1 removes it if the analysis sees that `h->f = …` releases; else add `replace(&wait->cancels, [])` (Rust's `mem::take`) as the one move-out idiom |
| `->` read kept past a call | ~25 (`const x = h->f` lines) | `_servedOnce`: `const waiting = slot->waiting`, then calls | B1 and B6 |
| element of a borrowed param returned | `at`, `get`, `first`, `last`, `testing.ista:359` | `if position == -1: none else: clone(self[position])` | A3 moves the demand to the caller |
| generic collect from a borrowed param | `flat` (prelude 840), `futures.ista:109`, `testing.ista:361` | `for item in inner: items.push(clone(item))` | real, by the principle, but it lands in every generic body; A3 lands it at the one caller that keeps both and writes |
| `let` from a borrowed param, only reassigned | `reduce` (prelude 940), `checks.ista:135` | `let result = clone(initial)` | B1 removes it |

---

## Architecture doc

`definition.md` (Places, Holders, Values) and `runtime.md` (Holders and disposal) become untrue
under the proposal: the sticky shared mark (A1) and copy-in/copy-out (A2). They need updating in
the same change as the spec.

## Root causes

1. **The guarantee is stated against an idealized runtime, not this one.** The proposal reasons as
   if in-place values were reference-counted and `&` moved its value. This runtime marks sharing
   permanently and copies `&` arguments in and out. "Runtime unchanged" is the false assumption
   behind A1 and A2, and behind every "in place" claim in the Example. Fix the model first (count
   in-place values; make `&` copy-in a move); the rules then follow.
2. **A second analysis of a fact that already has a home.** Lowering already decides "which reads
   may change before their last use" (held-reads), and "which types change in place"
   (`lifetimeOf`). The checker is planned to re-derive both. Rule 4's growth into four rows of
   exceptions is what re-deriving without the source looks like. One flow analysis, consumed by
   both, makes the guarantee true by construction (D1, D2).
3. **"Writable" is defined by declaration (`let`, `->`), not by the operation that copies (an
   in-place write).** Copy-on-write copies on in-place writes only. Keying on declarations causes
   most of the noise (B1, E) and the gap between principle and table (B2).
4. **Demands are placed in the callee where the second holder appears in the caller.** "return
   clone(param)", `clone` inside generic bodies, and rule 7's inferred bit all come from deciding in
   the callee what only the caller can see. The proposal's own `let` argument ("the copy shows where
   it is caused") argues for caller-side demands everywhere (A3, A4).
5. **New effect machinery parallel to the existing one.** `Writes` duplicates `Kind`'s role, a
   set-typed effect forwarded by a parameter, instead of extending it. The naming collision (C1)
   and the head-position collision (C2) are symptoms.

Spec simplifications that remove code: drop rule 7 (A4); merge rule 4's rows 2 and 4 (D4); define
`let` moves as `drop` (C3); derive `UnboundedSize` from the lifetime class (D2).
