---
description: research on proposal 26's function-value items — M4 (stable keys for compile-time function values, their JSON form), X1 (a named top-level function as a compile-time value), X2 (function values in annotation fields), X3 (annotations on extern and top-level constants); repros at main, spec quotes, code paths, verdicts and the smallest designs; read before rewriting those items or planning their implementation
status: active
last_verified: 2026-12-15
tags: [research, hosted-apps, proposal-26, constants, annotations, function-values, keys, boundary]
---

# r2 · function values: M4, X1, X2, X3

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

Scout id: r2-fnvalues. Items: M4, X1, X2, X3.

## Setup

- `dist` was built Dec 14 18:07; ten commits touched `src` after it (optimizer, codegen, definition registers,
  `332794451` in the checker). None of them touches constant computation, annotations, starts or json codecs, so
  the repros below hold for main. `node src/cli/main.ts` can't run (Node can't load `.ista` imports), so all runs
  use `dist`.
- Scratch programs: `/private/tmp/claude-501/s/797839531921/scratchpad/r2-fnvalues/` (a package made by
  `ista init`). `I=/Users/arash/Projects/istalang/dist/cli/main.js`.

## Facts every item rests on

**What compile time computes (§5.1).** "A top-level `const` can hold a literal, `none`, a lambda, another
constant, or a tuple, struct, enum variant, array or map built from these values. The same rule applies inside an
annotation (§5.5). … A lambda used in a compile-time value may read other constants and must capture nothing
(§6.4)." A top-level function named as a value is not in the list.

**A named function is a capture-free closure (§6.4, "Functions named as values").** "A top-level or static
function named as a value, as in `xs.map(inc)` or `Duration.zero`, is a closure that captures nothing, and so is a
variant with fields, its enum's function (§5.3)."

**Functions never cross to the host (§6.4, "Sendable function types"; §14).** "It refers to code, so it never
leaves for the host: an extern declaration or `json` whose types contain one is a compile error. Code reaches
only instances of the same program, which keeps it from crossing versions (§14)." §14: "what refers to code, a
sendable function value, goes only to an instance of the same program, through `spawn`, so nothing crosses
between versions." §17.4 lists "a function type" among types that "can't cross … which is a compile error where it
would".

**Keys a host starts by already exist (§17.3).** "A host may start a top-level function, or a top-level constant
holding a sendable lambda (§6.4), that isn't generic and takes all its parameters by value with types that can be
read from JSON. It never starts ista code." "A host names what it starts, and each extern it implements, by its
key: the module's path, the function's or constant's name and its parameter types, as in
`/pkg/purchase.chargeCard(String, Int)`."

**One walk computes constants and annotations.** `computeConstant` (`src/compiler/checker/rules/computation/
index.ts`) is called by `ConstantChecks.#check` (`checker/constructs/declarations/constants/constants.ts:174`,
reporting 5026 `notConstant`) and by the annotation check's `#value` (`checker/rules/annotations/index.ts:386`,
reporting 5909 `annotationNotConstant`). Its banner: "so the two can't disagree on what compile time computes".
`ConstantForm` (`checker/surface/declared/constant-form.ts`) has one function variant,
`{ kind: 'function'; lambda: Lambda; owner: ConstantClosureOwner }`; `#lambda` computes it only when
`checked.captures.length === 0`. `#named` computes a name only when `valueNamed` finds a constant, else
`#namedTypeValue` (a fieldless struct or a literal type), else refuses.

**Starts today.** `startables`/`startableOf` (`src/compiler/lowering/synthesized/boundary/starts.ts`): a
`FunctionDeclaration` admitted by `isStartable` (`src/foundation/language/starts.ts`: body, not ista, not
static, not generic, no `&`), or a `VariableDeclaration` whose `constant.form.kind === 'function'` and whose type
is a sendable function (`lambdaStartable`). Both keyed by `keyOf` (`lowering/tables/keys/extern-keys.ts`). Each
start is listed in `Definition.starts` as `{ key, function, encode }` (`DefinitionTables.startIndex`,
`lowering/tables/tables.ts:287`), `function` being a synthesized wrapper decoding `Json` arguments.

