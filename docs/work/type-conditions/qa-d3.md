---
description: QA of debt fork d3 (Q199, Q200, Q211, B255) — verdict, repro, tests added
---

# QA d3 (aa2d3c3c6..HEAD)

VERDICT: fail (one violation, Q199 only partly fixed)

## VIOLATIONS

1. Q199 — a comment inside an indented struct type leaves the type. The row's example (`data:` over its
   fields) is fixed, but a leading comment before the first field of an indented type nested in another
   indented type still leaves it.
   repro:    printf 'struct A:\n  data:\n    a:\n      # inner\n      x: Int\n    b: Int\n' > f.ista && ista fmt f.ista && cat f.ista
   observed: `data: {\n    a: { x: Int }\n    # inner\n    b: Int\n  }` (comment moved out of `a`, after it)
   expected: `data: {\n    a: {\n      # inner\n      x: Int\n    }\n    b: Int\n  }`
   Mid and trailing comments in the nested type, and leading comments in a single-level one, are fine.
   Test: `src/formatter/comments/comments-edge.test.ts`, "before the first field of an indented type nested in another" (fails now).

## Fixed, verified

- B255: `Point3` given where `Point?`, `Point | Label`, `Array<Point>`, `Box<Point>`, `Map<String, Point>`,
  `{ x: Int, y: Int }?` is expected reports 5882 naming the open form (CLI `ista check`, plus `wider-structs.test.ts`).
  A literal `struct { x, y, z }` for `Point` keeps 5013 alone. Anything else differing (`Point3 | Int`,
  `Box<Wide>`) stays 5001. `Point3?` given where `Point` is expected stays 5001 (optionality differs too).
  Spec §5.2 / proposal text match.
- Q211: hint 5883 emitted (`traits-for-any.test.ts`). `T: any(Shown)` vs `T: Shown` checked to admit the same calls
  in the cases tried (expected-type steering `Array<any(Shown)> = ia(p)`, passing an `any(Shown)` value).
- Q200: `memberSignatures` removed, dispatch arguments fitted once into the witness. Lowering/synthesized,
  `test/unions`, conformance and surface suites pass; `witness-fitting.test.ts` timed out only under machine
  load (load ≈ 62) and passes alone (22/22).

## Ambiguity

- Spec §8.5 / proposal Rule 3 says "A body using neither gets a hint". The implementation decides from the signature
  alone (one parameter is exactly `T`, nothing else names it), never the body. Equivalent in the cases tried, since a
  body cannot call a static requirement through `T: any(C)`. Spec text could say "a signature where…".

## E2E TESTS ADDED

None; the behavior tests above cover the change. Added one formatter behavior test (the failing one above).

## UNCOVERED

- Full `verify` not run (QA runs fast checks only).

# Re-QA at 2f22717a5

VERDICT: pass

- Q199 nested case fixed: the repro now formats to `a: {\n      # inner\n      x: Int\n    }`, idempotent. Also checked a
  three-level nest with leading comments, a trailing `# last` in a nested type, and a plain struct's own-line comment.
  B256 (own-line comment in a broken type argument) is filed and out of scope.
- B255 after the fit rework (`pairedFitParts`, variance-aware): `ista check` still reports 5882 for `Point?`, `Point | Label`,
  `Array<Point>`, `Box<Point>`, `Map<String, Point>`, `{ x, y }?`, `Box<Point | Label>`, `Box<Array<Point>>`. Literal keeps 5013;
  `Point3 | Int` and `Point3?` into `Point` stay 5001. The message now says "found Point3, which has more fields" for a whole
  struct and names the inner pair otherwise.
- Tests: `fit/` and `formatter/comments` suites, 75 passed.
