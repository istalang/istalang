---
status: done
---
PHASE p3a — done
SHIPPED:      Every language-level case of the 59 TS files test-ownership.md gives p3a is in
              test/conformance/, in the section of the rule it tests (22 files deleted whole; the
              rest keep only tree dumps, type identity and spelling, hovers, completions, messages,
              extern keys, formatter output and fast-check properties). Each 02–04 section has
              tests; the ch 02–04 codes are marked, beside 5129 (p3b), 4019 (p3g) and 5185, 5223,
              5641 the moves touched. Thin/missing coverage-map rows covered (ledger below); four
              peer areas ported (#@ from: go divconst/modconst, ts controlFlow, ts literalTypeWidening,
              rust never_type). P1a files of ch 02–04 the moves duplicated were merged into one file
              per rule (optional join, JSON codecs, union uses, conversions, single tuples, tuple
              targets, endless and inferred type matches).
DEVIATED:     none
PLAN IMPACT:  P3c: uncovered-codes.ts lists 5311, 5312, 5313, 5315, 5316 (§7.3 lends) under
              `// 03-literals-and-values` as "not covered yet (p3a)": their cases are in
              src/compiler/checker/rules/lends/lends.test.ts, which p3c owns, so its move deletes
              them (left in place per the lead's rule on moving lines between groups). 5314 is
              covered here (07-variables-and-references/03-references/invalid-lent-reached.ista).
              P3d/P3f/P3c: files p3a added into their sections, all new: 05-type-conditions (removed
              spellings, brace entries, entry inference), 10-01 blocks and 10-03 precedence,
              11-02/11-03, 07-01/07-03, 05-*, 06-01/06-05, 08-01, 13-01, 15-04, 17-02.
DEFERRED:     Qp3a-1 (spec-questions.md, §4.4 recursive lambda) awaits the human; no test for it.
DEBT FILED:   none
QA:           savome, on e3ecd3aff: "VERDICT: fail. One small violation (the five ratchet entries
              below), everything else I checked passes." (5311–5316 under // 03 as "not covered yet
              (p3a)"; it added line-breaks.test.ts for §2.1 row 8). On fa314b376: "VERDICT: fail
              (recorded `changes`). `fa314b376` leaves the one violation from my first run unfixed."
              Told the lead's ruling (the lines stay; p3c deletes them at merge), it recorded approve
              on d17672f49 (herd: p3a done).
REVIEW:       ziruho, on e3ecd3aff: "VERDICT: changes required" (duplicate rule files beside P1a
              ones, names after source TS files, `_` dead constants, several errors per declaration,
              peer ports and a row ledger missing, 5311–5316). On fa314b376: "VERDICT: approve …
              Accepted as the lead's call: 5311–5316 stay in ch03's group, handed to p3c in PLAN
              IMPACT." Nits (line-breaks.test.ts location, 5300/2130 duplicates) fixed; on d17672f49:
              "approve. Both nits are fixed."
RISK:         The slow sweep's acceptedLowers check fails a slice none of whose reject files has a
              `main`; 15 ch 03–04 reject files now end in `live async fn main(): ()` so the remainder
              of each lowers, and the full slow sweep passes (3702 tests). A phase growing the tree
              can redeal slices that way again.
REOPEN:       After the merge, format.test.ts's round trip failed on any-struct-types.ista and
              invalid-case-meanings.ista: the formatter writes its canonical forms (`struct`
              dropped where a type stands, §5.2; a one-name bare `any X` as `any(X)`, §4.2), which
              the kit's tree comparison read as changes. The kit now compares braces by
              `fieldsKindOf` and a whole-taking `any` as called; `takesEveryOperand` (types.ts)
              is the rule's one home (988be6ed7). Not a formatter bug.

## Coverage-map ledger, ch 02–04 rows marked thin or missing (research/coverage-ch02-08.md)

- §2.1#3 declarations in any order: 02-lexical-structure/01-source-text/declaration-order.test.ista
- §2.1#8 CR-only / CRLF programs: `.gitattributes` stores `*.ista` with `eol=lf`, so QA's
  02-lexical-structure/01-source-text/line-breaks.test.ts builds one program with each break through `batchOf`.
- §2.1#12 leading spaced operator: invalid-continuations.ista, continuations.test.ista
- §2.1#16 `café`: invalid-characters.ista; #17 no backslash continuation: same file (`\`)
- §2.1#18 import's bare names on its line: 13-modules-and-packages/01-modules/invalid-import-lines.ista
- §2.2#2 `keyof` reserved: invalid-reserved-names.ista; #3 contextual words: contextual-words.test.ista
- §3.1#5 raw string value, #11 optional in a template, #12 `\${` and `$`, #15 template constant,
  #21 map and string spread, #25 duration without `time`: 01-literals/literal-values.test.ista
- §3.2#1 field-default and `return` openings, #3 generic named form: openings.test.ista,
  meaning-by-type.test.ista (generic `Entry:` built from an expected union)
- §3.3#4 Json member: recursive-unions.test.ista, recursive-literals.test.ista; #7 later duplicate
  key in brackets: literal-values.test.ista
- §4.1#2 operations on `Never`, #3 `while true`, #4 `Unit`: never-and-unit.ista, never-values.test.ista
- §4.1#5 primitive homes and re-exports: names the std's declarations, not a program's text;
  src/compiler/checker/home-modules.test.ts holds it
- §4.2#2 5140: invalid-difference-sides.ista; #7 `Int - -1`: difference-arguments.ista,
  invalid-differences.ista; #15 least-wrapped join: relations.test.ista (all three orders)
- §4.3#3 literal receivers: difference-arguments.ista; #8 invariant part: invalid-invariant-widening.ista
  (known bug B450); #9 `Result<Never, String>` branches: generic-branches.ista
- §4.4#1 5129: invalid-parameter-annotations.ista; #4 recursive lambda: Qp3a-1, no test
- §4.5#1 tuple sendability: tuple-targets.test.ista, invalid-tuple-sendability.ista;
  #11 struct literal target: tuple-targets.test.ista; #12 places left to right:
  distinct-places.test.ista (elements by run-time keys); `*x, x->a = t` is in invalid-targets.ista
- §4.5#7 discarding a known disposable: §16's rule, left to p3c
- §4.6#7/#8 recursive aliases run: recursive-aliases.test.ista, recursive-uses.test.ista;
  #19 5172: invalid-type-match.ista

## Bugs and known-bug files

- B450 (filed): a literal type in an invariant part widens in a join (§4.3).
- B185 (existing): invalid-settled-literals.ista.
