---
description: why the emitted JS grew after visible-copies (by pattern and cause), what one separate Definition→Definition optimizer pass and its codegen companions remove on the new IR (measured, supplier and order, raw and brotli), which visible-copies seams the pass must reuse, and which growth is a needless cost to send back — read before planning js-minify phases
owner: js-minify
status: active
last_updated: 2026-12-14
---

# IR-level research, on main after visible-copies

The earlier report, measured before visible-copies merged (at `2e604b791`), is kept as
`docs/work/js-minify/research/ir-level-pre-visible-copies.md`. This report redoes it on
`c93075722`. It keeps the one-separate-pass framing and applies the human's decisions: a full
if/else/loop structurer, the plain-value rule, and nullary-variant constants.

**Method.**
- Programs: `examples/FormBuilder` `src/forms/{supplier,order}/<form>-demo.ista --start served`.
- Builds: the old one from a `git archive 2e604b791` with its own `npm ci` and build; the new one
  from this worktree's `dist`.
- **raw**: bytes. **br**: brotli quality 11.
- **release code**: the swc-minified `instantiate` function, with the build's options (`compress`,
  `mangle`).
- **Prototype**: a throwaway optimizer over the Definition JSON, re-emitted through the new
  `dist/codegen/emit.js` and minified the same way.
- **Codegen-side ideas** (catch narrowing, clears, construction holds, labeled blocks, nullary
  constants) are simulated as text rewrites of the emitted body, driven by IR facts.
- **Scripts**: `/private/tmp/claude-501/s/519922288135/scratchpad/ir/` (`opt2.mjs`, `own2.mjs`,
  `precise2.mjs`, `structure.mjs`, `m2.mjs`, `relpat.mjs`, `sizes2.mjs`, `runtests2.mjs`).
- No source file was changed.

## TL;DR

- **Growth.** supplier's release module grew from 510,915 to 583,908 B (+14.3%), and from 57,107
  to 65,352 br (+14.4%). Its code alone grew from 277,295 to 345,635 B (+24.6%), and from 46,337
  to 54,565 br (+17.8%). order's code grew +22.6% raw and +17.2% br.
- **The IR barely changed:** 17,337 → 17,581 instructions (+1.4%), with 25 fewer registers.
- **The growth is codegen text per instruction.** Proposal 25B rule 3, the counted runtime (P1c),
  made every heap value **counted**: there is no `inPlace` lifetime any more. That moved about
  2,500 registers per supplier build from "prints nothing" to:
  - a `hold()` after each construction;
  - a `= undefined` clear after each move;
  - a slot in a catch list, with 557 catches instead of 229.

  Release code on supplier, unmangled:

  | Pattern | Change |
  |---|---|
  | `unwound` catch lists | +31.5K |
  | clears | +22.6K |
  | `hold` net of the removed `share` | +9.1K |
  | `x=y` copies swc can no longer fold | +8.7K |
  | `letGo` | +4.7K |

- **Real semantic cost vs needless cost.** The counting itself (holds on copies, last-use
  `letGo`s) is the semantic cost of rule 3. Two parts aren't:
  - **Clears and catch lists still over-approximate.** visible-copies built
    `codegen/empty-registers.ts` to skip empty `letGo`s, but clears and `unwoundRegisters` still
    cover every counted register. Narrowing them saves supplier 41.3K (−11.9%) and order 20.6K
    (−11.6%) of release code.
  - **Construction holds.** A node is built with count 0 and the next statement holds it: 1960
    `hold()`s on supplier. Building nodes held saves 10.8K (−3.1%) and 4.9K (−2.7%).

  Both are flagged in §4. They may go back to visible-copies.
- **Everything together** brings release code below its pre-visible-copies size:
  - supplier 345,649 → 269,840 B (−21.9%), 54,476 → 46,466 br (−14.7%);
  - order 176,889 → 137,855 B (−22.1%), 34,004 → 28,792 br (−15.3%).

  "Everything" is the pass, catch/clears narrowing, labeled-block structuring and built-held
  construction. A real if/else/loop structurer should add *est.* another 3–5%.
