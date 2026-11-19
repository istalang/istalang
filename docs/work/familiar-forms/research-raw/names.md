---
description: raw output of the research scout for proposal 6 rules 2, 4, 19: `@AliasFor`/`@Warn`, home modules and `export … from`, `op_` names — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 2, 4, 19: `@AliasFor`/`@Warn`, home modules and `export … from`, `op_` names

Unedited output of a research agent run while planning (model: opus). Its brief follows,
then its report. The digest is `../research.md`. Where they disagree, `../decisions.md` wins.

## Brief

Goal: estimate the implementation work for Rules 2 (`@AliasFor`, `@Warn`, std aliases, `unique`, `Map.set`, formatter rewriting alias uses, LSP hint/quick fix), 4 (every type has a home module incl. primitives; `export … from` re-exports; argument-dependent lookup finds `strings`/`math` functions with no import; clash reported at the declaration as 5105; `format`/`graphemes`/`utf16Length` as methods) and 19 (operator functions renamed `op_add` … `op_setIndex`, traits require those names, camelCase exception) of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read those rules, implementation note 3, their behaviour-table rows, spec-change lines and decisions (2–4, 8, 23, 32, 34). The spec is `docs/spec/` (NOT yet edited). Orientation: `AGENTS.md`, `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first), `docs/reuse/modules-and-names.md`, `docs/reuse/calls-and-resolution.md` (outline first). Open findings: `docs/review/proposal-issues-2026-11-19.md` (6.1 set vs setIndex, 6.5 any/all vs futures.any/all, 6.6 WeakMap.includes, 6.7 stale paths), `docs/review/spec-review-2026-11-19.md` (Rule 4 vs §13.1, Rule 19 vs §5.2, Rule 4 vs P18, `format` taking `Array<String>`).

For EACH rule return evidence, not prose:
1. Current state: how the prelude declares primitives and operator functions today; how argument-dependent lookup works (binder `link/`? checker `resolution/`?); whether any re-export exists; how annotations are declared/placed/validated and how a header without body is handled (externs?); how the formatter is invoked from `ista fmt` and LSP and whether it can get a checked program; how operator symbols map to function names (one table? `syntax/expressions/operators.ts`?), how traits name their requirements, how codegen/natives/runtime key operator functions by name (persisted formats / extern keys that embed `add`?). Paths + symbols.
2. Touch points: every file that must change. For Rule 19 count every occurrence to rename (std `.ista`, TS tables, tests, corpus, examples, spec) and say whether `tsm`/a codemod can do it mechanically.
3. Machinery to reuse; duplication/missing seams passed.
4. Size: rough new+changed LOC, tag S/M/L/XL (<100/<400/<1200/>1200) and what dominates — separately for 2a (`@Warn`+`unique`+`set`), 2b (`@AliasFor`+formatter/LSP), 4a (`export … from`), 4b (primitive homes + ADL + clash at declaration + methods), 19.
5. Dependencies: between these rules and with Rule 6 (`Remaindering`/`op_remainder`), Rule 23 (regex home), Rule 24 (`op_call`), proposal 18 packages. Which first.
6. Risks: anything making the text wrong or unimplementable, with evidence. Probe current behaviour with `node dist/cli/main.js check <file>` on files under /private/tmp/claude-501/scratch-p6e/.

Read-only on the repo. Use `tsm` (ts-refactor skill) for TS queries, `rg` otherwise. Report under 1000 words.

## Report

Overall: about 3,000–3,300 new or changed lines across the five parts. Most of it is in 2b (formatter and language-server wiring) and 4a (re-exports in the binder). Rule 19 is almost all mechanical renaming.

## Current state (evidence)

**Rule 2**
- **Annotations** are table-driven: `known` and `placements` in `src/compiler/checker/rules/annotations/placements.ts`, read through `annotationNamed` (`named.ts`) and `#textOf` (`index.ts`).
- **A function header with no body** is a parse error today (probe: `fn any&lt;T&gt;(…) -&gt; Bool` gives 2001). Only `extern fn` may lack a body.
- **One seam for calls:** `judgedCall` (`resolution/applying/call-kinds.ts`). Functions named as values are recorded by `recordValue`, which `closures/function-values.ts:84` calls.
- **Formatting has no checked program.** `ista fmt` calls `formatSource` per file (`cli/commands/fmt.ts:56`). The language server calls `formatModule(tree)` (`lsp/providers/formatting.ts:17`). Identifiers print at `format.ts:79` (`Identifier: (_, node) =&gt; node.text`).
- **Language server:** there is no code-action provider. `Severity` is only `'error' | 'warning'` (`foundation/diagnostics/diagnostic.ts:26`).

