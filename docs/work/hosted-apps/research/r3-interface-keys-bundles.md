---
description: research on proposal 26's program-interface items — M3 (one export a host's build reads as data: a constant's value, starts and externs with JSON Schemas, reach, locations for host diagnostics), C4 (extern keys hold the mount path; deep copies; two majors at one mount) and X7 (split bundles); repros at main, spec quotes, code paths, verdicts and the smallest designs; read before rewriting those items or planning the interface export, extern binding or bundling
status: active
last_verified: 2026-12-15
tags: [research, hosted-apps, proposal-26, interface, json-schema, extern-keys, packages, reach, bundles, codegen]
---

# r3 · program interface, extern keys, bundles: M3, C4, X7

## Brief

WHY THIS RESEARCH EXISTS
The human is building a BPMS host ("Chysta") that runs apps written in Istalang. A different agent wrote
`docs/proposals/done/26-hosted-apps.md`, a list of requirements (M1–M6 MVP, X1–X7 additions, C1–C11 bugs) drawn
from `examples/bpms-app` (read its WALKTHROUGH.md) and from the host's own design docs at
`/Users/arash/Projects/wisdomise/chysta/.work/ista-apps/docs/work/ista-apps/` (spec.md, design.md, designs/, research/).
That agent may have misread the language or its spec (`docs/spec/`). Some items may already be possible with
existing constructs: then we build at most sugar on top, never a second feature. The proposal must only EXTEND
the language, never restrict it. Other proposals in `docs/proposals/` (notably 10 upgrading persistent work,
9 native runtime, 24 context parameters) may overlap or contradict it; flag any overlap you meet.
Your findings decide, per item, a verdict and the smallest design, which become a rewritten proposal and an
implementation plan. Project principles that judge designs: build on existing constructs before new builtins;
everything lowers to the Definition IR and every backend behaves alike; least surprise for most programmers;
simplicity first (no caching/optimisation unless forced); one way per problem, one shape per concept.

HOW
- Repo: `/Users/arash/Projects/istalang` (main, commit f29312e31). Read only; change no file in it except your report.
- Reproduce with the built CLI: `node /Users/arash/Projects/istalang/dist/cli/main.js <check|build|run|…>`
  (run `--help` first). Put scratch programs under `/private/tmp/claude-501/s/797839531921/scratchpad/<your-scout-id>/`.
  If dist looks stale relative to src, say so.
- Docs are large: outline first (`rg -n '^#+ ' file`) and read only the sections you need. `docs/arch/architecture.md`
  is 177K; never read it whole. `docs/reuse/*.md` indexes reusable units. Use the `tsm` CLI (ts-refactor skill) for
  TS symbol queries where it helps.
- Evidence, not conclusions without it: commands with their output, spec quotes with section, code paths and symbols.

OUTPUT
Write your full report to `/Users/arash/Projects/istalang/.work/hosted-apps/docs/work/hosted-apps/research/<file>.md`
(file name given below), with front-matter (description saying what it covers and when to read it; status: active;
last_verified: 2026-12-15; tags) and this brief copied verbatim at its top under "## Brief". Per item:
1. Repro at main (exact program, command, output), or why none applies.
2. What the spec says (quote, section).
3. What the code does (paths, symbols).
4. Verdict: real gap | already possible (show how) | misread of the spec | proposed fix is wrong (and why).
5. Smallest design built on existing constructs, with the alternatives you weighed and why they lose.
6. Blast radius: modules, spec sections, IR/codegen/runtime impact, tests.
7. Adjacent issues noticed: bugs, DRY violations, double standards, overlaps/contradictions with other proposals.
Then return to me a summary of at most 40 lines: one verdict line per item plus the most important adjacent issues.

Scout id: r3-interface. Items: M3, C4, X7.

## Setup

- Scratch: `/private/tmp/claude-501/s/797839531921/scratchpad/r3-interface/` (`S` below). `S/ex/` is an rsync copy of
  `examples/bpms-app` and `examples/FormBuilder` for edits.
- **dist is stale.** `dist/cli/main.js` is from 2026-12-14 18:07; main's last commit is 2026-12-15 01:40, and
  65 files under `src/` (codegen, lowering/flow, compile.ts, …: the js-minify merge) are newer. Running `src/cli/main.ts`
  directly fails (`ERR_UNKNOWN_FILE_EXTENSION`), so every repro uses dist. Sizes below are dist's; keys, starts and
  checks don't depend on the js-minify change.
- Read with r2 (`r2-function-values.md`): its M4 design (keys for functions inside constants, by field path, and a
  std `runtime.keyOf(f) -> String?`; function types stay non-`Encodable`) is assumed here wherever M3 writes a
  function.

## Facts every item rests on

**What a built module exposes today.** `ista build` writes `import { program } from "istalang/live"; export default
program(<run tables>, <code>)` (`src/codegen/build/built-module.ts` `moduleOf`). `LiveProgram` (`src/live/program.ts`)
exposes `starts: readonly string[]` (keys only) and `start`. The run tables (`definition/tables/run-tables.ts`
`runTablesOf`) hold each start's `key` and `arity`, and each extern entry's `key` only.