- **Semantics held.** The pass's verifier-safe set passes 172/172 std tests and 55/55 FormBuilder
  tests, with 0 verifier issues. The "all" set, which adds the plain rule, passes the same tests;
  the current verifier reports issues only because it still tracks plain registers.

## 1. Sizes, and the growth explained

### 1.1 Measured, old (`2e604b791`) vs new (`c93075722`)

| | supplier old | supplier new | Δ | order old | order new | Δ |
|---|---|---|---|---|---|---|
| code entries / instructions / registers | 708 / 17,337 / 12,092 | 703 / 17,581 / 12,067 | +1.4% instructions | 351 / 9,657 / 6,407 | 346 / 9,799 / 6,376 | +1.5% |
| debug module raw / br | 1,296,463 / 117,101 | 1,416,045 / 124,549 | +9.2% / +6.4% | 662,134 / 72,969 | 716,990 / 77,845 | +8.3% / +6.7% |
| debug code body raw / br | 605,864 / 56,582 | 712,671 / 63,470 | +17.6% / +12.2% | 321,436 / 35,919 | 371,399 / 40,422 | +15.5% / +12.5% |
| debug JSON | 415,281 | 422,308 | +1.7% | 231,258 | 234,391 | +1.4% |
| run tables (debug literal) | 275,204 | 280,952 | +2.1% | 109,326 | 111,086 | +1.6% |
| **release module raw / br** | 510,915 / 57,107 | 583,908 / 65,352 | **+14.3% / +14.4%** | 237,135 / 35,258 | 271,169 / 40,322 | **+14.4% / +14.4%** |
| **release code raw / br** | 277,295 / 46,337 | 345,635 / 54,565 | **+24.6% / +17.8%** | 144,268 / 28,943 | 176,875 / 33,933 | **+22.6% / +17.2%** |
| release tables | 233,620 | 238,273 | +2.0% | 92,867 | 94,294 | +1.5% |

### 1.2 The IR hardly moved; the emitted text per instruction did

IR instruction kinds, supplier, old → new:

| Instruction | Old | New |
|---|---|---|
| `letGo` | 3118 | 3383 (552 of them `lastUse`) |
| `move` | 2495 | 2670 |
| `copy` | 1755 | 1598 (17 with `cause: 'clone'`) |

Every other kind is within ±6. 150 call arguments are `handed`; there is no `lend` or `endLend`
in either form.

