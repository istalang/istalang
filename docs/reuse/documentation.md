---
description: examples in documents, highlighting and module descriptions — read before reading `ista` fences, checking an example, colouring code or printing a declaration outside an editor
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [reuse, documentation, examples, highlighting]
---

# Istalang code in documentation

## Units

- read the `ista` examples of a document or a docstring, each with its form, error code, title, heading, line and where each code line stands → `examplesOf` (`src/documentation/index.ts`)
- check every example of a document on the setup beside it → `checkDocument`; one example, as its fence says it must do, on a setup's text, and as a test module where its title ends in `.test.ista` → `checkExample`; the path of that setup → `setupPathOf` (`src/documentation/index.ts`)
- print what a checked example reports as `ista check` prints it → `reportOf` (`src/documentation/index.ts`)
- colour code as an editor on `ista lsp` does, from its text alone → `highlight` (`src/documentation/index.ts`); never the VS Code grammar, which guesses
- describe a module for its users: its docstring, and each public declaration with its head, documentation and the type it belongs to → `describeModule`; every std module at once, checked as one program → `describeStd` (`src/documentation/index.ts`)
- print a function's or a declared type's declaration as code to read, at a glance or whole for documentation → `signatureCode`, `typeDeclarationCode` (`src/editor/language-service/signatures/declaration-code.ts`)

## One-way rules

- Every `ista` example outside the spec and the guide is checked: a document holding examples is matched by `test/documents.ts`, and what its examples use without showing is its `.setup.ista` file, never a comment or an unchecked fence.
- Code that must be refused says so with `error <code>`, naming the one code it shows.