```
$ cat starts.ista
struct Wire { run: live async fn(Int) -> Int }
live async fn approve(n: Int) -> Int: n + 1
const top = fn(n: Int) -> Int: n * 2
const wired = Wire{run: fn(n): approve(n)}
live async fn main(): ()

$ node $I build starts.ista --start top --out top.js; grep -o '"/pkg[^"]*"' top.js | sort -u
"/pkg/starts.top.lambda@5:13"
"/pkg/starts.top"
"/pkg/starts.top(Int) argument 1"
"/pkg/starts.top(Int)"
"/pkg/starts"
$ node $I build starts.ista --start wired --out /dev/null
ista: starts.ista has no function a host may start named 'wired'.
$ node $I build starts.ista --start 'wired.run' --out /dev/null
ista: starts.ista has no function a host may start named 'wired.run'.
```

So a constant that *is* a lambda is already a start keyed `/pkg/starts.top(Int)`; a lambda at a field path
inside a constant is not.

---

## M4 · A function value computed at compile time has a stable key

### 1. Repro

```
$ cat m4.ista
import * as json from '/std/json'
extern fn file(f: live async fn(Int) -> Int)
live async fn approve(n: Int) -> Int: n
live fn enc() -> String: json.stringify(approve)

$ node $I check m4.ista
m4.ista:3:16: error 5101: live async fn(Int) -> Int doesn't satisfy Encodable: it needs a JSON form, which no function has.
m4.ista:7:26: error 5101: sendable live async fn(Int) -> Int doesn't satisfy Encodable: it needs a JSON form, which no function has.
```

Field-path keys: `--start wired.run` fails (above).

### 2. Spec

§6.4/§14/§17.4 above: function types are deliberately not `Encodable`; code never leaves for the host. §17.3:
a constant *holding* a sendable lambda is startable, keyed by the constant's name and parameter types. Nothing
keys a function value at a field path.

### 3. Code

- Encodable for functions: refused by the json codec rules (`checker.json.codecOf(type, …)` gives none for a
  function type), reported as 5101.
- Keys: `keyOf` + `lambdaStartable` above. A const lambda's closure is `closureValue(tables.index({ kind: 'nested',
  nested: { owner, node: lambda } }), [])` (`lowering/tables/constants.ts`, `constantValue`, case `'function'`).
  A Definition has no map from a closure's entry back to a start key: `starts` lists the *wrapper* entry.
- Persisted closures (snapshots) carry `function: functionId` and `captures` (`definition/values/on-disk.ts`,
  `closure`): a function value already persists, but only within one Definition.
- `rt.call(key) f(args)` (§17.1): `key` names a *context*, not a function; `f` is a sendable closure copied into
  the context, within the same program. It is no precedent for a host-visible function key.

### 4. Verdict

Split:

- **Keying compile-time function values: real gap,** and a natural generalization of §17.3's "constant holding a
  sendable lambda" from a whole constant to a path inside one.
- **"The key is what `json` and extern arguments encode it as": proposed fix is wrong.** It reverses an explicit
  spec decision (§6.4, §14) and cannot be checked at compile time: `Encodable` is a property of a *type*, and
  `live async fn(P, Viewer, Input<S>) -> Output<S, D>` is the type of keyed constant lambdas, of capturing
  closures and of local lambdas alike. `Form{run: fn(p, v, i): helper(captured, p, v, i)}` built in a body has
  the same type as the wired one. Making function types `Encodable` therefore means a runtime failure for an
  unkeyed function, against §17.4's rule that what can't cross is "a compile error where it would".
- **"Decoding a key gives the function back": not needed by the example.** The host starts by key (M1); no ista
  code in `examples/bpms-app` receives a function from the host. Defer.

Answers to the brief's questions:
- *Is there already a function key the host can call?* Yes: start keys, for live/simple top-level functions and
  for constants that are a lambda (repro above). Not for ista code (M1's item), not for field paths.
- *Is a lambda in a const already a compile-time value?* Yes, when it captures nothing (`#lambda`); the
  forwarding lambdas of `leave/app.ista` check clean. (But see the async-lambda bug under X1, adjacent issues.)
