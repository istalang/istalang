---
description: raw output of the research scout for proposal 6 rules 5, 14, 21, 23: a line starting with an operator, `"""` as text, escapes, regex literals — read before implementing those rules; probed on main at 4d93595d, verify against current code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-20
tags: [proposal-6, research, familiar-forms, raw]
---

# Research scout: rules 5, 14, 21, 23: a line starting with an operator, `"""` as text, escapes, regex literals

Unedited output of a research agent run while planning (model: sonnet). Its brief follows,
then its report. The digest is `../research.md`. Where they disagree, `../decisions.md` wins.

## Brief

Goal: estimate the implementation work for Rules 5, 14, 21 and 23 of `docs/proposals/6-familiar-forms.md` in the Istalang toolchain repo (/Users/arash/Projects/istalang). Read only those rules, their rows in "What changes in behaviour", their "Spec changes" lines, and the decisions citing them. The spec is `docs/spec/` (NOT yet edited for the proposal). Orientation: `AGENTS.md`, `src/compiler/AGENTS.md`, `docs/arch/architecture.md` (outline with `rg -n '^#+ '` first, read only relevant sections), `docs/reuse/syntax-and-trees.md`. Open review findings on these rules: `docs/review/spec-review-2026-11-19.md` (search "Rule 5", "Rule 14", "Rule 21", "Rule 23").

Areas: scanner (`src/compiler/scanner/`), parser line/bracket handling (`src/compiler/parser/cursor/`, `layout/`), string/template/docstring tokens, formatter (`src/formatter/`), the `regex` std module (`src/stdlib/`), VS Code grammar (`.vscode/extensions/ista/`).

For EACH rule return evidence, not prose:
1. Current state: the mechanism today (paths + symbol names).
2. Touch points: every file/phase that must change (scanner, parser, checker, lowering, formatter, LSP, stdlib, spec chapters, tests, corpus/examples). Count existing usages in repo `.ista` files/tests of any form the rule removes or changes meaning of (rg counts).
3. Machinery to reuse so no second implementation is written; any duplication or missing seam you pass on the way.
4. Size: rough new+changed LOC, tag S (<100) / M (100–400) / L (400–1200) / XL (>1200), and what dominates.
5. Dependencies: other rules of the proposal it must follow or shares a unit with (e.g. Rule 23 vs Rule 5 on a line-leading `/`; Rule 23 vs Rule 4 home modules).
6. Risks: anything making the proposal text wrong or unimplementable, with evidence. You may probe current behaviour with `node dist/cli/main.js check <file>` on files you write in /private/tmp/claude-501/scratch-p6a/.

Read-only on the repo. Prefer `rg`; for TS symbol queries the `tsm` CLI (ts-refactor skill) works. Report under 700 words.

## Report

**Rules 5, 14, 21 and 23: implementation estimate**

Totals: Rule 21 is S, Rules 5 and 14 are M, and Rule 23 is L (about 600–800 LOC with tests). Together about 1.3–1.6k LOC, mostly tests and spec text. Probes were `ista check` on files in `/private/tmp/claude-501/scratch-p6a/`; nothing in the repo was touched.

