---
description: where the emitted JS's register shuffling, blank lines, clears, catches and pc-switches come from (lowering vs codegen), what one separate Definition→Definition optimizer pass can remove, its contract and the facts it needs, with prototype measurements on supplier — read before planning js-minify phases
owner: js-minify
status: active
last_updated: 2026-12-13
---

# IR-level research: junk in the emitted JS, and one optimizer pass

Sample: `examples/FormBuilder` `src/forms/supplier/supplier-demo.ista --start served`, at `2e604b791`.
The human's `order.pretty.js` `f286` is the same function as supplier's `f543`:
`/std/prelude.iterate(Range)`, with `f140` in place of `f54`.

All numbers below are measured unless marked *est.* Method: the Definition was dumped through
`dist/cli/compile-entry.js`. A throwaway prototype optimizer worked on the Definition JSON,
re-emitted through `dist/codegen/emit.js`, and minified with swc using the build's options
(`compress: true, mangle: true`). "release" means the minified `instantiate` function alone.
Scripts are in `/private/tmp/claude-501/s/519922288135/scratchpad/ir/` (`opt.mjs`, `precise.mjs`,
`structure.mjs`, `measure.mjs`, `runtests.mjs`). No source file was changed.

## TL;DR

- **The junk is made in lowering's IR**, except blank lines, clears, try/catch and the pc-switch,
  which codegen adds. 3118 `letGo`s, 2495 `move`s and 1755 `copy`s make up 7368 of the 17,337
  instructions (42%).
- **swc already removes most straight-line copies.** IR copy elimination saves 12–15% of the
  debug build but only about 2% of the release.
- **In release, the bytes come from three things swc can't see through:**
  - the `for(;;) switch(pc)` scaffolding, about 52.7K of 277K;
  - catch handlers listing every counted register, since a variable the catch reads can't be
    merged;
  - epilogues that let go of every owning register, which forces a `=void 0` clear after each
    move.
- **Measured release, 277,309 B:**

  | Change | Release | Saving |
  |---|---|---|
  | Exact releasing + narrowed catch + clears, alone | 266,020 B | −4.1% |
  | Labeled-block structuring of the 207 acyclic functions, alone | 263,005 B | −5.2% |
  | Verifier-safe IR passes + both changes above | 249,488 B | −10.0% |
  | Everything, including "plain registers own nothing" | 247,729 B | −10.7% |

  True if/else structuring should save more (*est.* a total of −15 to −20%).
- **Purity marks for swc don't help:** `pure_funcs` saves 66 B, and `/*#__PURE__*/` annotations
  add 84 B.
- **Semantics held.** The prototype IR passes, with exact releasing, pass:
  - 172/172 std tests (prelude, collections, json, lifetimes, _attempts, futures, inbox, fanout,
    decimal, regex);
  - 55/55 FormBuilder tests.

  An early DCE that removed a dead `copy` of a counted value failed `lifetimes › Holder` by
  disposing early. Rule: **never delete or reorder the definition or the `letGo` of a counted
  register.** Its release timing is observable (§16).

## Sizes of the sample

| Part | Debug module | Release module |
|---|---|---|
| Run tables literal | 275,204 | ~233K (minified) |
| Debug JSON (`lines` 214,665; `functions` 176,899) | 415,281 | — |
| Code body (`instantiate`) | 605,864 | 277,309 |

708 code entries hold 17,337 instructions and 12,092 registers. 275 entries switch on `pc`:
210 acyclic, 65 with a back edge, 4 async frames.

## 1. Each junk pattern: what produces it

What the debug body spends per IR kind (`scratchpad/ir/bytes.mjs`), of 538K across entries:

| Kind | Count | Bytes | Share |
|---|---|---|---|
| `let` declaration lines | 983 | 67.6K | 12.6% |
| `call` | 1618 | 49.0K | |
| `constant` | 1490 | 27.2K | |
| `switch` | 524 | 25.0K | |
| `case N:` lines | 2237 | 24.4K | |
| copy of a borrowed value into an in-place register | 774 | 20.5K | |
| `move`, in-place | 1364 | 19.7K | |
| `jump` | 789 | 18.3K | |
| catch lines | 229 | 15.8K | |
| `letGo`, counted | 351 | 15.1K | |
| `move`, plain | 972 | 13.9K | |
| `letGo` printing nothing | 2767 | 13.8K | |
| nullary `variant` | 418 | 13.0K | |

