---
description: review of proposal 21's phase 3a (syntax) — type operators, call-like any(…) and keyof(…), the bare-any grouping handoff to the formatter, the reserved keyof and the respelling, against plan.md's acceptance criterion 3a — read before fixing phase 3a or starting 3b
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-3a]
---

# Phase 3a review

## Round 4 (10104d74..0a21fab1, after QA)

```
REVIEW: phase 3a, third re-review
VERDICT: approve (one optional nit)
```

QA found three problems, and cb547dce and 0a21fab1 fix all three soundly:

- **`[K]` and `.Name` bind to each name of a bare `any`'s unit, while `?` still spans the whole.**
  `any X & T[K]` now holds `T[K]`, and the formatter no longer parenthesizes a split `any` under
  `[K]` or `.Name`, since it can't be their owner any more. The spec states the same in §4.2 and
  §8.3.
- **The grouping splits at a name that isn't a plain name.** `any Shows & Sized & Point["x"]` takes
  two names, which is right: an indexed or member type is never a trait, so its kind decides the
  split without resolving anything.
- **Formatting is idempotent.** The parentheses the formatter adds (`parenthesized`) and the ones
  written in the source (`enclosedDoc`) now share one layout, `bracketLayout`, so a split `any`
  broken over lines formats again unchanged. The cases tested are a long line, a comment inside,
  and a split under `-`.

The 45 affected test files pass: the parser, the formatter, `written/`, `ista fmt` and the language
server's formatting.

**Nit (optional, DRY: one home for precedence).** `unitPostfixes = new Set(['[', '.'])` and the
`withUnitPostfixes` loop restate part of the level table. The postfix operators already live in
`typeOperators` at the `postfix` level, so a postfix operator added later would have to be
classified in both places, and nothing would catch it: the precedence property test never generates
a bare `any`.

Derive the set instead: the `postfix` entries of `typeOperators`, less the optional ones (`?`,
`??`), which span the unit by spec. A new postfix operator then binds to the unit's names by default,
and the one exception the spec makes stays named in one spot.

**Still with lozo, unchanged from round 3:** C2, N1, N2 and the 3b note on `anyGroupingOf`.


## Round 3 (93a105af..10104d74)

```
REVIEW: phase 3a, second re-review
VERDICT: approve (one optional nit; four items still with lozo)
```

| Finding | Status |
| --- | --- |
| R2-1, the reader unwraps parentheses one level deep | **resolved, by a simpler route than the one I recommended.** No reader flattens: each constraint is kept as written at both sites, and a parenthesized meet is a type, which the checker refuses (5102) after `is` and inside `any(…)` alike. No reshaped tree means the round trip holds by construction. On 10104d74, `T is (A & (B & C))` and `any((A & (B \| C)))` format back unchanged, and `T is (# c ⏎ A & B)` formats without a crash. The three cases are in the parser, formatter and comment-edge tests, and the 17 affected test files pass |

This is the better fix. It removes reshaping instead of making it recursive, matches main's refusal
of `T is (A & B)`, and leaves one rule for both sites: a constraint is a trait, a struct
constraint, or a type the checker refuses. No spec text promises the parenthesized form; the
round-2 banner line that did is gone.

**Nit (optional, not blocking).** `T is A | B` gets 2058, but `T is (A | B)` and `T is (A & B)` get
the generic 5102 "Only a trait can follow 'is'". A hint to drop the parentheses would help the
reader who wrote them expecting grouping. It's a small message change, not a design change.

**Still with lozo, not 3a's to close:**

- C2: assigning the `any(X)` pattern to phase 6, with a row and an acceptance-criterion line.
- N1: rewording the acceptance criterion from "fails to check" to "whose names don't resolve".
- N2: adding 5108 to plan.md's bounded interims, and "no 5108 remains" to 3b's acceptance
  criterion.
- The 3b note below: resolution calls `anyGroupingOf` instead of re-deriving the split.


## Round 2 (ebc0322e..93a105af)

```
REVIEW: phase 3a, re-review
VERDICT: changes required (one finding, R2-1)
```

| Finding | Status |
| --- | --- |
| C1, the formatter crash on a comment after `any(` or `keyof(` | **resolved.** Both print through `enclosed` and `enclosedDoc`, the comment edge list covers them, and the round-1 inputs now format |
| Q1, three readers of a trait list | **resolved in structure.** `parseJoined` in `parts/constraints.ts` is the one reader for `is` and `any(…)`, and `traitOnly` is shared with the bare `any`. `T is A \| B` now gives 2058, and `any(struct { … })` gives 2036. The reader's handling of parentheses is not finished; see R2-1 |
| C2, the §11.3 trait pattern with no owner | **resolved for 3a.** The bullet is held. Assigning the pattern to phase 6 is with lozo |
| C3, the respelling | **resolved.** What remains in the spec describes the bare form on purpose. `extern-key.ts` and `type-keys.ts` keep their key strings, which are persisted, and only their comments changed |
| N1, "checked" where the code binds | **resolved** in architecture.md, the `fmt.ts` banner, `format.ts` and `printer.ts`. The criterion's wording is with lozo |
| N2, bounding 5108 | with lozo, together with the 3b note |

