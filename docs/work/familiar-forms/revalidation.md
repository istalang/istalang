---
description: verified pre-P6 diagnostics, runtime results and public contract changes after P21. Read before treating a familiar-forms example as a failing test.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-6, proposal-21, verification]
---

# P6 after type algebra

Baseline: local main `b0b5024d0`, including the type-algebra refactor. Probes used the source CLI, the shipped std and temporary project roots. The proposal’s **Today** column describes that baseline. The [plan](plan.md) and [batch contracts](research.md) describe future work.

## What the current compiler reports

| Probe | Observed at the indicated site |
| --- | --- |
| `g(2)` for `g(x: Float)`, or `g(n)` for inferred Int `let` or `const n = 2` | 5001, expected Float, found Int. An unreassigned `let` also earns 5009. |
| `[1, 2.5]` and `[[1], [2.5]]` with no expected type | 5301 at the second item. A branch expression `if c: 1 else: 2.5` gives 5005. With an explicit `Array<Float>` destination the collection gives 5001 at the integer. |
| `const d: Decimal = 12.50`, `price + 1.5` for a Decimal price | 5001 in the declaration, 5016 at the operator. `const d: Float \| Decimal = 1.5` checks today. `1e3` and `1_2.5e-1` already check as Float literals. |
| `takeFloat(two())`, `fn two() -> 2: 2`, directly or via `const n = two()` | Both give 5001, expected Float, found 2. `takeFloat(Float(two()))` checks. Under revised Rule 3 both calls evaluate the integer expression and supply the known value as Float. |
| `x == 1`, `case 2:` for `x: Float` | 5421 at the comparison and 5422 at the pattern. A fallback arm keeps the match exhaustive. |
| Return an inferred `const s = "draft"` as `"draft" \| "sent"`; a top-level enum call as an initializer | 5001 for both local and module string constants, 5026 for the enum call. An inferred `const mode = "dev"` compared with `"prod"` gives no 5421 today. |
| `xs.at(0)?`, `n?`, `n ?? 0` for `n: Int` | The first two give 5403. Only the coalescing example gives 5406. P6 gives a redundant `n?` the latter error; P19 N1 owns the subsequent warning. |
| Import `holder`, then `const hold = holder()` and `hold.it job()` in ista code | Checks with an ista async job. Writing `holder<"simple">()` gives 5616 and 5607 at the deferred call. With the inferred holder, `hold job()` gives 5642. An ordinary call to a struct value gives 5506. |
| `s.trim()`, `trim(s)` without an import; a local `fn trim(self: String)` | 5214 for the member, 5103 for the free call, no declaration clash. A user-defined Sized trait requiring `length` returned 3 for `"abc"`. A bare `length` checked against `fn(String) -> Int` also succeeds today. |
| `xs.any(...)`, `xs.unique()`, `m.set(...)`, `futures.some(...)` | 5214 for the first three, 4009 for the namespace use. A bodyless alias header gives parser error 2001 and undeclared annotation 4000. |
| Ordinary `fn add(Int, Int)` and `fn compare(Int, Int)` beside primitive operators | 5105 on the declarations and 5003 at the corresponding `+` and `<` uses. |
| `"""Usage"""` as the only line of a String-returning body; triple quotes in a constant expression | 5001 (the docstring leaves a Unit body) and 2101 respectively. String escapes `\r`, `\x41` and `\012` each give 1003. |
| Format an array with a glued negative item on the next line | Short examples already format to `[1, -2]`. With long identifiers forcing a break the current formatter omits the comma. Check Rule 5 at both widths. |

## Values worth running

From an empty temporary project, use an absolute path to this checkout for `$repo`. Save each main in its own module and run `node --import "$repo/scripts/ista-text-hook.ts" "$repo/src/cli/main.ts" run sample.ista`. The same entry accepts `check` or `fmt`. Use a filename distinct from imported std modules.

```ista
import * as json from 'json'

live async fn main() -> String:
    const xs = [10, 20, 30]
    const through = 0..=-1
    const until = 0..0
    `size=${xs[through].length()} same=${through == until} json=${json.stringify(through)}`
```

Today the size is 0, equality is true, and JSON is `{"end":0,"start":0,"step":1}`. Likewise `0..=2 == 0..3` when compared as two range values. At module scope `const r = 0..5` already checks, while `const r = 0..=5` gives 5026 because it calls `_inclusiveRange`. This is the dependency from enum constants to ranges. After P6, `Range.end` is the written open/exclusive/inclusive variant, which changes equality, map keys, field inspection and derived JSON. Both literal forms with constant operands must work at module scope. A source-level prototype with a local enum and struct round-tripped successfully through the shipped codec, producing `{"end":{"_type":"Inclusive","value":-1},"start":0,"step":1}`.

```ista
import * as json from 'json'

struct C { x: Int | None }
struct D { retries: Int? = 3 }
struct E { retries: Int = 3 }

live async fn main() -> Bool:
    match (json.parse<C>("{}"), json.parse<D>("{}"), json.parse<E>("{}")):
        case (Ok(a), Ok(b), Err(_)): a.x == none and b.retries == none
        case _: false
```

The baseline returns true. Today a missing optional already decodes as `none` even with an initializer, and a required field with an initializer is still missing. Rule 16 changes the latter two cases. A struct with `value: Int | String | None` gives 5101 when deriving its decoder. Admitting `None` and admitting automatic decoding are separate questions.

Other runtime controls returned `true` for the two rounded literals in Rule 3, `2` for `-7 % 3`, `-4` for `-7 // 2`, `2.0` for `math.round(2.5)` and Decimal `0.5` for `Decimal(1) / Decimal(2)`. A saved Float `-0.0` satisfied `(1.0 / negativeZero) < 0.0`. Converting a nominal struct with an underscore field to the equal anonymous shape and reading its field returned the stored value.

## Consequences for language users

- A saved inclusive range retains information even when it iterates the same integers as an exclusive range. Old JSON with a numeric or null `end` has a different public shape. Negative indexes count code points in a String. A single out-of-range index still panics while a slice clamps.
- An exact fractional constant can supply Decimal or Float. Once built as Float, it contains only the rounded value. Two exact decimal inputs can then compare equal. A call whose type is the integer singleton `2` supplies the same number as a literal, after the call executes.
- `_secret` restricts names on nominal declarations. A copy with the equal anonymous shape exposes its keys, and serialization and field loops still see the data. A required private field can prevent construction from outside its module.
- The prelude preserves moved callback names. The source CLI ran `xs.map(length)[0]` for `xs = ["abc"]` and returned 3. By contrast, bare `trim` in `xs.map(trim)` currently gives 4000 without an import. The revised proposal retains both results.
- The baseline gives only 5421 for `if mode == "prod": send("wrong")` with `mode: "dev"` and `send(x: Int)`. Rule 20 preserves that behavior. Changing the constant to `"prod"` makes the call live and exposes the bad argument.
- Adding `None.toString()` also changes which values a trait object admits. P21 then collapses `any(Stringable) | None` into `any(Stringable)`. The optional path must still see a boxed none.
- Releasing a holder cancels a pending future only on its last reference. Reverse creation order governs disposal, including values registered with a holder in a different order. Under §6.5 an argument of a deferred cleanup is still computed now until P20 changes capture timing.
