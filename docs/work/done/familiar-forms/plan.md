---
description: P6 implementation batches and their acceptance criteria after P21. Read when validating or changing familiar forms.
owner: tech-lead
status: complete
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-24
tags: [plan, proposal-6, familiar-forms]
---

# Familiar forms implementation plan

P21 and the type-algebra refactor are on main at `b0b5024d0`. The [proposal](../../../proposals/done/6-familiar-forms.md) is the language contract. The [baseline checks](revalidation.md) distinguish new behavior from regression controls. The [implementation contracts](research.md) give each batch its tests and shared surfaces.

**Process.** Review the operator rename before moving the declarations it renames. Optional propagation can run alongside it and ship independently for P19. Keep the range representation, the type algebra and the module graph in separate reviewed batches because each affects different public contracts. The [independent review](post-p21-review.md) records the verdict and the two subsequent decisions on branches and futures.

| Batch | Starts after | Acceptance at its boundary | Phase commit |
| --- | --- | --- | --- |
| Operator names · 19 | P21 | A local `add(Int, Int)` coexists with `+`. User operators, std traits, indexing and primitive code generation still agree. Keep `floorDivide` until Rule 6. | `1bfd4e291` |
| Optional propagation · 11 | P21 | An optional’s `?` evaluates once, returns the present value or exits with `none`. Existing Result and Never cases pass. P19 consumes this batch as D1 and owns the later redundancy warning. | `69bea17fb` |
| Enum constants · 13 | Rename | Named and inferred variants in module constants and annotations materialize their tags and defaulted fields. Range can build its endpoint through this path. | `f52eb91d8` |
| Home modules · 4 | Rename | An import, re-export and argument-dependent call reach the same declaration. Existing prelude callbacks still resolve. Primitive identity, trait witnesses, cycles, clashes and incremental edits pass. | `1727427c4` |
| Lexical forms · 5, 14, 21, 23 | Rename | Regex, division and adjacent list items scan consistently across line breaks and edits. Raw triple-quoted documentation and expressions preserve backslashes and formatting. Owns the compile-time std options contract. | `bf31daf89` |
| Numeric and literal constants · 3, 20 | Enum constants and lexical forms | Build exact numeric literals at their destination, including nested joins. Existing values keep their representation. Check contextual Decimal equality and exhaustiveness over ordinary Float, plus an effectful integer-singleton producer. Ruled-out arms keep their existing diagnostics and skip behavior. Extend the std service established by the lexical batch. | `7df2bf6ef` |
| Ranges and rounding · 7–9 | Enum constants | A saved inclusive end survives equality and a round trip. Direct and saved slices agree. Open-ended iteration stops at a tested break. Signed ties change only the documented rounding defaults. | `c736ad8e5` |
| Integer operations · 6 | Home modules | Migrate the primitive keys once. Both quotient/remainder laws hold for both divisor signs, Decimal included. Removing `//` gives its migration diagnostic. | `148daf14f` |
| Warnings and library calls · 2 (`@Warn`), 15, 22 | Home modules | Warn once for a selected declaration. `unique`, mutable map `set`, slice warnings, pattern shadowing and optional interpolation have executable examples. | `2f7a57a38` |
| Fields and JSON defaults · 16, 17 | Rename | Only naming a nominal private field is restricted. Missing, null, skipped and ill-typed JSON fields take their specified paths in structs and variants, including through persisted Definitions. | `70470eb7a` |
| Lifetimes and callable structs · 18, 24 | Home modules | `holder()` infers its mark from later uses or a declared destination. An expected `Holder<"ista">` works in a local, return or call argument (§8.1). `hold job()` keeps the future, and release, cycles and discard follow §16. Migrate each removed form at its original ownership scope. | `a7c6b4f18` |
| Function aliases · 2 (`@AliasFor`) | Home modules | A user module and the standard library can declare an alias for one uniquely named target. Array `any/all` call `some/every`. Qualified `futures.some/every` call `futures.any/all`. An overloaded target gives a declaration error. Format unambiguous method and namespace-qualified calls with their target name and corresponding labels. The IDE’s Rename command continues to rename ordinary functions and their references. | `a4461a93e` |

For each added compiler or editor mechanism, name the familiar source example or existing behavior that fails without it. Prefer an existing language or stdlib operation that passes that test. Report production changes separately from tests and source migrations. Each batch updates its proposal rows, affected spec chapters and reuse/architecture entries. Run `npm run verify` before every commit. For the operator rename, run the red/green collision test, the parser’s `operators.test.ts`, the runtime’s `primitives.test.ts` and the operator corpus.

Each phase lead assigns exactly three independent reviewers to the same frozen tree. One Codex reviewer examines code quality exclusively, and one Claude reviewer independently examines code quality. Both look for duplicated rules, inconsistent representations, weak cohesion and complexity that leaks into callers. A second Claude reviewer owns correctness and cold QA, exercising the proposal’s acceptance cases through public entry points. Launch Claude reviewers with `hcom claude --agent reviewer` and the Codex reviewer with `hcom codex --hcom-system-prompt "$(agenti reviewer)"`.

Return each fix to the reviewer who raised the finding. Once Codex approves a tree, hold its review while the two Claude reviewers work through their findings. When both Claudes approve the same tree, compare its hash with the last Codex-approved hash. A matching hash completes review. If it changed, ask the same Codex reviewer for one consolidated re-review with the two hashes, the cumulative diff and the disposition of each finding. Apply the same ordering to further fixes and integration changes. All three approvals must cover the final tree.

Record the three names, roles, verdicts and approved tree hash in the phase report. The phase lead closes finished helpers after handoff, keeps the reviewers reachable through integration, then closes those sessions and removes clean, merged phase worktrees. Identify each owned session and worktree explicitly before cleanup.

Use independent worktrees for parallel batches. The lead integrates shared std declarations, updates `Holder` and `Deferred` fields when both owners have landed, and runs cross-batch cases against the integrated feature.

Finally review the entire feature diff from the recorded starting commit, exercise the proposal table and run verification on the integrated tree. Then update the tracker. Verify Rule 11’s 5406 on the P6 commit. On a tree also containing P19 N1, the expected result is its warning. P19 needs only Rule 11 for propagation. P20 adds block forms and changes capture timing separately. P18’s manifest needs Rule 13. F40 and F41 remain with their owning proposals.
