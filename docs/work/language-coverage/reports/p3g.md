---
status: done
---
PHASE p3g — done

SHIPPED: ch 12 and 13.1 covered in `test/conformance/12-errors-and-panics/` and
`13-modules-and-packages/`; 13.2 has its types' suite. Every assigned TS file's language-level
cases moved. The 28 codes the new files mark, and the three sections they cover, are off the
ratchet lists; 3001 and 6000–6026 stay listed, each with a reason.

- ch 12: `?` operands and exits, both the diagnostics and the runs; `try`/`catch` rows, each with
  its handler's type and the expression's; refused works; the prelude's three re-exports; traces
  (literal, defaults, std calls, widened values, generics, lambdas, resumed async functions); the
  bugs that panic, with their safe variants; panics in a `try` work; Results crossing instances.
- ch 13.1: renames; `*` and namespaces; ambiguity only where used (patterns included); prelude
  joins; re-export lists (star with named items, parenthesized, `* as m` refused, private, missing,
  conflicting, own scope, cycles); internal modules; paths (dots, trailing `/`, climbing, missing);
  import cycles; argument-dependent lookup (primitive homes, type arguments, third modules,
  anonymous structs and unions, a generic function instantiated in another module); externs of one
  short name; a constant hidden through a re-export chain.
- Codes of p3g's ratchet group whose rule another chapter states are tested where that chapter
  states it, as new files: 4001, 4014 and 4021 (§7.1), 4011 (§5.3), 4012 and 4013 (§5.2), 4019
  (§2.2), 4020 (§4.1) and 4025 (§11.3).

Coverage rows (`research/coverage-ch09-13.md`), thin or missing:

| # | Where now | |
|---|---|---|
| 200, 203, 204 | `propagation.test.ista`, `invalid-propagation.ista` | covered |
| 211 | `panics.test.ista` | covered |
| 214 | `invalid-attempts-scope.ista` | covered |
| 215 | `propagated-results.test.ista` | covered (the spec's example) |
| 217 | `results.ista` (P1a) | covered |
| 218 | — | untestable in the tree: a release build is `ista build`'s option (`src/cli/commands/build*.test.ts`) |
| 220 | `panics.test.ista` | covered as an instance's result; an `Inbox` isn't sendable to a child, so a reply into one isn't a suite's |
| 224 | `live-eager-panic.ista` (P1a) | no `onExit` on a panic is covered; revertible messages staying and spawned instances running on are host-level (`runtime/host/instances/commits.test.ts`, golden `spawn-panic`): a suite can't read a panicked instance's inboxes |
| 228 | — | untestable in the tree: needs a host binding an extern (golden `host-codecs`) |
| 233, 234, 235 | `01-modules/re-exports/` | covered |
| 238 | `01-modules/internal-modules/` | covered within one package; another package's internal module only through `/std/_endings` |
| 244 | — | 3001 untestable in the tree: needs two module loaders answering one path differently (`program.test.ts`) |
| 248 | `01-modules/paths/invalid-climbing-path.ista` | covered |
| 251 | — | tooling: which files `ista check` takes (`project/project.test.ts`) |
| 254 | `01-modules/argument-dependent-lookup/lookup.test.ista` | covered |
| 257 | `01-modules/argument-dependent-lookup/invalid-anonymous-lookup.ista` | covered |
| 258 | `01-modules/externs/both.ista` | checked only: two modules' externs of one short name compile as two functions; binding by module path needs a host (golden `extern-keys`) |
| 266, 273, 276–278 | — | tooling over packages on disk (`src/packages/`, `src/cli/commands/packages/`) |
| 275 | `src/packages/schema/codec/lock.test.ts`, `src/packages/graph/link-errors.test.ts` | covered in TS (6021–6023, 6026), written during examination |

DEVIATED:
- `src/packages/schema/manifest-check.test.ts` stays whole: its cases diagnose a package on disk
  through the project loader (manifest at `/pkg/package`, lock, vendor), which no conformance file
  can name. `research/test-ownership.md` counted its 11 cases as language-level. The 6xxx codes stay
  listed under three reasons naming where each is tested: the root manifest, lock state, the link
  graph.
- Cases asserting a message keep it in TS: `_attempts.test.ts` now words `RowOf`'s and `Tried`'s
  hints only. Each `try` row's types, which the old test read from messages, are pinned exactly in
  the tree: `e` and the expression fit the row's types, and a `let` each initializes takes a value of
  them (§7.1), so neither wider nor narrower passes.
- `program.test.ts` keeps 3001 and the loader assertions; its 3000 moved. `star-imports.test.ts`
  keeps the binder-API assertions only.
- ch13 is grouped by rule (`imports/`, `re-exports/`, `argument-dependent-lookup/`, `prelude/`,
  `paths/`, `cycles/`, `internal-modules/`, `externs/`), one fixture set each; P1a's `adl.ista` whole
  program became a case of `argument-dependent-lookup/lookup.test.ista`, and its
  `invalid-results.ista` merged into `invalid-propagation.ista`. `run-panic.ista` and
  `patterns-panic.ista` stay: their goldens record the panic's frame, which no suite reads.
- Formatting: the new files are in the formatter's canonical form, except four marked
  `# disable-ista-formatter`, whose subject is a form the formatter rewrites (simplified paths,
  multi-line lists, a trailing comma), and marker files where the formatter separates a re-export
  from the marker below it.

PLAN IMPACT:
- `uncovered-codes.ts` loses lines filed under p3a (2001, 2002, 2008, 2013, 2038) and p3f
  (5408, 5436). `uncovered-sections.ts` loses `02-lexical-structure/02-reserved-words-and-modifiers`
  and `04-types/01-built-in-types-and-conversions` (p3a). Each removal is a line those phases
  delete too, or one they find gone.
- New files in other phases' sections (named above): new files only, no edits.
- `spec-questions.md` is new, with the `# p3g` section; other phases add their own.
- Two shared test kits assumed what the old corpus never broke, and now normalize like the code
  they test: `bind.test-kit.ts` `isLookedUp` skips a renamed import's source name (only its alias
  is in scope), and `format.test-kit.ts`'s round trip compares import paths simplified, as the
  formatter writes them. Other P3 phases adding unusual programs can trip whole-tree tests the same
  way: run `npm test`, not only the chapter slices.
