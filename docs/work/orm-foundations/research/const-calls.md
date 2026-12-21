---
description: allowing calls of pure functions in top-level constants and annotations: spec rules, the checker's compile-time walk, constant lowering, design options, purity today — read before planning constant calls
status: active
last_updated: 2026-12-21
tags: [research]
---

I couldn't write `docs/work/orm-foundations/research/const-calls.md`. This session is read-only and file creation is blocked. The full findings are below; you can paste them into that file. Suggested front-matter: `description: research on allowing calls of pure functions in top-level constants and annotations: spec rules, the checker's compile-time walk, constant lowering, design options, purity today`.

## 1. Spec

**What a constant may hold.** `docs/spec/05-declarations/01-top-level-declarations.md` (§5.1):
- It lists the allowed values: "A top-level `const` can hold a literal, `none`, a lambda, a function named as a value (§6.4), another constant, or a tuple, struct, enum variant, array or map built from these values, and any of these put into an `any` type…"
- Defaults: "Every supplied argument and each omitted field's default must be computable at compile time… If a default needs runtime evaluation, supply that field explicitly with a compile-time value."
- Lambdas: "A lambda used in a compile-time value may read other constants and must capture nothing." A trait requirement named on a type parameter is a value only "where the instance is known… elsewhere it dispatches at run time, so it is no compile-time value."
- "Constructing a shared struct requires a running instance (§5.4)."
- Indented literals follow the same rules (§3.2, `03-literals-and-values/02-indented-values.md:54`).
- "Compile-time" has no separate definition. The rule is this list plus the walk that implements it.

**Why calls are excluded.** No reason is stated in the spec. The only rationale I found is a code comment in `src/compiler/checker/rules/computation/constructors.ts` (`variantCall`): "Calling an ordinary function requires the runtime." `docs/work/done/computed/design.md:76` adds only "No global holds them: top-level constants are compile-time values." No proposal in `docs/proposals/` discusses compile-time evaluation or `const fn`.

**Annotations.** `05-declarations/05-annotations.md`: "Each field follows the compile-time value rules of §5.1, including enum constructors and capture-free lambdas, but holds no value of an `any` type at any depth." A function or field annotation has one value across all instantiations, so an inline lambda there can't depend on the type parameters.

**`--const`.** §17.3 (`17-programs-and-the-host/03-host-interface.md:32`) writes a constant's type, schema, JSON "as its codecs write it, each function in it written as its start key, a generic one's at the instance it is referenced at", plus its annotations. A lambda that isn't a whole constant's, or a union with no codec, fails the build.

**Other users of the rule.**
- §13.2: `package.ista` is read "by compiling it and taking the constant's compile-time value".
- §9.1: "A top-level constant is simple code."
- §7.1: `ista const` is the only runtime-initialized top-level value: made at first read per context, ista-only.
- §21 future work: "**Struct comprehensions in compile-time constants** (§5.1)."

## 2. Implementation

**Where the rule is enforced.**
- One walk decides and computes both constants and annotation values: `computeConstant` / class `Computation` in `src/compiler/checker/rules/computation/index.ts`. Its `#own` switch handles only literals, names, `Call` (through `variantCall`, which refuses anything but a variant constructor), struct literals, tuples, arrays, maps and lambdas. Everything else hits `refused(node)`.
- The message list lives in `computedValues` in the same file.
- Error 5026 `notConstant` (`checker/diagnostics/index.ts:169`) is reported from `checker/constructs/declarations/constants/constants.ts:#check`. Annotations report `annotationNotConstant` from `rules/annotations/value.ts`.
- Cycles: 5027 `constantCycle`, through an `EntryTable` memo, in `constants.ts:107`. A default that needs itself is 5112.

**What a computed value looks like.** The result is a `ConstantForm` (`checker/surface/declared/constant-form.ts`). It is an evaluator over syntax plus checked types, not over IR.
- `dataOf` (`checker/surface/declared/constant-data.ts`) turns a form into plain data for tools and `constantReadingOf` (`compile.ts:325`).
- `formSemantics` handles `==` and building constant maps.

**Lowering and initialization.**
- `lowering/tables/constants.ts:constantValue` turns a form into a pooled Definition `Value`.
- A body reading a constant gets a `constant` instruction (`flow/operations.ts:122`, `flow/places/parts.ts:392`).
- So constants have no run-time initialization at all: no eager or lazy init, no init order, no globals.
- Annotations go through `annotationValues`.
- The definition is snapshotted with each instance (§14 "Versioning").

