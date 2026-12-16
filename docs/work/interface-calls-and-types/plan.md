---
description: plan of interface-calls-and-types (proposal 28 items 5 + 6) — a start's `calls` replaces `reaches`; constant exports carry type and schema
status: active
last_updated: 2026-12-16
---
# interface-calls-and-types

Design: `design.md`. Research: `research/p28-interface.md` (repros in `research/p5`, `p5b`, `p6`, `p28`).

**Process.** Two parallel phases, each in its own worktree: they share only the interface format,
its test and the §17.3 / boundary.md paragraph (ownership below), so neither waits. Each gets a
review and a QA (P1 is a soundness analysis; P2 changes a persisted format). Parallel ⇒ merge
review of the task branch.

Shared files: `definition/formats/interface.ts` (P1 owns `start.calls`;
P2 owns `constant` and `annotation`), `cli/program-interface.test.ts`, spec §17.3's `--interface` /
`--const` sentences and boundary.md "Program interface" (each phase edits its own sentences). The
second phase to merge resolves conflicts through `herd phase update`.

## P1 · Calls replace reaches

Scope: `design.md` § Calls. Per-instruction tables tell a call from a name; `calls` is a fixpoint
over direct calls plus, wherever an invocation through a function value is reached, every function
the program names; it replaces `reaches` in the interface (format version unchanged: no programs exist).

Criteria:
- the register/fire program (research § Q2): `register` calls `[]`, `fire` calls `[/pkg/main.record(Int)]`.
- §5's example in a buildable form (`ista fn view() -> String: runtime.keyOf(submit)`, `submit`
  calling `record`): `view` calls `[]`, `submit` calls `[record]`.
- A property test: for every program it runs (the conformance/example corpus at least), every
  extern a run invokes is in its start's computed called set.
- `reaches` appears nowhere in the interface format, its tests or §17.3; `reachedFromStarts` keeps
  its delivery role (narrowing, sweeps, benches) unchanged.

## P2 · Constant exports carry type and schema

Scope: `design.md` § Constant types. A `--const` export carries its root `type` and `schema` as starts
and externs do; annotations gain `schema`; a union part no codec can write fails the build.

Criteria:
- research § Q3 `home` (`Page<Home>`) exports `type` = `Page<Home>`'s key type and a `schema` `$ref`
  into `types.write`, whose `$defs` give `Page<Home>` and `Home`; `opt` likewise with `Home?`.
- research § Q4 `view: Home | Away` fails the build at the `view` part, with the checker's existing
  "no codec" rule's message; the same constant with `view: Home?` builds.
- Every annotation in an interface has `{type, schema, value}`.
- §6's example (`Page<V>`, `home`) builds and exports with its type.
