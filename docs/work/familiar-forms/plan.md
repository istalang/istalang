---
description: plan for proposal 6 (familiar forms), started once proposal 21 (type algebra) has landed — the op_ rename first, then nine batches cut by feature, the riskiest started first, each once what it needs has merged, the contracts between them, and a closing step; read before starting or reviewing a familiar-forms batch
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [plan, proposal-6, familiar-forms]
---

# Familiar forms — plan

The contract is `docs/proposals/6-familiar-forms.md`, with every decision folded in (2026-11-20).
Why it says what it says: `decisions.md` and `second-review.md`. Implementation notes:
`research.md`, and the research agents' full reports in `research-raw/`. The plan review:
`plan-review.md`.

**After proposal 21.** Proposal 21 (type algebra, `docs/work/done/type-algebra/`) is implemented before
every other proposal, so every batch here starts after it lands. Literal types are built on its
engine and its one join, and a holder's mark is decided by use through its use-site inference.

Narrowing (proposal 19) and trailing lambdas (proposal 20) are separate work, with plans of their
own still to come.

**Process.** The rename lands alone first, since every batch edits the files it touches. Then each
batch can start once what it needs has merged, the riskiest first. How many run at once isn't
fixed: batches run together only where research shows them genuinely separate, and that research
isn't done yet. Each batch makes its structural commit first, then its behaviour on the cleaned
base. Sizes count changed lines, tests and spec text included.

## Batches

**Step 0**
- **Operator names** (Rule 19; ~0.55k, ~500 of them mechanical renames). `add` → `op_add` and the
  rest, from one table of operator names. Reviewer only. Its one behaviour change,
  `fn add(x: Int, y: Int)` no longer clashing with the prelude's `+`, carries that behaviour-table
  row's test, failing before and passing after. `floorDivide` stays as it is: operator semantics
  deletes it.

**Step 1**, after the rename. The three riskiest start first.
- **Home modules** (Rule 4; ~1.4k). Structural first: one reader of a module's exports,
  re-exports included, replacing the seven direct reads. Then `export … from`; `String` declared in
  `strings`, `Int` and `Float` in `math`, their functions moving with them (about ten
  declarations, with their natives' keys), the prelude and `strings` importing each other; the
  clash at the declaration. Risk: two modules importing each other, and trait matching through the
  new homes.
- **Literal types** (Rules 20, 3, 13; ~2k), on proposal 21's engine and join. Structural first: "a
  compile-time literal" (a written literal, or a name of a literal-typed `const`) replacing "a
  written literal" at about ten places. Then a `const` keeps its literal type; enum constants,
  which edit the same constant code; numbers known at compile time built as a `Float` or `Decimal`
  where one is expected, a step in checking, with literal types joining before values are built;
  `==` on literals, decimal operands, fractional literal types keyed by `Decimal`'s one form
  through the std seam. Risk: overload choice between `add(Int, Float)` and its kin.
- **Literals** (Rules 5, 14, 21, 23; ~1.3k). Escapes, `\0` before a digit an error; operator lines
  in brackets; `"""` as text; then `/regex/` literals: `//` one token, scanned first; the pattern
  checked through the std seam; `regex` among the modules every program loads. Risk: the scanner
  reading `/` by context.
- **Quick wins, standard library** (Rules 7, 8, 9; ~0.5k). Slices clamp and count negatives from
  the end; `xs[-1]`; rounding half away from zero; open ranges iterate.
- **Quick wins, compiler** (Rules 11, 15, 22 and 2's `@Warn`; ~0.55k). `?` on optionals, and on a
  non-optional the `??` error; a pattern over a constant; `none` printing `None`; `@Warn` with
  `unique`, `Map.set` and `slice`'s warning.
- **Fields** (Rules 17, 16; ~0.85k). Structural first: one resolution of a field named in source,
  which every named use goes through and which alone checks privacy, in place of the seven lookup
  helpers; field loops, `keyof` and decoding keep their own path, which never checks. Then `_`
  fields private to their module; JSON decoding fills defaults, through a run-time omitted argument
  in the Definition.
- **Operator semantics** (Rule 6; ~0.4k). `%` truncates, `//` goes, `math.div`, `math.floorDiv`,
  `math.mod`, `Remaindering`; the `%` sites in `time` and `decimal` checked one by one.

**Step 2**
- **Lifetimes** (Rules 24, 18; ~0.55k added, 1.1k deleted, 500 lines of `.ista` migrated), after
  home modules' `export … from`, so its ~170 migrated `hold` sites gain no imports to remove later.
  Structural first: `_ =` reusing must-use's definition of holding. Then `op_call`, then the
  removals and the migration, written as `hold e` once. `holder`, `onExit` and `start` in
  `lifetimes` with `Holder` and `Deferred`, re-exported by the prelude; `holder()` with no type
  argument, its mark decided by use; `_ =` discarding; `drop` on variables. The block forms come
  with proposal 20.
- **Aliases** (Rule 2's `@AliasFor`; ~1.15k), after home modules, since aliases live beside their
  targets. The formatter and editor rewrite to targets, given the renames as data; a module that
  fails to check has only the uses that resolved renamed.

**Step 3: closing** (tech-lead). A review of the whole feature against `main`, its diff from the
commit the rename starts from to the last batch's merge; every behaviour-table row run on `main`;
the proposal marked implemented; the tracker updated.

## Contracts between batches

- **The std seam.** Literal types (`Decimal`'s one form) and literals (the regex pattern check)
  each need a std function at compile time. Every compile result is cached on the `Program`, so both
  go in one required member of `ProgramOptions` (`compiler/program/program.ts`), beside `roles`,
  which every app building a program fills (the CLI, the language server, tests). Whichever batch
  lands first creates it; the second adds its function.
- Where two batches meet, the one landing second owns it: `Holder.kept` and `Deferred.run` becoming
  `_` fields (lifetimes, fields).

## How each batch runs

- One developer in its own worktree, one independent reviewer, and a tester for every batch but the
  rename.
- Acceptance: its rows of the behaviour table (its Rule column); the spec chapters the proposal
  lists for them; `npm run verify` green. Fields leaves `docs/arch/definition.md` true. Each batch
  leaves `docs/arch/architecture.md` true for what it adds, and any layer-rule change is made on
  purpose and stated:
  - home modules: primitives' homes;
  - literals: the scanner's `/`, `regex` among the modules every program loads;
  - literal types or literals, whichever lands first: the std seam;
  - fields: the one point where a field named in source is resolved, also in `docs/reuse/`;
  - aliases: the formatter's renames, code actions.
- A batch merges itself once its reviewer and tester approve.
- A decision that proves wrong mid-batch stops the batch: the developer tells the tech-lead, who
  gets the human's approval, updates the proposal and tells the running batches.

## Around this plan

- **Proposal 21** lands first (above).
- **Proposal 20** after the rename and lifetimes: its block forms need `onExit` and `start`. Its
  rule refusing `?` inside a deferred call counts an optional's `?` (Rule 11) too.
- **Proposal 19** after the compiler quick wins, whose `x?` error it turns into a warning, and after
  literal types, whose "always true" message it shares; the one landing second keeps one message.
- In the tracker: F40 (a named rest through a function value), F41 (re-exporting proposal 18's
  internal modules).