**Rule 4**
- **Primitives are declared in no module.** They live in the binder's outermost scope (`binder/module/scope.ts:307`, from `foundation/language/primitives.ts`).
- **Argument-dependent lookup** is in the checker: `argumentDependent` → `declaringModule` → `staticTargetOf` in `resolution/choosing/candidates.ts`. A primitive's module is the prelude there (line ~455).
- **Free calls already use it:** `add(a, b)` on `Duration`s finds `time`'s `add` (probe).
- **No re-exports exist.** `export trim from 'strings'` gives 2013. Exports are computed per module (`module-scope.ts:213`) and read directly at 7 places (`link/index.ts:240,255,411`, `top-level-rules.ts:38`, `star-imports.ts:62,65`, `exported.ts:29`).
- **Clash check:** `checkClashes` with `preludeOverloads` (`constructs/declarations/functions/clashes.ts`) compares a module's functions only against the prelude's. Probe: a local `fn trim(self: String)` gives no error today.

**Rule 19**
- **Names are spelled in two homes.** `binaryOperators`/`unaryOperators` (`syntax/expressions/operators.ts`) hold `add`…`compare` and `includes`. `collectionFunctions.index`/`setIndex` sit in `foundation/language/well-known/implicit-calls.ts`.
- **They are spelled again as literals** in `definition/instructions/primitive-ops.ts` (23 keys), the natives keys (`stdlib/prelude/{arrays,maps,strings}.ts`, 10) and `checker/diagnostics/collections.ts:25,30`.
- **Traits** name their requirements in `prelude.ista:1171–1222`.
- **Naming check:** `followsConvention` (`foundation/language/naming.ts`). Probe: `fn op_add` gives 4013.

## Rule 19 rename count
| Where | Sites |
|---|---|
| Standard library `.ista` declarations | 94 (prelude 63 including 17 trait requirements, decimal 26, time 5). Leave out 5 `floorDivide` (removed by Rule 6) and decimal's 3 `divide(…, places, mode)`, which aren't operators: **about 86** |
| Standard library calls by name | 9, plus about 3 in std tests |
| TypeScript tables, keys and messages | 16 + 2 + 23 + 10 + 2 |
| `test/golden/extern-keys.txt` | 31 lines; its test regenerates them before 1.0 |
| Corpus, suites and examples | 30 declarations and about 25 uses in 19 files |
| TypeScript tests embedding Istalang | 43 lines in 20 files |
| Docs | spec 54, arch 24, reuse 6 |

That is roughly 390 sites. `tsm` can't touch `.ista` files. sed is safe for prelude and time, and for decimal if it skips the 3 places-overloads. The corpus needs judgement, because a user's `add` that `+` never calls keeps its name.