### Rule 21: `\r`, `\0`, `\xNN` — S (~40 LOC plus tests)
1. **Current state:** `scanner/strings.ts` is the single home. `simpleEscapes` is a map, `scanEscape` handles `\u{…}`, and `validEscapes` feeds error 1003. `templates.ts` (`TemplateScanner.#scanEscape`) and `scanString` both call it.
2. **Touch points:**
   - Add `r` and `0` to the map and a `\xNN` branch (like `scanUnicodeEscape`, plus a diagnostic).
   - Update the escape regex in `.vscode/extensions/ista/syntaxes/*.json` (`"escape"`, currently `[nt\\"'`$]|u{…}`).
   - Update spec §3.1 and the tests.
   - The formatter keeps strings as written, so it is unaffected.
   - Uses of the new escapes in repo `.ista` files: 0. They are errors today.
3. **Reuse:** nothing new needed. The one-home design is already there.
4. **Dependencies:** Rule 14 makes docstrings use the same `scanEscape`.
5. **Risk:** none.

### Rule 14: `"""` as a String expression — M (~300 LOC)
1. **Current state:**
   - The scanner emits a `docstring` token whose text is raw (`scanDocstring`, `templates.ts:160`).
   - `layout/index.ts:236` turns a docstring item into `misplacedDocstring` (error 2101). Probe on `const t = """a\nb"""` confirms it.
   - `literalFrom` (`parser/grammar/parts/literals.ts`) has no `docstring` case.
2. **Touch points:**
   - **Scanner:** make `scanDocstring` decode escapes. It already builds `LinePiece`s, so use the template path's `kind: 'escape'` pieces and `scanEscape`.
   - **Parser:** `literalFrom` maps `docstring` to `StringLiteral`. That also adds it to the prefix table, so `startsItemOnNewLine` picks it up. Drop or narrow the `layout/index.ts:236` and `:327` special cases.
   - **Other consumers:** `semantic-tokens.ts:85`, `reading/tokens.ts:42`, `describeNext`.
   - **Formatter:** `formatter/expressions/literals.ts` (138 lines) rewrites an expression's `"""…"""` to a backtick template. The `isMultiLine`/`markAsRoot` copy path can be shared.
   - **Grammar and spec:** the VS Code docstring pattern gains `#escape`. §2.3 says "raw", so it needs rewriting, along with §3.1 and the corpus.
   - **Usage:** `"""` appears in 13 lines across 2 `.ista` files, and none of those docstrings contains a backslash. TS tests with `"""` input: about 23 occurrences in 15 files.
3. **Reuse:** the multi-line layout (`multi-line.ts`) and `scanEscape`.
4. **Dependencies:** Rule 21 (shared escape set).
5. **Risks:**
   - **Single-expression bodies:** `fn f() -&gt; String:` followed by an indented `"""x"""` still reads as the docstring slot, because `layout/bodies.ts:111` takes it first. The body is then empty. §2.3 and the proposal need to say so.
   - **Wording:** the proposal calls this "as Python", but the spec's current raw docstrings are changing meaning. The review flags this at L (docstrings with `\d` or `C:\x` stop compiling).

### Rule 5: spaced operator line must be indented deeper — M (~250 LOC)
1. **Current state:**
   - `layout/item-breaks.ts` has `breakSeparatesItems`. It is a pure probe, called from 10 sites.
   - `startsItemOnNewLine` (`grammar/expressions/expression.ts:236`) derives glued versus spaced from the parselet tables.
   - Today a spaced `- b` always continues the previous item. Probe: `(a⏎- b)` and `(a⏎    - b)` both parse as a binary expression.
2. **Touch points:**
   - **Parser:**
     - Needs the indentation of the line the current list item starts on. No such state exists. `Parser.#place.itemStart` serves headers only, and `Region` lacks it.
     - Needs a new diagnostic for a continuing spaced line at the same or shallower indent.
     - The error must be reported where the token is consumed, not inside the probe. "Probes do not mutate" is a project principle.
   - **Formatter:** the separators `[ifBreak('', ','), line]` are in `layout/lists.ts:134` (`commaList`). That is the one home for `(…)` and `[…]`. Change it so the `,` appears only when the next item's first source char is `-`, `*`, `&amp;`, `..` or `/`. About 30 LOC.
   - **Spec and tests:** §2.1, plus `item-breaks.test.ts` and `formatter/item-breaks.test.ts`.
   - **Usage:** existing `.ista` lines starting with a spaced `-`, `*` or `&amp;` inside brackets: 0. The 41 `* as x` lines are import-list openers. Of the 64 `..` lines, those I inspected were all `...spread`.
3. **Reuse:** `parser.columnOf` and `indentationAt`, the existing glued/spaced `spaced` flag, and the tables. Nothing else is needed.
4. **Dependencies:** Rule 23. The `/` clause only has meaning once `/` is a prefix parselet (see Rule 23).
5. **Risk:** the item-start indent must come from the list loop (`cursor/recovery.ts`, the list region), and the incremental parser must carry it.

### Rule 23: `/pattern/flags` — L (~600–800 LOC with tests)
1. **Current state:** `/` is only a binary punctuator (`syntax/expressions/operators.ts:98`). The scanner is context-free and lossless, and `matchPunctuator` is longest-match.
   - No rescan mechanism exists. The cursor only splits `&gt;&gt;`.
   - `Regex` needs `import regex`: probe gives error 4000 on `Regex{"a"}`. This is Rule 4 territory.
2. **Touch points:**
   - **Scanner:** a `regex` token with a body, flags, and the `\/` rule. A raw pattern must never reach comment, string or template scanning. `#` is a comment start, `"` a string and `` ` `` a template, so a parser-driven rescan would have to drop already-recorded comments and diagnostics. So decide regex versus divide in the scanner using the previous token. This breaks `scan.ts`'s "context-free" banner, so amend it.
   - **Syntax and parser:** a new `RegexLiteral` node. It follows `DurationLiteral`, which appears in 10 compiler files: syntax, binder, checker (4), parser, `computation`, `constant-form`, and `deferred-calls` desugaring.
   - **Checker:** type `regex.Regex` through `foundation/language/well-known`. Validate the pattern at compile time, and report a flag diagnostic for `g`, `y`, `u`, `d`, `v` that names `findAll` and `replaceAll`.
   - **Lowering:** build the struct value `Regex{"(?flags)pattern"}`. Constant-form must accept it, since `const r = /x/` has to check.
   - **Formatter:** `asWritten`.
   - **Editor and grammar:** semantic tokens and the VS Code grammar. TextMate has no previous-token context, so use a lookbehind approximation.
   - **Spec and tests:** §3.1, §2.1, §19.2, plus the corpus.
   - **Usage:** `Regex{…}` occurs in 35 `.ista` lines, 1 spec line, and 0 TS lines. `/` is never used after `(`, `,` or `=` today, so nothing existing changes meaning.
3. **Reuse and seams:**
   - `compile()` is private to `stdlib/regex/natives.ts` (LRU-memoized re2js, with `_problem`). The checker cannot import `stdlib` under the layering in `.dependency-cruiser.mjs`. Extract it to a shared module, e.g. `foundation/text/regex-pattern.ts`, imported by both. Otherwise there are two re2js entry points.
   - re2js accepts `(?ims)…` (probed), so no flag translation is needed.
4. **Dependencies:**
   - Rule 4: without it `Regex` is undeclared in user modules.
   - Rule 5: the formatter `,` before a leading `/`.
   - Rule 6: `//` must stay scanned as an operator or comment, not as an empty regex.
5. **Risks (proposal text):**
   - **Contradiction on `/` at a line start:** Rule 23 says "never at a line's start, which continues the item before it in brackets". Rule 5 says the formatter writes a `,` before a line starting with `/` (Rule 23), meaning such a line opens a regex item. The review (line 65) reads Rule 23 as an unterminated regex for `(total⏎/count)`. The scanner design depends on the answer. A workable choice is that a glued leading `/` with a closing `/` on the same line is a regex, as Rule 5 implies.
   - **Rule 23's sentence about line-leading `/` is garbled** ("…continues the item before it in brackets (§2.1) opens one") and needs rewriting.
   - **`[…]` classes:** `/[/]/` ends at the inner `/` because only `\/` escapes, unlike JavaScript. Say so in the spec.
   - **`}` ambiguity:** `}` before `/` is ambiguous (division or regex), as in JavaScript.
