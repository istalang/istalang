---
description: raw scout report, checker-bugs — TODO.md items as they stood on main a8302d1880 (line numbers are TODO.md's before the cleanup; design.md maps them to ids)
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [research, todo-backlog]
---

## Brief

Repo: /Users/arash/Projects/istalang (Istalang compiler; read AGENTS.md for layout). Why: the human asked for a triage of the open items in TODO.md; I need to know, per item, whether it still reproduces on main today, so stale items can be deleted and live ones ranked. You return evidence, not fixes.

Your items are the open (`- [ ]`) checker items in /Users/arash/Projects/istalang/TODO.md at lines 58, 62, 64, 92, 93, 95, 97, 98, 100, 121, 122 (read those lines for the exact description; line 92's program is in docs/work/language-docs/reports/p2.md, possibly under docs/work/done/).

For each: write a minimal .ista repro in /private/tmp/claude-501/s/432161824310/scratchpad/checker/ (one folder per item) and run the built CLI: `node /Users/arash/Projects/istalang/dist/cli/main.js check <file>` (or `test` / `run` where the item says so). `dist` is fresh; do not rebuild. Language syntax: see docs/spec/ and skills/ista/, and existing `.ista` files under test/conformance/ for forms that compile. If a repro doesn't compile for unrelated reasons, fix the repro until the only question left is the item's.

Constraints: read-only on the repo (no edits, no commits, no git state changes). No heavy commands: no `npm run verify`, `npm test`, builds or whole suites; a single test file via `npx vitest run <file>` is fine if needed. If item 64/121 overflow the stack, that's the expected evidence.

Report, per line number: verdict `REPRODUCES` / `FIXED` / `CHANGED` (behaves differently than described) / `COULD NOT REPRODUCE` (say what you tried); the exact repro program; the exact command and its output (trimmed); and, where cheap, the file/function where the cause sits. Also a one-line severity guess (wrong result accepted > crash > false refusal > poor message). No narrative beyond that.

## Report

Ten of the eleven items still reproduce on main `a8302d1880`; line 58 does not. Line 92 is live, but its description is wrong. I changed nothing in the repo.

Repros are in `/private/tmp/claude-501/s/432161824310/scratchpad/checker/<line>/`. The commands were run from that directory with `ista` = `node /Users/arash/Projects/istalang/dist/cli/main.js`. Source paths are relative to `/Users/arash/Projects/istalang/src/compiler/checker/`. Causes marked "inferred" come from reading code, not from debugging.

| Line | Verdict | Severity |
|---|---|---|
| 95 | REPRODUCES | wrong program accepted, panics at runtime |
| 122 | REPRODUCES | wrong program accepted by `check`, refused by `run` |
| 121 | REPRODUCES | crash |
| 64 | REPRODUCES | crash |
| 92 | CHANGED (no pending call needed) | false refusal |
| 62 | REPRODUCES | false refusal |
| 93 | REPRODUCES | false refusal |
| 97 | REPRODUCES | poor message |
| 98 | REPRODUCES (all three) | poor message |
| 100 | REPRODUCES | false refusal with a poor message; `(it)()` works around it |
| 58 | COULD NOT REPRODUCE | none seen |

## 58: COULD NOT REPRODUCE
```
from '/std/time' import * as time

ista async fn load() -> Int: 5

ista async fn f() -> Int:
  let x: Int? = none
  while x == none:
    await select:
      case time.delay(1d): return 0
      case load() as v: x = v
  const y: Int = x
  y
```
`ista check 58/a.ista` → clean, exit 0.

These variants also narrow correctly:
- block bodies, and `return` in either case order
- `x = await select…`, and `const r = await select…` followed by `x = r`
- a non-awaited `select` with `else`
- a struct field path
- a `while` nested in a `for` or in `while true`
- `and n < 3` in the condition
- a local function, a Unit result, a conditional `return` in a case
- an enum optional

5421 appeared only on tests of `x` that really are decided, such as `if x == none` after the loop. The same warning appears when both cases assign (`58/h-control.ista`). TODO.md is gitignored, so there is no history giving the original program.

## 62: REPRODUCES
```
trait Turns<T> { fn turn(self: Self) -> T }
trait Joins { fn join<U: Turns<Self>>(self: Self, u: U) -> Self }

struct Bag { n: Int }
fn join<U: Turns<Bag>>(self: Bag, u: U) -> Bag: u.turn()

fn use<T: Joins>(t: T) -> T: t
fn go() -> Bag: use(Bag{n: 1})
```
`ista check 62/a.ista` → `8:17: error 5101: U doesn't satisfy Turns: it needs 'turn' giving Bag, where the one declared gives Self.`
- **Control:** with `Turns<Int>` in both places it checks clean (`62/control.ista`).
- **Cause:** reported from `resolution/conformance/witnesses/meetings.ts` (`lacks`) or `witness-contexts.ts:150`. I did not find where `Self` goes unmapped.

## 64: REPRODUCES
`64/c300.ista` is `fn f1(x: Int) -> Int: f2(x)` through `f299`, then `fn f300(x: Int) -> Int: x`.

`ista check 64/c300.ista` → `RangeError: Maximum call stack size exceeded`, exit 1, no diagnostic.
- **Threshold:** 200 to 280 functions pass and 300 fails.
- **Worse with `&` parameters:** `fn g1(x: &Array<Int>) -> Int: g2(&x)` … passes at 150 and fails at 200 (`64/r200.ista`).
- **Cause:** recursion callee by callee through `rules/lifetimes/grain-run.ts` (`#summaryOf` → `analysisOf` → `calleeSummary`).
- **Second overflow:** at 600 and 1500 it overflows in `src/foundation/structures/graphs/closed-sets.ts` instead (`closedTogether`, `componentIn`), so fixing only grain-run won't be enough.

## 92: CHANGED (still a false 5231, but no pending call is needed)
The program is the one in `docs/work/done/language-docs/reports/p2.md` lines 52–69, copied verbatim to `92/a.ista`. The TODO's path lacks `done/`.

`ista check 92/a.ista` →
```
15:3: error 5231: This copies a value that a disposal running meanwhile may copy while two holders hold it, and no clone causes the copy (§7.2).
 15 |   const street = new Street{}
```
- `at: 1` instead of `at: bought->at` → clean (`noread.ista`), so the `Int` read triggers it.
- `const at = bought->at` on its own line first → same error (`hoisted.ista`).
- `await buy(street, bought)` instead of a pending `buying` → **same error** (`awaited.ista`).
- **Cause:** reported at `rules/copies/copies.ts:135` (`#eventDiagnostics`, the branch with no extra holder). The false event comes from `copyEventsOf` or `copyOpeningsOf`; I did not trace further.

## 93: REPRODUCES
```
from '/std/testing' import assertEq, Suite, Test, test

@Suite{"amounts"}
ista fn amounts() -> Array<Test>: [
  for amount in [1, 2]: test(`amount ${amount}`, fn(): assertEq(amount, amount))
]
```
`ista test 93/a.test.ista` (and `check`) → `5:40: error 5951: A suite function only builds its list of tests: it can't call an extern or touch a handle…`, pointing at `amount`.
- **Controls:** `"amount " + amount` is clean, and so is a template over a String (`string.test.ista`).
- **Cause:** `rules/testing/index.ts`, `checkSuite` counts every call where `call.function.isExtern`. A template desugars to `.toString()`, and `Int`'s is a std native, `extern fn toString(self: Int)` (`src/stdlib/math/math.ista:233`). `Float`'s, at line 236, should fail the same way (not run).

## 95: REPRODUCES
```
from '/std/testing' import assertEq, Suite, Test, test

@Suite{"keeps"}
fn keeps() -> Array<Test>: [test("second keep", second)]

fn second():
  let row = [0]
  let grid = [row]
  grid.push(row)
  grid[0].push(1)
  assertEq(grid, [[0, 1], [0]])
```
- `ista check 95/a.test.ista` → exit 0, only warning 5009 (`row` could be `const`).
- `ista test 95/a.test.ista` → `✗ keeps › second keep: A write copied an array another holder shares, no clone making either…` at `10:3`.
- **Controls:** `[row, row]` gives error 5232 (`control.ista`). `grid.push(clone(row))` passes the test (`fixed.test.ista`).
- **Cause (inferred):** `rules/copies/kept-twice.ts`, `keptTwiceSites` counts keeps per `holder|variable`. The literal `[row]` keeps into the value made, and `grid.push` keeps into the variable `grid`, so the two never match.

## 97: REPRODUCES
```
ista async fn f(x: Future<Int, Ista>):
  drop x
```
- `ista check 97/plain.ista` → `2:8: error 5705: 'x' can't be dropped: it is a plain parameter, whose value the call holds: write 'mut' or 'esc' to own it.`
- `mut x` (`97/mut.ista`) → `1:17: error 5185: 'mut' doesn't apply to Future<Int, Ista>: keeping or sharing it never copies, so it takes no word (§6.1).`
- `esc x` (`97/esc.ista`) → the same 5185 for `'esc'`.
- **Cause:** `rules/disposal/must-use.ts:149`, where the advice text ignores the parameter's type.

## 98: REPRODUCES (all three)
**`98/idle.test.ista`**, without importing `idle`:
```
from '/std/testing' import assertEq, Suite, Test, test

@Suite{"s"}
ista fn s() -> Array<Test>: [test("a", a)]

ista async fn work() -> Int: 1
ista async fn a():
  const run = spawn work()
  await run.idle()
  assertEq(await run.result(), Ok(1))
```
→ `9:13: error 5214: Instance<Int> has no field or method 'idle'.`

**`98/union.ista`**; `./shapes` declares `trait Area { fn area(self: Self) -> Int }`, `Sq`, `Re` and an `area` for each:
```
from './shapes' import Sq, Re

fn total(s: Sq | Re) -> Int: s.area()
```
→ `3:32: error 5214: Sq | Re has no field or method 'area'.`

**`98/err.ista`**:
```
fn f(n: Int) -> Result<Int>:
  if n < 0: return Err("negative")
  Ok(n)
```
→ `2:20: error 5100: Can't infer 'T' for 'Result.Err'; give the type arguments explicitly.`

**Cause:** 5214 is reported at `constructs/expressions/calls/calls.ts:198`. For 5100, the likely site is `resolution/calls/resolve/explanations.ts:68` (inferred).

## 100: REPRODUCES
```
fn go(xs: Array<fn() -> Int>) -> Array<Int>: xs.map { it() }
```
`ista check 100/a.ista` → `1:55: error 5103: No function 'it' is visible here.`
- **Control:** `{ (it)() }` is clean.
- **Cause:** reported at `resolution/calls/resolve/explanations.ts:97` (`explainNone`). The implicit `it` is apparently not considered when a bare name is called (inferred).

## 121: REPRODUCES
```
fn endless<T>(x: T) -> Int: endless([x])
const x = endless(1)
```
`ista check 121/a.ista` → `RangeError: Maximum call stack size exceeded` (in `types/parts/substitution`), exit 1.
- **Control:** `fn go() -> Int: endless(1)` instead of the `const` gives a proper 5111 at `1:29`.
- **Cause:** the stack confirms the TODO. It runs `constantOf` → `src/compiler/lowering/synthesized/side-programs/constant-evaluator.ts` (`evaluate`) → `lowerSideProgram` → lowering, with no expansion check first. The check to reuse is `#checkExpansion` in `constructs/declarations/used-code/index.ts:242`.

## 122: REPRODUCES
`122/lib.ista`:
```
trait Loop { fn step<X>(self: Self, x: X) -> Int }
fn run<S: Loop, X>(s: S, x: X) -> Int: s.step([x])
```
`122/main.ista`:
```
from './lib' import Loop, run

struct Counter { n: Int }
fn step<X>(self: Counter, x: X) -> Int: run(self, x)

live async fn main() -> Int: run(Counter{n: 1}, 1)
```
- `ista check 122/main.ista` → clean, exit 0. `ista check 122/lib.ista` → also clean.
- `ista run 122/main.ista` → `lib.ista:2:40: error 5111: 'run' would need endlessly many instantiations…`. I ran `run`, not `build`.
- **Control:** both modules in one file → `check` reports 5111 (`control.ista`).
- **Cause:** `constructs/declarations/expansion/functions.ts`, `#endlessFrom`. It keeps only edges whose `maker` is in the module being checked. `main`'s check finds the cycle but drops it because `lib` made the growing edge, and `lib`'s check never sees the closing edge.