## Size estimates
| Part | Lines | Tag | Dominated by |
|---|---|---|---|
| 2a: `@Warn`, `unique`, `set` | ~200 | M | tests; the warning check goes in `judgedCall` and in function values |
| 2b: `@AliasFor`, formatter, language server | ~1,100 | L, close to XL | signature-equality check (reuse `clashes.ts`'s `Inference.matchExactly` pairing), swapping alias for target during overload choice (not in listings, so completion still sees aliases), alias sites, formatter renames, `ista fmt` loading and checking the project, a new code-action provider, the hint, tests |
| 4a: `export … from` | ~770 | L | binder resolution of chains and `export *` with cycles, one shared reader for the 7 places, formatter import ordering, editor support (outline, completion, rename through `as`) |
| 4b: primitive homes, lookup, clash, methods | ~470 | L (low) | primitives declared as `extern struct`s replacing the outermost scope, a home-module lookup, the clash check extended to home modules (reuse `declaringModule`), test fallout |
| 19 | ~500 changed, ~50 of new logic | L by count | mechanical renames |

## Missing seams
- One table of operator-function names in `foundation/language/well-known`. `naming.ts` must read it for the `op_` exception, and foundation can't import `compiler/syntax`. `operators.ts`, `primitive-ops.ts` and the natives keys should derive from it too.
- `declaringModule` is private to `candidates.ts`; the clash check needs it exported.
- One reader of a module's exports including re-exports.
- A renames input to the formatter.

## Order
1. **2a first:** it is independent and the smallest.
2. **Rule 19 before or together with Rule 6,** so `floorDivide` isn't renamed and then deleted, and `Remaindering` is written with `op_remainder`.
3. **Rule 24 after Rule 19:** it reuses the naming exception, adding `op_call`.
4. **4a, then 4b:** the prelude's `export String from 'strings'` needs 4a.
5. **2b** has no hard dependency.
6. **Rule 23** needs `regex` loaded with no import, which Rules 4a/4b don't provide. Making the prelude import `regex` pulls `json` into every program.
7. **Proposal 18:** its paths (`/std/strings`) and its `_` internal modules decide whether a re-export publishes outside a package. Settle that before 4a lands.

## Risks
1. **The proposal's own alias example fails its rule.** `some` is `M fn some&lt;T, M in Mark&gt;(self: Array&lt;T&gt;, test: Fn&lt;(T,), Bool, M&gt;)` (`prelude.ista:950`), so `fn any&lt;T&gt;(self: Array&lt;T&gt;, f: fn(T) -&gt; Bool)` isn't "exactly" one of its overloads. "Exactly" also doesn't say whether parameter names, defaults, marks and type-parameter names must match.
2. **The formatter rewrite can change meaning** where the target's name is shadowed at the use (a local `some`, an import rename). A site should be recorded only where the target's name resolves to the same function.
3. **"`ista fmt` and the language server's formatting both have [the checked program]" is false today.** Both format a tree alone.
4. **Witness lookup regresses under Rule 4.** Probe: today a user `trait Sized { fn length(self: Self) -&gt; Int }` is met by `String` through the prelude's `length`, because the prelude is the primitive's declaring module. Once the home is `strings`, `besideTypesOrTrait` no longer sees the prelude and that breaks. Witness search needs the prelude added. The proposal is silent.
5. **Re-exports don't say whether `export X from` binds `X` in the exporting module.** The prelude needs `Int` in its own scope, so it either writes both an import and an export, or the rule must say.
6. **Behaviour-table codes are off.** `trim(s)` is 5103 today, not 4000. The `@AliasFor` header row is 2001 today, not 4000.
7. **Open findings:**
   - Confirmed: 6.1 (`m[k] = v` does call `setIndex`; after Rule 19 an alias would rewrite to `m.op_setIndex(k, v)`, so keep `@Warn` and fix the reason), 6.6 (`WeakMap.includes`, `collections.ista:37`), 6.7 (the cited files are `rules/annotations/{placements,index}.ts`; `flow/forward.ts` doesn't exist).
   - Confirmed: `strings.format("{}", 42)` gives 5001.
   - Rule 4's clash at the declaration also covers nominal types (`Duration`), so adding a function to `strings` or `math` can break existing modules. That contradicts §13.1 as the spec review says.
   - The review's "Rule 19 vs §5.2" is stale: spec-changes line 346 already lists §5.2. It lists no `op_` exception for Rule 17's "`_` means private".

Probe files are in `/private/tmp/claude-501/scratch-p6e/`.
