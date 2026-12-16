---
description: plan of the hosted-apps task (proposal 26) — process, phases and falsifiable acceptance for the checker fixes, compile-time functions and keys, the host activation API, the interface export, FormBuilder and run budgets; read before forking or examining a hosted-apps phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [plan, host, runtime, starts, keys, interface, budgets, checker, forms]
---

# Hosted apps — plan

Proposal: `docs/proposals/done/26-hosted-apps.md`. Target shape and contracts: `design.md`. Evidence: `research/`.
Decisions taken for the human under autopilot: `decisions.md`.

## Process

P1 ∥ P2 ∥ P6; P3 after P2; P4 after P3; P5 after P1; P7 after P1, P4 and P5; P8 (debts found on the way) beside P7. Every phase has its own worktree,
review and QA; the merge review is mandatory because branches run in parallel. Why this split: the checker fixes
(P1), the compile-time/key work (P2) and budgets (P6) touch different units and no shared contract; P3 extends the
start table P2 reshapes; the export (P4) reads P2's and P3's contracts; FormBuilder (P5) needs P1's inference and
codec fixes; bpms-app (P7) consumes nearly every phase, so it is the task's end-to-end and runs last. P3 is the
sensitive one (persisted formats, the host seam), so its examiners see it alone. Parallel phases run only targeted
tests; heavy suites run one at a time. Each phase edits its spec sections (proposal § Spec changes) with its
behaviour, and its `docs/arch` and `docs/reuse` lines. Contract changes mid-flight go through the tech-lead, who
updates design.md first and tells every affected phase.

## P1 · Checker fixes and diagnostics

`select` narrowing, `Json` inference, expected-result inference, JSON forms for computed struct types, and the
four messages (design.md §7; proposal §10).
- A program reading in one `select` case a variable assigned only in a sibling case is refused; the proposal's
  C1 loop checks clean with no 5421/5001.
- `await runtime.delegate fetch()` with `extern live async fn fetch() -> Json` checks; so does `json.parse(s)`
  into `Result<Json>`.
- A body-local `const f: fn(String?) -> Box<String?> = mk` checks (`mk` generic, Box invariant in T);
  `Field<String?>` meets `FormNode`.
- In a generic function over `M`, a struct mapped over `M`'s keys whose entries are `Encodable & Decodable`
  encodes and decodes; with an entry lacking the bound it is still refused.
- The C3 repro names `"days" | "person"` and `"persn"`; the C5 repro says to write `Outcome.Cancelled`; 5725
  suggests `sendable`/`inert`; 5230 names the other holder and appears once.
- Every existing test stays green.

## P2 · Compile-time functions, keys and `typeof`

Named functions as constant values, annotations on constants, start targets and `runtime.keyOf`, `typeof` in
types, builds without `main` (design.md §1–§3; proposal §2, §4–§6, §8).
- `const c = F(run: m.f)` and `@A{f: m.f}` check and `c.run == m.f`; `const a: live async fn(Int) -> Int = fn(n): n`
  checks.
- `@A` stands on `const`, `ista const` and extern constants, and the Definition's entries carry it.
- `runtime.keyOf` gives the start key for a named top-level function, a top-level constant's lambda, and either
  read back from a `fn(…)`-typed field; `none` for a capturing closure and a local lambda.
- `typeof(x)` resolves in type positions for names, qualified names and field reads, to the declared type;
  `typeof` as an ordinary name elsewhere still checks; overloaded or generic operands are refused.
- `ista build --start f` without `main` builds; `ista run` without `main` still refuses.

## P3 · Host activation

ista starts, the activation API, effect keys, externs per entry, one program identity (design.md §1, §4;
proposal §1, §3). The structural commits (invokeIn, OpenRuntimes scope, registry deletion, durable-world split)
come first, each on its own.
- An `ista` top-level function builds as a start and is callable through `activate(…, {call})`; without `create`
  a call into a missing context is refused; a context of another program is refused.
- An activation test over a store: a call that waits on an `Inbox` returns no answer; a second activation
  delivering to it reports the first call's answer; jobs delegated in the context run within an activation; a job
  cut off by `signal` re-runs in the next; an instance that ended is listed in `ended`.