| Pattern in JS (count) | IR instruction, as lowering writes it | Where | Level |
|---|---|---|---|
| `rN = rM;` (2994 lines) | See the four sources below. | | IR |
| blank lines (2767) | `letGo` naming no counted register: 1346 name only plain registers, 1421 name in-place ones. 1044 of them stand right before `move x ← …` into the same `x`. | Lowering's rule "writing a variable lets go of what it held first" (`flow/writer.ts` `define`, `#defineTemporary`), applied even at the first write. Codegen prints `''` (`instructions/index.ts` `letGo`), but `entry.ts` still writes the line, and each line costs one entry of `debug.lines`. | IR + codegen |
| `share(x)` (953) | 949 are `rX = rY; share(rX)`: a `copy` into an in-place register, mostly from a borrow (`structField`, `variantField`, `tupleItem`) bound to an owning variable or temporary, or taken as a capture. | `held()` in `codegen/instructions/holders.ts`. | IR copy, codegen call |
| `undefined` (1560 in all) | See the breakdown below. | | |
| `try{…}catch(error){unwound(error, …)}` (229) | Every entry with any counted register gets one, listing all of them. | `codegen/entry.ts`, `countedRegisters`. | codegen |
| `for(;;) switch(pc)` (275) | Any label that isn't the next instruction, or an async frame. 2237 `case`s. 210 such entries are acyclic. | `entry.ts`; `goTo` and `goesThrough` in `instructions/control.ts`. | codegen |
| `pc = [6][x.variant] ?? 14; continue;` (330) | `switch {value, targets, otherwise}`. | `emitters.switch`. | codegen |
| nullary `variant(n, k, [])` (418) | `variant` with `fields: []`: 392 of a fixed type, of 123 distinct (type, variant) pairs; 26 typed by a slot. Top: `\|<None,String>`.None ×119, `ValueKind.Text` ×29. | `lowering/values/variant-values.ts` `variantAt`, the one home that builds variants. | IR |
| dead values, e.g. `r29 = null; r30 = r29;` | A statement's unit or `if` result nothing reads. DCE found 363 `constant`s, 167 `move`s, 62 `copy`s, 67 `tupleItem`s and 34 `currentClosure`s. | flow results of expression statements | IR |
| `case 57: case 58:` | A label on a `letGo` that prints nothing, then a label after it. | IR + codegen | |
| `let r1, …` lists | 12,092 registers. No register is ever reused (`code-writer.ts`: "never reused, so a register's meaning never changes"). 2486–3188 are left unused once the passes run. | IR | |

The four sources of `rN = rM;`:

- **Into the result register** (880 moves). `CodeWriter.return` (`functions/code-writer.ts`) is
  documented as "One way out. A `return` moves its value into the entry's result register and
  jumps to the epilogue". The epilogue is `return rResult`.
- **Into a variable or joined temporary** (about 1100). `flow/writer.ts` `define` and
  `#defineTemporary` write `letGo [x]; move x ← produced`. So do `flow/exits.ts:53` (a flow's
  end, `writer.end.into`) and `flow/places/locations.ts:236`.
- **Copy then move** (430 pairs). `CodeWriter.take` copies a borrowed or pinned register, then
  `define` moves the copy into the variable: `r13 = r11; r12 = r13;`.
- **Copying a borrow to own it** (1323: 774 in-place, 441 plain, 108 counted). Binding a part read
  (`structField`, `variantField`, `tupleItem`) to an owning variable.

The 1560 `undefined`s break down as:

- 1013 clears, `rX = undefined;`, after a counted register is moved out or let go of. Codegen adds
  them in `holders.ts` `emptied` and `movedOut`.
- 459 omitted arguments, `{kind:'omitted'}` written by `calls.ts` `argumentsOf`. 88 of them are
  trailing.
- About 88 others: `!== undefined` in `given`, and `start(…, undefined)`.

## 2. Existing optimization, and where a pass would sit

- **No IR optimization pass exists.** Searching for optimi, peephole, coalesc and propagation
  finds none.
- **Ad-hoc optimizations are scattered:**
  - lowering `functions/written-code.ts` `withoutJumpsToNext`;
  - lowering `flow/writer.ts` `goTo` (`target !== this.#next`) and `leave` (`#next !== undefined`);
  - lowering `#defineTemporary`, which binds `produced` directly where nothing else writes the
    temporary;
  - codegen `control.ts` `goTo`, which prints `''` for the next instruction, and `branch`'s
    fallthrough;
  - codegen `letGo` and `emptied`, which print only counted registers.

  Folding (`lowering/tables/folding/`) and field-loop re-rolling (`DroppedCode`) are deduplication
  that tables depend on, not cleanup.
- **The one place for it: `src/compiler/compile.ts`.** "Only it knows the order of the phases
  after loading." `compile`, `compileTests` and `lowerStarts` all call `lower*` there, so a single
  `optimize(definition)` call covers `ista build` (debug and release), `run`, `test` and the
  in-process host. It runs before `encodeDefinition` hashes, so both builds keep one hash.
- **Not inside `written-code.ts` or `code-writer.ts`.** They write one entry at a time, before
  folding and the std-lowering cache. A per-entry pass there would mix cleanup into writing,
  which the "one separate pass" constraint rules out.

## 3. Constraints an IR optimizer must respect