```
$ cd examples/bpms-app/leave && ista build dev-main.ista --out S/leave.js      # 853.4K
starts: /pkg/dev-main.main(), /pkg/approve.approve(/pkg/approve.Params, /lib/bpms/people.Viewer, /lib/bpms/forms.Input<struct {…}>),
  /pkg/my-balance.myBalance(/lib/bpms/people.Viewer), /pkg/request.request(Unit, …), /pkg/balances.daysLeft(String),
  /lib/forms/form-builder/forms/checks._atLeast(Int, Int, String), /lib/forms/form-builder/forms/checks._atMost(…),
  /lib/forms/form-builder/forms/checks.t(…), /lib/forms/…/computed._unchanged(), /lib/forms/…/form.problems(…),
  /lib/forms/…/tree.key(…), /lib/forms/…/tree.errors(…), /lib/forms/…/tree.shown(…)
extern keys (non-std): /pkg/settings.settings, /pkg/balances.balances,
  /lib/bpms/_store.findRows(/lib/bpms/data.Query<R>, Int),
  /lib/forms/form-builder/forms/form.show(/lib/forms/form-builder/forms/tree.Node), /lib/forms/…/form.nextEvent()
```

**What the Definition holds** (`docs/arch/definition.md`, `src/definition/tables/`):
- `starts[{key, function, encode}]`; `function` is the decoding wrapper, so the start's declared parameter types
  are *not* in the Definition (only `Json` parameters). They exist at lowering time as `Startable` (`key`,
  `parameters: Type[]`, `outcome: Type`, `awaits`; `compiler/lowering/synthesized/boundary/starts.ts`).
- extern entries `{kind: 'extern', key, constant, parameters, result, host?: {declaredType: string}}`
  (`definition/tables/functions.ts` `external`). `declaredType` is the key spelling of the result/constant type.
- Keys are spelled in one place, `externKey`/`keyTypeText` over the structured `KeyType`
  (`definition/keys/extern-key.ts`), projected from checker types by `keyOf`/`declaredTypeOf`
  (`compiler/lowering/tables/keys/extern-keys.ts`). `KeyType` is plain JSON-able data.

**Reading a constant as data.** `/pkg/package` is read by `constantReadingOf(program, module, name)`
(`compiler/compile.ts`), giving `ConstantData` (`foundation/language/values/constant-data.ts`, from the checker's
`ConstantForm` via `checker/surface/declared/constant-data.ts` `dataOf`) plus `spanOf(path: DataPath) -> Span`,
then decoded by TS schema checks (`packages/schema/manifest-check.ts`) through the `ConstantCheck` seam
(`compiler/program/constant-checks.ts`): "Checks an app makes of a module's constant, as plain data, beside the
language's own … reports a check's diagnostics with the module's own, so every app that diagnoses a module (`ista
check`, a build, the language server) reports them alike." `ConstantData` is **not** §17.4 JSON: variants are
`{kind:'variant', name, fields}`, not `{"_type": …}`; `@JsonName` is ignored; decimals and functions are `opaque`;
a type with a declared codec (`Duration`, `Time`) is its internal struct.

**The JSON form model.** `checker/surface/declared/json-form.ts`: `DerivedForm` (`record` with `JsonField{name,
key, type, missing: initializer|none|required, codec}`, `enum` with variants and `variantTagKey = '_type'`,
`tuple`, `literals`, `host`, `difference`), reached by `JsonFormQueries.formOf(type)`. Lowering writes both codec
directions from it (`lowering/synthesized/boundary/codecs.ts` `bodyWriters satisfies Record<JsonDirection, …>`,
`encoder.ts`, `decoder.ts`). No JSON Schema exists anywhere in `src/` (`rg -i 'json ?schema' src` → nothing).

**Reach.** Lowering already lowers only what the chosen starts reach (`lowerStarts`, `ista build --start`), and
`src/definition/reached.test-kit.ts` `reachedFromStarts(definition, keys)` walks every reference from given starts
by schema (`references.ts`), "for a measurement of what a program narrowed to those starts would ship". It is a
test-kit, not product code.

---

## M3 · A program interface the host's build reads as data

### 1. Repro

(a) Nothing but keys is exposed (above). `ista build --help` has `--out`, `--start`, `--release` only.

(b) Reach per start is already derivable, by building per start (`S/<start>.js`, extern entries of the run tables):

```
$ for st in request myBalance approve daysLeft; do ista build dev-main.ista --start $st --out S/$st.js; done
request   : /pkg/settings.settings, /lib/bpms/_store.findRows(...), /lib/forms/…/form.show(...), /lib/forms/…/form.nextEvent(), /pkg/balances.balances
myBalance : /pkg/settings.settings, /lib/bpms/_store.findRows(...), /pkg/balances.balances
approve   : /lib/forms/…/form.show(...), /lib/forms/…/form.nextEvent()
daysLeft  : /pkg/settings.settings, /lib/bpms/_store.findRows(...), /pkg/balances.balances
```

The `request` form reaches `_store.findRows` (its `Check` branch), as the WALKTHROUGH §4 expects: reach is per
function, never per branch.

(c) A constant's value as §17.4 JSON is already obtainable for a function-free constant: start a function returning
it (`S/roles/main.ista`):

```ista
import Duration from '/std/time'
import JsonName from '/std/json'
enum Who { Everyone, Roles(names: Array<String>), Starter }   # (written as an indented enum in the file)
struct Service:
  title: String
  who: Who
  remind: Duration = 2d
  @JsonName{"x-cron"}
  cron: String = "0 0 21 3 *"
