# Stencil measurements: generic copies in supplierForm's JS, and what keeps them apart

## Brief

WHY: We are planning compiler work to stop generic instantiation from bloating the JS shipped to browsers. The plan picks between (a) generalizing representation-based sharing of instances ("stenciling") and (b) Go-style dictionary passing of trait methods/shape entries as run-time arguments. We need hard evidence on which generic copies exist, why each is not shared today, and what each remedy would collapse. The constraint system was recently rebuilt (shapes, conditions; docs/spec/08-generics-and-traits/05-type-conditions.md, 06-shapes.md), so old measurements are stale.

Repo: /Users/arash/Projects/istalang/.work/bundle-shrink (git worktree; TypeScript; read AGENTS.md first, and ~/.claude/skills/clean-dev/SKILL.md is the quality bar). Do not modify repo files; scratch code goes in /private/tmp/claude-501/s/262210486205/scratchpad/stencil-scout/. Run TS with `node --import ./scripts/ista-text-hook.ts your.ts` from the repo root (Node ≥22.18 strips types).

Program under test: examples/FormBuilder/supplier-demo.ista (compile like: `loadProject(dir,[entry])` from src/project/project.ts, then `compileProgram(program, moduleId)` from src/compiler/compile.ts; moduleIdIn in src/project/file-loader.test-kit.ts gives the id; `encodeDefinition` in src/definition/definition.ts; `emitProgram` in src/codegen/emit.ts gives `{body, lines}`, lines[i] = [functionIndex, instruction] mapping body lines to entries). The browser entry start is `/pkg/supplier.gen.supplierForm(/pkg/supplier.gen.SupplierParams, /pkg/forms/form.User)`.

Tasks:
1. Measure: total code functions, how many are instances of generics, grouped by generic declaration: copies, raw JS bytes (from emitted body via lines), and same restricted to functions reachable from the supplierForm start (follow calls, closures `function: N`, start(N,…), dispose refs in the Definition IR — check definition.md for every place an instruction or table refers to a function).
2. For the top ~25 generics by bytes: for each type parameter, why it is concrete (not opaque) per src/compiler/checker/rules/parametricity/opaque-parameters.ts, flow-uses.ts, opaque-types.ts and lowering/tables/instances/stencils.ts. Classify the cause precisely: trait bound with methods (which trait, which methods called), marker trait/condition with no methods, shape condition (which entries read), union containing T (e.g. T?) / layout reading, type test or match on T, codec/JSON choice by type, call to a callee that keeps it concrete (name it), extern, mocked, etc. Write a small probe if a cause isn't obvious (checker.opaqueParametersOf on the declaration; test kits like stdProgramOf/checkedAfterStd may help).
3. For each cause class, estimate bytes it is responsible for (reachable from supplierForm), and what remains if: (i) marker/no-method conditions stop making parameters concrete; (ii) unions/optionals containing T are shared per representation; (iii) trait methods and shape entries are passed as run-time arguments (dictionary passing) so only representation matters; (iv) all three.
4. Also note how instance keys/names are built (instances/entry-keys.ts, instance-keys.ts, index.ts), and whether instance identity is persisted (snapshots, function keys) — relevant to changing sharing.

Write your full report (method, tables, per-generic causes, estimates, file paths, plus any code-quality problems you notice in the stencil/parametricity area: duplication, missing seams, dead code) to /Users/arash/Projects/istalang/.work/bundle-shrink/docs/work/bundle-shrink/research-raw/stencil-measurements.md, starting with this brief verbatim under a "## Brief" heading. Return evidence, not opinions: numbers, paths, quotes; say "not found" explicitly where so. Final message: a ≤40-line summary of the tables and cause classes.

## Method

Commit measured: `98f1985b7` (branch `bundle-shrink`). Scripts (scratch, not in repo) under `/private/tmp/claude-501/s/262210486205/scratchpad/stencil-scout/`:

- `measure.ts`: `loadProject` → `compileProgram` → `emitProgram(definition)`. Bytes per entry = UTF-8 bytes of every body line from the line where `lines[i]` (or a `function fN` header) first names entry N until the next entry starts; the header (helper destructuring, `const xN = rt.native(N)` lines, 8,584 B for externs) and the trailing `return { site, entries: […] }` are attributed to no entry. Body total 2,087,360 B; attributed to entries 2,065,956 B.
- Reachability: every reference in the Definition is found with `renumbered()` (`src/definition/references.ts`), which walks the zod schema for every `functionId`/`typeId`/`constantId` (calls `{kind:'function', function}` in `instructions/calls.ts`, closures `function` in `instructions/data.ts`, `body` in `tables/functions.ts`, type `dispose` and `encoder` in `tables/types.ts`, function values in `values/on-disk.ts`, `starts`, `purpose`). Graph over functions ↔ types ↔ constants, roots = the supplierForm start's `function` and `encode`. Dropping the `body` (closure-equality) edges gives the same 1,604 functions; all 14 starts reach all 1,871.
- `instances.ts`: wraps `Stencils.prototype.shared` (`src/compiler/lowering/tables/instances/stencils.ts`) to record every lowered instance (declaration, original and shared type arguments) by its `instanceName`, and `TypeTable.prototype.representationOf` to capture lowering's type table. Each Definition entry is owned by the recorded instance whose name equals it or prefixes it before `.`/`[` (nested lambdas, local fns, field passes); 1,864 of 1,871 entries are owned (7 are starts/conversions/dispatch). Declarations are grouped by `entryKeysOf(checker).declaration` (overloads get `/n`).
- `why.ts`: a mirror of `opaqueParametersOf` (opaque-parameters.ts, flow-uses.ts, opaque-types.ts) that collects every failure instead of short-circuiting, records callee edges symbolically (`call:callee f.P`), and labels each failure. Validation: recomputing opaqueness from these reasons (greatest fixpoint over callee edges) reproduces `checker.opaqueParametersOf` for every parameter of all 156 generic declarations: **0 mismatches**.
- `analyze.ts`: root causes (callee edges followed to their non-call reasons), scenario models (remove a set of reason classes, refixpoint, re-key every recorded instance with `@representation` for opaque parameters, count each distinct key once at the largest byte size among its members).
- Bytes are unminified emitted JS; no gzip.

## 1. Measurements

| | entries | code entries | JS bytes |
|---|---|---|---|
| whole Definition | 1,871 (288 extern) | 1,583 | 2,065,956 (body 2,087,360) |
| reachable from supplierForm start | 1,604 | 1,383 | 1,667,276 |
| owned by a generic declaration (instances + their nested fns) | 1,411 (1,197 distinct instances, 156 declarations) | 1,153 | 1,754,998 |
| … reachable | 1,164 (955 instances) | 973 | **1,376,824 (82.6% of reachable JS)** |
| non-generic reachable | 440 | | 290,452 |

Stenciling today: 47 of 156 generic declarations have ≥1 opaque parameter (all in `/std/prelude` and `/std/json` but `/pkg/forms/model.Rows`); only 24 shared instances stand for more than one instantiation (≈260,242 B avoided). No `/pkg/forms`, `/pkg/computed` or `/pkg/supplier*` function has an opaque parameter except `model.Rows`.

Top 45 generic declarations by reachable bytes (all 156 in `analysis.txt`):

| declaration | own entry | instances (reached) | entries incl. nested (reached) | bytes | reached bytes |
|---|---|---|---|---|---|
| `/pkg/forms/views.build/0` | body | 12(12) | 36(36) | 258688 | 258688 |
| `/pkg/forms/views.build/1` | body | 6(6) | 48(48) | 114599 | 114599 |
| `/pkg/forms/model.List.make` | body | 6(6) | 30(30) | 71648 | 71648 |
| `/std/json.encode` | body | 109(77) | 109(77) | 77792 | 54954 |
| `/pkg/forms/model.read/1` | body | 14(14) | 14(14) | 52544 | 52544 |
| `/pkg/computed._computed` | body | 21(21) | 42(42) | 43327 | 43327 |
| `/std/json._fromJson` | derivedCodec | 47(18) | 47(18) | 162826 | 40135 |
| `/pkg/forms/views.build/2` | body | 2(2) | 15(15) | 39062 | 39062 |
| `/pkg/forms/model.Field.make` | body | 13(13) | 26(26) | 38173 | 38173 |
| `/pkg/forms/views.FieldView` | struct | 12(12) | 12(12) | 37767 | 37767 |
| `/std/json._toJson` | derivedCodec | 58(39) | 58(39) | 48712 | 37312 |
| `/pkg/forms/model.seen/1` | body | 14(14) | 14(14) | 35527 | 35527 |
| `/std/json.Array.fromJson` | body | 16(7) | 16(7) | 73654 | 32223 |
| `/pkg/forms/model.Group.make` | body | 14(14) | 14(14) | 27702 | 27702 |
| `/pkg/forms/model.setJson` | body | 12(12) | 12(12) | 22903 | 22903 |
| `/pkg/forms/views._failing` | body | 15(15) | 15(15) | 22053 | 22053 |
| `/pkg/computed.set/0` | body | 22(22) | 22(22) | 21107 | 21107 |
| `/pkg/forms/views._derivation` | body | 13(13) | 13(13) | 20806 | 20806 |
| `/pkg/forms/views.RepeatView` | struct | 6(6) | 6(6) | 19473 | 19473 |
| `/pkg/computed.read/1` | body | 20(20) | 21(21) | 15571 | 15571 |
| `/pkg/forms/model.Entry` | struct | 13(13) | 13(13) | 15445 | 15445 |
| `/std/json.Optional.fromJson` | body | 24(4) | 24(4) | 94877 | 15429 |
| `/std/json.toJson/9` | body | 28(22) | 29(22) | 19618 | 15167 |
| `/pkg/forms/views._bind` | body | 13(13) | 13(13) | 14145 | 14145 |
| `/pkg/forms/model.read/0` | body | 13(13) | 13(13) | 13717 | 13717 |
| `/pkg/computed.source` | body | 22(22) | 22(22) | 12306 | 12306 |
| `/std/prelude.at` | body | 13(13) | 13(13) | 12239 | 12239 |
| `/std/json.parse` | body | 13(12) | 13(12) | 13219 | 12201 |
| `/pkg/forms/checks.answered` | body | 11(11) | 22(22) | 11715 | 11715 |
| `/pkg/forms/views._maybe` | body | 15(15) | 15(15) | 10869 | 10869 |
| `/std/json.toJson/8` | body | 14(10) | 16(12) | 14068 | 10375 |
| `/pkg/forms/model.read/3` | body | 2(2) | 2(2) | 9305 | 9305 |
| `/std/prelude._cursor` | body | 3(3) | 10(10) | 9213 | 9213 |
| `/pkg/computed.read/0` | body | 21(21) | 22(22) | 8010 | 8010 |
| `/pkg/forms/model.seen/3` | body | 2(2) | 2(2) | 7950 | 7950 |
| `/pkg/forms/model._rowKey` | body | 6(6) | 6(6) | 7672 | 7672 |
| `/pkg/forms/model.add/0` | body | 6(6) | 6(6) | 7576 | 7576 |
| `/pkg/forms/model.read/2` | body | 5(5) | 5(5) | 7088 | 7088 |
| `/pkg/forms/views._pick` | body | 2(2) | 2(2) | 6469 | 6469 |
| `/pkg/forms/model._row` | body | 6(6) | 6(6) | 6161 | 6161 |
| `/std/prelude.findIndex` | body | 3(3) | 4(4) | 5855 | 5855 |
| `/pkg/forms/model.remove` | body | 6(6) | 12(12) | 5640 | 5640 |
| `/pkg/forms/views.VariantView` | struct | 2(2) | 2(2) | 5123 | 5123 |
| `/pkg/forms/checks.min` | body | 3(3) | 6(6) | 4863 | 4863 |
| `/pkg/forms/model.op_index/0` | body | 20(20) | 20(20) | 4843 | 4843 |