- QA wrote `src/packages/schema/codec/lock.test.ts`'s 6021–6023 case and
  `src/packages/graph/link-errors.test.ts` (6026); both are in this phase's commits.

DEFERRED: none

DEBT FILED (by the reviewer, in debts.md):
- `uncovered-codes.ts` seeded by catalog block, not by the rule's chapter; covering a code edits
  another phase's group.
- `spec-questions.md` created by each P3 phase: add/add conflict at merge.

BUGS: none filed. No expectation the spec backs failed.

SPEC QUESTIONS: Qp3g-1 (§12): whether an `Error`'s trace lists the callers awaiting its function.
After a resume it doesn't today.

QA (mosova), first run: VERDICT: fail. 1. quick-tier `src/compiler/binder/module/visibility.test.ts`
fails with this diff (`unseen` holds `Duration`, `length` source names of aliased imports in
`invalid-renames-std.ista`); fix `isLookedUp` in `bind.test-kit.ts`. 2. `manifest-check.test.ts`
keeps its 11 cases: a plan-level miss for the lead to accept or amend. 3. rows 275 and 6026 had no
test anywhere; QA closed both (E2E TESTS ADDED: lock.test.ts case, link-errors.test.ts).
QA (mosova), recheck of 660f06f1a: "VERDICT: pass. I recorded `herd verdict p3g approve`. The fix
commits cleared the one violation. `visibility.test.ts` now passes in full, including the `length`
name I hadn't traced. The ch12 and ch13 conformance slices and everything under `src/packages` also
pass, 271 tests across 15 files. […] Still open for the lead, not blocking: `manifest-check.test.ts`
keeps its 11 cases and codes 6000–6020 stay on the uncovered list. The conformance harness can't
state a manifest, so this is a plan-level miss for the lead to accept or amend. Rows 218, 224, 228
and code 3001 stay host or tooling-level, as the report says. The Qp3g-1 question about whether a
trace lists awaiting callers is still waiting on the human."
REVIEW (vuluko), first run: changes required — ch13 folders by source file not rule, duplicate
fixtures; ch12 restating P1a files; one blanket reason for 6xxx; traces pinned to absolute lines;
no report; out-of-section files to raise with the lead; try rows not pinned exactly; binder-API
assertions dropped; nits.
REVIEW (vuluko), recheck of a049248a4: "VERDICT: approve with debt" (all six resolved; report to
update). Recheck of 9ef7579ec: "approve". Recheck of 660f06f1a: "approve. isLookedUp now excludes a
renamed import's source name by reusing boundName from module-directives". Recheck of 8f78e075b:
"approve. The round trip keys import paths with the existing simplifiedImportOf, the same rule the
formatter writes by; no second rule. Nit: the edited TSDoc line in format.test-kit.ts runs past
the wrap width" (re-wrapped).

RISK: none