- Under `crashEveryAwait`, every extern call a segment makes has the effect key it has in the uncrashed run, and
  random draws still repeat.
- Two programs declaring one extern key with different types activate in one store, each with its own binding.
- A built module deploys into `createRuntime`, activates, and its snapshot reads back under the same identity.
- An absent watched instance that is no child is a refusal; `inspect` shows no wait for a gone job loop.

## P4 · Interface export

`ista build --interface` (design.md §5; proposal §7).
- The export of `examples/bpms-app/leave` (or a corpus program shaped like it) validates against its format; its
  starts, externs, packages and a `--const` constant are present; a start's reach includes the externs it calls;
  a table row type's columns are in `types`.
- Each schema accepts what the matching encoder writes and refuses a wrong-typed field (a property test over
  generated values of the corpus' boundary types).
- A constant's functions appear as start keys, a lambda at a field path fails the build at its span, and each
  locations entry points at its field's span.

## P5 · FormBuilder

Optional fields, required on every type, no empty refusal, value with each `show`, generator fixes (design.md §8;
proposal §11).
- `required: false` on each field type gives `Field<T?>` and an unanswered field reads `none`; a required
  unanswered field shows "Required" and `validate` never returns `Err {}`.
- The generator refuses JSON its schema refuses, and writes imports that resolve under a mount.
- `serve`'s `show` carries the current value; clearing a number or date field makes it unanswered.

## P6 · Run budgets

Fuel and snapshot caps (design.md §6; proposal §9).
- An infinite loop under a fuel budget panics with the budget message at the same step every run and on retry; no
  commit happens. `"x".repeat(n)` with a large `n` exhausts fuel.
- A property test: programs under budget behave identically with and without fuel.
- A snapshot over its cap panics the step that would commit it.
- Benchmarks show no measurable cost without a budget, and the cost with one is reported.

## P7 · bpms-app end to end

`examples/bpms-app` on the new surface (design.md §9).
- A second `send` to a restored context's `Inbox` works (debts.md); a test calls `deliver` into one context in two
  activations.
- bpms-app has no `dev-main.ista` and no `_startKey` stand-in; it type-checks; `test/examples.test.ts` passes.
- Its interface export (`--const app`) lists the wiring's forms as start keys.
- A test drives a leave request through activations against a stub host (start, ask, answer, timer, end) and runs
  in `verify`.
- `test/hosted-apps/` is dissolved: its cases move beside the features they test.

## P8 · Debts

The debts the task found outside P7 (debts.md), each fixed at its owner:
- `check-totality`'s second throw (`parameter-bounds.ts` `argumentWitnesses`);
- `infer.ts` and `named-functions.ts` split by capability, `memberUnionOf` back beside `substituted`;
- lowering's order dependence on a shared std lowering for `json.parse<T?>`: a Definition's hash never depends on
  what the process lowered before (the `stdReuse` sweep under `GOLDEN=update` passes in any order);
- FormBuilder's generator keeps no second `FormDocument`: its loose types are a read view of JSON `validate.ts`
  already held to `form-spec.ts`, named and documented as such;
- each std declared codec's schema beside its codec;
- the JSON Schema → arbitrary test kit replaced by a maintained generator if one fits, else kept with its reason.
Each item's test fails before its fix.

## P9a · Merge fixes: host and budgets

The merge review's (`reviews/merge.md`) runtime and budget findings, and the debts in that area:
- Correctness 1 and Quality 1: a host call's answer is derived from its persisted `host` on every restore through
  one `invocationOf`/`hostHears`; the in-world callers a rerun must answer stay in one map read in one place
  (`callsAtCommit`); retry and terminate give no second answer, since the panic already answered every host call
  (§17.3), each with a test. (Amended: see decisions.md.)
- Correctness 2: deploying a Definition after a built module of the same identity still writes the Definition; a
  test opens a runtime over that store without the built module.
- Quality 6: one exported per-entry contract (`HostEntry {externs?, budget?}`) every request extends; budgets merged
  field by field in one place (a test: an activation's `{fuel}` keeps the runtime's `snapshotBytes`); `retry`
  takes a budget; `reports` folded into the binding; `LiveStart` takes fuel only.
- Quality 7: every `Budget` field checked once as a non-negative safe integer where accepted.
- Quality 8: `elementsIn` refuses a value it can't measure; one cost rule marked in the table; `log.write` charged
  by size; the `fixed` natives spending in `changesOf` marked as such.
- Quality 9 (`WorldProgram` home), 10 (`committed()` re-doing `Residents.stored`), 13 (`restore.ts` under 400),
  14 (runtime citations, reuse lines).
- Debts: snapshot cap counts bytes without a second encode; one fuel spender shape; string search in one form.

## P9b · Merge fixes: compiler and interface

The merge review's compiler and interface findings, and the debts in that area:
- Quality 2: the interface's schemas carry a direction (parameters `read`, results and constants `write`), reusing
  `JsonDirection`; an annotation's type is a `KeyType`; a start's `runs` is dropped (its `mark` decides it). Still
  format v1 (unreleased).
- Quality 3: the text-crossing std types are derived from their codecs, or enumerated by a test against them.
- Quality 4: one member-mismatch diagnostic and renderer for 5130/5131/5147; one `memberUnionOf` name per meaning.
- Quality 5: `typeof` reads paths through `namedPathOf` and types a function as `const copy = f` is typed.
- Quality 9 (`compile.ts` through lowering's entry, the leaves key), 10 (`namesDeclaration`, key sorting),
  11 (`bpms-app.test.ts` reads through `interfaceFormat`), 13 (`body-checker/index.ts` under 400), 14 (compiler
  citations).
- Correctness 3: `reaches` lists host externs (extern constants included); the proposal and design say so.
- The verify failure (`laws.test.ts`): a generic converting `T: C` into `any(C)` refuses a union argument meeting C only
  through a function of its own (5156, spec §8.3); the algebra no longer reads `T: C` as inside `any(C)` (decisions.md).
- Integration 2 (`runs`/`held` read once), 4 (`keyOf`'s doc on `--start` builds), 5 (one `wrappedOrSame`).
- Debts: start mark/async from one source; one location spelling; 5026/5021 admit lists read from the rule
  (instantiated generics excluded per design §2); formatter's qualified names and `typeof`.

## P9c · Merge fixes: FormBuilder and tests

- Quality 12: generator tests write into a throwaway package in the OS tmpdir, never under `examples/`.
- Debts: the generator's path walk in one home, `Emitter` not mutating `Unit`, model types apart from view emission,
  `rowType` as a `form-spec.ts` rule where it can be; `Recompute` beside its user.
- Integration 3: bpms-app's stub checks each effect key and a segment re-run keeps it.

## P10 · bpms-app on the new constructs

Asked by the human after P9: `examples/bpms-app` (both packages, `bpms` and `leave`) in the simplest form the language
now allows. P7 already wires named functions in `app.ista`; this pass covers the rest: any lambda that only forwards
(`fn(x): f(x)` → `f`), `typeof`, annotations on constants, overloads a default parameter would merge, and any other
construct this task or the spec offers that removes code. Where a remaining lambda or wrapper is forced by a library's
API (FormBuilder's widget thunks), report the API change that would remove it instead of making it. Behaviour
unchanged: the bpms-app tests and its walkthrough still hold, the walkthrough updated where its code changed.
Criterion: no lambda or alias remains that a direct reference or an existing construct replaces; lines fall.

## P11a · Inference reads T off a closure's result

Asked by the human after P10: pay the debts.md inference line. A generic parameter typed `T | inert fn() -> T` given a
closure infers `T` from the closure's result, using `T`'s bound (`T: Encodable` excludes the closure member), never the
closure itself; `checks.min`/`max` drop their constant overload and take one `Expr<T>` each. Criterion: a checker test
of the inference (closure and constant arguments, a bound that excludes and one that doesn't), and FormBuilder's
suites green with the overloads gone.

## P11b · LayoutView takes views directly

Asked by the human after P10: `LayoutView.children` takes the views themselves instead of `fn at: X.build(at)`,
through one trait the view kinds (field, layout, repeat, variant) share; the generator, the generated forms, the
hand-written bpms-app forms and form-builder-spec follow. Criterion: no `fn at: … .build(at)` left in children;
FormBuilder and bpms-app suites green; the supplier release budget not raised.
