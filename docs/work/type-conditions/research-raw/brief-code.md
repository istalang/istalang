# Brief: compiler and corpus inventory of type conditions

Why: proposal 22 (docs/proposals/done/22-type-conditions.md, not written yet) designs one consistent set of
type conditions for Istalang (a new subtype bound `T extends U`, and the existing `T is Trait`,
`S is struct {…}`, `S in U`, `infer T is C`, associated-type bounds `type K is C` / `type M in U`,
packs, type `match` cases). Its implementation plan needs to know how the compiler represents and
checks them today and how much source uses each form.

Work in this worktree (main). Use `tsm` (ts-refactor skill) and `rg`. Report evidence (paths, symbol
names, line counts, counts), never design advice.

1. Pipeline: where each condition form is scanned/parsed (syntax node kinds), bound, represented in
   the checker (types/records for constraints, member parameters, struct constraints, infer
   variables, associated-type bounds), and checked (constraint satisfaction, implication between
   constraints, a type parameter inside a generic body, inference upper bounds, type `match`
   reduction). Name the modules and their sizes; note where the same condition is handled by
   separate code per position (type param vs associated type vs infer vs case) — duplication.
2. Corpus counts, split by `src/stdlib/**/*.ista`, `test/**/*.ista` (and other .ista), and string
   sources inside `*.test.ts`: `is struct`, `T is <Trait>` constraints, `in <Union>` member parameters
   (group by union: Mark, Persistence, Sendability, Status-like user unions, keyof), `infer X is`,
   associated `type X is`/`type X in`, `case struct`, packs `<...A>`.
3. Struct constraints in use: does generic code write fields through a struct constraint
   (`t.x = …`)? Are `[_]` entries used, and where? Do any `is struct {…}` uses only read fields
   (could a read-only shape bound `{…}` serve)?
4. Marks: confirm or correct the inventory in `git show exit-outcomes:docs/work/exit-outcomes/research-raw/report-marks.md`
   section 1 against main's code (file names may have moved).
5. Value-level `x is T`: what it accepts in the checker (types, traits, any, struct constraints).

Write the full report to docs/work/type-conditions/research-raw/report-code.md (front-matter:
description, owner: tech-lead, status: active, applies_to: istalang, last_verified/last_updated:
2026-12-02, tags) and return a 10-line summary. Do not edit anything else.