- *A closure with captures?* It has no stable name and its captures are runtime values; it can't have a key. A
  type-level rejection needs a type that only compile time builds (alternative B below).

### 5. Smallest design

Two parts, both built on what exists:

1. **Keys for function values inside constants.** Every function value in a top-level constant's computed value
   (§5.1) that the start rule admits (with M1, ista code too) is a start, keyed by the constant's key extended by
   the field path: `/pkg/app.app.forms.approve.run(<parameter types>)`, spelled by `keyOf` as the whole-constant
   lambda is today (`/pkg/starts.top(Int)`), so there is one key spelling. A function *named* in a constant (X1)
   is the named function: it keeps that function's own start key, never a second one. `startables` walks each
   constant's `ConstantForm` (with `formAt`'s path model) instead of stopping at `form.kind === 'function'`. M3
   exports each constant's value with every function written as its key.
2. **How ista code names one to the host: a std function, `runtime.keyOf(f) -> String?`** (any `Fn<A, R, M, S>`),
   giving the start key of the code `f` runs when `f` is a keyed start with no captures, `none` otherwise. The
   library writes `_file(key, to, runtime.keyOf(form.run) ?? panic("form not wired"), …)`. That replaces the
   stand-in `_startKey`. The extern takes a `String`, so nothing about `Encodable` changes. It needs one fact in
   the Definition: each start's *target* entry (the entry a closure of it runs, its `body` for `==`), beside the
   wrapper it already lists.

Why this is enough: the host must check every key it gets against the release's manifest (M3) anyway, since a key
of a function the app never wired names something a person must not be shown. So a compile-time guarantee that a
value "has a key" buys the host nothing. The deterministic `none` is the honest answer for the rare function
built at runtime.

Alternatives weighed:

- **A. Function types `Encodable` as their key (the proposal).** Loses: a type can't tell a keyed function from a
  capturing closure, so it fails at runtime. It contradicts §6.4/§14/§17.4, and makes `json.stringify` of any
  callback a runtime hazard.
- **B. A std nominal type built only at compile time, `Start<F>`** (a key plus the function). It is `Encodable` as
  its key, optionally `Decodable` by lookup in the program's starts at type `F`, and the wiring writes
  `run: Start<live async fn(…)>`. Compile-time safe and reflection-free, but it needs a fit rule
  (`F` → `Start<F>`) that only the constant walk may compute, and a refusal everywhere else. It also gives a
  function two shapes, a callable `F` and a non-callable `Start<F>`, and every call site writes `form.run.fn(…)`.
  Choose it only if the human wants the compile-time guarantee; then (2) above is dropped, not added beside it.
- **C. A function-type class "captures nothing"** (a third `Captures` member under `Send`, so `Never` means no
  captures and `sendable` becomes `Data`). Loses: it reshapes `Fn`'s lattice and every written
  `Fn<…, Never>`. It also makes every capture-free lambda anywhere keyed, so local lambdas would need positional
  keys (`lambda@5:13`), which aren't stable across edits.
- **D. No language change: select the wiring by field name.** `ask<Fs: {}, K in keyof(Fs)>(all: Fs, which: K,
  params: ParamsOf<Fs[K]>)` with `type ParamsOf<F> = match F: case Form<infer P, infer D>: P` *already types*:
  `ask(forms, "approve", 3)` checks and `ask(forms, "approve", "bad")` is 5001 "Expected ParamsOf<Form<Int,
  String>>, found String" (`keyed.ista`). The host maps `"approve"` to `app.forms.approve.run` through M3. Loses
  on ergonomics: the call site names the section and the field separately, and the library is tied to the app's
  section layout.