const services = ["leave": Service{title: "Leave", who: Roles(["hr"])}, "other": Service{title: "O", who: Starter}]
fn servicesValue() -> Map<String, Service>: services
live async fn main() -> Map<String, Service>: services
```

```
$ ista run main.ista
{"leave":{"remind":"PT48H","title":"Leave","who":{"_type":"Roles","names":["hr"]},"x-cron":"0 0 21 3 *"},"other":{…}}
$ ista build main.ista --start servicesValue --out s.js && node read.mjs ./s.js   # program.start({function: starts[0]})
[ '/pkg/main.servicesValue()' ]
{"kind":"finished","outcome":{"leave":{"x-cron":"0 0 21 3 *","remind":"PT48H",…}}}
```

Note the §17.4 form (`_type`, `x-cron`, `"PT48H"`) that `ConstantData` would not give.

(d) The wiring itself can't be read that way, since it holds functions (`S/ex/bpms-app/leave/manifest.ista`):

```
live fn manifest() -> json.Json: json.encode(app)
→ error 5101: App<…> doesn't satisfy Encodable: it needs every value inside it to be sendable.
```

(e) A generic library can't write a manifest over `App`'s `{}`-shaped sections (a field loop over `{}` checks one
opaque pass, §11.2), but the app can, over its concrete constant (`S/loops/main.ista`):

```ista
fn manifest() -> Manifest:
  let forms: Map<String, FormManifest> = [:]
  for k, f in ...app.forms:
    forms[k] = manifestOf(f)          # manifestOf<P>(f: Form<P>) -> FormManifest
  Manifest{title: app.title, forms}
→ {"forms":{"approve":{"run":"<key>","title":"Approve"},"note":{"run":"<key>","title":"Note"}},"title":"Leave"}
```

(f) The example's host-level check ("each `who` names a `Role` extern") is expressible in types today
(`S/roles/main.ista`, second version):

```ista
extern struct Role
struct AppRoles { employees: Role, approvers: Role, hr: Role }
extern roles: AppRoles
struct RolesOf<R: { [_]: Role }> {}
enum Who<R: { [_]: Role }>:
  Everyone
  Roles(names: Array<keyof(R)>)
  Starter
struct Service<R: { [_]: Role }> { title: String, who: Who<R> }
struct App<R: { [_]: Role }, S> { roles: RolesOf<R>, services: S }
const app = App:
  roles: RolesOf<AppRoles>
  services:
    leave: Service<AppRoles>{title: "a", who: Roles(["employees", "hr"])}
    bad: Service<AppRoles>{title: "b", who: Roles(["employes"])}
