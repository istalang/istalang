---
description: evidence and a design sketch for a general @MustUse and a declarer-customised diagnostics mechanism (Rust `#[diagnostic::…]` style) — peers, today's annotations and diagnostics, which diagnostics a declarer would customise, must-use today, and one generic seam with options
owner: tech-lead
status: active
applies_to: src/compiler/checker/rules/annotations, src/compiler/checker/rules/disposal/must-use.ts, src/compiler/checker/constructs/declarations, src/foundation/diagnostics, src/stdlib/prelude, docs/spec/05-declarations, docs/spec/16-lifetimes-and-disposal
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, diagnostics, annotations, must-use, try-catch, research]
---

# Declarer-customised diagnostics and `@MustUse` (main `b5292e237`)

Probes: current `dist`, scratch `test/zz-diag{1..4}.ista` (deleted).

## Verdict

Three diagnostics want declarer text: **5170** (`RowOf`, now), **5025** (`Tried`'s must-use, now —
the default leaks `Tried<…, "result">`), **5101** (library traits, later). `@Warn` (5915) is the
precedent. One seam: the reporting site names the declaration the diagnostic is *about* (subject +
its type arguments); one entry at the checker's single exit (`diagnosticsIn`, `module-checks.ts`)
replaces the message with the subject's annotation text; code, span, severity and `arguments` stay,
and the default message moves to a related location at the subject. `@MustUse` is semantic (changes
which programs are errors), takes `Result` off its special case; `Future` stays on ownership.

## 1. Peers