### 6. Blast radius

- Checker: none for (2) beyond declaring the std function. `formAt`/`ConstantForm` paths are reused.
- Lowering: `starts.ts` (`startables` walks constant forms; `calledTarget` calls a closure read out of the
  constant at a path; key via `keyOf` with the path appended in `declaredNameOf`'s name part),
  `tables.startIndex` (records the target entry).
- Definition: `starts[i]` gains `target: FunctionId` (schema `definition/tables/…`, validation
  `definition/validation/index.ts` `startIssues`, `references.ts` renames it). Persisted format: Definition
  version bump.
- Runtime/natives: one native in `src/stdlib/runtime/natives.ts`, reading the Definition's starts by
  `closure.body ?? closure.function`. Codegen emits the starts table already; the native reads it. Every backend
  (there is one) behaves alike.
- Build: `ista build --start` narrowing must keep every keyed start an app wires (M2/M3's concern: a host build
  keeps all starts named by the interface).
- Spec: §17.3 (starts: "a function value in a top-level constant's value, keyed by the constant and its field
  path"), §19 runtime module (`keyOf`), §6.4/§14 untouched (no function crosses; a String does).
- Tests: `starts.ts` tests for path keys; `extern-keys` golden unchanged (std keys); a runtime test for `keyOf`
  of a wired, a named, a capturing and a local function.

### 7. Adjacent

- **Three spellings of "a function's identity".** (a) Start/extern keys: always with parameter types
  (`keyOf`). (b) Function-table entry keys (`docs/arch/definition.md` §"Functions",
  `lowering/tables/instances/entry-keys.ts`): an overload by its *position* among the module's same-named
  functions, a lambda by module and offset. (c) Proposal 10, rule 1: "module and name, with its parameter types
  only for an overloaded name". Proposal 10 and M4 both need a cross-release function identity. They should
  share (a).
- **Proposal 10 contradicts §6.4/§14's wording that M4 also touches.** Its "§6.4: a function value runs at the
  release that made it … This replaces 'keeps it from crossing versions'" and M4's "decodable only in the same
  program" must be written once. The host's ask record stores the release, so the M4 key is only ever resolved
  in the release that filed it. That is consistent with both.
- **C4 overlaps:** a field-path key spells its parameter types, which hold library mount paths
  (`/lib/bpms/forms.Input<…>`). Whatever C4 decides about mounts changes these keys too. For a path key the
  parameter types are redundant (a path names one value), but dropping them would make a second spelling. Keep
  one spelling.
- **M1 overlap:** every wired function except forms and pages is ista (`Service.start`, `Message.run`,
  `Action.run`, `Schedule.run`). The start rule's `!shape.isIsta` (`foundation/language/starts.ts`) excludes them
  from keys until M1 widens it.

---

## X1 · A top-level function named as a value is a compile-time value

### 1. Repro

```
$ cat x1.ista
struct Wire { run: fn(Int) -> Int }
fn inc(n: Int) -> Int: n + 1
const direct = inc
const wired = Wire{run: inc}
const forwarded = Wire{run: fn(n): inc(n)}

$ node $I check x1.ista
x1.ista:5:16: error 5026: A top-level const needs a value compile time computes: literals, lambdas, other constants, and tuples, structs, enum variants, arrays and maps built from them.
 5 | const direct = inc
x1.ista:6:25: error 5026: …
 6 | const wired = Wire{run: inc}
2 errors, 0 warnings.
```

The bare `const direct = inc` fails too. The forwarding lambda passes.

### 2. Spec

§5.1's list has "a lambda" but not a function named as a value. §6.4 says the two are the same kind of value: a
named function "is a closure that captures nothing", which is exactly the lambda §5.1 admits ("must capture
nothing").

### 3. Code

`Computation.#own` (`checker/rules/computation/index.ts`): `Identifier`/`MemberAccess` go to `fieldlessForm` and
then `#named`, which knows only constants and type values. The body already records a named function value as
`Made { kind: 'function'; call: ResolvedCall }` (`checker/surface/flow/flow-ir.ts:123`), and lowering turns it
into a closure over `tables.callIndex(closedCall)` (`lowering/calls/closed-calls.ts`: "A function named as a
value is bound as its type calls it, by position"). `ConstantForm` has no variant for it.

### 4. Verdict

**Real gap, and a double standard inside §5.1:** one capture-free closure (a lambda) is a compile-time value, and
the other (a named function, §6.4) isn't. Lifting it only extends.

### 5. Smallest design

- Spec §5.1: "a lambda **or a function named as a value (§6.4)**". The same then holds in annotations (X2).
- `ConstantForm`'s function variant says which code: `{ kind: 'function'; code: { kind: 'lambda'; lambda; owner }
  | { kind: 'named'; call: FunctionCall } }`. One variant per meaning, both a capture-free closure.
- `#named`/`#own`: when the body resolved the name as a function value (its `ResolvedCall`, closed with
  `closedFunctionCall(…, closingIn(enclosing))` as `#defaultValue` does), compute the `named` form. This covers
  top-level functions, static functions (`Duration.zero`), variants as functions (`Result.Ok`) and explicit type
  arguments (`parse<Int>`), all of which §6.4 calls capture-free closures. A requirement dispatched on an `any`
  value is no fixed code. Refuse it.
- `constantValue` (`lowering/tables/constants.ts`): `closureValue(tables.callIndex(closed), [])`, the entry a
  body's function value gets, so `==` (§6.4, `body`) and starts agree with runtime-made values.
- `typesIn` (the instance's type arguments), `sameForm`, `formAt`: one case each.

Alternatives: sugar rewriting `run: f` to a forwarding lambda. That loses: it makes a second function with
another identity (`==`, and M4's key), and it breaks for overloads, defaults and generics, which the resolved call
already handles.

Does X1 fall out of M4, or the reverse? Neither. X1 is a checker/lowering change to the constant walk and needs
nothing from M4. M4 then keys a named function by the function's own start key (M4, design 1). With X1 alone,
`leave/app.ista` reads `run: approve.approve`.

### 6. Blast radius

`checker/rules/computation/index.ts` (+ a test beside `lambdas.test.ts`), `checker/surface/declared/
constant-form.ts`, `lowering/tables/constants.ts`, `lowering/synthesized/boundary/starts.ts` (`lambdaStartable`
reads `form.lambda.qualifiers`; for a named form it reads the declaration, or simply treats a constant naming a
function as that function's start). The 5026 message gains "named functions". Spec §5.1, the §5.5 bullet that
refers to it, `00-cheat-sheet`. No IR, codegen or runtime change: the value is an ordinary closure constant.

### 7. Adjacent

- **Bug: a capture-free plain lambda expected as an async function type is refused (5026).**

  ```
  $ cat asyncl.ista
  live async fn later(n: Int) -> Int: n
  const a: live async fn(Int) -> Int = fn(n): n
  const b: live async fn(Int) -> Int = async fn(n): n
  const c: live async fn(Int) -> Int = fn(n): later(n)
  const d: live async fn(Int) -> String = fn(n): `${n}`
  $ node $I check asyncl.ista
  asyncl.ista:3:38: error 5026: …
  asyncl.ista:6:41: error 5026: …
  ```

  `fittedBy` refuses "a function made async or converted" (`checker/rules/computation/forms.ts` banner). Yet §5.1
  says "a lambda", and §6.4 says "a plain lambda's [result is] made a future already resolved". A wiring form
  written `run: fn(p, v, i): value` fails, while one forwarding to an async call (`c`) passes. The writer of
  `leave/app.ista` didn't hit it only because every lambda forwards. X1 hits the same refusal for a named
  function narrower than its field (`fn` into `ista async fn`, a wider parameter).
  **Fix with X1:** a converted function is computable. It is the widening wrapper lowering already writes ("Set on
  a function value widened … the entry converting … the function value in its first capture",
  `definition/tables/functions.ts`), whose one capture is itself a constant closure:
  `closureValue(wrapper, [inner])`.
- The 5026 message lists what compile time computes. Its list is the third copy of §5.1's (spec, message, the
  banner of `computation/index.ts`) and must change with it.

---

## X2 · Function values in annotation fields

### 1. Repro

```
$ cat x2.ista
struct Svc { title: String = "", form: fn(Int) -> Int }
fn inc(n: Int) -> Int: n + 1
@Svc{form: inc}
fn a() -> Int: 1
@Svc{form: fn(n): inc(n)}
fn b() -> Int: 2

$ node $I check x2.ista
x2.ista:5:12: error 5909: An annotation field needs a value a top-level const can compute (§5.1).
 5 | @Svc{form: inc}
1 error, 0 warnings.
```

A lambda in an annotation field is accepted already (`b`). Only the named function fails.

### 2. Spec

§5.5: "Each field follows the compile-time value rules of §5.1, including enum constructors and capture-free
lambdas."

### 3. Code

The annotation check's `#value` (`checker/rules/annotations/index.ts:386-398`) runs the same `computeConstant` as
constants and reports its refusal as 5909.

### 4. Verdict

**Misread of the gap: X2 is X1.** Function values in annotation fields already work (lambdas). The failing case
is only a *named* function, which is X1's refusal reported under the annotation's code. X1 fixes it with no
change of its own.

### 5. Smallest design

None beyond X1. One test: `@Svc{form: inc}` checks. A function or field annotation naming a *generic* function
instance must still pass `instanceDependent` (`rules/annotations/placements.ts`). The new named form's `typesIn`
gives the instance's type arguments, so `@Tag{f: id<T>}` on a field of `Box<T>` is refused as `@Tag<T>` is.

### 6. Blast radius

X1's. Annotation values lower through `annotationValues` → `constantValue`, so function annotations carry the
closure in the Definition (`common.annotations`) unchanged.

### 7. Adjacent

- **Two ways to wire.** The design that wanted X2 declared entries by annotation (`@Service{form: request}`). The
  example declares them in one `App` value. With X1/X2/X3 both compile, and a host reading both would serve one
  problem two ways. The rewritten proposal should name the `App` value as *the* wiring and leave annotations to
  tool metadata.

---

## X3 · Annotations on extern constants and top-level constants

### 1. Repro

```
$ cat x3.ista
struct Title { text: String }
@Title{"other"}
extern other: Int
@Title{"c"}
const c = 1
@Title{"s"}
extern struct Handle
@Title{"f"}
extern fn ext() -> Int

$ node $I check x3.ista
x3.ista:3:1: error 5903: '@Title' has no meaning on an extern constant.
x3.ista:6:1: error 5903: '@Title' has no meaning on a constant.
2 errors, 0 warnings.

$ cat x3b.ista   # context constant; and annotating the row type, which works today
struct Index { fields: Array<String> }
struct Table<R> { name: String }
@Index{["person"]}
struct Balance { person: String, left: Int }
extern balances: Table<Balance>
@Index{["x"]}
ista const counter = 1
$ node $I check x3b.ista
x3b.ista:9:1: error 5903: '@Index' has no meaning on a context constant.
```

Extern structs and extern functions take tool annotations. Constants of all three kinds don't.

### 2. Spec

§5.5 "Where": "Any other struct may annotate fields, functions and struct declarations, extern ones included, for
tools to read, and statements take only `@Waypoint`. … Using an annotation anywhere else … is a compile error."

### 3. Code

- Parser accepts them. The checker places them as `{ kind: 'other', description }` via `annotatedNowhere(…)`
  (`checker/constructs/declarations/declarations.ts:266` extern constant, `:278` context constant, `:282`
  constant). The `any` placement (`rules/annotations/placements.ts`) admits only `field | function | struct`.
- Definition: an extern constant is an `external` function entry with `constant: true`, and `common.annotations`
  is already in its schema (`definition/tables/functions.ts`). Lowering fills `[]` through
  `declarationHeader` → `headerAt` ("with no annotations", `lowering/tables/tables.ts:217-233`). A plain `const`
  has no entry. Its value is a Definition constant, so its annotations have no slot in the Definition. A struct
  declaration's annotations aren't carried either ("a struct declaration's, which no entry carries",
  `rules/annotations/index.ts` banner).

### 4. Verdict

**Real gap, a restriction lift with no new meaning.** Annotations stay "for tools to read". The reader is M3's
program interface, which doesn't exist yet. That is also why struct-declaration annotations, accepted today, reach
no one.

Partly **already possible:** a table's indexes can sit on the row type (`@Index{["person"]} struct Balance`
checks today). A role's title can't: `Role` is shared, and the extern is the only declaration naming the role.

### 5. Smallest design

- Spec §5.5: tool annotations stand on "fields, functions, struct declarations **and constants, extern and
  context ones included**". That is one rule for every named top-level declaration that holds a value.
- `AnnotationPlace` gains `{ kind: 'constant'; form: 'const' | 'context' | 'extern' }` (replacing three `'other'`
  descriptions). `placeText` names it. `placements.any` admits it. Every toolchain-known annotation keeps its own
  places, so `@JsonName` on a constant stays 5903.
- Carry them where an entry exists: an extern constant's and a context constant's entry get
  `annotationValues(…)` in place of `[]` (the field is already in the schema). Plain constants: M3 reads them from
  the checker (`checker.annotations.of`), as it reads the constant's value. Don't add a Definition slot no runtime
  reads.
- Instance-independence holds trivially: constants aren't generic.

Alternatives: (a) put titles and indexes in the `App` value. That loses: it links a slot to its metadata by a
string name, the same unchecked-string problem `who` already has. (b) Annotate the slot's *type*. That works for
indexes only, not for a role's title.

### 6. Blast radius

`checker/surface/declared/checked-annotation.ts` (`AnnotationPlace`), `checker/rules/annotations/placements.ts`,
`checker/constructs/declarations/declarations.ts` (three call sites), `lowering/tables/tables.ts`
(`declarationHeader` takes the annotations for extern and context constants). The Definition schema is
unchanged, but extern entries now carry values, so a Definition's bytes change for programs that use it. Spec §5.5.
Editor: hover/completion of annotations on constants comes free from the shared check. Tests beside
`rules/annotations/`.

### 7. Adjacent

- Annotations on enum *variants* are also `'other'` (`declarations.ts:256`), while their *fields* take them. This
  is the same restriction pattern, and the rewrite could lift it with the same rule. It isn't requested.
- **Overlap with M3:** X3, struct annotations, and the `App` value all need M3 as their only reader. M3's export
  should list annotations per declaration once, through `checker.annotations`, not per kind.

---

## Cross-item summary

- X1 is the root: it unblocks X2 entirely and gives M4's named-function keys. Pair it with the async-lambda
  conversion fix (same refusal in `fittedBy`).
- M4's keying is an extension of existing const-lambda starts. Its encoding half should not change `Encodable`.
  Expose the key through `runtime.keyOf(f) -> String?`, or, if a compile-time guarantee is wanted, through a
  compile-time-only `Start<F>`, never both.
- X3 is a placement lift whose only reader is M3.
- Proposal 10 (function identity across releases; rewording §6.4/§14) and C4 (mount paths in keys) must agree with
  M4's key spelling. Keep one spelling, `keyOf`'s.
