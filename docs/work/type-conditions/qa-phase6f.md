# QA — type-conditions phase 6f (40c7482f4..HEAD)

VERDICT: fail (one violation of decision 35's own example; hinges on a spec conflict, below)

## VIOLATIONS

1. P22 decision 35 and §4.2 example vs `==`. Decision 35 says `x.kind == "circle"` narrows
   `x: Circle | Rect` to `Circle`, and the proposal's `area` example narrows with `s.kind == "circle"`.
   Only `is` narrows; `==` and `!=` leave the union whole. The shipped tests all use `is`, so none
   notices.
   repro:    in `conditions.test-kit.ts`' program, `codesOf('struct Circle { kind: "circle", r: Float }', 'struct Rect { w: Float, kind: "rect" }', 'fn f(x: Circle | Rect) -> Float:\n  if x.kind == "circle": x.r else: x.w')`
   (the same for the union-condition form `fn f<S: {kind:"circle", r:Float} | {w:Float, kind:"rect"}>(s: S) -> Float: if s.kind == "circle": 3.14 * s.r * s.r else: s.w * s.w`)
   observed: `[5013, 5013]` (`Circle | Rect has no field 'r'` / `'w'`)
   expected: `[]`; with `is` instead of `==` it is `[]`
   See AMBIGUITY 1: spec §11.3 conflicts.

2. Stale tracker row. Phase 6f resolves B247 per the plan, but `docs/work/tracker.md` still lists B247
   open ("type-conditions phase 6e"); the diff only touches that file to rename B246's path.
   Fix by removing or closing the row at merge.

## AMBIGUITIES (reported, not resolved)

1. `docs/spec/11-control-flow-and-patterns/03-patterns.md` §11.3 "The type a test leaves": "`==` and
   `!=` with an operand typed `None`, `none` or a constant `empty: None`, narrow as `is None` and `is
   not None` do; **no other comparison narrows**." Proposal 22 amends §4.2 only (its §11.3 mentions
   don't touch this sentence), yet decision 35 and §4.2's example spell the test `==`. Either
   decision 35 means `is` (fix the example and decision text) or §11.3 gains `==` against a literal
   on a union's field (and §11.1's "test narrowing decides" and §11.4's `==`-as-pattern lines follow).
   Note §11.4 already says `==` against a literal "counts as that pattern" for coverage.
2. Union of `shared struct`s: `fn f(x: SC | SR) -> Int: x->id` is refused with 5220 ("`*` and `->`
   read the value behind a shared struct, and a `SC | SR` isn't one"). Decision 35 says "a field every
   member names reads on a union type" without saying whether a shared struct's `->` read counts. Not
   resolved; no test.

## What was checked and passes

- Union type and union condition (inline alternatives, named alternatives `S: Circle | Rect`) read a
  shared field as the union of the members' types; a field one member lacks is 5013; an optional
  member gives 5409; writes are refused (5153/read-only).
- Narrowing by `is`, `is not`, `match x.kind`, early return, `and`/`or`, `while`, loop element, tuple
  position, nested field path (`f.shape.kind`), and the narrowed holder passed on as a `Circle`; a
  member whose field may still hold the literal (`Arc`) stays; the holder is forgotten on assignment
  and not narrowed through an index.
- Lowering: members storing `kind` at different positions and with different types, generic members
  (`Bag<Int> | Bag<String>`), a single-member instantiation of a union condition, an array loop: all run
  right.
- B247: `S: { value: Array<V> }` infers `V` through `Array`, nested arrays, `Map<K, V>`, tuples, `V?`,
  `exactly Array<V>`, a bounded `V`, and with explicit type arguments; mismatches (non-array field,
  conflicting argument, violated bound, union-typed field) report 5134/5100.
- Existing suite `.../type-parameters/conditions` (14 files, 590 tests) passes.

## E2E TESTS ADDED

`src/compiler/checker/constructs/declarations/type-parameters/conditions/shared-fields-layouts.spec.test.ts`
(32 tests, ~5 s, biome clean). Checker-level behavior tests plus runs through `mainGives`; no CLI e2e
needed.
- Narrowing by `is not`, early return, `and`/`or`, loop element, tuple position, field path, union
  condition forms; no narrowing through an index or after assignment.
- A field of different types reads as their union.
- Runs with the shared field at different positions per member (the existing run table puts `kind`
  first in both), mixed field types, generic members, an array loop, a nested path.
- B247 variants listed above, plus its body running.
- Not added: a `==` test (blocked on AMBIGUITY 1).

## UNCOVERED

- `==`/`!=` narrowing (AMBIGUITY 1), `->` on a union of shared structs (AMBIGUITY 2).
- `keyof`/`S["kind"]` over a union condition: refused with 5160 (spec says they need a member first);
  the revert commits suggest it is deferred, not tested further.

## ROOT CAUSES / DESIGN

- Violation 1: narrowing by a literal test is wired through the `is` pattern path (`holders.ts`
  `withHoldersNarrowed` runs from a narrowed path's facts). `==` never produces a narrowed fact for a
  path except against `None`, per §11.3. Fixing needs the spec call first; if `==` stays out, the
  proposal text and its table row 598 are what change.
- Both sides of the test (`is "circle"` and a `match` case) share one mechanism, so a decision to
  narrow on `==` against a literal belongs in the same place `==` against `none` is handled, not in
  `holders.ts`.
- Tests of the phase use `is` throughout, so the proposal's own spelling went unexercised; copy the
  proposal's examples verbatim into tests once the spelling is settled.

## Re-check (amended 368aa5006)

VERDICT: pass, with the `==` spelling still an open spec decision.

- Violation 2 (stale tracker row): fixed, B247 is gone.
- Violation 1 (`==` does not narrow): not a code change. Filed as B248 (a spec decision: reword the
  proposal and §4.2's example to `is`, or make `== literal` narrow everywhere), which is the
  ambiguity this report named. Decision 35 as the shipped behavior holds for `is`, `is not` and `match`.
- Ambiguity 2 (`->` on a union of shared structs) is unchanged and still undecided.
- Re-ran: `type-parameters/conditions`, `constructs/narrowing` and `types` (78 files, 1583 tests) pass,
  my `shared-fields-layouts.spec.test.ts` included; the lowering run cases, with `kind` at a different
  position per member, pass. Biome is clean over the touched folders; one "No such file" diagnostic
  came from another session's temporary `zz-probe-6f.test.ts` vanishing mid-run, not from this change.