The lifetime classes did change, from `counted | inPlace | plain` to `counted | plain`
(`definition/tables/type-facts.ts` `lifetimeOf`: "`counted`, each holder counted, as every heap
value is"):

| Register mentions in `letGo` | Old | New |
|---|---|---|
| counted | 521 | 2919 |
| plain | 5713 | 3007 |
| counted moves | 159 | 1632 |

Debug body bytes per IR kind, supplier (`v2-bytes.mjs`): +106K in all. The ten largest
increases:

| Kind | Old n / bytes | New n / bytes | Δ bytes | What prints now |
|---|---|---|---|---|
| move, counted (old: in-place + counted) | 159 / 4,919 (+1364 / 19,711 in-place) | 1632 / 50,935 | +26.3K net | `rX = rY; rY = undefined;`: a clear after every move of a heap value |
| catch lines | 229 / 15,768 | 557 / 54,159 | +38.4K | `unwound(error, …)` listing every counted register |
| try lines | 229 / 1,832 | 557 / 4,456 | +2.6K | |
| construction: `intoUnion` member, `variant`, `struct`, nullary `variant`, `closure`, `map`, `tuple`, `array` | | | +33K | `hold(rX)` after the builder, and clears of the parts moved in |
| copy, counted (old: in-place, counted) | 151 / 3,803 (+949 / 25,195 in-place) | 1020 / 25,948 | −3.0K | `hold` in place of `share`: the same cost |
| `letGo`, counted | 351 / 15,079 | 787 / 19,255 | +4.2K | `rX = letGo(rX);`, last-use releases |
| call | 1618 / 49,049 | 1612 / 54,200 | +5.2K | handed arguments: `{ const h0 = rX; rX = undefined; … }`, 141 sites |
| `letGo` printing nothing | 2767 / 13,835 | 2596 / 12,980 | −0.9K | |

Emitted text by origin, new supplier debug body:

| Origin | Sites | Bytes |
|---|---|---|
| clears after a move | 1633 | 27.4K |
| `hold()` after a construction | 1960 | 21.1K |
| clears of parts moved into a construction | 1061 | 20.8K |
| `hold()` on a copy | 1005 | 11.0K |
| `= letGo(…)` assignments | 787 | 5.8K |
| handed-argument block overhead | 141 | 5.4K |
| handed-argument clears | 148 | 2.5K |

Release code, unmangled minification (`relpat.mjs`). Each cell is count / bytes:

| Pattern | supplier old | supplier new | order old | order new |
|---|---|---|---|---|
| `hold(…)` | 537 / 5,188 | 2965 / 28,985 | 249 / 2,391 | 1376 / 13,359 |
| `share(…)` | 939 / 14,707 | 0 | 445 / 6,102 | 0 |
| clears `r=…=void 0` | 1013 / 10,870 | 2951 / 33,492 | 626 / 6,639 | 1512 / 16,974 |
| catch `unwound(…)` | 229 / 12,375 | 557 / 42,622 | 136 / 7,135 | 293 / 21,644 |
| `letGo(…)` | 584 / 9,184 | 1033 / 13,933 | 414 / 5,958 | 628 / 7,731 |
| `x=y` copies left by swc | 570 / 4,430 | 1737 / 13,100 | 395 / 2,951 | 954 / 7,054 |
| pc scaffolding (cases, jumps, dispatch) | 47.5K | 49.1K | 28.6K | 29.3K |

### 1.3 Each pattern's cause

- **`hold()` after every construction.** Rule 3 counts every heap node. The runtime's convention
  is "a node just built is held by none; its builder's hold makes one"
  (`runtime/run/holders/lifetimes/node-counts.ts`). Codegen prints `held(scope, dst)` after
  `tuple`, `struct`, `variant`, `intoUnion` member, `array`, `map` and `closure`
  (`codegen/instructions/index.ts`).
- **Clears.** `holders.ts` `movedOut` → `emptied` empties every counted register moved out,
  including the parts moved into a constructor and the source of a `move`. Before rule 3, in-place
  registers needed none. Two readers need the clears:
  - the epilogue `releasing` and block `letGo`s, which lowering still writes as every owning
    register (`code-writer.ts`: "Letting go of an empty register does nothing, so the epilogues
    list every owning register");
  - the catch.

  `codegen/empty-registers.ts` now skips `letGo`s of definitely-empty registers. Clears are still
  printed whether or not anything later reads the register.
- **Catch lists.** `holders.ts` `unwoundRegisters` lists every counted register and every lend
  register. It went from about 3 to about 9 registers per catch, and from 229 to 557 functions.
  Because a catch reads them, swc can't fold the assignments: hence the +8.7K of copies swc
  leaves.
- **Last-use `letGo`s.** `flow/life-ends.ts`, with the checker's `lifeEndsOf`, places 552 `letGo
  {lastUse}`. Codegen prints them as `rX = letGo(rX);`. This is semantic: the count must drop for
  a later write to be in place.
- **Handed arguments.** `codegen/instructions/calls.ts` prints `{ const h0 = rX; rX = undefined;
  rD = f(h0, …); }` so the catch can't release what the callee now owns. Owned parameters
  (`lowering/functions/owned-parameters.ts`). Small: 141 sites.
- **Lowering itself is nearly neutral in bytes.** It wrote +265 `letGo`s, +175 `move`s and −157
  `copy`s. It still lists every owning register in every block-end `letGo` and `releasing`.
  Codegen skips those, but they cost IR: 10,581 register mentions on supplier are definitely empty
  where listed, and dropping them removes 1,849 instructions.

## 2. Savings on the new IR, per optimization

The release baselines are supplier 345,649 B / 54,476 br and order 176,889 B / 34,004 br. Every
codegen simulation below also leaves out blank lines.

| Optimization | supplier release | Δ | order release | Δ | Level |
|---|---|---|---|---|---|
| No line for an instruction printing nothing (debug body 712,671 → 699,691) | 345,649 | 0 | 176,889 | 0 | codegen, trivial |
| Exact `letGo`/`releasing`: drop registers no path owns there; 10,581 / 6,319 mentions, 1,849 / 1,143 instructions | 345,377 | −0.1% | 176,710 | −0.1% | pass (IR size; codegen already skips) |
| **Catch narrowed + clears only where read**, see §4 (188 / 85 try blocks drop) | 304,384 / 51,116 br | **−11.9%** | 156,321 / 31,786 br | **−11.6%** | codegen, from definition analyses |
| **Built-held construction** (no `hold` after a builder) | 334,833 / 53,443 br | −3.1% | 172,032 / 33,297 br | −2.7% | codegen + runtime builders |
| **Labeled blocks** for acyclic entries (lower bound of the structurer) | 331,065 / 53,970 br | −4.2% | 167,522 / 33,565 br | −5.3% | codegen |
| Nullary-variant constants (`kv = variant(T,k,[]); pin(kv)`): 392 / 152 sites | 342,768 / 55,036 br | −0.8% raw, **+1.0% br** | 176,061 / 34,649 br | −0.5% raw, +1.9% br | pass (constants) or lowering `variantAt` |
| Same, with codegen's current object-literal constant form | | | 177,829 | +0.5% | |
| **Pass, verifier-safe set**: exact let-gos, coalescing, DCE without disposable definitions, threading, register compaction | 317,431 / 50,756 br | **−8.2%** | 162,300 / 31,205 br | **−8.2%** | pass; 0 verifier issues |
| Pass + catch/clears | 295,015 / 48,738 br | −14.6% | 151,758 / 30,035 br | −14.2% | |
| Pass + catch/clears + labeled blocks | 281,154 / 48,073 br | −18.7% | 142,849 / 29,570 br | −19.2% | |
| + plain rule (drop plain `letGo`s, propagate plain copies) | 280,290 / 47,711 br | −18.9% | 142,425 / 29,544 br | −19.5% | pass + verifier rule |
| + built-held construction | **269,840 / 46,466 br** | **−21.9% / −14.7%** | **137,855 / 28,792 br** | **−22.1% / −15.3%** | |
| + nullary constants | 268,239 / 46,895 br | −22.4% / −13.9% | 137,661 / 29,240 br | −22.2% / −14.0% | |
| Full if/else/loop structurer instead of labeled blocks (*est.*) | | another −3 to −5% | | another −3 to −5% | codegen |

In the pass row, supplier did 2,141 coalesces, 625 DCE deletions and 153 threadings, and dropped
2,753 registers; order did 1,222 coalesces, 307 deletions and 75 threadings, and dropped 1,482.
With the plain rule added, supplier did 820 plain copy propagations and dropped 747 plain
`letGo`s; order did 462 and 516. Supplier's instructions went 17,581 → 12,720 → 11,729, and its
registers 12,067 → 9,314 → 8,833.

Notes:
- **The pass is worth 4× more in release than before** (−8.2% now vs −2.1% on old main). Each
  move it removes now carries a clear and a catch slot that block swc.
- **Catch/clears is the single biggest item.**
- **Brotli moves less than raw.** Clears and holds are repetitive text brotli already compressed.
- **Nullary-variant constants don't pay in bytes.** Small raw, worse brotli. They save one
  allocation per use, and a `hold` and its `letGo`, since a pinned constant prints no hold. The
  human decided yes. Do it for the allocation, not for size. Use the builder form (`variant(…)` +
  `pin`), not codegen's object literal, which is larger.
- **The labeled-block prototype is a lower bound.** It covers only the 207 acyclic, non-frame
  entries, and swc keeps unused labels. The full structurer, the human's decision, also covers the
  64 entries with loops. The prior estimate is ≤ −38K for the acyclic ones on old main.
- **Not measured again.** Trailing `undefined` arguments (88 sites, about −0.6K) and
  `pure_funcs`/`/*#__PURE__*/` (≈0 on old main). With `hold` calls on every built register, swc's
  purity view is moot.

**What remains for the pass in `prelude.iterate`** (supplier `f544`; the human's earlier
`f286`):
- Rename-coalescing is the next missing direction: `r14 = r6; r6 = undefined;` destructures
  `bounds`.
- Plain copies like `r2 = r1` and `r9 = r8` need the plain rule.

## 3. The pass's context: reuse what visible-copies added

**One home stays as before.** `optimize(definition: Definition): Definition` in
`src/compiler/optimizer/`, called by `compile.ts` after `lower`, `lowerStarts` and `lowerTests`,
before the Definition is encoded and hashed. Debug and release share one hash; snapshots pin only
post-pass numbering. The full contract is in the earlier report, §6.1.

What the pass should import, not re-derive:

| Need | visible-copies provides | Use |
|---|---|---|
| Forward fixpoint over a code entry | `definition/validation/forward.ts` `forwardAnalysis(code, entry, {judge, join})` | Every forward fact the pass needs: may-own, must-own, may-throw-owning. No new walker. |
| Per-instruction ownership effect: moved, owned, borrowed, let go, `lastUse`, conditional `taken` | `definition/validation/ownership.ts` `effectOf`, `Effect` | The effects half of the table I asked for earlier. Add only what it lacks, may throw, as a field of the same table, not a second table. |
| May-own and must-own per instruction | `ownership.ts` `mayOwnBefore`, `owningBefore` (exact, the verifier's states; tree-shaken out of `dist` since only tests use them); `codegen/empty-registers.ts` `emptyBefore`, the same effects over a cheaper boolean lattice, held to `mayOwnBefore` by the corpus sweep | **Move `emptyBefore` from `codegen/` into `definition/`** (beside `forward.ts`), so the pass and codegen share one cheap analysis. A pass in `compiler/` can't import `codegen/`. A must-own sibling is the same rules with an intersecting join. |
| Which registers own | `forward.ts` `owningIn` (not borrowed, not a transient's) | as is |
| What a borrow borrows from | `forward.ts` `borrowSources`, `ownersOf`; `instructions/instruction.ts` `borrowSourceOf` | Coalescing's borrow guard: don't move a `letGo d` above a definition reading a borrow of `d`. The prototype used "reads any borrowed register". This is exact. |
| Parameters the entry owns | `definition/tables/functions.ts` `ownsParameters` | the start state of every analysis. The prototype's first may-own ignored it and would have dropped the `letGo`s of owned parameters. |
| Lends, transients | `lendRegistersOf`, `transientRegistersOf` | barriers: never renamed, coalesced or dropped. Lend registers stay in the catch list. |
| Whether a release is observable (§16) | `definition/tables/type-facts.ts` `reachesDisposable` (exported now) | DCE and `letGo` reordering refuse a register whose type reaches a disposable. The prototype re-implemented it; import it. |
| Lifetime class | `lifetimeOf` (`counted \| plain`) | the plain rule keys on `plain` |
| `letGo.lastUse` | the verifier checks that nothing reads the register after, on any path, until written again, and that the type reaches no disposable | The pass must keep it true. Coalescing and renaming in the prototype kept the verifier at 0 issues. A pass deleting reads or renaming must recheck through the verifier in tests. |
| Last-use positions | `checker/surface/flow/liveness.ts` `lifeEndsOf` (K1) and `lowering/flow/life-ends.ts`, over the **flow IR** | **Not reusable by the pass,** and it shouldn't be. K1 decides where lowering places releases, at the checker's level. The pass works on the Definition, a layer below. If it needs backward liveness (rename-coalescing, register reuse), that is one new analysis in `definition/` beside `forward.ts`, sharing its shape (rules, join). It doesn't duplicate K1: different IR, different job. |
| Moving a copy at its last use | `lowering/functions/code/last-use-moves.ts` `LastUseMoves` ("the one rewrite of code written") | A local, straight-line optimization lowering already makes. The pass's coalescing generalizes the same idea, a copy out of a dead register is a move. It should leave this alone, not repeat it. Optionally retire it later, once the pass subsumes it, to keep one home. |

Still missing, the smallest additions:
1. **May throw.** A field of `ownership.ts`'s `effects` table (or of `operandsOf`), so the catch
   set and DCE read one classification.
2. **`emptyBefore` moved to `definition/`.**
3. **A backward-liveness analysis** in `definition/`, only when rename-coalescing lands.
4. **The plain rule in the verifier** (`ownership.ts` `owningIn`: plain registers own nothing).
   The "all" set's 5,229 verifier issues on FormBuilder's tests are all plain-register
   bookkeeping; its tests pass.

**What can't live in the pass** is unchanged:
- printing structured control flow;
- the catch list and the clears;
- the handed-argument spelling;
- in-place JS idioms.

These are codegen printers reading the shared `definition/` analyses. The built-held construction
convention spans codegen and the runtime's builders. Nullary-variant constants fit the pass (it
re-interns constants) or lowering's `variantAt`.

## 4. Needless costs in visible-copies itself (vs real semantic cost)

The **real semantic cost of rule 3** is kept in every measurement above:
- holds on copies and reads (1005 `hold:copy`);
- last-use `letGo`s (552);
- counted `letGo`s at block ends;
- handed arguments' ownership transfer.

The following are **needless**, with evidence. They may go back to visible-copies (P1c, the
counted runtime and its codegen) instead of js-minify.

1. **Clears and catch lists still cover every counted register.**
   - **Mechanism.** `holders.ts` `emptied` (via `movedOut`) clears on every counted move, and
     `unwoundRegisters` lists every counted register. Rule 3 multiplied the counted registers by
     about 5. visible-copies built the analysis that removes the need, `emptyBefore`, but applied
     it only to `letGo`.
   - **Evidence, supplier.**
     - 557 catches and 2,951 clears.
     - Narrowing the catch to counted registers that may own at an instruction that may throw, and
       clearing only those (or ones owning on some paths and not others at a `letGo`/`return`):
       **−41.3K release (−11.9%)** on supplier and −20.6K (−11.6%) on order.
     - 188 of 557 try blocks disappear on supplier, 85 of 293 on order.
     - The catch is what keeps swc from folding 1,737 copies.
   - **Fix:** codegen, using `forward.ts` + `effectOf` + a "may throw" field. No IR change. It
     is a codegen-only change in their files (`holders.ts`, `entry.ts`).
   - **Risk:** the may-throw set must be complete, or a termination leaks a holder. Snapshots and
     debug info are untouched.
2. **A hold after every construction.**
   - **Mechanism.** Builders create a node with count 0 (`node-counts.ts`: "its builder's hold
     makes one"), and compiled code always holds what it builds in its `dst` register, so it
     prints `hold(rX)` 1,960 times.
   - **Fix:** compiled code's builders return a node held once. `pin` (constants) and `adopt`
     (natives) keep their fresh-node paths, so the builders compiled code gets from
     `rt.builders` hold at birth.
   - **Saving:** **−10.8K (−3.1%)** supplier, −4.9K (−2.7%) order.
   - **Level:** runtime builders + codegen's `held` on constructions. The run's counts are
     unchanged. One semantics-neutral subtlety: a builder taking a moved part must not hold it
     again. Today's `hold` on a fresh node doesn't walk parts (`holdOnce`), so building held is
     equivalent.
3. **Lowering lists empty registers in `letGo`s and `releasing`.**
   - **Mechanism.** "Epilogues list every owning register" survived visible-copies. On supplier,
     10,581 register mentions are definitely empty where listed, in 1,849 instructions that let
     go of nothing.
   - **Release bytes:** about 0, since codegen skips them with `emptyBefore`.
   - **Other costs:** IR size, and with it the Definition bytes and hash input, the run tables of
     frame entries, and codegen time. The analysis to skip them runs per build, in codegen.
   - **Where to fix:** the pass ("exact let-gos", measured above), not lowering, which keeps its
     simple rule.
4. **The handed-argument block** (`{ const h0 = rX; rX = undefined; call(h0) }`, 141 sites, 7.9K
   debug).
   - Semantically needed: the catch must not release what the callee owns.
   - Its spelling is the costly part. A comma expression in the argument slot (`f((h = rX, rX =
     void 0, h), …)`) or one shared temporary per function would be shorter.
   - *Est.* about −1K release. Minor; flag only.

Not needless, though large: the +9.1K net of `hold` over the removed `share`, and the `letGo`
assignments (`rX = letGo(rX)` empties at a last use, which the catch needs).

## 5. Order of work

1. **Codegen catch/clears narrowing** (§4.1), on shared definition analyses: `emptyBefore`
   moved to `definition/`, and may throw added to `effectOf`. This is the biggest and lowest-risk
   item. It is arguably visible-copies' to finish.
2. **Built-held construction** (§4.2).
3. **The pass:** exact let-gos, coalescing in both directions (rename-coalescing needs the
   backward liveness), DCE refusing definitions that reach a disposable, threading that leaves
   `given` alone, jump-to-next moved out of lowering, register compaction. Verifier-safe as
   measured.
4. **The plain rule** in the verifier, then plain copy propagation and dropping plain `letGo`s.
5. **The full if/else/loop structurer** in codegen; async frames keep the pc-switch.
6. **Nullary-variant constants**, for allocations, in builder form.

Measured, steps 1–4 plus labeled blocks: supplier release code 345,649 → 269,840 B (−21.9%), below
the pre-visible-copies 277,295. order: 176,889 → 137,855 B (−22.1%), below 144,268.

## 6. Validation of the prototype passes on the new main

`runtests2.mjs` compiles test builds, optimizes the Definition, then runs `runTests`:

| Suite | none | safe set | all (+ plain rule) |
|---|---|---|---|
| FormBuilder (computed, form, order, supplier) | 55/55 | 55/55, 0 verifier issues | 55/55, 5,229 plain-register verifier issues |
| std (prelude, collections, json, lifetimes, _attempts, futures, inbox, fanout, decimal, regex) | 172/172 | 172/172, 0 verifier issues | 172/172, 10,238 plain-register verifier issues |

DCE refuses only definitions whose type reaches a disposable, not every counted one. A
non-disposable node's release timing changes no observable behavior; in-place eligibility is
invisible under value semantics. The lifetimes suite covers the disposable case that broke the old
prototype.

The codegen simulations ran syntax checks and size measurements only, not tests: catch narrowing,
clears, built-held construction, labeled blocks and nullary constants are text rewrites. They need
their own tests when implemented. The riskiest is the completeness of the may-throw set: `call`,
`primitive`, `unreachable`, a `switch` with no `otherwise`, `load`/`store`/`reference`,
`lend`/`endLend` (an element step panics on a missing key), `append`/`appendEntry`, `newCell`,
`array`/`map` with spreads, context constants, `rebound`, `transient`, `park`.