### R2-1 (must fix). The new reader unwraps parentheses one level deep, so `ista fmt` changes the tree, can break a module, and can crash

`parsePart` returns a parenthesized meet's `parts` without reading each part the way it reads a
part. Its own banner says otherwise: "each read as a meet's part is". Three effects, each
reproduced on 93a105af:

| Written (parses cleanly) | `ista fmt` writes | What changes |
| --- | --- | --- |
| `fn f<T is (A & (B & C))>` | `fn f<T is A & (B & C)>` | The original has two constraints, `A` and `(B & C)`, and `(B & C)` gets 5102. The output has three, `A`, `B` and `C`, and no error. Formatting changes both the tree and what the checker says. |
| `x: any((A & (B \| C)))` | `x: any(A & (B \| C))` | The original reports nothing, since the inner union is never read as a part. The output fails to parse with 2057, so `ista fmt` turns a module without syntax errors into one with them. |
| `fn f<T is (# c ⏎ A & B)>` | — | Crash: `Unreachable: No printer printed the comment`. This is the class of C1: the parser discards the `ParenthesizedType` that held the comment, and the type parameter's printer has no slot for it. |

All three break the formatter's contract in architecture.md: "the output parses to the same tree
(`dump`) with the same comments".

The one-level unwrap comes partly from my round-1 wording. "Unwraps parenthesized meets once" meant
in one place, not one level; the fix is recursion.

**Fix:**

- Read each part of a parenthesized meet with `parsePart`'s own rule. Nested meets then flatten, and
  a union at any depth is reported once, with the same suggestion. Round 1's `joinedTraitsOf`
  recursed this way.
- For the comment, keep the written group printable. I recommend keeping the `ParenthesizedType` in
  the tree and flattening where constraints are read, through one syntax helper beside
  `unparenthesizedType`. That follows the grammar's own rule that the tree shows what was written:
  the writer's parentheses then survive formatting, and the round trip holds by construction. The
  alternative is to have the holders of constraints print the dropped group's comments, which
  touches every holder.
- Add `T is (A & (B & C))`, `any((A & (B | C)))` and `T is (# c ⏎ A & B)` to the parser tests and
  the comment edge list.

The other round-2 changes are sound:

- `enclosed` now delegates to `enclosedDoc`, so bracketed comments have one home.
- `parseOperands` is now generic over what its operands are.
- `any(A & B | C)` suggests `any(A & B) | any(C)`.


## Round 1 (ca74cbd6..18e24194)

```
REVIEW: phase 3a
VERDICT: changes required
```

The parser's four levels, the bare `any` kept as one unit, and the grouping handed to the formatter
as data match design 9. The `namesTrait` extraction is a clean structural commit first. Four things
block: a formatter crash, two readers for one trait list, a spec bullet no phase implements, and
the respelling the criterion requires being incomplete.

### QUALITY — must fix

**Q1. No double standards, DRY: a list of traits joined by `&` has two parsers that disagree.**

- After `is`, `parseConstraints` (`grammar/parts/constraints.ts`) loops over `&`, reading each part
  at the `difference` level.
- Inside `any(…)`, `parseCalledAnyType` reads one union-level type, then `joinedTraitsOf`
  (`grammar/types.ts`) flattens its meets and reports a union.
- The bare `any`'s first part has a third rule, `parseAnyTrait`, which refuses `struct`.

The spec says these are one rule: `any(A & B)` is "joined by `&` as after `is` (§8.1)". On this
branch the same text gives different answers in the three places:

| Written | Result |
| --- | --- |
| `fn a<T is (Shows & Stringable)>` | 5102 "Only a trait can follow 'is'" |
| `x: any((Shows & Stringable))` | accepted, flattened to two traits |
| `fn g<T is Shows \| Stringable>` | 2001 "Expected ',', a line break or '>', found '\|'" |
| `x: any(Shows \| Stringable)` | 2057, suggesting `any(Shows) \| any(Stringable)` |
| `x: any struct { a: Int }` | 2036 "'any' takes traits; a struct constraint … only after 'is'" |
| `x: any(struct { a: Int })` | no syntax error; `ista fmt` rewrites it to `any({ a: Int })`, then 5102 |

The `T is A | B` row also contradicts the precedence §4.2 now states ("`is` loosest"). By that
rule, what follows `is` is a union and deserves the 2057-style report, not a list-separator error.
On main it parsed as one constraint.

The split also departs from the plan without saying so (B.2). phases.md 3a says "constraints as one
type", and design 9 says "`parseConstraints` reads one type". Keeping a struct constraint, which is
no `TypeNode`, beside traits is a good reason to keep a list. That reason belongs in the design,
and the list's reader should be the one both sites use.

**Fix:** one reader of an `&`-joined trait list in `parts/constraints.ts`, used after `is` and for
`any(…)`'s operand. It unwraps parenthesized meets once, reports a union once with the suggestion,
and reports a struct constraint where only traits stand (the `any` site's 2036), once. The bare
`any`'s `joinedName` loop stays its own, since its stop rule (a name that isn't a trait) differs by
design.

