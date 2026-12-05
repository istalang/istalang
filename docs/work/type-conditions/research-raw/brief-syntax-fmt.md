# Brief: parser, formatter and printer seams for proposal 22

WHY: Proposal 22 (docs/proposals/done/22-type-conditions.md; read Rules 2, 3 "spellings", 7 and "Implementation notes") gives one condition grammar parsed by one function at every site (binder, `infer`, shape entry `:`, `case`, pattern type positions), one condition node and one binder node, braces always a shape and `struct { … }` always a type, `shape` a contextual keyword, and an `ista fmt` that rewrites spellings to the bare form using whether each operand is a trait, shape or type (a fact from the checker through `compile.ts`'s `formattingOf` → `formatCheckedModule`). The tech-lead must size and partition the syntax+formatter work and decide whether fmt-from-checker facts is one phase with the parser or later. report-code.md in the same folder already maps the parser sites; read it, don't repeat it. You decide nothing; return evidence.

Answer, with paths, signatures and counts:
1. The formatter: entry, printer tables for type parameters, constraints, struct constraints, case patterns, trait members; how comments are placed on these nodes; existing formatter tests style (property tests? idempotence?). 
2. The checker→formatter seam: `formattingOf` in compile.ts, `formatCheckedModule`, what facts flow today (bare-`any` groupings, alias spellings), how keyed (syntax node identity?), and what happens without a checked program. How would "operand kind per condition node" be added?
3. Type printer: `checker/types/text/type-text.ts` (`mappedText`, `anonymousText`), how constraints and struct constraints print in diagnostics/hover.
4. Parser: how braces in type position are parsed today (anonymous struct type vs struct constraint vs mapped type), where `struct` keyword is consumed, contextual-keyword machinery (how `shape` as a contextual keyword before a declaration name could be added: are there other contextual keywords?), declaration kinds table (trait/struct declarations) for adding a `shape` declaration.
5. Editor/LSP features reading constraint syntax (hover, completion, semantic tokens, outline, rename, VS Code grammar `.vscode/extensions/ista/` and test/vscode-grammar.test.ts reserved words): what must change with the syntax.
6. Spec-example tests: how docs/spec examples are tested (headings as test keys?), so the plan knows what spec edits break.
While tracing, flag duplication, double standards, files over 400 lines and dead code you pass (one line each, with path).

Write the full report to docs/work/type-conditions/research-raw/report-syntax-fmt.md (front-matter like the other files there), evidence only. Do not edit anything else, do not commit. Return a 10-line summary.