| Peer | Declarer says | Where | Placeholders | Rules |
|---|---|---|---|---|
| Rust `#[diagnostic::on_unimplemented]` (1.78) | `message`, `label`, `note` | trait declarations | `{Self}`, `{GenericParam}`; unknown warns | first wins; unknown keys warn; malformed never errors |
| Rust `#[diagnostic::do_not_recommend]` | — | a trait impl (report the outer goal) | — | — |
| Rust namespace (RFC 3368) | — | — | — | hints may be ignored, never change results, never hard-error |
| Rust nightly | `on_move` (on `Rc`/`Arc`), `on_const`, `on_unknown`, `on_unmatched_args`, `on_type_error` | — | — | unstable |
| Rust internal `rustc_on_unimplemented` | `on(…)` filters (`Self = "…"`, `from_desugaring = "TryBlock"`, `crate_local`), `{this}`, `{item_context}` | std only | — | std's `Try`: "a `try` block must return `Result` or `Option` (or another type that implements `{this}`)" — our 5170 case |
| Rust `#[must_use = "msg"]` | message in the lint | struct, enum, union, fn, trait | none | warning; `_ =` discards |
| Rust `#[deprecated]` | note | items | none | warning |
| Scala `@implicitNotFound` / `@implicitAmbiguous` | whole message | type class or using-parameter / a competing implicit | `${X}` | — |
| Kotlin `@Deprecated` / `@RequiresOptIn` | message, `ReplaceWith`, level | declarations / marker class | — | warning/error/hidden; opt-in propagates |
| Swift `@available(message:, renamed:)` | message, fix-it | declarations | none | `@discardableResult` opts out of unused-result warnings |
| C# `[Obsolete(message, error)]` | message, error flag, `DiagnosticId`, `UrlFormat` | most declarations | id | CS0618/CS0619 |
| TypeScript | none; libraries resolve to string-literal / branded "error" types (#23689, PR #40468 unmerged) | type level | template literals | silent in generics |

Sources: doc.rust-lang.org/reference/attributes/diagnostics.html, RFC 3368,
blog.rust-lang.org 1.78, rustc_on_unimplemented docs, core `try_trait.rs`, rustc-dev-guide
diagnostics, rust PR #154678; scala-lang.org implicitNotFound/implicitAmbiguous; kotlinlang.org
Deprecated, opt-in; docs.swift.org attributes; learn.microsoft.com ObsoleteAttribute; TypeScript
#23689, #40468.

Rust left out of stable: `on(…)` filters, `{this}`/`{item_context}`, `parent_label`,
`on_unimplemented` on types, any severity/result change — hints never change what compiles, may be
dropped, malformed never stops compilation (cross-version/implementation freedom; guard against bad
library text). Filters deferred to a future `if()`.

## 2. Istalang today

**Annotations (§5.5):** ordinary structs — prelude `Warn{message}`, `AliasFor{name}`,
`Waypoint{label}`, `_Parametric` (`prelude.ista:1151–1170`); testing `Suite{title}`; json
`JsonName`, `JsonSkip`, `JsonBigInt`; lifetimes `Holds`, `Keeps`. Checked in
`rules/annotations/index.ts` (value as a constant, memoized per node; placement from the typed table
`placements`); read via `namedOn(declaration, wellKnown.x)` (only `FunctionDeclaration |
ExternStructDeclaration`; checks the struct head first, `annotationTypeHead`, avoiding cycles).
Allowed on fields, functions, struct declarations, statements (`@Waypoint`); traits, type aliases,
enums, variants, constants, imports are `annotatedNowhere` (5903). `@Warn` reports 5915 per use with
its message, noted during body checks (`uses.ts`) and resolved after the module's check
(`checkWarnedUses`, `module-checks.ts:62`) "so checking a use never recursively demands its own
annotations".

**Diagnostics:** `defineDiagnostics(phase, templates)` (`foundation/diagnostics/catalog.ts`),
typed factories, `argumentsOf`; checker codes 5000–5059 in `checker/diagnostics/index.ts` + parts;
messages take text (`typeText`). `Diagnostic` = `{code, severity, message, span, arguments,
related}`; LSP sends related as `relatedInformation` (`editor/lsp/diagnostics.ts:104`). Single exit:
`ModuleChecks.diagnosticsOf` → `diagnosticsIn` (`module-checks.ts:110`). Tests assert codes and
spans, never wording.

| Code | Reported at | Subject | Placeholders | Assessment |
|---|---|---|---|---|
| **5170** noCaseMatches | `reduction-requirements.ts:76` (noted `reduces` check, `type-parameters/index.ts:178`), at the instantiation | the alias + arguments | alias's type parameters | needed now: "No case of RowOf<Int> matches its subject … such as 'case _'" at `try { 5 }` |
| **5025** unusedValue | `must-use.ts:61` | held part's nominal declaration | type's parameters | needed now |
| **5101** notConforming | `witnesses/meetings.ts:57` | `constraint.trait` | `{Self}`, trait parameters | strong, later |
| 5134 | `shortfalls/index.ts:290` | anonymous struct constraint | — | skip |
| 5002/5003 | `explanations.ts:113/201`, `applied-call.ts:312` | an overload set (receiver type? one candidate?) | argument types | plausible for F41; defer |
| 5016 | various | `op_*` by name | — | skip |
| 5100 | 5 sites | function + type parameter | `{param}` | later |
| 5915 | `annotations/index.ts:184` | function | none | exists (`@Warn`); functions only |
| 5302, 5060, 5023, 5600 | — | language-defined concepts | — | leave |

Side findings: a failed nested witness reports the inner goal (Rust's `do_not_recommend` case; not
needed); `"${P{x: 1}}"` with no `toString` gave no error (uninvestigated).

## 3. Must-use today

In `rules/disposal/must-use.ts`: `checkDiscarded` (statements `statements.ts:86`, select cases
`select.ts:96`) passes `requiresHandling = resultPartsOf(...) !== undefined` (Result is the only "must
use, `_ =` may discard" type); `checkExplicitDiscard` (`_ =`, `patterns/walk/index.ts:206`,
`assignments.ts:309`) passes `() => false`; `needsOwner = awaitedOf(part) || isDisposable(part)`
(futures and disposables can't be discarded); unions/holders via `heldType` (`foldValue`); advice
text hard-coded in `advice()`. Bare `try { … }` today: accepted silently.

Moving onto prelude `@MustUse`: **`Result`** — `requiresHandling` becomes "the part's nominal
declaration carries `@MustUse`", decided from the struct head; `advice()` loses its Result branch;
enum declarations must accept annotations (5903 today). **`Future`** — keep on ownership (it is
disposable, `prelude.ista:772`; `_ =` stays an error); `awaitedOf` in `needsOwner` looks redundant
with `isDisposable` (try deleting). **`Tried`** — `@MustUse{…}` on `struct Tried`; its text must
replace the **whole** 5025 message (the default leaks internals and suggests `_ =`). Function-level
must-use later. Spec: §16 list ("a value of a type declared `@MustUse` (§5.5), as `Result` and
`Tried` are"), §5.5, §19. Severity stays an error.

## 4. One generic seam

- **Subject:** checker-internal `DiagnosticSubject = { declaration, typeArguments }` on the
  `'diagnostic'` `CheckerNote`; `foundation/diagnostics` untouched. Set at 5170 (alias), 5025
  (held nominal), later 5101 (trait, `Self` = failing type).
- **Render in one place:** a per-module entry wrapping `diagnosticsIn` reads the subject's hint for
  that code family (typed table `satisfies Record<Hint, {codes, places}>`) and renders. Exit-time
  reading keeps `@Warn`'s no-cycle property; as an entry its reads are recorded inputs. `@Warn` can
  fold into the same pass (an `annotatedUse` note is a subject whose diagnostic exists only with the
  annotation) — a separate structural first commit.
- **Fixed:** code, span, severity, `arguments`, existing related; appended related: the default
  message at the subject's declaration name.
- **Template:** a plain String; `{Name}` = a subject type parameter (`{Self}` on traits), `{{`
  escapes, printed with `typeText`. Unknown placeholder: a compile error at the annotation (a new
  59xx code) — strict like §5.5; the toolchain ships with its std and manifests pin a toolchain
  range. Hints never change results; only `@MustUse` (semantic) does.
- **Placement:** extend `AnnotationPlace`/`placements` to traits, type aliases, enums; widen
  `namedOn`.

| | Vocabulary | For | Against |
|---|---|---|---|
| **A** (recommended) | one struct per situation: `@OnNoCase{message}` (alias, 5170), `@OnUnmet{message, note = ""}` (trait, 5101/5114), `@MustUse{message = ""}` (type: fact + 5025 text), `@Warn` as is; typed table of codes/places | self-describing, placement checked, no code numbers in library text | a struct per family |
| B | `@Diagnosed{code, message}` | data-only | text tied to codes; still needs a code→subject table; stacking |
| C | type-level `Refused<"…">` case in a type `match` | per-case texts | type matches only; needs `case _`; a punned type |

F7 under A:

```ista
@OnNoCase{"try needs work that can fail: a Result, an optional, or a future of one; this work gives {W}"}
type RowOf<W> = match (W,): …

@MustUse{"'try { … }' runs nothing without a handler: add 'catch fn(e): …'"}
struct Tried<W, M in Mark, R> { … }
```

Editor: Problems/hover show the rendered text; the related location opens the declaration (`std:`
served); completion offers the structs; code actions read `argumentsOf`. Cost small–medium
(placement for 3 kinds, subject at 2–3 sites, one render entry + `@Warn` fold, template check + one
code, `@MustUse` in `must-use.ts`, prelude annotations, spec §5.5/§16/§19/cheat sheet,
`docs/reuse/diagnostics.md`). Risks: poor library text (mitigated by the related default); two
mechanisms if `@Warn` isn't folded; unknown type arguments render as `typeText` prints them; 5002/F41
stay uncustomised until an overload-set subject rule exists.

## Open decisions

1. Vocabulary A, B or C (A; C only for per-case texts). 2. Fold `@Warn` into the seam (yes) or keep
it beside. 3. Strict (error on a bad placeholder) or Rust-lenient. 4. Overload-set subject (receiver
type) for F41's 5002: in scope or not. 5. §5.5 simplification: any annotation struct may stand on
every type, trait and alias declaration, dropping per-kind refusals.