**Code already run at build time.** There is no interpreter. The optimizer and `lowering/tables/folding` (which folds generic instances) do no constant evaluation. But there is a precedent for running compiled code during a build:
- `--interface` / `--const` lowers a separate "leaves" program beside the module, never into it (`lowering/synthesized/boundary/program-interface/constant-leaves.ts`).
- The CLI then runs it in process (`src/cli/program-interface.ts`): `startLive(..., { natives: stdNatives, clock: realTime, seed: randomBytes(...) }, …, { code: compiledInProcess(definition) })`. `compiledInProcess` is in `runtime/run/compiled/in-process.ts` and uses `new Function`.
- A panic becomes a build problem: "writing the exported values failed: …".

**Layer constraint (important).** In `dependency-layers.mjs`, `compiler/*`, `project` and `editor/language-service` cannot import `runtime`; only `cli` (and `stdlib`, `live`) can. A checker-time evaluator would need an injected seam, or would be missing in the LSP and in reading `package.ista`.

## 3. Design space

**(a) Run at compile time through the normal pipeline.** Lower the called instance and everything it reaches into a side program, as the leaves program is, run it on std natives, and turn the result back into a `ConstantForm`.
- This fits "IR first", since there's no interpreter-only path.
- Costs:
  - The evaluator must be a seam passed into the checker, and the LSP and project manifest reading need it too.
  - Lowering would run in the middle of checking. Today the checker finishes first, then lowering runs.
  - Run-time `Value`s need a way back to forms. A `Value` carries type-table indices, so this needs a reverse map to checker `Type`s.
  - A panic, or a loop that never ends, needs a diagnostic at the call. §14's fuel budgets could bound evaluation.
  - Results holding handles (a shared struct) or futures must be refused.
  - A constant reading another computed constant needs dependency ordering, which the existing memo already gives.
- Annotations the toolchain reads while checking (`@Suite` title, `@Warn`, `@OnEmpty`, `@Keeps`, `JsonName` in `json-forms`) are needed mid-check. That is circular, so either forbid calls in those annotations or restrict calls to tool-only annotations.
- Generics: computation already closes generic calls (`closedFunctionCall`, `substitutionOf`), and lowering compiles per instance, so this is feasible.

**(b) Constants initialized at run time.**
- The precedent is `makeContextConstant` (lazy, per context, ista-only).
- It loses compile-time values for:
  - annotations;
  - `dataOf` / `package.ista` / hover;
  - checker-built map dedup;
  - `--const` reading the form.
- `--const` could still run the initializers in the leaves program, since that already runs at build time.
- Purity would be needed so recomputing a value per instance or segment is deterministic. Otherwise the value would have to be kept in the snapshot, which raises the upgrade issues of proposal 10.
- The value of "constants are compile-time values" would erode.

**Hybrid.** Add a call form to `ConstantForm` that lowering emits as a call. That is really (b) dressed up, with the same losses.

## 4. What "pure" means today

From §9.1: unmarked means *simple* data only. It calls only unmarked functions and can't await, but nothing about it means deterministic or free of side effects.

**Unmarked externs are allowed.** §17.2: "A host's externs are unmarked or `live`"; its example is `extern fn chargeCard(...)`, unmarked.

**Unmarked std functions that break determinism:**
- clock: `time.now()` (`src/stdlib/time/time.ista:14`);
- random: `random.integer`, `random.uuid`, `fraction` (`src/stdlib/random/random.ista`);
- instance and program identity: `runtime.id()`, and `runtime.version()`, the program's content hash, which a constant inside the program can't depend on;
- side effects: `log.write` / `log.info` etc.;
- host data: `Zone._read` / `utc()`, which depend on the host's time-zone data;
- any host extern, which has no host at build time;
- extern constants, pinned per instance.

**Other hazards:** `panic` / `todo()`, loops that never end, memory blowup, and test mocks (`testing._bind`, mocking `now` / `integer` per §18), which a value computed at compile time would ignore.

**Deterministic and fine:** strings, math, regex, crypto hashing, `Decimal` internals.

A real purity rule therefore needs something new: a mark, a flag on externs, or a transitive "calls no host or nondeterministic extern" check.

## Quality issues found

- **`examples/hosted-app/istalang-wishlist.md` is stale.**
  - Its slots entry says leave "spells out its `Rules`". `ista/leave/app.ista` has no `Rules`. Its `App` is a local `const` inside `ista async fn init()`, where calls already work. So `page<R,P>(…)` needs no new feature there; the real need is top-level constants such as ORM tables.
  - "One build for a program and its constants" cites `bridge/program/node.ts buildApp` and `--const app`. The actual code is `host/build/on-disk.ts`, which runs no `--const`.
- **`docs/audit/audit-items.md:190,327,392` cites `checker/rules/computation.ts`.** The file is now `computation/index.ts`, and the fit bug it describes (D216) looks fixed (`#fitted`).
- **§5.1 doesn't say why calls are excluded.** It is a single dense paragraph with no stated rationale.