Representation spread of the top generics' first type argument (what representation-keyed sharing could at best collapse to; `representationOf` from lowering's TypeTable):

| declaration | instances | representations |
|---|---|---|
| views.build/0 (FieldView) | 12 | tag 6, inPlace 2, Int, Float, String, Bool |
| computed._computed | 21 | inPlace 13, tag 7, Bool |
| json.encode | 109 | inPlace 87, tag 17, String, Bool, Float, Int, None |
| model.Field.make | 13 | tag 7, inPlace 2, Bool, Int, String, Float |
| views.build/1 (RepeatView) | 6 | inPlace 6 |
| model.read/1 (Group) | 14 | inPlace 14 |

## 2. Why each parameter is concrete (top 30 by reachable bytes)

Classes, as `why.ts` labels them (each mirrors one rule):

- `constraint:*` — `isConstrained` (opaque-types.ts): `marker` = a trait bound whose trait declares no function or field (`Inert`, `prelude.ista:1079`: `trait Inert`), `trait` = trait with functions/getters (`Encodable{toJson}`, `Decodable{fromJson}`, `FormNode{make,seen,scope,read,load; assoc Data,Seen,Scope}`), `shape` (`{ [_]: FormNode }`), `oneMember` (`K in keyof(S)`), `namedByOther`.
- `layout:<kind>` — `opaquelyNamed` fails on a part naming T: `union` (`T?`, `_Evaluated<T>?`, `(inert fn() -> T?)?`), `associated` (`R.Seen`, `S[F].Data`), `mapped` (`Group<S>.Data`, `{ [K in keyof(C)]: … }`), `keys` (`keyof(C)`), `field` (`S[keyof(S)]`), `difference` (`T - None`, and narrowing artifacts such as `FieldView<T> - any({ field: Field<T> })` at `forms/views.ista:133`), `functionMark`, and `nominalAtConstrained(X)` = T is an argument of a nominal whose own parameter is constrained (`atConstrained`); the latter is resolved to the constraint class of X's parameter (e.g. `Source<T: Inert>` ⇒ marker).
- `flow:*` — flow-uses.ts tables: `presentTest`, `isMember`/`memberStep` (match on a union naming T), `conversion:<kind>[+intoUnion]` (a `copy` whose fit isn't exact/keyed), `requiredField`, `typeValue`, `transient`, `equalMixed`.
- `call:requirement` (a trait method call through T), `call:callee f.P` (T given to a callee parameter that is concrete), `extern` (non-`@_Parametric` extern).

"root causes" follow callee edges to their non-call reasons. Columns "rem. B" = reachable bytes left for the declaration under scenarios (i)/(ii)/(iii)/(iv)/(vi)/(vii) defined in §3.

| # | declaration | own entry | instances (reached) | entries (reached) | reached B | param | root causes (coarse; via callees) | concrete callees named | still blocking after (iv) | rem. B i / ii / iii / iv / vi / vii |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `/pkg/forms/views.build/0` | body | 12 (12) | 36 (36) | 258688 | T  | marker trait (Inert); trait with methods; union containing T; difference type (T - X); per-type extern memo (json _written/_remember) | _derivation.T, _bind.T, seen.T, _failing.T, stringify.T, setJson.T | difference type (T - X); callee stringify.T | 258688 / 258688 / 258688 / 258688 / 127082 / 127082 |
| 2 | `/pkg/forms/views.build/1` | body | 6 (6) | 48 (48) | 114599 | R  | trait with methods; marker trait (Inert); union containing T; computed type (assoc/mapped/keyof/index) | derive.R, bind.R, read.T, at.T, add.R, remove.R | computed type (assoc/mapped/keyof/index); callee derive.R; callee bind.R; callee add.R; callee remove.R | 114599 / 114599 / 114599 / 114599 / 114599 / 19111 |
| 3 | `/pkg/forms/model.List.make` | body | 6 (6) | 30 (30) | 71648 | R  | trait with methods; marker trait (Inert); union containing T; computed type (assoc/mapped/keyof/index); conversion of parts (parts) | source.T, _row.R, read.T, computed.T | computed type (assoc/mapped/keyof/index); conversion of parts (parts); callee _row.R | 71648 / 71648 / 71648 / 71648 / 71648 / 71648 |
| 4 | `/std/json.encode` | body | 109 (77) | 109 (77) | 54954 | T  | trait with methods; per-type extern memo (json _written/_remember) | _written.T, _remember.T | callee _written.T; callee _remember.T | 54954 / 54954 / 54954 / 54954 / 4285 / 4285 |
| 5 | `/pkg/forms/model.read/1` | body | 14 (14) | 14 (14) | 52544 | S  | shape condition; computed type (assoc/mapped/keyof/index); trait with methods |  | computed type (assoc/mapped/keyof/index) | 52544 / 52544 / 52544 / 52544 / 52544 / 17555 |
| 6 | `/pkg/computed._computed` | body | 21 (21) | 42 (42) | 43327 | T  | marker trait (Inert); union containing T |  | opaque | 43327 / 43327 / 43327 / 6192 / 6192 / 6192 |
| 7 | `/std/json._fromJson` | derivedCodec | 47 (18) | 47 (18) | 40135 | T  | derived codec (_toJson/_fromJson) |  | derived codec (_toJson/_fromJson) | 40135 / 40135 / 40135 / 40135 / 40135 / 40135 |
| 8 | `/pkg/forms/views.build/2` | body | 2 (2) | 15 (15) | 39062 | C  | shape condition; computed type (assoc/mapped/keyof/index); union containing T; marker trait (Inert); conversion of parts (parts) |  | computed type (assoc/mapped/keyof/index); conversion of parts (parts) | 39062 / 39062 / 39062 / 39062 / 39062 / 39062 |
| 9 | `/pkg/forms/model.Field.make` | body | 13 (13) | 26 (26) | 38173 | T  | marker trait (Inert); union containing T | Entry.T | opaque | 38173 / 38173 / 38173 / 17672 / 17672 / 17672 |
| 10 | `/pkg/forms/views.FieldView` | struct | 12 (12) | 12 (12) | 37767 | T  | marker trait (Inert); union containing T |  | opaque | 37767 / 37767 / 37767 / 18884 / 18884 / 18884 |
| 11 | `/std/json._toJson` | derivedCodec | 58 (39) | 58 (39) | 37312 | T  | derived codec (_toJson/_fromJson) |  | derived codec (_toJson/_fromJson) | 37312 / 37312 / 37312 / 37312 / 37312 / 37312 |
| 12 | `/pkg/forms/model.seen/1` | body | 14 (14) | 14 (14) | 35527 | S  | shape condition; computed type (assoc/mapped/keyof/index); trait with methods |  | computed type (assoc/mapped/keyof/index) | 35527 / 35527 / 35527 / 35527 / 35527 / 12305 |
| 13 | `/std/json.Array.fromJson` | body | 16 (7) | 16 (7) | 32223 | T  | trait with methods |  | opaque | 32223 / 32223 / 4604 / 4604 / 4604 / 4604 |
| 14 | `/pkg/forms/model.Group.make` | body | 14 (14) | 14 (14) | 27702 | S  | shape condition; union containing T; computed type (assoc/mapped/keyof/index); trait with methods |  | computed type (assoc/mapped/keyof/index) | 27702 / 27702 / 27702 / 27702 / 27702 / 8186 |
| 15 | `/pkg/forms/model.setJson` | body | 12 (12) | 12 (12) | 22903 | T  | marker trait (Inert); trait with methods; union containing T | parse.T, Entry.T | opaque | 22903 / 22903 / 22903 / 10862 / 10862 / 10862 |
| 16 | `/pkg/forms/views._failing` | body | 15 (15) | 15 (15) | 22053 | T  | union containing T |  | opaque | 22053 / 10291 / 22053 / 10291 / 10291 / 10291 |
| 17 | `/pkg/computed.set/0` | body | 22 (22) | 22 (22) | 21107 | T  | marker trait (Inert) |  | opaque | 2859 / 21107 / 21107 / 2859 / 2859 / 2859 |
| 18 | `/pkg/forms/views._derivation` | body | 13 (13) | 13 (13) | 20806 | T  | union containing T | Default.T, Always.T | opaque | 20806 / 9604 / 20806 / 9604 / 9604 / 9604 |
| 19 | `/pkg/forms/views.RepeatView` | struct | 6 (6) | 6 (6) | 19473 | R  | trait with methods; marker trait (Inert); union containing T; computed type (assoc/mapped/keyof/index) |  | computed type (assoc/mapped/keyof/index) | 19473 / 19473 / 19473 / 19473 / 19473 / 3247 |
| 20 | `/pkg/computed.read/1` | body | 20 (20) | 21 (21) | 15571 | T  | marker trait (Inert); union containing T |  | opaque | 15571 / 15571 / 15571 / 2286 / 2286 / 2286 |
| 21 | `/pkg/forms/model.Entry` | struct | 13 (13) | 13 (13) | 15445 | T  | union containing T |  | opaque | 15445 / 7180 / 15445 / 7180 / 7180 / 7180 |
| 22 | `/std/json.Optional.fromJson` | body | 24 (4) | 24 (4) | 15429 | T  | trait with methods; union containing T |  | opaque | 15429 / 15429 / 15429 / 11566 / 11566 / 11566 |
| 23 | `/std/json.toJson/9` | body | 28 (22) | 29 (22) | 15167 | T  | trait with methods; union containing T; difference type (T - X) |  | difference type (T - X) | 15167 / 15167 / 15167 / 15167 / 3310 / 3310 |
| 24 | `/pkg/forms/views._bind` | body | 13 (13) | 13 (13) | 14145 | T  | marker trait (Inert); union containing T | derive.T | opaque | 14145 / 14145 / 14145 / 6530 / 6530 / 6530 |
| 25 | `/pkg/forms/model.read/0` | body | 13 (13) | 13 (13) | 13717 | T  | marker trait (Inert); union containing T; difference type (T - X) |  | difference type (T - X) | 13717 / 13717 / 13717 / 13717 / 5645 / 5645 |
| 26 | `/pkg/computed.source` | body | 22 (22) | 22 (22) | 12306 | T  | marker trait (Inert) |  | opaque | 1660 / 12306 / 12306 / 1660 / 1660 / 1660 |
| 27 | `/std/prelude.at` | body | 13 (13) | 13 (13) | 12239 | T  | union containing T |  | opaque | 12239 / 943 / 12239 / 943 / 943 / 943 |
| 28 | `/std/json.parse` | body | 13 (12) | 13 (12) | 12201 | T  | trait with methods |  | opaque | 12201 / 12201 / 6101 / 6101 / 6101 / 6101 |
| 29 | `/pkg/forms/checks.answered` | body | 11 (11) | 22 (22) | 11715 | T  | union containing T |  | opaque | 11715 / 6395 / 11715 / 6395 / 6395 / 6395 |
| 30 | `/pkg/forms/views._maybe` | body | 15 (15) | 15 (15) | 10869 | X  | union containing T |  | opaque | 10869 / 3100 / 10869 / 3100 / 3100 / 3100 |
Notes on specific rows (sites are module:line):

- **views.build/0** (`fn build<T: Inert & Encodable & Decodable>(self: FieldView<T>, …)`, forms/views.ista:123): 404+ failures. Direct: `Inert` (marker), `Encodable.toJson`/`Decodable.fromJson` via `json.stringify(it.value)` and `setJson`, every `FieldView<T>`/`Field<T>`/`Source<Entry<T>>`/`Computed<T?>` value (their declared `T: Inert`), `T?` unions, `match self.field` member tests, `None -> T?` conversions (views:133, 169), difference types from narrowing `self` (views:133 `FieldView<T> - any({ field: Field<T> })`, views:195 `FieldView<T> - any({ value: inert fn() -> T? })`). Concrete callees: `_derivation.T, _bind.T, seen.T, _failing.T, stringify.T, setJson.T`. After (iv) still blocked by the difference types and by `stringify.T → encode.T → _written.T/_remember.T` (externs).
- **json.encode** (std/json.ista:34): `Encodable.toJson` requirement call (json:38) plus `_written<T>` (json:36) and `_remember<T>` (json:38), externs without `@_Parametric`; the std's own comment: "each is an extern per type, since one value may be written as two types whose codecs differ". 109 instances (77 reached), 87 of them `inPlace`. Every caller of `stringify`/`encode` with T is kept concrete by this chain.
- **views.build/1, List.make, RepeatView, model.add/remove/bind/_row** (`R: FormNode & Inert`): `FormNode` methods and its associated type `R.Seen` (47 values in build/1, 99 in List.make). After (iv) `R.Seen` (associated) keeps them; after (vii) List.make still has a parts conversion `inert fn(_Made<R, R.Seen>) -> Bool -> fn(_Made<R, R.Seen>) -> Bool` (mark widening of a function value).
- **model.read/1, seen/1, Group.make, views.build/2, VariantView, read/3, seen/3** (`S`/`C: { [_]: FormNode }`): shape condition, then `Group<S>.Data`/`.Seen` (mapped), `S[F].Data` (associated through index), `S[keyof(S)]`, `keyof(C)`. views.build/2 after (vii): parts conversion `(String, keyof(C)) -> (String, keyof(C))`.
- **computed._computed/set/source/read, Field.make, FieldView, _bind, setJson, model.read/0/seen/0/derive**: marker `Inert` directly and through `Source<T: Inert>`/`Computed<T: Inert>`/`Field<T: Inert>` (computed.ista:27,33; model.ista:47), plus `_Evaluated<T>?`/`T?` unions. `computed.set/0` and `computed.source` have **only** the marker cause: (i) alone collapses set/0 from 22 copies to 3 (21,107 → 2,859 B).
- **_failing, _derivation, Entry, prelude.at, checks.answered, _maybe**: only "union containing T" (`T?`, `None -> T?`/`T -> T?` injections, `match` on `(inert fn() -> X)?`). (ii) alone collapses them (e.g. prelude.at 13 → 1 copy, 12,239 → 943 B).
- **json.Array.fromJson, json.parse**: only `Decodable.fromJson` (json:169, json:55) plus callees opaque already; (iii) alone collapses Array.fromJson 7 → 1.
- **json._toJson / _fromJson**: `ownEntryOf` kind `derivedCodec`; externs (json.ista: `extern fn _toJson<T>`, `extern fn _fromJson<T>`) whose body the compiler writes from the type. Per type by construction; no scenario collapses them (77,447 B reached).
- **json.toJson/9** (Optional's toJson), **model.read/0**: `T - None` difference (json:123; flow conversion `T - None -> T` undecided in read/0).
- Mocked: not found (program build has no mocks). `transient`, `typeValue`, `equalMixed`, `requiredField`: not found among reached generic declarations' failures.

## 3. Cause classes and scenario estimates

Reachable generic bytes per coarse cause (a declaration counted under every cause of any concrete parameter = "overlapping"; "sole" = the only cause of all its concrete parameters):

| cause | declarations | overlapping B | sole B |
|---|---|---|---|
| union containing T (layout, present/member tests, injections) | 74 | 991,245 | 112,419 |
| trait with methods (bound + requirement calls) | 73 | 872,345 | 44,979 |
| marker trait (`Inert`, incl. via `Source/Computed/Field/List<T: Inert>`) | 38 | 821,450 | 41,423 |
| computed type (associated / mapped / keyof / indexed) | 35 | 444,823 | 0 |
| per-type extern memo (`json._written` / `_remember`) | 7 | 326,497 | 0 |
| difference type (`T - X`, narrowing) | 8 | 297,060 | 0 |
| shape condition | 17 | 195,841 | 4,879 |
| conversion of parts (`parts`) | 2 | 110,710 | 0 |
| derived codec (`_toJson` / `_fromJson`) | 2 | 77,447 | 77,447 |
| mark parameter in a fn type | 33 | 52,172 | 9,088 |
| oneMember (`K in …`) | 35 | 47,927 | 0 |
| other externs (`_later`, `_awaiting`, `_held`, `_referent`) | 14 | 25,742 | 0 |
| conversion of parts (`base`) | 1 | 9,305 | 0 |
| (all parameters already opaque) | | | 23,742 |

Causes co-occur: of the 1,376,824 reachable generic bytes, 796,421 (57.8%) sit in declarations with ≥3 coarse causes, 266,426 (19.4%) with 2, 290,235 (21.1%) with 1, 23,742 with none; so removing one class alone moves little.

Scenario definitions (a reason class removed = no longer makes the parameter concrete; nominal-at-constrained reasons are removed when every constraint of that nominal's parameter is removed):

- (i) marker: `constraint:marker`.
- (ii) unions per representation: `layout:union`, `flow:presentTest`, `flow:isMember`, `flow:memberStep`, `flow:conversion:none+intoUnion`. (ii-layout = only `layout:union` + injections.)
- (iii) dictionary passing: `constraint:trait`, `constraint:assocOnly`, `constraint:namedByOther`, `call:requirement`, `constraint:shape`, `constraint:shapeField`, `constraint:within`, `flow:requiredField` (markers kept, to separate from (i)).
- (iv) = i ∪ ii ∪ iii.
- extra: (v) = iv + difference types; (vi) = v + `json._written`/`_remember` treated as parametric (a run-time key in place of a per-type extern); (vii) = vi + associated/mapped/keyof/indexed types decided by representation (needs run-time type descriptors or representation of `R.Seen` etc.).

| scenario | generic bytes left, all | generic bytes left, reached | reached JS total (incl. 290,452 non-generic) | Δ reached JS |
|---|---|---|---|---|
| today | 1,754,998 | 1,376,824 | 1,667,276 | — |
| (i) markers | 1,719,866 | 1,341,692 | 1,632,144 | −35,132 (−2.1%) |
| (ii) unions | 1,690,099 | 1,315,290 | 1,605,742 | −61,534 (−3.7%) |
| (ii-layout) | 1,714,185 | 1,339,376 | 1,629,828 | −37,448 |
| (iii) dictionaries | 1,685,152 | 1,340,220 | 1,630,672 | −36,604 (−2.2%) |
| **(iv) i+ii+iii** | 1,388,832 | 1,117,635 | 1,408,087 | **−259,189 (−15.5%)** |
| (v) iv + differences | 1,365,365 | 1,097,706 | 1,388,158 | −279,118 (−16.7%) |
| (vi) v + encode memo by key | 1,149,287 | 908,066 | 1,198,518 | −468,758 (−28.1%) |
| (vii) vi + computed types | 877,776 | 677,228 | 967,680 | −699,596 (−42.0%) |
| (vii) keyed per JS lifetime class (plain/inPlace/counted) | 675,060 | 493,760 | 784,212 | −883,064 (−53.0%) |
| today's opaque set, keyed per JS lifetime class | 1,747,511 | 1,370,065 | 1,660,517 | −6,759 |

What still keeps parameters concrete after (iv) (reachable bytes per root class; a declaration counted once per class): associated types 400,638; `_written`/`_remember` externs 326,497; difference types 297,060; mapped 186,119; indexed field 146,777; parts conversions 110,710; keyof 65,130; fn-type marks 52,172; oneMember 47,927; `_fromJson` 40,135; `_toJson` 37,312; `_later` 25,742; undecided conversion 21,832.

Estimate caveats: (a) the size of dictionary parameters, run-time descriptors or added branching is not counted; (b) a collapsed group keeps its largest member's bytes; (c) under (iii) derived codecs stay per type (they are the dictionary contents); (d) the opaque model is a greatest fixpoint, while `opaqueParametersQuery` answers an all-concrete stand-in for any non-self cycle (`cyclic: { standIn: () => new Set() }`); at baseline the two agree on every parameter here, under scenarios cycles could keep more concrete than modelled.

## 4. Instance keys, names and persistence

- Entry key: `${entry.kind}:${identity}` (`tables.ts` `#keyOf`), identity per kind in `lowering/entry-kinds.ts`; an `instance`/`externDefaults` identity is `instanceKey` (`instances/instance-keys.ts`): `` `${keys.declaration(decl)}<${typeArguments.map(keys.type).join(',')}>` ``, computed **after** `Stencils.shared` replaced opaque arguments by their stand-in (`tables.ts` `#shared`: `instance: this.#stencils.shared(entry.instance)`), so the key spells the stand-in's table key (`#/std/prelude._InPlace<>` etc.; `preludeStandIns` in stencils.ts: `tagStandIn`, `handleStandIn`, `inPlaceStandIn`, `countedStandIn`; a primitive stands for itself).
- `keys.declaration` (`instances/entry-keys.ts` `declarationKey`): qualified name, plus `/n` for an overload by source position; `keys.type` = `tableKey`; `keys.node` = `${moduleId}@${offset}`. Nested entries: `nestedKey` = owner key `#` node, plus `[header.field]` per field pass.
- Name (`instanceName`): qualified name + type arguments' table keys, a stand-in spelled as the parameter (`/std/prelude.onAwait<T, #/std/prelude.Live<>>`); definition.md "Names": "names may repeat".
- Persisted: `functionKeys` — "A Definition persists each function key as a 64-bit number, the first 8 bytes of its spelling's SHA-256 (`function-keys.ts`), in `functionKeys`, ascending, its functions in that order, so a function's number is its key's place" (docs/arch/definition.md, Names). Function numbers therefore change when sharing changes the set of keys.
- Snapshots (`src/runtime/host/instances/snapshot/format.ts`) hold function **indexes** (`execution.function`, `transients[].function`, `cell.dispose`, `encoder`, `bindings[].target`, closure values' `function` in `definition/values/on-disk.ts`) and "a snapshot means something only beside the Definition it names by hash" (format.ts banner); definition.ts banner: "A deploy writes it once; the store keys its bytes by their hash, and every instance refers to that hash for its whole life." So a change in sharing changes new Definitions' bytes/hash; existing instances keep their old Definition. A runtime lookup of a function by key in src/runtime: not found (`functionKeys` is read only in src/definition and src/compiler/lowering).
- Starts are keyed by the start target's declaration key (`entry-kinds.ts` `start.identity: keys.declaration(target)`), not by instance keys.
- Std reuse (`lowering/tables/std/std-reuse.ts`, definition.md Names): entries whose key "spells only the std's declarations and types" are kept per process and per std/build, keyed by spelled keys; a shared instance at a prelude stand-in is std-only and reusable across programs. Not persisted to disk (in-process `StdLowering`).
- Closure equality: a closure compares by its entry's `body`, "the entry of least key … among those lowered from the same declaration … so closures of two instances of it, shared or not, with equal captures are equal" (definition.md). Dictionary passing that captured dictionaries would make them part of `==`'s captures.
- Mocks: "A function a test mocks keeps every parameter concrete: a mock replaces one entry (§18)" (opaque-parameters.ts banner); slots bind by function index (`bindings[].target`).
- Design record: definition.md "Generics" row lists as rejected alternatives "Runtime type descriptors and dispatch; an entry per type argument everywhere …; sharing per JS lifetime class (plain, in-place, counted), which a native backend, holding an `Int`, a `Float` and a handle in registers of their own, couldn't run."

## 5. Code-quality observations (stencil / parametricity area)

1. **Missing "why" seam.** `opaqueParametersOf` returns only `ReadonlySet<TypeBinder>`; no reason is kept, so explaining an unshared instance needs a mirror of three files (`why.ts`, ~200 lines here). `flowOpaque`, `opaquelyNamed` and `isConstrained` all short-circuit (`settled: (opaque) => !opaque`, `.every`).
2. **Dead export:** `TypeReader` (opaque-types.ts) is imported by no other module.
3. **One concept, many spellings:** "type names a parameter" is `names(type, parameter)` in opaque-types.ts:113 and a second private `names(type, parameters: Set)` in rules/reach/index.ts:253, plus inline `openKeysIn(type).some/includes(…)` in variance.ts:234, object-safety.ts:39, inference/variables.ts:118, system/index.ts:429, settle.ts:140, condition-bounds.ts:217, fixing.ts:164/180, fillings.ts:129, system-reading.ts:225.
4. **"A function's code = body + defaults" spelled twice:** `Uses.#flows` (opaque-parameters.ts: `checker.inputs.bodyOf` + `defaults.flowOf(each.defaultValue)` per parameter) and rules/reach/index.ts (`[checker.bodyOf(declaration), checker.defaultsOf(declaration)]` in `writtenCallsOf`/`typesMadeBy`).
5. **Double standard in flow-uses.ts:** six tables use `Handlers` + `handlerOf`; `operations` is a hand-written mapped type with a cast (`operations[operation.op] as (judge, operation) => boolean`) because `Operation` discriminates on `op`, not `kind`.
6. **Parallel encodings of one contract:** the checker side lists every type-reading operation (flow-uses.ts, opaque-types.ts); lowering re-asserts the same contract at three crash sites (`Stencils.shared` `unreachable(... reads its type argument ...)`, `tables.ts #refuseStandInConversion`, `type-table/layouts.ts:108`), with no shared seam between them.
7. **Marker traits treated as witnesses:** `isConstrained` returns true on `traits.length > 0` with no distinction for a member-less trait; the banner's reason ("witnesses and kinds are per type") does not apply to `trait Inert`. Through `atConstrained`, any nominal declared `<T: Inert>` (`Source`, `Computed`, `Field`, `List`, `FieldView`) makes every type mentioning it concrete for every caller.
8. **Difference types from narrowing** (`FieldView<T> - any({ field: Field<T> })` on `self` after `match self.field`, views:133) count as "a meet or a difference, which an instance reduces by its argument" (opaque-types.ts banner) though the value's layout is `FieldView<T>`'s.
9. Minor: `Stencils.shared` evaluates `parameter !== undefined && opaque.has(parameter)` twice per argument; `isStandIn` scans `Object.values(preludeStandIns)` and calls `wellKnownEntity` four times per type per call (from `holdsStandIn` per nominal and `instanceName` per argument).

## Artifacts

- `/private/tmp/claude-501/s/262210486205/scratchpad/stencil-scout/analysis.txt` — all 156 declarations, scenario per-declaration remainders (bytes/entries for i, ii, iii, iv, v, vi, vii), detailed reasons with sites for the top 30, blockers after (iv) and (vii).
- `…/table.md`, `…/top-decls.md`, `…/functions.json` (per-entry name, kind, bytes, reached), `…/body.js` (emitted body).
- Scripts: `measure.ts`, `instances.ts`, `why.ts`, `analyze.ts`, `reach-check.ts`, `reprs.ts`, `diff.ts` in the same folder.
