# Phase 4b QA: conformance and equality

## Round 1

Diff `20657f23..c1adcf11`, judged against proposal 21 Rules 12, 14.2 and 14.3, spec §8.1, §8.2 and §10.2, and plan criterion 4b.

```
VERDICT: fail

VIOLATIONS
1. §10.2 (Chains: "each comparison is checked as it would be written alone") with Rule 14.3:
   when a literal or `none` side sits in a comparison chain, it no longer gets the
   unrelated-sides exemption. `t == 5` is accepted alone but refused in `t == 5 == w`. Decided
   links fail the same way: `"a" == w` and `w == none` give a 5421 warning alone and error 5016 in
   a chain. The decided part already failed on 20657f23, but the 14.3 exemption is this phase's,
   and it doesn't hold in chains.
   repro:    printf 'fn f<T>(t: T, w: Int, s: String) -> Bool: t == 5 == w\nfn g(w: Int, s: String) -> Bool: w == none == s\nlive async fn main() -> Bool: f(5, 5, "a")\n' > /tmp/c.ista && node dist/cli/main.js run /tmp/c.ista
   observed: error 5016 "'==' isn't defined for T and Int" at 1:43; error 5016 for Int and None
             at 2:34 and for None and String at 2:39
   expected: no error at 1:43 (`t == 5` is taken alone); 2:34 and 2:39 each a 5421 warning
             (always false), as `w == none` and `none == s` give alone
   test:     equality.test.ts, "== between unrelated types in a chain" (5 cases fail)

AMBIGUITIES (reported, not resolved)
A. Which sides count as "a literal" (§10.2, Rule 14.3). The code takes a String, Int or Bool
   literal written bare, or a value of one lone literal type. It refuses (error 5016):
   - a Float literal: `t == 1.5`, `w == 1.5` (§3.1 lists `3.14` among the literals, but it has no
     literal type, §4.3); the unit test `t == 1.5 → 5016` pins this reading;
   - a parenthesized literal: `t == (5)`;
   - a collection literal: `t == [1]`;
   - a value of a union of literals against an unrelated one: `x: "a" | "b"` against
     `y: "b" | "c"`. A value of a lone literal type, `one: "a"`, does count.
   The spec should say which of these "a literal" covers.

NOTES (not violations)
- B131 (phase 6): `(None,) == none` is true at run time, and now also through a type parameter
  (`isNone<T>` given `(none,)`). That goes through lowering's new `comparedAlike`, which phase 6's
  fix must cover too. The test doesn't pin this.
- Criterion 4b says the legality lives "in the equality construct", and phases.md names
  `constructs/expressions/`. It lives in `resolution/calls/equality.ts` (`equalityOf`), the one
  home that both `==` (`decided-conditions.ts`) and patterns (`comparisons.ts`) call. Whether that
  location satisfies the criterion is for the reviewer.
- `cut-names.test.ts` and `linearity.sweep.test.ts` failed once in the full run, on timing, and
  pass when run alone.

E2E TESTS ADDED (in-process behavior tests: compiled, then run where it matters)
- src/compiler/checker/resolution/calls/equality.test.ts
  - `t == 5` run per instantiation through a union, an `any(Stringable)`, a literal type `5`, a
    nested generic call, a struct field, a loop over `Array<T>`, and `Float` (false)
  - Rule 14.3's own example run: `u == true` / `u != true` on `Int | String`, `w == "a"`,
    `none == w` and `w != none`, each warned 5421 and giving the decided value
  - comparison chains (violation 1; fail until fixed)
- src/compiler/checker/resolution/conformance/parameter-bounds.test.ts
  - one member where a field, a nested type, an associated type's bound, or a generic
    requirement's bound mentions the member parameter
  - the same rule after `any(…)`, in a struct's parameter bound, and through an alias of the union
  - `Shown<Bar>` refused after `any(…)` and in a struct bound (§8.1 "wherever it appears")
- src/compiler/checker/resolution/conformance/never-traits.test.ts
  - property rows: `Box<Self>` (empty by Rule 8, so met); `Result<Self, Int>`, `Map<Self, Int>`
    and `fn(Self) -> Int` (they hold values, so not met)
  - run: a requirement called through `Result<Int, Never>`'s `Err` arm, a `T = Never` converted
    into `any(Shape)`, std `sort` (Comparable) on `Array<Never>`, `show<Never>([])` written out
  - not met: an associated type bounded `Default`, since `Never.Key = Never` doesn't meet it

UNCOVERED
- Sorting `sameNormalForm` callers onto `equivalent` (design 2.2) is structural, not behavior;
  it's the reviewer's.
- Rule 12's "a trait the compiler derives asks nothing more" was verified for Sendable, Inert,
  DataKind and Encodable only, as the existing tests cover them. No other derived traits were
  tried.
```

## Round 2

Fixes `c1adcf11..36f14aa9`, judged against the same criteria.

```
VERDICT: pass

VIOLATIONS
none. Round 1's violation 1 (chains) is fixed. With each link as written alone:
- `t == 5 == w`, `5 == t == 5` and `w == 5 == t` are taken;
- `w == none == s` and `"a" == w` in a chain give 5421 warnings, not 5016 errors;
- `t == w == 5` is still refused at `t == w`.
At run time, through type parameters, links reading a literal, a negative literal or `none` in
two links give the values per instantiation.

AMBIGUITY A (forwarded to the tech-lead) — one addition: a side's type now counts when it has one
value, so a value of type `None` (`n: None`) counts as `none`: `t == n` is taken and runs
per instantiation. A value of a lone literal type counted already.

E2E TESTS ADDED
- src/compiler/checker/resolution/calls/equality.test.ts: chains run per instantiation
  (`t == 5 == w`, `t == -5 == w`, `t == none == u`, `u == 5 == t`), the literal read in two links

REGRESSION
- Full suite: only `linearity.sweep.test.ts` and `hover.sweep.test.ts` failed, both on timing
  (machine load average 51–67). The hover sweep passes alone. The linearity sweep fails a
  different case each run and passes on a rerun; phase 4b touches no `stdlib/strings` code.
- Round 1's behavior probes (Rule 12, 14.2, 14.3) rerun on the rebuilt `dist`: unchanged.
```