```

```
main.ista:25:51: error 5001: Expected Array<keyof(AppRoles)>, found Array<String>.
```

(The type argument must be written per wiring: `Roles([...])` alone gives 5100 "Can't infer 'R'", since a struct
literal's fields infer bottom-up; and a `type Svc = Service<AppRoles>` alias can't be used as a literal's name,
5012 "'Svc' is not a struct".)

### 2. Spec

- §13.2 *The manifest*: "`package.ista` is an ordinary module … The toolchain reads it by compiling it and taking
  the constant's compile-time value (§5.1)." *Checks*: "They are diagnostics of `/pkg/package`, so `ista check`,
  builds and the editor report them alike."
- §17.3: "A host may start a top-level function, or a top-level constant holding a sendable lambda (§6.4), that
  isn't generic and takes all its parameters by value with types that can be read from JSON." "A host names what it
  starts, and each extern it implements, by its key …" "**Building a program.** `ista build [entry] --out <file>` …
  Each `--start <function>` keeps only the starts it names … the module holds only what those reach."
- §17.2: "Checked at deploy. The runtime refuses a program whose extern declaration has a different type from the
  one it already holds under that name."
- §17.4: the JSON mapping table; "Derived codecs … A derived codec writes and reads each part through that part's
  own codecs … so it is the same wherever the type is used." "A type that declares one codec has the other neither
  derived nor otherwise."
- §5.1: a top-level `const` is a compile-time value (5026 otherwise). Nothing in the spec defines an interface
  export, JSON Schema or reach.

### 3. Code

See *Facts*. Concretely, each part of the requested export already has a home:

| Requested | Exists as | Where |
|---|---|---|
| start keys | `Startable.key`, `Definition.starts[].key`, `LiveProgram.starts` | `lowering/synthesized/boundary/starts.ts`, `live/program.ts` |
| start parameter/result types | `Startable.parameters`, `.outcome` (checker `Type`s, lowering time only) | `starts.ts` |
| start mark | the start's head mark (`startShapeOf`, `persistenceOf`) | `starts.ts` `lambdaStartable` |
| extern key, kind, type | extern entry `key`, `constant`, `host.declaredType`; structured via `keyOf` → `KeyType` | `definition/tables/functions.ts`, `lowering/tables/keys/extern-keys.ts` |
| JSON form of a type | `JsonFormQueries.formOf` → `DerivedForm` | `checker/surface/declared/json-form.ts` |
| reach | `lowerStarts` (per build) and `reachedFromStarts` (test-kit walk) | `lowering/lower.ts`, `definition/reached.test-kit.ts` |
| a constant's value | `ConstantForm` (checker), `ConstantData` (plain), §17.4 JSON by running its codec | `constant-form.ts`, `constant-data.ts`, the encoder |
| span of a part of a constant | `ConstantReading.spanOf(DataPath)` via `writtenPart` | `compile.ts` `constantReadingOf` |
| host-level checks at spans | `ConstantCheck` seam (TS apps only; `compiler/compile.ts` is no package export) | `program/constant-checks.ts` |
| locations | every module carries line starts; locations render `/pkg/main:3:5` | `definition/tables/index.ts` |

### 4. Verdict

**Real gap, but as one view over existing data, not a new front end.** Part by part:

- *Starts with keys, marks, parameter and result JSON Schemas:* **real gap** for the schemas (none exist), keys
  and marks are present at lowering time.
- *Externs with key, kind, type:* **real gap** only in exposure: all present in the Definition and `KeyType`.
- *Externs each start or wired function can reach:* **already possible** (per-start builds, repro (b)); a single
  export needs `reachedFromStarts` promoted to product code and run per start over the one Definition.
- *A named constant's value as JSON:* **already possible** for function-free constants by starting a function that
  returns it (repro (c)); for the wiring it is **blocked by M4**, and r2 shows function types must stay
  non-`Encodable`. **"Read as `/pkg/package` is read" is a misread**: that read gives `ConstantData`, a different
  shape from §17.4 JSON (no `_type`, no `@JsonName`, `Duration` as its internals, functions opaque). The host must
  get the value in the shape the same value has when it crosses at run time (`who` arrives at run time as
  `{"_type":"Roles",…}`), so the value must go through the §17.4 codecs.
- *A diagnostic at a span for a host-level check:* **not a language feature.** The example's check is
  **already possible in types** (repro (f)), reported by `ista check` and the editor at the exact span. For checks
  types can't state, the host owns the rule and only needs locations: the export carries a location per start,
  extern and part of an exported constant, and the host renders its own diagnostics. The language already has the
  in-toolchain seam for TS apps (`ConstantCheck`); exposing it to an external host would make the toolchain load
  host code, a second plugin mechanism for no case types don't cover.

### 5. Smallest design

**`ista build … --interface <file>`**: the same compilation, the same `--start` selection (so the export always
describes exactly the module written beside it), plus repeatable **`--const <name>`** for constants whose value to
export. One JSON document in a format of its own (`defineFormat('istalang-interface', 1, …)`,
`definition/formats/format.ts`, as every persisted format):

```json
{
  "program": "<run tables hash, the module's version>",
  "packages": { "/lib/bpms": { "name": "github.com/…/bpms", "version": "0.1.0" }, "…": {} },
  "types": { "/pkg/balances.Balance": { "$schema-like JSON Schema": "…" } },
  "starts": [{
    "key": "/pkg/request.request(Unit, /lib/bpms/people.Viewer, …)",
    "mark": "live", "async": true,
    "parameters": [{ "name": "params", "type": <KeyType>, "schema": <JSON Schema> }],
    "result": { "type": <KeyType>, "schema": <JSON Schema> },
    "location": "/pkg/request:41:1",
    "reaches": ["/lib/bpms/_store.findRows(/lib/bpms/data.Query<R>, Int)", "/pkg/settings.settings", "…"]
  }],
  "externs": [{
    "key": "/pkg/balances.balances", "kind": "constant" | "fn" | "type", "mark": "live" | null, "async": false,
    "module": "/pkg/balances", "parameters": [], "type": <KeyType>, "schema": <JSON Schema>,
    "location": "/pkg/balances:10:1"
  }],
  "constants": { "/pkg/app.app": { "value": <§17.4 JSON, each function its start key>,
                                   "locations": { "/services/requestLeave/who": "/pkg/app:31:12" } } }
}
```

Each part and its one home:

1. **Starts and externs**: read from the `Startable`s lowering chose and the Definition's extern entries; types
   given as `KeyType` (structured, never re-parsed key text) because a schema alone loses what a host needs:
   `struct Table<R> { _key: String }` has the JSON Schema `{"_key": string}`, so `extern balances: Table<Balance>`
   says nothing about `Balance` unless the type argument travels. `types` holds the schema of every named type a
   listed `KeyType` mentions, type arguments included, so the host reads `Balance`'s columns.
2. **JSON Schema**: one new walk, a third reader of `DerivedForm` beside `Encoder` and `Decoder`, in
   `lowering/synthesized/boundary/json-schemas.ts` (or the checker's surface if lowering needn't own it):
   `record` → object with `properties` by `JsonField.key` and `required` from `missing.kind === 'required'`;
   `enum` → `oneOf` of objects with `"_type": {const: name}`; `tuple` → `prefixItems`; `literals` → `enum`;
   `host` → `{}`; `difference` → its left side's; recursion → `$ref` into `types`. Types with declared codecs: a
   small table for the std's (§17.4 lists them: `Int` integer, `Float` number|null, `Bool`, `String`, `Unit` null,
   `T?` anyOf null, `Array`, `Map` object with `additionalProperties`, text types string, `json.Json` `{}`); any other
   declared codec is `{}` (it may write anything). A generic extern's type parameter (`Query<R>`, one key for every
   instantiation, §17.3) is `{}`. `@JsonBigInt` fields read their `JsonField.codec`.
3. **Reach**: promote `reachedFromStarts` from `definition/reached.test-kit.ts` to `definition/reached.ts`, rooted
   at any function entry (a start's, and with r2/M4 a keyed constant lambda's target), and keep the extern entries
   it reaches. Over-approximate by construction (a function value made anywhere on the path counts), which is the
   right direction for an admin's approval.
4. **A constant's value**: lower a synthesized entry that writes the constant through the existing encoder walk,
   where a function part writes its start key (the key r2's constant walk gives it, known at compile time since the
   part is at a fixed path) and every function-free part calls its own type's codec; run it in process at build,
   as `ista run` runs a start. One codec home; functions stay non-`Encodable`. `locations` maps each JSON pointer
   to `spanOf(DataPath)` through the same walk (JSON key ↔ field name, `_type` ↔ variant), down to parts whose type
   has a declared codec.
5. **Diagnostics**: none added. Host rules are written as types where they can be (repro (f)); otherwise the host
   reports at `locations`.

Dependencies: M2 (a build with no `main`), M4/r2 (keys of functions in constants), M1 (ista starts, so ista entries
appear with `"mark": "ista"` and their reach). `packages` reads the lock the build already resolved
(`project/packages/manifests.ts` `readLock`).

Alternatives weighed:

- **A. Write the constant from `ConstantData`** ("as `/pkg/package` is read"). Loses: a second JSON mapping
  beside §17.4 that disagrees with it (`_type`, `@JsonName`, `Duration`, `Decimal`, declared codecs): two shapes for
  one value, the host seeing `who` one way in the manifest and another at run time.
- **B. No toolchain support for constants: each app writes `fn manifest() -> Manifest` and the host starts it at
  build** (repros (c), (e); with r2's `runtime.keyOf` for the functions). Works today but for the keys, and is the
  fallback if `--const` is cut. Loses: boilerplate per app and per section, and the library can't write it once,
  because a field loop over a `{}`-shaped section has one opaque pass; each app's manifest format could drift
  from the host's.
- **C. Separate commands** (`ista interface`, `--const` alone). Loses: two compilations could disagree with the
  module the host deploys; one `build` invocation guarantees the export describes the written module (same hash).
- **D. Put schemas or declared signatures into the Definition.** Loses: the runtime never reads them; "contracts
  carry semantics" is met by `KeyType` in the export, and the Definition (persisted, versioned) stays as is.
- **E. Host diagnostics through the toolchain** (the host hands `ConstantCheck`s or an ista check module to the
  build, results shown by `ista check`/LSP). Loses: plugin loading in the compiler, a second way beside types,
  and the toolchain doesn't run host code anywhere else. Revisit only with a case types can't express.

### 6. Blast radius

- CLI: `src/cli/commands/build.ts` (`--interface`, `--const`), `build.test.ts`; `compile-entry.ts` passes the
  constants through.
- Compiler: `compiler/compile.ts` gains `interfaceOf(program, entry, starts, constants)` memoized on the Program,
  reading `checkProgram`, the lowered Definition and `Startable`s (needs `lowerProgram` to return the chosen
  `Startable`s; tracker Q232's single `lower(checker, main, {starts})` is the natural place).
- Lowering: new `json-schemas.ts` beside `encoder.ts`/`decoder.ts`; a constant-writing synthesized entry reusing
  `Encoder` (plus r2's constant walk for function keys).
- Definition: `reached.ts` promoted from the test-kit (its test-kit callers import it); a new format
  `istalang-interface` v1. No Definition schema or version change; no runtime or codegen change.
- Spec: §17.3 *Building a program* gains a paragraph on `--interface` and `--const` and the export's contents;
  §17.4 gains one sentence that JSON Schemas follow the table above. `docs/arch/boundary.md` and
  `docs/reuse/*` (`modules-and-names.md`, `lowering-and-ir.md`) get their lines.
- Tests: schema property test (every value a derived encoder writes validates against the derived schema, fast-check
  over generated types, with ajv as a test-only dev dependency); reach test over `reached.ts`; CLI end-to-end over
  `examples/bpms-app/leave`.

### 7. Adjacent issues

- **Every startable of every dependency is a default start, private ones included**: `/lib/forms/…/checks._atLeast`,
  `_atMost`, `computed._unchanged` are host-startable starts of the leave build (§13.1 makes `_` names private to
  their package; §17.3's start rule is silent on privacy). It widens the host's surface, the default bundle and any
  export. Flag only (narrowing it restricts); hosts should pass `--start`.
- **Two shapes of a constant's value** (`ConstantData` for tooling, §17.4 JSON for hosts) already exist; keep
  `ConstantData` the toolchain's own schema reader and never hand it to hosts.
- The host design (`designs/ista-interface.md` P-4) already asks for exactly `--interface`/`--const`; no
  conflict.

---

## C4 · Extern keys hold the mount path

### 1. Repro

The same extern of the `bpms` package, two roots (`S/ex/bpms-app/bpms/main.ista` added to build it as a root):

```
leave (mounts bpms at /lib/bpms):  /lib/bpms/_store.findRows(/lib/bpms/data.Query<R>, Int)
bpms as root:                      /pkg/_store.findRows(/pkg/data.Query<R>, Int)
```

Removing leave's `"/lib/bpms:/lib/forms": Source.Symlink(path: "/lib/forms")` and running `ista vendor` gives the
lock a second copy, `"/lib/bpms:/lib/forms"` (same name and version), whose types are distinct:

```
approve.ista:65:9: error 5100: Can't infer 'M' for 'run'; give the type arguments explicitly.
request.ista:67:9: error 5002: No 'run' takes (sendable fn(Seen?) -> Form<Model>, Input<Seen>, _).
```

(and that copy's externs would be keyed `/lib/bpms:/lib/forms/form-builder/forms/form.show(…)`).

Two majors at one mount: no repro needed, a key holds no version (below).

### 2. Spec

- §13.2 opening: "a module's name never holds a version or a source, so upgrading a package renames nothing in
  running work."
- §13.2 *Identity*: "A module's one name is its canonical path as the root package sees it … Compiled names, extern
  keys (§17.3), traces, saved state and the names in diagnostics all use the canonical path." "**One copy per
  canonical path.** Two paths with no symlink between them are two copies, with distinct types, even at one
  commit." "**Upgrades rename nothing.** … Moving a package to another mount renames its functions." "**Externs** of
  a dependency are keyed under the root's mounts, so a host binds each copy's separately."
- §13.2 *Resolution*: `ista add`/`update` write sharing symlinks for caret-compatible copies; "Sharing renames, so
  it is printed."
- §13.2 *Vendoring*: "Packages are pure source … no I/O but their `extern` declarations, which `add` and `update`
  list for every package they newly vendor."
- §17.2: "one name always means one type."
- §17.3: "A module's path is its file's path from the package root (§13.1) without `.ista`, under `/pkg` … so a key
  never depends on where the project lies."
- Proposal 10 rule 1: "A function is the same across releases when its key is: its module and name, with its
  parameter types only for an overloaded name."

### 3. Code

- Keys: `keyOf` → `externKey(signature)` with `module` = the canonical module path (`declaredNameOf`,
  `lowering/tables/keys/names.ts`); every named type in it is module-qualified the same way
  (`/lib/bpms/data.Query<R>`).
- Binding: `HostBinding.externs` (`runtime/host/binding.ts`) is **per runtime**: one native per key for every
  Definition a runtime deploys. `istalang/live`'s `start({externs})` is per run.
- Declared types: `recordExternSignatures` (`runtime/host/boundary/extern-signatures.ts`) keeps one
  `key → declaredType` table **per store** and refuses a Definition declaring a key differently (`externChanged`).
- The lock maps every canonical package path to `{name, version, source}` (`packages/lock.ts`, read by
  `project/packages/manifests.ts` `readLock`).

### 4. Verdict

**The three observations are the spec's design, and the proposed fix (keys that don't hold the mount, or that hold
the major) is wrong.** The real gap is elsewhere: how a host *binds*, which is per runtime today.

- *Keys hold the mount path*: by design (§13.2 Identity, §17.3). A key names a copy, and copies are distinct even
  at one commit. Keys by package name instead would merge two unlinked copies the type system keeps apart.
- *A deep copy has other keys unless the root symlinks it*: by design ("a host binds each copy's separately");
  `ista add`/`update` write the sharing symlinks for compatible copies and print the renames.
- *Two majors at one mount share keys*: by design ("upgrading a package renames nothing in running work"), and
  required by proposal 10, whose cross-release function identity is the key. A version in the key would rename
  every function of the package at each major bump and break proposal 10's identity.
- What the host actually lacks: (1) a way to know, without parsing key text, which package (name, version) each
  extern belongs to, so it can bind by package whatever the mount; (2) a binding scope finer than the runtime, so
  two releases whose locks pin different majors can get different natives under one key. (2) is the same seam as
  M5 (signatures per program, not per store) and M6 (externs per activation; the host design already builds "the
  extern map per activation, as closures over (org, installation, release, instance, case)").

### 5. Smallest design

No key change. Three pieces, each on existing constructs:

1. **The interface export (M3) carries package identity**: `packages` (every canonical package path → `name`,
   `version`, from the lock) and per extern its `module` and structured `KeyType` signature. The host finds an
   extern's package by the longest package path prefix of its module, and re-roots every module path in the
   signature to get a mount-free spelling (`bpms/_store.findRows(bpms/data.Query<R>, Int)`) to look its native up
   by `(package name, major, re-rooted key)`. Pure derivation, in the host or as one helper in the export.
2. **Binding per program/activation, not per runtime**: `deploy` (or M6's activation call) takes the externs for
   that program, so a host routes `/lib/bpms/…` to the major the release's lock pins. Shared with M5/M6; no
   language change.
3. **Contract rule for seam libraries, stated in the spec**: a key is a contract across a package's versions, as
   §17.2 already makes it one type across deploys; a library that changes an extern's meaning incompatibly renames
   it, the usual way being its module path (`/lib/bpms/v2/_store` or `_store2`), an existing construct. Then even a
   host binding per runtime is correct, and proposal 10's identity holds.

Alternatives weighed:

- **A. Keys spelled by package name (+ major) instead of mount.** Loses: contradicts §13.2 Identity (copies
  merged), "upgrades rename nothing", proposal 10 rule 1; every running instance's keys change at a major bump;
  two unlinked copies of one package at one major would collide.
- **B. A host-provided root, like `/std`** (`/bpms/_store…`), which §13.1 permits in principle ("a host may use its
  own paths and its own module store"). Keys would be mount-free and one copy per program, like the std's. Loses:
  a second package mechanism beside links and the lock (versions pinned by the host rather than the lock), the
  toolchain would need configurable roots, and editors/`ista check` would need the host's sources. Worth revisiting
  only if many hosts ship platform libraries.
- **C. Require one fixed mount** (the host's interim). Works but needlessly constrains apps; (1) removes the need.

### 6. Blast radius

- (1): M3's export only (`packages`, `module`, `KeyType`), see M3's blast radius.
- (2): `runtime/host/binding.ts`, `runtime/host/index.ts` `deploy`, `durable-world.ts` native binding; with M5,
  `extern-signatures.ts` becomes per Definition; `docs/arch/boundary.md` *The host contract*; spec §17.2 *Checked at
  deploy*.
- (3): one sentence in §13.2 *Identity* (Externs) or §17.2. No code.
- No change to keys, `extern-keys.ts`, `test/golden/extern-keys.txt`, the Definition or snapshots.

### 7. Adjacent issues

- **Two unlinked copies give an opaque error**: §13.2 promises "an ordinary type error, which names each type by
  its path, plus the package's name and version when both are copies of one package", but the repro gives 5100
  "Can't infer 'M' for 'run'" and 5002 "No 'run' takes …" naming neither copy. Diagnostic bug.
- **Proposal 10 vs §17.3 on function identity**: proposal 10 says a function's identity is "its module and name,
  with its parameter types only for an overloaded name"; §17.3 keys always spell parameter types. One of them must
  change before proposal 10 lands.
- **Per-runtime binding + per-store signatures** are one design choice showing up as C4, M5 and M6; fix them as one
  item (binding scope = a program's Definition).

---

## X7 · Split bundles

### 1. Repro

A built module never contains the runtime: it imports it (`built-module.ts` `moduleOf`:
`import { program } from "istalang/live"`). Bundling two releases with rolldown (`S/rolldown.config.mjs`, aliasing
`istalang/live` to `dist/live/program.js`, inputs `leave.rel.js` and FormBuilder's `build/order.live.js`):

```
split/order.js              chunk │ size: 240.73 kB
split/leave.js              chunk │ size: 338.85 kB
split/program-FHSjZOKB.js   chunk │ size: 751.84 kB     ← istalang/live, shared
```

Two built programs share one `istalang/live` instance in one process (`S/roles/two.mjs` imports `s.js` and `p2.js`,
starts both concurrently → both finish: the services map and `"42"`).

Sizes of the leave program itself (dist):

| Build | Raw | gzip |
|---|---|---|
| debug (`ista build`) | 853 KB | — |
| `--release` | 332 KB (tables 141 KB, code 199 KB) | 62 KB (tables 12 KB, code 50 KB) |
| `istalang/live` minified (shared) | 752 KB | 228 KB |

The proposal's 722 KB is a debug build. Code of the debug build by source package (debug names per entry,
`S/leave.js`): `/std/json` 151 KB (derived codecs of the app's types), `/std/prelude` 53 KB, `/std/time` 32 KB,
`/lib/forms` 119 KB, `/lib/bpms` 10 KB, the app 21 KB, of 391 KB.

### 2. Spec

- §13.1: "The compiler merges the entry module and everything it imports, directly or transitively, into a single
  definition. A program's code therefore never changes partially: a deploy always replaces the whole set."
- §17.3: "`ista build [entry] --out <file>` compiles the program … to one JavaScript module a host starts."
- `docs/arch/definition.md` *Decisions/Generics*: "Compiled per instantiation, then folded"; *Names*: function
  numbers are each key's place among the program's keys; *Run tables*: a built module embeds its tables with their
  hash, "which is the program's version".
- `docs/arch/boundary.md` *Packages*: `istalang/live` is a subpath export "with no Node built-in so it bundles for a
  browser".

### 3. Code

Per program in the emitted module: the run tables (modules, types, functions, starts, the hash); the constants
(`k258 = …`), the instance and dictionary tables (`I = instances([...])`, `D = [...]`), every entry `fN`/native
binding `xN` referring to program-wide indexes (`type: 299`, `I[21]`). Shared: only `istalang/live` (runtime and
std natives). The std's lowered entries are kept per process by key (`lowering/tables/std/std-lowering.ts`,
`namesOnlyStd`), but emitted again in each program at its own indexes; library generics are instantiated for the
program's types (the `/std/json` share above is that).

### 4. Verdict

- *Runtime in one chunk, each release in another*: **already possible; misread.** The build output is already
  split from the runtime by an import; any bundler shares it (repro), and a browser host without a bundler maps the
  bare specifier with an import map to one immutable runtime URL. What a host must do is pin the runtime version
  per release: `embeddedTables` checks the tables' format (`istalang-run-tables` v4), so a release loads only with a
  runtime that reads its format (the host design already pins it).
- *Shared ista libraries in one chunk*: **real gap, not worth closing now.** It needs separate compilation and a
  link step by key (code refers to entries, types and dictionaries by program-wide index; generics are instantiated
  and folded per program; derived codecs are per app type), against §13.1's single-definition model. The saving is
  small: `/lib/forms` is ~30% of the code, about 15 KB gzip per release against 62 KB, while the 228 KB gzip runtime
  is already shared.

### 5. Smallest design

Nothing in the language or the build. Document it:
- §17.3 *Building a program* and `docs/arch/codegen.md`: the module imports `istalang/live`; a host shares that
  import across releases (bundler chunk or import map) and pins the runtime version each release was built with.
- Hosts build releases with `--release` and narrow `--start` (default starts pull every dependency's startable
  functions, see M3 §7).

Alternatives weighed:
- **A. `ista build --runtime <specifier>`** writing a URL instead of `istalang/live`. Loses to import maps, which do
  the same without a flag; add only if a host can't use either.
- **B. Library chunks by separate compilation** (per-package code keyed by function key, a per-program link table).
  Loses now: a linker and a new emission model for ~15 KB gzip per release; would also have to keep "every backend
  behaves alike" for the native runtime (proposal 9). Revisit if measured releases are dominated by shared library
  code.

### 6. Blast radius

Docs only: spec §17.3, `docs/arch/codegen.md`, `docs/arch/boundary.md` *Packages*. No code, IR or runtime change.

### 7. Adjacent issues

- `istalang/live` is 752 KB minified (228 KB gzip) for the browser; worth a measurement of what it pulls in
  (`boundary.md` notes avsc and the `buffer`/`util` shims) in its own plan, outside proposal 26.
- `/std/json` derived codecs are the largest single share of program code (151 of 391 KB debug); the place to win
  bytes per release, if ever needed, is there, not in chunking.

---

## Other adjacent issues

- **`docs/arch/definition.md` *Externs* is stale**: it spells keys `time.at(time.Time)` and
  `prelude.push(&prelude.Array<T>, T)`; actual keys (and `test/golden/extern-keys.txt`, §17.3) are
  `/std/time.at(…)`, `/std/prelude.push(&/std/prelude.Array<T>, T)`.
- **keyof mismatch message is opaque** (C3's family): "Expected Array<keyof(AppRoles)>, found Array<String>" for a
  misspelled role; it should name `"employes"` and the keys.
- **A generic library can't loop over a `{}`-shaped section heterogeneously** (one opaque pass, §11.2), which is
  why a manifest writer can't live in `bpms` once for every app (M3 repro (e)).
- **An alias of a struct instantiation can't name a literal** (`type Svc = Service<AppRoles>`, `Svc{…}` → 5012),
  so the role-checked wiring repeats `Service<AppRoles>` per entry; check §5 for whether that is intended.
- **dist is stale** relative to src (js-minify merge); rebuild before measuring sizes for the proposal.