**Cost if unfixed:** every later rule about trait lists, such as 4b's member union in a bound (14.2)
and Rule 12's `Never` traits, is written twice or drifts, and users keep getting a different error
for the same text depending on where they wrote it.

### CORRECTNESS

**C1 (must fix). `ista fmt` and the language server's formatting crash on a comment right after
`any(` or `keyof(`.**

```ista
fn f(v: keyof(# c
  S)): ()
```

Both forms crash the same way:

- `ista fmt` exits 1 with `Unreachable: No printer printed the comment at 14: # c`.
- The language server's formatting request throws.

The `any(# c` case behaves the same. This is a regression: on main, `keyof(# c ⏎ S)` was a bare
`keyof` over a `ParenthesizedType`, which prints through `enclosed` and keeps the comment.

**Cause:** the `KeyofType` and call-like `AnyType` printers (`formatter/types.ts`) write `(` and `)`
as literals, so a comment placed inside the parentheses has no printer.

**Fix (DRY):** print both through `enclosed(printer, node, ['(', ')'], …)`, the one home for
bracketed children with comments, as `ParenthesizedType` does. Extend the formatter's comment
property to generate call-like operators; the current arbitraries never write one, which is why it
stayed green.

**C2 (must fix, plan gap; tech-lead's call). Spec §11.3 now documents a trait pattern that nothing
implements.**

```ista
match x:
  case any(Stringable) as v: String(v)
```

This gives 4000 "'any' is not declared" and 5402. The new §11.3 bullet says `x is any(X)` and
`case any(X) as v` match and bind. phases.md gives 3a only the spec text, and phase 6's rows and its
acceptance criterion don't include the pattern, so no phase builds it. Either:

- assign the pattern to phase 6, with a row and an acceptance-criterion line (recommended, since
  it's selection as a meet); or
- hold the §11.3 bullet until a phase implements it.

Spec ahead of code with no owner is a promise the merge review would only find by accident (D:
leave docs true).

**C3 (must fix, acceptance criterion). The respelling is incomplete.** The criterion says "no
`any X` or `keyof S` is left in `.ista` sources, tests or the spec". Left:

- `test/cyclic-programs.ts`: 12 bare spellings, such as `Array<any Linker>`, `(any Linker)?`,
  `-> any Identity` and `ista fn(l: any Linker)`. These are test programs outside `*.test.ts`, which
  the scripted edit didn't reach.
- `docs/spec/03-literals-and-values/01-literals.md:16-17`: "an `any Stringable`" and
  `fn sql(parts: Array<String>, ...values: Array<any Stringable>)`.
- Stale comments, by the scout rule, since the file's other comments were respelled:
  `src/compiler/syntax/types/index.ts:84` and `:93`, `[F in keyof S]`.

### Nits

**N1. The docs say "checked" where the code only binds (Readability: comments describe what the
code does).**
- The architecture.md `format` row says the groupings come "from `compiler/compile`'s
  `anyGroupingsOf` over the checked program".
- The `fmt.ts` banner says "the program's checker hands the formatter each one's grouping".
- The code runs `bindProgram` only, never the checker.

The acceptance criterion says `ista fmt` "leaves a module that fails to check as written". The code
leaves only a bare `any` whose names don't bind, and respells the rest even when the module has type
errors. The code's choice is the better one, because the grouping is known whenever the names
resolve, so amend the criterion and the docs to say "whose names don't resolve" instead.

**N2. Bound the interim (No double standards: an interim names what ends it).** Diagnostic 5108
`uncheckedTypeOperator` ("'&' between types isn't checked yet") stands in for written meets and
differences until 3b. plan.md's "Bounded interims" doesn't list it. Add it there, and add "no 5108
remains" to 3b's acceptance criterion, so it can't outlive its phase.

### For 3b (not a 3a defect)

`anyGroupingOf` decides the split from binder entities: `namesTrait(bindings.entityOf(…))`. Design 9
has resolution call the grouping function. In 3b, resolution should call it, exported per node,
rather than re-deriving the split through the checker's own trait lookup. Otherwise two deciders of
one split can disagree, for example on a qualified or aliased name, and `ista fmt` would print a
grouping the checker doesn't use.

### ARCHITECTURE DOC

Needs one fix: the `format` row's "over the checked program" should say "over the bound program"
(N1). The rest of the row, including the grouping handoff and the call-like printing, is accurate.

### Checked and sound

- The four levels in the leveled grammar.
- `-` as a sign at a type's start and as the difference after a type.
- `keyof` reserved, and `namesTypesOnly` accepting `keyof(…)`, `&` and `-`.
- The operand-count errors (2056) and their suggestions.
- `keysText`'s `keyof(S) - ("a" | "b")`.
- The parenthesization of a split bare `any` under `?`, `-`, `.Name` and `[K]`.
- The VS Code grammar's `keyof` move.
- Workspace and CLI groupings keyed by the same tree the formatter prints.
