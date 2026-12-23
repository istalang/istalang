---
description: diagnostic model, per-phase catalogs, code blocks, rendering and test assertions — read before adding, reporting, rendering or testing diagnostics
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-13
last_updated: 2026-12-15
tags: [reuse, diagnostics, errors, testing]
---

# Diagnostics

## Units

- declare a phase's diagnostic catalog with typed message factories and code checks → `defineDiagnostics` (`src/foundation/diagnostics/catalog.ts`)
- read what a diagnostic's message was made from, typed, in a tool acting on it (a rewrite, a quick fix), never parsing its wording → `<factory>.argumentsOf(diagnostic)` (`src/foundation/diagnostics/catalog.ts`)
- offer a quick fix for a diagnostic: keep what the fix needs in its arguments, write the fix (`Fix`, `QuickFix`, `src/editor/language-service/quick-fixes/quick-fix.ts`) and list it by code in the one table, which the editor's code actions serve → `quickFixesAt` (`src/editor/language-service/quick-fixes/quick-fixes.ts`); the fixes of parameter words (`esc`, a `clone` where kept, a word dropped) → `writeEsc`, `cloneKept`, `escOrClone`, `dropWord`, `writeConfined` (`src/editor/language-service/quick-fixes/parameter-words.ts`); a `clone` written around an expression, or dropped → `cloneEdit` (every fix keeping a `clone` writes it through this), `writeClone`, `dropClone` (`src/editor/language-service/quick-fixes/clones.ts`); a diagnostic's listed fixes outside the editor, as a rewrite pass applies them → `fixesOf` (`src/editor/language-service/quick-fixes/quick-fixes.ts`); stubs and fields for what an `implements` clause's type lacks, on every diagnostic the clause raises → `declareMissingMembers` (`src/editor/language-service/quick-fixes/missing-members.ts`); imports a fix's text needs for the types it names, and those no import can name → `importsFor` (`src/editor/language-service/quick-fixes/import-edits.ts`), fed by what the printer says it names, and spelling a clashing type parameter by a fresh name (`Writing` { `naming`, `renamed` }, `src/compiler/checker/types/text/naming.ts`; `typeTextAt`, `traitBoundText`, `slotText`, `signatureOf` and `Checker.lookup.boundTextOf` take one), never an import line written by hand nor a second walk over the types
- look up a phase's 1000-code block → `codeBlocks`, `codeBlockSize`, `DiagnosticPhase` (`src/foundation/diagnostics/code-blocks.ts`)
- test whether a `Diagnostic` is an error (stops compilation) vs a warning or a hint (advice on correct code, which editors show and the CLI leaves out) → `isError`, `isProblem`, `Diagnostic`, `Severity` (`src/foundation/diagnostics/diagnostic.ts`)
- list diagnostics in their one order: position, then code and message → `compareDiagnostics` (`src/foundation/diagnostics/diagnostic.ts`)
- format diagnostics with a `path:line:column` header, source line and caret, each related location as a note, every module's in order → `renderDiagnostics` (`src/foundation/diagnostics/render.ts`)
- write all module diagnostics, hints left out, with an error and warning summary count → `reportDiagnostics` (`src/cli/report.ts`)
- report command-line paths that load no module, and why → `reportUnloadable` (`src/cli/report.ts`)
- one module's diagnostics from every phase, sorted (an editor's document) → `diagnoseModule` (`src/compiler/compile.ts`); every module's → `diagnose`; of the code a build uses alone, as a release build counts them when asked (§17.3) → `compileProgram`'s own `diagnostics` (`src/compiler/compiled-by-use.ts`), never `diagnose`, which checks every module whole
- the packages' catalog (6000–6999: a manifest's or lockfile's values, and a graph's link errors) → `packageDiagnostics` (`src/packages/schema/diagnostics.ts`)
- word a checker diagnostic by a declaration's hint (§5.5): attach what it is about where it is made → `concerning` (its involved types, or a subject), `subjectOf` (a declaration with its type arguments, a trait's `Self`) (`src/compiler/checker/contexts/diagnostic-about.ts`); the hints wording each code → `hintsWording`, what a hint on a declaration may name → `placeholdersOf` (`src/compiler/checker/rules/annotations/hints/table.ts`); a hint's text → `rendered`, `unknownPlaceholder` (`rules/annotations/hints/templates.ts`); a hint's texts by field name → `checker.annotations.textsOf`; read and rendered where a module's diagnostics leave the checker → `Hints` (`rules/annotations/hints/index.ts`)
- the checker's one catalog → `checkerDiagnostics` (`src/compiler/checker/diagnostics/index.ts`), whose shared codes (5000–5059) sit there and each feature's blocks in a part beside it, named for the feature, its banner listing its blocks (`lifetimes.ts`: holders and disposal 5700–5799; `concurrency.ts`: 5600–5699; `closures.ts`: 5500–5599)
- state the diagnostics a module must report → a conformance file marking each, `#~^ <code> \`<span text>\`` on a line of its own below the one its span starts, and no other (`test/conformance/<chapter>/<section>/`, most named `invalid-*.ista`; `docs/reuse/testing.md`, "Add a conformance test")

## One-way rules

- Never build a `Diagnostic` literal by hand; call the typed factory in the phase's `diagnostics.ts` catalog (`src/foundation/diagnostics/catalog.ts`). A factory makes a `Diagnostic<Where>` at a span of either kind: the binder and checker report at anchored spans and convert as their diagnostics leave (`diagnosticIn`); the scanner, parser and program report at text spans.
- Each phase returns its diagnostics as values with its result; there is no global sink (`docs/arch/architecture.md`, Phase contracts).
- A declaration words a checker diagnostic only through a hint annotation, read where the module's diagnostics leave the checker, never while reporting: a report site attaches what the diagnostic is about with `concerning`, and a channel passing a diagnostic on never rebuilds it without that. A type rebuilt keeps its alias spelling (`types/type/alias-uses.ts` banner), or an `@OnEmpty` hint silently goes.
- Tests assert `reportedIn(source, diagnostics)` against codes and span texts, never message wording or raw offsets (`src/foundation/diagnostics/diagnostic.test-kit.ts`).

## Recipes

### Add a diagnostic code

1. Pick the next unused code in the phase's block (`src/foundation/diagnostics/code-blocks.ts`).
2. Add `name: { code, severity?, message: (...) => ... }` to the phase's `diagnostics.ts` (or `src/compiler/checker/diagnostics/`).
3. Call the factory at the offending `Span` (or `UseSite` in the checker) and assert it with `reportedIn` / `reportedOnce`.