1. **Lifetimes are observable.**
   - Never delete, sink or hoist the definition or the `letGo` of a **counted** register, and
     never reorder a counted `letGo` across a call. Disposal runs user `dispose` code (§16).
     Measured: deleting a dead `copy` of a counted closure, `const alias = hold`, broke
     `lifetimes › Holder › releases shared contents … in reverse creation order`.
   - **In-place** registers: dropping or moving their `letGo` is invisible in JS, where it prints
     nothing. A backend that counts in-place values only frees memory earlier. Keep their
     `letGo`s in the IR anyway: the IR is shared by every backend.
   - **Plain** registers: no backend counts them (`type-facts.ts` `lifetimeOf`: "whose holders
     nothing counts"). But the **ownership verifier still tracks them**
     (`definition/validation/ownership.ts`: "Writing into a register that may own something leaks
     it"). Dropping their `letGo`s, or propagating plain copies, therefore needs a verifier rule:
     plain registers own nothing. The prototype's "all" passes give 5377–10,524 verifier issues
     for that reason alone, while every test still passes.
2. **Borrows.** A borrowed register stays valid only while its source stays as it was
   (definition.md, Places). The prototype's coalescing moves a `letGo d` above `d`'s new
   definition only when that definition reads no borrowed register and not `d`, and only for a
   non-counted `d`.
3. **Conditional writes** (`contextConstant`, `rebound`, `transient`, `park`, `given`) are
   barriers. `transientRegistersOf` registers are untouchable. `rebound` lines carry no frame in
   `program-debug.ts`.
4. **Snapshots and hashes.**
   - A snapshot pins an execution's `function`, its `parkedAt`, an IR **instruction index**, and
     `registers` by **index and count**. `restore.ts` `fittingFrame` refuses a mismatch.
   - Run tables carry an async entry's `frame` (registers and instructions) into the hash
     (`definition/tables/run-tables.ts`).
   - So any renumbering is free **only before** the Definition is hashed. Old instances keep their
     own persisted Definition. The pass must live before `encodeDefinition`, never in codegen or
     the run.
   - `built-module.ts` "both builds of a program are one program, of one hash": a release-only
     codegen pass that renumbers a frame entry's registers would break it.
5. **Debug info.**
   - `spans` must stay parallel to `instructions`: keep the definition's span when merging, and
     keep calls' spans, since traces stand at calls.
   - `program-debug.ts` derives `bodyStart` from the last `given`'s target. **Threading a `given`'s
     target would move where traces say the body begins.** Either never retarget a `given`, or make
     `bodyStart` explicit.
   - `wrapping` entries and `rebound` lines show no frame.
6. **Determinism per entry.** A program reaching a kept std key must get "byte for byte the one it
   gets with nothing kept" (definition.md, Names), and `LoweringOptions.order` must change no
   byte. So the pass must be a pure function of each entry, plus the tables if it adds constants.
7. **Field loops.** A slot read's `pass` is a register. Generic renumbering through
   `definition/references.ts` `renumbered(instruction, {register})` covers it, as the prototype
   did.
8. **`unwound`.** On termination, every frame unwound must let go of what it holds (codegen.md,
   §12). A narrowed catch set must contain every counted register that **may** own at any
   instruction that **may throw**. Under-approximate the may-throw set and termination leaks.

## 4. The passes: saving, risk, level

The release baseline is 277,309 B, the debug body 605,864 B, and debug JSON 415,281 B, or 385,476 B
once blank lines are gone.

| Pass | What it removes on supplier | Debug body | Release | Risk | Level |
|---|---|---|---|---|---|
| No line for an instruction printing nothing | 2767 blank lines and their `debug.lines` entries | −13.8K body, −29.8K debug JSON | 0 | none | codegen (`entry.ts`), trivial |
| Coalescing: `s = def; letGo*; d = move s` becomes `d = def` | 1590–1864 moves (result register, variable writes, copy→move pairs) | | | low, with the counted and borrow rules of §3 | pass |
| DCE of pure definitions with no reader (counted excluded) | ~700 instructions | | | low | pass |
| Jump threading, and jumps to next after other deletions | 79–457 retargets | | | low; but see `given` and `bodyStart` | pass |
| Dropping unused registers | 2486–3188 registers | | | none before hashing | pass |
| **Verifier-safe set**: the four rows above together | 17,337 → 14,405 instructions; 12,092 → 9,606 registers | 533,904 (−10.0% from the 592,029 without blank lines); debug JSON 341,863 | 271,590 (−5.7K, −2.1%) | 0 verifier issues; tests pass | pass |
| "Plain registers own nothing": drop 1346 plain-only `letGo`s, propagate 829 plain copies | `r30 = r2`-style copies | | about −1.7K more on top of the "all" set | needs the verifier rule | pass + definition rule |
| Exact releasing: `return.releasing` and `letGo` keep only registers that may own there | 10,557 mentions; 837 counted releasing mentions → 185 | | | low (may-own dataflow) | pass |
| Narrowed catch and clears: catch lists only counted registers that may own at an instruction that may throw; clear only those, or ones mixed at a `letGo` | 409/874 counted registers leave catch lists; 599/1050 clears; 41/229 try blocks | | with exact releasing on the baseline: 266,020 (−11.3K, −4.1%) | medium: the may-throw set must be complete | codegen, from a definition analysis |
| Structured control flow: labeled blocks (the prototype; lower bound) | 207 acyclic entries | 595,712 (+3.7K) | 263,005 (−14.3K, −5.2%) | low; async frames keep the pc-switch | codegen emitter + shared analysis |
| Structured control flow: if/else, loops, labeled blocks | 275 entries (not the 4 async frames) | | *est.* −30K to −38K (prior: ≤ −38K for the acyclic ones, `docs/work/done/bundle-shrink/research-raw/emission-and-dictionaries.md`, tracker P70) | medium | codegen |
| Constant hoisting of nullary variants | 392 sites, 123 constants | | *est.* −1K net: 392 × ~9 B saved, minus 123 declarations × ~20 B. It also saves allocations. | low | pass (needs constants re-interned) or lowering `variantAt` |
| Dropping trailing `undefined` arguments | 88 arguments | | *est.* −0.6K | none | codegen `calls.ts` |
| `/*#__PURE__*/` / `pure_funcs` | | | +84 / −66 B | | — (not worth it) |
| Register reuse by graph coloring | `let` lists | large in debug | *est.* ≤ −3K: release `let` lists are 6.3K | medium: types, async frames | pass (low value) |

Combined, measured:

| Configuration | Release | Saving | Debug body |
|---|---|---|---|
| Safe set + exact releasing + narrowed catch + labeled blocks | 249,488 B | −10.0% | 522,887 |
| The same, with "plain own nothing" and JS's in-place view | 247,729 B | −10.7% | 507,800 |
| "All" IR passes, debug JSON | | | 317,022 (−24% from 415,281) |

Brotli moves little: 46,348 → 44,450 for the IR passes alone.

What the safe set leaves in release (`scratchpad/ir/relstats.cjs`):

| Leftover | Baseline | After the safe set |
|---|---|---|
| `case N:` | 17.7K | 16.9K |
| `pc=N;continue` | 14.7K | 13.9K |
| variant dispatch arrays | 12.4K | 12.2K |
| `=void 0` clears | 9.4K | 7.7K |
| catch lists | 6.9K | 6.6K |
| `x=y` copies | 2.5K | 1.4K |

Release is about control flow and lifetimes, not copies.

## 5. The human's `f286` (supplier `f543`, `prelude.iterate`)

Source:

```ista
fn iterate(self: Range) -> fn() -> Step<Int>:
  const step = self.step
  const bounds: (Int, Int?) = match self.end:
    case RangeEnd.Open: (self._first(), none)
    case _:
      const start, length = self._boundedSteps()
      (start, length)
  const first, count = bounds
  _cursor(count, fn position: first + position * step)
```

The IR, abridged:

```
 0 structField 1←0.f2   1 letGo[2]  2 copy 3←1  3 move 2←3          # const step (plain Int): 3 regs
 5 switch 4 [6] else 14
 6 call 5  7 constant 6 (unit)  8 variant 7  9 tuple 8←[5,7]  10 letGo[5,6,7] 11 letGo[9] 12 move 9←8  13 jump 32
14 call 10  15 tupleItem 11←10[0] 16 letGo[12] 17 copy 13←11 18 move 12←13   # const start
19 tupleItem 14←10[1] 20 letGo[15] 21 copy 16←14 22 move 15←16              # const length
24 copy 18←15 25 intoUnion 17←18  26 copy 20←12  27 tuple 19←[20,17]  …  30 letGo[9] 31 move 9←19
32 letGo[21] 33 move 21←9                                                  # const first, count = bounds
35 tupleItem 22←21[0] … 38 move 23←24   39 tupleItem 25←21[1] 41 copy 27←25 42 move 26←27
43 copy 29←23  44 copy 30←2  45 closure 28←[29,30]
46 call 31  47 move 32←31  48 return 32 releasing [2,3,5,6,7,8,9,10,12,13,…,30,31]
```

After the safe and plain passes (prototype, debug):

```js
  case 7: r6 = x339(r0); r7 = r6.elements[0]; r8 = r6.elements[1];
          r9 = variant(872, 0, [r8]); r5 = tuple([r7, r9]);
  case 12: r10 = r5; r11 = r10.elements[0]; r12 = r10.elements[1]; r13 = r12; share(r13);
           r14 = closure(670, [r11, r1]); hold(r14);
           r15 = f54(r13, r14, I[757]);
           letGo(r14); return r15;
  } catch (error) { unwound(error, r14, r15); }   // narrowed: unwound(error, r14)
```

Labeled blocks with swc give:

```js
try{i:{p:if(n=e.fields[2],0===e.fields[0].variant){…;break i}s=(d=eL(e)).elements[0],…}return f=(l=a).elements[0],…,w=iu(u,y,en[757]),b(y),w}catch(e){throw p(e,y,w),e}
```

The catch narrowed would be `p(e,y)`.

### (a) Copies `r21 = r9`, `r30 = r2`, and single-use temps `r11, r14, r17`

- **`r21 = r9`** is IR 32–33, `letGo[21]; move 21←9`. Destructuring `const first, count = bounds`
  takes "the value once" into a fresh temporary, then borrows its parts. `r9` is `bounds`'s
  register, written on both `match` arms (12, 31), and dead after 33. Removing it takes **rename
  coalescing**: `move d←s` where `s` is dead after the move and `d` is defined once, so every `d`
  becomes `s` past the move, after `s` is stripped from later `letGo`s. The prototype only did the
  forward direction (`s` defined once), which is why `r10 = r5` survives. Expected: the rest of the
  ~1100 variable and joined-temporary moves. *Est.* −1K to −2K release. Level: pass. Risk: low;
  same type, owned, and the counted rule.
- **`r30 = r2`** is IR 44, `copy 30←2`. A capture is taken out of a pinned variable (`step`), so
  `take` copies. `step` is `Int`, plain, so the copy is only another name. Plain copy propagation
  gives `closure(670, [r11, r1])` in the prototype. Level: pass. It needs the "plain own nothing"
  rule.
- **`r11, r14, r17`.** Each tuple element costs 3–4 registers:
  - a borrow, `tupleItem` 11;
  - a copy, 13;
  - the variable, 12, after a `letGo` before its first write;
  - a copy again for its use in `(start, length)`, 20, and 18 for `intoUnion` 17.

  The pass removes all but the borrow and the built value: `r7 = r6.elements[0]; r8 = …; r9 =
  variant(…,[r8]); r5 = tuple([r7, r9])`. The single-use temps that remain are inherent to
  3-address IR. Folding them into their consumer is **expression building**, which is codegen's
  job, or swc's. swc does it, except across helper calls (`variant`) it can't prove harmless and
  across `case` boundaries. *Est.* ≤ −2K release once structured control exists. Level: codegen.
  It may not pay.

### (b) `r32 = r31 = f140(...); r31 = void 0; letGo(r28, r31)`

- **Why two registers.** IR 46–48 is `call 31; move 32←31; return 32 releasing[…31]`. `r32` is
  the **result register** `CodeWriter.return` allocates. Every `return` moves into it and jumps to
  the epilogue. `r31` is the call's own temporary.
- **Why the emptying.** The move of a counted register prints `r31 = undefined` (`holders.ts`
  `movedOut` → `emptied`). That is because:
  - `finish` writes the epilogue's `releasing` as **every** owning register. The code says
    "Letting go of an empty register does nothing, so the epilogues list every owning register".
  - The catch lists every counted register.
- **Fix: coalescing (pass).** The call writes `r32` directly: 1590–1864 such merges on supplier.
- **Fix: exact releasing (pass).** A may-own dataflow at each `return` and `letGo`. On supplier,
  837 counted releasing mentions drop to 185, and 10,557 mentions in all. The result is `r15 =
  f54(…); letGo(r14); return r15;`.
- **Saving.** Together with (c): −11.3K release (−4.1%), measured. Risk: low.
- **Lifetimes.** A `letGo` is dropped only where the register is empty or moved on every path, so
  no holder changes.

### (c) The catch keeping registers live and blocking every merge

- **What it lists.** `unwound` is handed every counted register (`entry.ts` `countedRegisters`).
  swc must keep every assignment to a variable the catch reads, in order. That is what blocks
  collapse.
- **How to narrow it.** Pass it only the counted registers that **may own at an instruction that
  may throw**:
  - **May throw:** `call`, `primitive` (division and conversions), `unreachable`, a `switch` with
    no `otherwise`, `load`, `store`, `reference`, `append`, `appendEntry`, `newCell`,
    `array`/`map` with spreads, the context-constant pair, `rebound`, `transient`, `park`.
  - **Drop the try** where the list is empty.
- **Clear only where needed:** for registers in the catch set, or ones owning on some paths and
  not others at a `letGo` or `return`.
- **On supplier:**
  - 409/874 counted registers never own at an instruction that may throw;
  - 41/229 try blocks disappear;
  - 599/1050 clears are unneeded.
- **For `f543`:** `unwound(error, r28)`. `r31` and `r32` own only after the last call.
- **Saving:** −11.3K release with (b), measured.
- **Level:**
  - The facts are a definition-level analysis: may-own states, plus an effects table (§6).
  - The catch list and the clears stay in codegen: two functions in `holders.ts`, with no logic of
    their own.
- **Risk:**
  - Medium, from the completeness of may-throw: an instruction missed in the list leaks a holder
    when a termination unwinds the frame.
  - None to snapshots or debug info.

### (d) `for(;;) switch(pc)` with `pc = [6][x.variant] ?? 14` over a diamond

- **The shape.** `f543` is `switch 4 [6] else 14`. Block 6 ends `jump 32`, block 14 falls into
  32. That is an if/else diamond.
- **Prototype.** A text-level stackifier works on the acyclic, non-frame entries. It opens one
  labeled block per target, nested by end. `pc = N; continue` becomes `break bN`, and the dispatch
  array becomes `switch (x.variant) { case i: break bT; default: break bO; }`. swc then turned
  `f543` into `if (…) {…; break i}`, as shown above.
- **Measured:** −14.3K release (−5.2%) on the baseline, and −13.7K on top of the IR passes. That
  is a lower bound: swc keeps unused labels, and loops were left alone.
- **What a real one takes:**
  - A CFG from `successorsOf`, reverse postorder, a dominator tree and the loop forest. Then
    Ramsey's "Beyond Relooper" (ICFP 2022): if/else where a block dominates its join, a labeled
    block where it doesn't, `L: for(;;) { … continue L }` for loops.
  - Lowering's CFGs come from structured source plus forward exits (`break`, `?`, the jump to the
    epilogue), so they should be reducible. **Assert it, and fall back to the pc-switch for an
    irreducible entry.**
  - `switch` with a fixed order becomes `switch (x.variant)`, or `if` for one or two targets. With
    an `order` slot it switches on `d[k][x.variant]`.
- **Async frame entries** (4 here) keep the pc-switch, or at least a resume dispatch. `parkedAt`
  enters mid-body (`frame.parkedAt` → resume case).
- **Debug info:** still one instruction per line. Block and loop lines show no frame (`null`), so
  traces and `lines` work unchanged.
- **Snapshots:** none. Labels stay IR labels; only the printed shape changes.
- **Level:** codegen emitter. The analysis (dominators, loops, reducibility) belongs in
  `definition/`, shared with the pass. The pass helps by threading and block layout.
- **Expected:** *est.* −30K to −38K release with if/else, about 11–14%. It is the single biggest
  item.

### (e) Pure runtime helpers: mark for swc, or inline?

- **Pure**, allocation only, no user code:
  - `tuple`, `struct` (and `blankStruct`'s `struct(t, [])`), `variant`, `array` (`items(…)`
    copies), `mapOf`/`entries`, `closure`, `literalOf`, `intoUnion` (the run's);
  - `load` and `reference`, which read a place;
  - `equal` (built-in `==`, no user code), `instance`.
- **Impure:**
  - `hold`, `share`, `letGo`, `unwound`;
  - `storeRegister`, `storeCell`, `storeReference`;
  - `append` and `appendEntry`, which change a unique collection in place;
  - `cell` (with `dispose`), `contextConstant`, `makeContextConstant`;
  - `callValue*`, `start`, `sharedTransient`, `shareTransient`, `unshareTransient`, every native
    `x<i>`, every entry `f<i>`.
- **Measured:** swc `pure_funcs` on those 13 helpers saves 66 B; `/*#__PURE__*/` costs 84 B. swc
  is blocked by:
  - variables living across `case`s;
  - variables the catch reads;
  - `hold`, `share` and `letGo` calls on the same variables.
- **Recommendation:**
  - Put purity in the IR pass, as an effects table beside `operandsOf` that DCE and the may-throw
    set both read. Don't emit annotations.
  - Don't inline helpers back to object literals. bundle-shrink P7 moved values to "shared
    builders, the value layout in one home", and the prior research measured literal trees as
    worse under brotli.

## 6. One separate pass: contract, context, limits

### 6.1 Where it sits, and its contract

- **Signature:** `optimize(definition: Definition): Definition`. It belongs in a phase folder of
  its own, `src/compiler/optimizer/`, with entry `optimize.ts`.
- **Imports:** `definition/` and `foundation/` only, never checker or lowering. Lowering is
  finished, so the optimizer is a Definition→Definition phase. It needs a line in
  `dependency-layers.mjs`.
- **Caller:** `src/compiler/compile.ts` alone, after `lower`, `lowerStarts` and `lowerTests`.
  `compile.test-kit.ts` should go through it too, so tests see what ships.
- **In:** a valid Definition (`validationIssues` empty).
- **Out:** a valid Definition, with:
  - the same `functionKeys`, types, starts, dictionaries, modules and purpose;
  - per code entry, new `instructions`, `spans` (parallel to them) and `registers` (parameters
    and captures first, unchanged);
  - `constants` too, only if constant hoisting goes in.
- **Behavior:** identical, the order and timing of disposal included.
- **Determinism:** each entry is optimized as a pure function of itself and the types, which
  keeps the std-lowering cache's byte identity and the order rule.
- **Hashes:** it runs before hashing, so debug and release share it, and snapshots pin only
  post-pass numbering.
- **Not in codegen:** a codegen-side IR→IR stage would run after the hash. It would break "one
  program, one hash" the moment it renumbered a frame entry, and the run's tables, read by
  `restore.ts`, would disagree with the code.

### 6.2 Facts the pass needs: exposed today, or the smallest addition

| Fact | Today | Smallest addition |
|---|---|---|
| reads, writes, moves, labels per instruction | `operandsOf` (`definition/instructions/instruction.ts`) | none |
| successors, block ends | `successorsOf`, `endsBlock` | none |
| renumbering registers and labels | `renumbered` (`definition/references.ts`) | none (the prototype uses it) |
| lifetime class | `lifetimeOf` (`definition/tables/type-facts.ts`) | none |
| ownership state per instruction | `ownership.ts` computes `{empty, owning, moved}` per register at each instruction. Only `ownershipIssues`, and `owningBefore` (must-own, **exported, used nowhere**), come out. | Export the may-own view of the same fixpoint. One analysis, read by the verifier, the pass (exact releasing) and codegen (catch set, clears). |
| effects: may throw, runs user code, observable, pure | none | An `effectsOf` typed table beside `operandsOf` (`satisfies Record<kind, …>`), one entry per kind, so a new instruction kind fails to compile until classified. It feeds DCE, the may-throw set and the catch. |
| purity of natives and callees | none | Not needed: calls stay opaque. |
| liveness, dominators, loops, reducibility | none | Derive them in a memoized `definition/analysis/` module keyed by the entry (derive, never mirror). The pass and codegen structuring share it. |
| who a catch must see | codegen lists all counted registers | Derived: may-own × may-throw. Not stored in the IR: it would mirror derivable data. |
| plain registers own nothing | Codegen ignores them; the verifier tracks them. | A **definition rule** in `ownership.ts`: registers of plain lifetime are untracked. Needed for plain copy propagation and dropping 1346 plain `letGo`s. |
| where the body begins (traces) | derived from the last `given`'s target (`program-debug.ts` `bodyStart`) | Either the pass never retargets or deletes `given`, or `bodyStart` becomes an entry field. Prefer the first. |
| transients, conditional writes | `transientRegistersOf`; the `taken` effects in `ownership.ts` | none: treat them as barriers |
| what a snapshot or debug info pins | numbering is pinned per hash only | none, since the pass runs before the hash |

### 6.3 What can't live in the pass

1. **Structured control-flow emission.** Printing `if`/`else`, labeled blocks and loops is JS
   (or wasm) syntax. It replaces `entry.ts`'s pc-switch printer, so it lives in codegen. To keep
   codegen simple:
   - its analysis (dominators, loops, structure plan) lives in `definition/analysis/`;
   - the pass leaves a threaded, well-ordered CFG;
   - the emitter is a printer over that plan.

   The alternative, structured control instructions in the IR (wasm's
   `block`/`loop`/`br`), changes the contract for every backend. Not recommended now.
2. **Catch list and clears.** JS exception mechanics. Codegen reads the shared may-own and
   may-throw analysis: `countedRegisters` becomes the catch set, `emptied` filters by it. No
   decisions of its own.
3. **In-place copy as `share`, without a new register.** `r13 = r12; share(r13)` and the in-place
   `letGo` that prints nothing come from JS's model, where an in-place copy is an alias plus a
   flag. The IR must keep them for a backend that counts. 774 sites, *est.* −4K release.
   Codegen-only, or a backend-parameterized stage. Defer.
4. **Trailing `undefined` arguments.** Calling convention (`calls.ts`), 88 sites. Codegen.
5. **Expression folding of single-use temps** into their consumer: codegen. swc does most of it
   already.
6. **Constant hoisting of nullary variants** can live in the pass, but it must re-intern
   constants. They are ordered by persisted text, and every reference must be renumbered. The
   alternative is a one-line change in lowering's `variantAt`. The bytes are small (*est.* −1K);
   it is mainly an allocation win.

Everything else fits in the pass:

- coalescing, both directions;
- copy propagation of plain values;
- DCE;
- jump threading and dropping jumps to the next instruction;
- dropping unused registers, and optionally register reuse;
- exact `releasing` and `letGo` lists;
- dropping `letGo`s of empty, and of plain, registers.

### 6.4 Ad-hoc optimizing in lowering and codegen to move into the pass

| Where | What | Move? |
|---|---|---|
| `lowering/functions/written-code.ts` `withoutJumpsToNext` | drops a jump to a label placed right after it | yes: jump threading subsumes it, and `placedCode` keeps only label placement |
| `lowering/flow/writer.ts` `goTo` (`target !== this.#next`) and `leave` (`#next !== undefined`) | the same rule a second time, at flow level | yes; the writer always writes the jump |
| `lowering/flow/writer.ts` `#defineTemporary` | gives a temporary the produced register where no other path writes it | optional: coalescing does the same uniformly. It is local and cheap, so it can stay, but it is a second rule for one job. |
| `lowering/flow/writer.ts` `define` and `CodeWriter.finish` | `letGo` before every variable write, and epilogues listing every owning register | keep as lowering's simple rule; the pass makes them exact |
| `codegen/instructions/control.ts` `goTo`, `branch` | fallthrough printed as nothing | keep: printing knowledge. Under structured emission, the emitter's own rule. |
| `codegen/instructions/index.ts` `letGo`, `holders.ts` `emptied`/`movedOut` (counted only) | JS lifetime model | keep. Clears read the shared analysis (§6.3 point 2). |
| `codegen/entry.ts` empty line per empty instruction | | fix in codegen: no line where the text is empty |
| `lowering/tables/folding/`, `DroppedCode` re-rolling | deduplication the tables depend on | stays in lowering. The pass runs after it, on the Definition. |

## 7. Quality notes

- **DRY: three homes for "no jump to the next instruction":** `flow/writer.ts` `goTo`/`leave`,
  `functions/written-code.ts` `withoutJumpsToNext`, and codegen `control.ts` `goTo`.
- **Missing seam:** the ownership dataflow lives only in the verifier. Codegen and lowering
  compensate by being maximal: every owning register in `releasing`, every counted register in the
  catch, clears after every counted move. `owningBefore` is exported and used nowhere.
- **Double standard:** codegen ignores plain registers (`lifetimeOf`), while the verifier and
  lowering's `define` treat them as owning. Of 3118 `letGo`s, 2767 print nothing. 1044 of those
  let go of a register about to be written for the first time. `define` knows when it declares
  (`this.declaring.has(operation)`) but uses that only for cells.
- **"Registers are never reused"** (`code-writer.ts`) is said to keep snapshots plain. That only
  holds per hash, so it doesn't bind a pass that runs before hashing.
- **Binding a borrowed part to a `const` always copies** into an owning variable register. That
  is 774 in-place copies + `share` and 108 counted copies + `hold`. Making such variables borrows
  is a lowering semantics question (held reads, `flow/reads/held-reads.ts`). `docs/work/borrow-move/`
  exists but is empty. It doesn't fit a cleanup pass: it needs the source's lifetime.
- **`bodyStart` is derived from a `given`'s jump target** (`program-debug.ts`). Any CFG cleanup
  that retargets `given` silently moves where traces say a body begins.
- **One blank line per empty instruction** (`entry.ts`) also costs an entry of `debug.lines`:
  29.8K of debug JSON.
- **Prior work:**
  - `docs/work/done/bundle-shrink/research-raw/emission-and-dictionaries.md` already measured E1
    (no jump to next) and E3 (clears only for counted), both since landed. It also bounded
    structured control at ≤38K and suggested hoisting captureless closures (K, −7.1K).
  - Tracker P70 is structured control flow; P71 is FormBuilder's thunk generator.
  - This research doesn't repeat them. It measures the IR side and the lifetime side, which they
    didn't.

## 8. Suggested order

1. **Analyses in `definition/`:** may-own (export it from the verifier's fixpoint), `effectsOf`,
   and CFG facts (RPO, dominators, loops). No output change.
2. **The pass, verifier-safe set:** coalescing (both directions), DCE (counted excluded),
   threading that leaves `given` alone, jump-to-next (moved out of lowering), register
   compaction, exact releasing. Release −2% plus −3% (*est.* about −8K together, since exact
   releasing alone is −3.8K with the IR change only); debug −12%.
3. **Codegen catch set and clears from the analyses.** Release −4% with step 2's exact releasing,
   measured −11.3K together.
4. **Codegen structured control flow:** P70, with async frames excluded and an irreducible
   fallback. Release −5% measured lower bound, −11% to −14% *est.*
5. **Definition rule "plain registers own nothing"**, then plain copy propagation and dropping
   plain `letGo`s. Small in release, cleaner IR.
6. Optional: nullary-variant constants, trailing `undefined`, in-place alias in codegen.

## Appendix: reproduce

```
cd examples/FormBuilder && node ../../dist/cli/main.js build src/forms/supplier/supplier-demo.ista --start served --out $S/sup.js
node $S/ir/dump.mjs $S/ir/def.json               # Definition JSON (run from examples/FormBuilder)
node $S/ir/stats.mjs $S/ir/def.json              # IR instruction counts
node $S/ir/bytes.mjs $S/ir/def.json              # debug bytes per IR kind
node $S/ir/moves.mjs $S/ir/def.json              # move/copy origins
node $S/ir/counted.mjs                           # catch/clear/releasing facts
node $S/ir/measure.mjs [config]                  # sizes per pass set (+ ownership verifier issues)
node $S/ir/mprecise.mjs; node $S/ir/msafe.mjs    # exact releasing / catch / structuring
node $S/ir/mpure.mjs                             # pure_funcs / PURE annotations
node $S/ir/runtests.mjs <none|safe+precise|all+precise> <cwd> <test modules…>
```

`$S = /private/tmp/claude-501/s/519922288135/scratchpad`. These are prototypes, not production
code. Coalescing restarts its scan after each change, and threading is naive.
