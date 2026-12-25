---
description: examples in documents, highlighting and module descriptions — read before reading `ista` fences, checking an example, colouring code or printing a declaration outside an editor
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [reuse, documentation, examples, highlighting]
---

# Istalang code in documentation

## Units

- read the `ista` examples of a document or a docstring, each with its form, error code, title, heading, line and where each code line stands → `examplesOf` (`src/documentation/index.ts`)
- check every example of a document, as its fence says it must do, on what the page's earlier examples declare and the setup beside it → `checkDocument`; of a text in hand, on a setup's text → `checkExamples`; a constant's call runs as a build runs it; one titled `….test.ista` is checked as a test module; the path of that setup → `setupPathOf` (`src/documentation/index.ts`)
- print what a checked example reports as `ista check` prints it → `reportOf` (`src/documentation/index.ts`)
- colour code as an editor on `ista lsp` does, from its text alone → `highlight` (`src/documentation/index.ts`); never the VS Code grammar, which guesses
- describe a module for its users: its docstring, and each public declaration with its head, documentation, the type it belongs to, the module that shows it (`owner`: the one declaring it, or the one described where that is internal) and whether an operator calls it (`isOperator`); never work either out from `declaredIn` or a name → `describeModule`; several checked as one program → `describeModules`; every std module → `describeStd` (`src/documentation/index.ts`)
- list a declaration or a module by its documentation's first sentence → `summary`, and `details` for what follows it, of what `describeModule` gives; of any other text → `summarized` (`src/documentation/summaries.ts`)
- print a function's or a declared type's declaration as code to read, at a glance or whole for documentation → `signatureCode`, `typeDeclarationCode` (`src/editor/language-service/signatures/declaration-code.ts`)

- show a program, or a named part of its file, on a page of the site or the landing → `::program{file="…" part="…"}` in a page (`website/README.md`), `programPart` (`website/src/docs/program-parts.ts`); never a copy of its code
- draw `ista` code on the site, coloured by the compiler → a fence in a page, `CodeLines` (`website/src/landing/code/code-lines.tsx`) on the landing

## One-way rules

- Every `ista` example outside the spec is checked: a document holding examples is matched by `test/documents.ts`, and what its examples use without the page showing it is its `.setup.ista` file, never a comment, an unchecked fence or a copy of what an earlier example declares.
- Code that must be refused says so with `error <code>`, naming the one code it shows.
- The site's pages are plain Markdown, no MDX, so a page and its Markdown twin say the same (`website/src/docs/page-text.ts`).
- A colour of the site is a variable of `website/src/styles/theme.css`, for the docs and the landing alike.

## Recipes

### Add a page to the docs

1. Write `website/src/content/docs/<section>/<page>.md` (`website/README.md`, "Write a page").
2. List it in `website/src/docs/page-list.ts`, where a reader of the pages before it is ready for it.
3. `npx vitest run --project quick test/documents.test.ts -t <page>` checks its examples; `npm run site` everything.

### Change the skill

1. Edit `skills/ista/SKILL.md` or a file of its `references/`; what its examples use without showing is in the `.setup.ista` beside it. The root stays within 6,000 tokens (`tokensOf`, `scripts/skill-bench/tokens.ts`).
2. Its examples have a domain and names of their own, never a benchmark task's (`scripts/skill-bench/setups.test.ts` compares the names), nor a library's in `examples/`. An error that names a library's declaration is the task's prompt's to prevent, not the skill's.
3. `references/std.md` is written from the std's docstrings: `npm run skill-std`, after any change to them.
4. `npx vitest run test/documents.test.ts scripts/skill-std.test.ts scripts/skill-bench/setups.test.ts` checks all of it.
5. `npm run skill-bench -- run --label <name> --setups root` says whether models write better for it, on the tuning tasks.
