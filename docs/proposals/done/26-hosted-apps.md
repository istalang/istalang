---
description: proposal 26 of docs/proposals — what a host running apps written in Istalang (a BPMS: forms, cases waiting on people, tables, schedules) needs, evaluated against the spec and the code; the host's activation API (one context per activation, answers, effect keys, per-activation externs), builds without `main`, function keys and `runtime.keyOf`, named functions as compile-time values, annotations on constants, `typeof` in types, the program interface export, run budgets, and the checker bugs found; with what was rejected and why; read before designing host-driven activation, function keys, the interface export or budgets
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [proposal, host, runtime, toolchain, contexts, starts, keys, budgets, checker]
---

# Proposal 26: hosted apps

A host runs many small apps written in Istalang for many tenants: a BPMS where a **case** waits days for a
person, an answer resumes it, and a runner that served it a moment ago may be serving another tenant now. The
reference app was `examples/bpms-app` (a leave request over a stub host library `bpms`), which
[`examples/hosted-app`](../../../examples/hosted-app/README.md) has since replaced: the same leave request over
`appkit`, with views run as instances in the browser and on the server. Its keys below are `bpms`'s, as they
were.

Every item here **extends** the language: no program valid today becomes invalid, except where a checker bug
accepted an unsound program (§10's `select` fix) or chose a witness the spec doesn't give (§10's inference fixes).
Where an item was already possible, the proposal says how and adds at most sugar. The evidence for every verdict
(repro programs, spec quotes, code paths) is in `docs/work/done/hosted-apps/research/`; the spec sections it changes are
listed at the end.

Terms are the spec's. A **context** is an instance in the store named by a key (§17.1); it has no outcome of its
own, only each **call** into it has an answer. A **start** is a function the host may call by its **start key**
(§17.3), such as `/pkg/purchase.chargeCard(String, Int)`.

## 1. The host activates one context at a time

Today a host serving persistent work either keeps a live `main` holding a `Runtime` (`Runtime.open` resumes
every context of the store, and jobs run only while that live code runs) or drives `createRuntime` instance by
instance with `wake`, which serves no jobs. A host whose cases wait for days wants neither: a waiting case should
cost storage only, and any runner should be able to pick up any context.

**An activation** takes one context of a deployed program, runs everything ready in it until all of it waits,
and lets it go:

```ts
const result = await program.activate('case-41', {
  call: {                       // optional: a host-made call into the context
    id: 'item-907',             // chosen by the host, echoed in the answer
    start: '/pkg/process.deliver(/lib/bpms/inbox.Answer)',
    arguments: answerJson,
    create: false,              // only a call that may make the context makes it
  },
  externs,                      // this activation's extern binding (§3 below)
  now,                          // timers due by now fire; nothing later is waited for
  signal,                       // the host's abort, for jobs awaiting a slow host
});
// result: the committed state, spawned contexts, logs, waypoints and the next timer (as `wake` and `inspect`
// give today), `answers`: the end of every host-made call that ended here, and `ended`: the instances that
// ended here, so the host wakes the contexts watching them.
```

- **A host call into a context** is what live code already does with `rt.call(key) f(args)`, except that it
  makes a missing context only when asked: the host calls an `ista` start in the context named by the key. The start rule gains these functions: top-level, not generic,
  `ista` (sync or async), arguments `Decodable`, result `Encodable`. `ista build --start` accepts them. A call
  makes a missing context only when it says `create`; otherwise a mistyped key is refused instead of silently
  making an empty context. A context belongs to the program that made it; a call through another program is
  refused (proposal 10 decides releases once it lands).
- **Answers outlive the activation.** A call into a case that waits for days ends in some later activation, and
  that activation's `answers` carries it (JSON or the panic). The call's id and its result encoder persist with
  the invocation, as a spawned instance's encoder already does.
- **Jobs run inside the activation**, by the program's existing `/std/runtime` job loop scoped to the activated
  context and what it spawns. The activation waits for the host futures its jobs await, until nothing is ready
  and nothing is pending, or until the host aborts it; then it stops at the next commit, and a job cut off
  re-runs at the next activation (at least once, §14). The result's waypoints show the jobs still owed.
- **Watchers in other contexts.** An `Instance` may be watched from another context (§17.1). The result names
  the instances that ended; the host, which already reads each context's `watching`, wakes those watching one, as
  §17.3's *wake watchers* asks of it. Nothing new is stored.
- **Effect keys.** Every extern call a context's segment makes carries an effect key, `<instance>#<n>`: the
  instance's name and its sequence number, the one counter that also numbers random draws over the instance's life,
  so a segment re-run repeats both (§19.2). The key names a *position*: a re-run whose extern results differ can make a different call there, so a
  host de-duplicates by the key together with the call's extern key and arguments. Calls from live runs, jobs
  included, carry none; a job's identity is proposal 9's `runtime.jobKey()`.
- **One activation per context at a time.** The host serializes activations of a context (a lease); the runtime
  doesn't check it. An activation's commits reach the store together at its end, and a crash before that re-runs
  from the previous state.
- **One way to drive a context.** `wake` becomes an activation without a call. Externs are bound by the host entry
  that runs code (`start`, `activate`, `retry`, `terminate`), each in a world of its own over the shared store,
  never once per runtime. A host serves a store either by activations or by live code holding `Runtime.open`, not
  both at once.
- **A built module runs on the host's store** through the same API, under the same program identity as
  `createRuntime` gives it, so snapshots move between the two.

Run-once needs nothing new. "Every call starts a new invocation" (§17.1, proposal 9) stays; a case's `start`
guards itself with a context constant, which commits atomically with the case's first segment:

```ista
ista const started = new Shared<Bool>{value: false}

ista async fn start(params: Params) -> CaseId:
  if started->value: return caseId()
  started->value = true
  …
```

*Rejected:* idempotent host calls in the runtime (a second way to say "once" beside the context constant);
returning queued jobs to the host (a job is a closure inside the snapshot, runnable only by activating anyway);
reporting only the extern effects of committed segments (§14: extern effects aren't transactional; the effect key
lets the host buffer or de-duplicate instead); a pure `activate(snapshot) → snapshot'` function (the store seam
already is that, split per key); an async store (the activation prefetches what it reads).

## 2. A build of starts needs no `main`

`ista build <entry> --start <fn>` refuses a program without `live async fn main()`. A host never runs a program
as a whole, so: a program has **at most one** `main`; `ista run` and a build of every start need it, a build of
named starts doesn't. A manifest's `programs` entry names the entry module, whether or not it declares a `main`
(§13.2, §17.1). §14's "its host starts its `main`" becomes "its `main`, if it has one".

## 3. Externs are bound per activation

§17.2 promises that a store refuses a program whose extern has a different type under the same key. Two releases
of one app share a store, and the check compares type *names* only, so it is both too weak (a changed `Balance`
passes) and too strict (a respelled result type fails). Within one program a key has one declaration by
construction, so the store-wide registry checks nothing a single program can break. It goes: the host binds each
program's externs, per activation, and the interface export (§7) tells it each extern's type. With proposal 10,
"program" reads "release".

Extern keys keep their mount path (`/lib/bpms/_store.findRows(…)`), as proposal 18 decided ("a host binds each
copy separately") and proposal 10 relies on. The interface export maps every mount to its package name and
version, so a host binds by package, major and key relative to the mount.

## 4. A named function is a compile-time value

A capture-free lambda is a compile-time value (§5.1), and §6.4 calls a named function "a closure that captures
nothing", yet a constant naming one is refused:

```ista
const wiring = Forms(approve: approve.approve)   // today: 5026, "needs a value compile time computes"
const wiring = Forms(approve: fn(p, v, i): approve.approve(p, v, i))   // passes
```

Both now pass, and the constant holds the same function value a body would get (`==` agrees). The same fix
covers annotation fields (`@Service{form: request}`, 5909 today) and a capture-free lambda converted to an async
function type (`const a: live async fn(Int) -> Int = fn(n): n`, 5026 today).

## 5. Function keys

**`runtime.keyOf(f) -> String?`** gives the start key of the code `f` runs, when `f` is a top-level named function
or the lambda a top-level constant holds (both already keyed by §17.3), and `none` otherwise. It reads the value,
not its static type: a function stored in a field typed `fn(…)` still runs the same compiled entry, so its identity
survives. The library hands the key to the host as a `String`:

```ista
const app = App(forms: Forms(approve: approve.approve))     // §4: a named function in the wiring

fn ask<P: Encodable>(to: Role, form: fn(P, Viewer, Input) -> Decision, params: P):
  _file(to, runtime.keyOf(form) ?? panic("this form isn't a top-level function"), json.encode(params))
```

A function still never crosses the boundary (§6.4, §14, §17.4); a key does, explicitly. Turning a key back into a
function is the host's call by key (§1). The interface export (§7) writes the wiring's functions as their keys, and
refuses at build time, at its location, a function part with no key, so a wiring mistake surfaces before a run.

*Rejected:* function types `Encodable` as their key (it makes every function type cross implicitly, reversing
§17.4, and a type can't tell a keyed function from a capturing closure); a `Start<F>` type only compile time builds
(a second, non-callable shape for one function); keys for lambdas at a constant's field paths (a second key
spelling, unstable when a field is renamed, and unneeded once the wiring can name functions, §4); keying every
capture-free lambda (a local lambda's key would be its position, unstable across edits).

## 6. `typeof` in types

`typeof(x)` in a type names the declared type of a value, like TypeScript's `typeof` but never narrowed: `keyof(typeof(app.forms))` is the
form names of the wiring, without restating its type.

- Its operand is a top-level value (a `const`, `ista const`, extern constant, or non-generic, non-overloaded
  top-level function), bare or module-qualified, or field reads on one. It is not evaluated. A local or parameter is
  refused: types are resolved apart from a body's flow, and an unannotated `let` has no type until its body is
  checked. Allowing them later only extends.
- It names the type the binding was declared with, or inferred at its declaration; narrowing inside a body
  doesn't change it.
- An overloaded or generic function's name has no single type: a compile error.
- `typeof` is a keyword only in a type before `(`, as `any` is, so every name valid today stays valid.

## 7. The program interface

The host derives its manifest, install form, table schemas and the reach an admin approves from the program,
without a second Istalang front end. `ista build … --interface <file> [--const <name>]…` writes, from the same
compilation as the module beside it:

- **starts**: key, mark, async, each parameter's and the result's type (structured) and JSON Schema (a parameter's
  as its codec reads it, the result's as its codec writes it), location,
  and **reach**: the host externs, extern constants included, each start can reach;
- **externs**: key, kind, module, type and JSON Schema, location;
- **packages**: each mount's package name and version;
- **types**: the JSON Schema of every named type mentioned, type arguments included (`Table<Balance>` is
  `{_key}` as JSON; the host reads `Balance`'s columns here), as read and as written;
- **constants**: each `--const`'s value as §17.4 JSON, every function in it written as its start key (`keyOf`'s
  answer; a function with none fails the build), with the source location of each JSON path.

JSON Schemas derive from the same forms as the JSON codecs, in one home. Host-level rules need no compiler
plug-in: most are types already (`who: Array<keyof(Roles)>` refuses a misspelled role at its span), and the
others are reported by the host at the locations the export gives.

*Rejected:* reading the constant as `/pkg/package` is read (that path writes no `_type`, ignores `@JsonName`,
and spells `Duration` by its internals: a second JSON for one value).

## 8. Annotations on constants and externs

Tool annotations stand on `const`, `ista const` and extern constants too, where 5903 refuses them today, and
the interface export carries them: a role's title on `extern approver: Role`, an index on
`extern balances: Table<Balance>`. They mean nothing to the language.

## 9. Run budgets

App code is written by the host's users, and one loop must not stall a runner. A host sets a **step budget**:
fuel counted on the IR, one unit per loop back edge and per function entry, per step (a segment, or a live run's
stretch between two waits). A native call costs units in proportion to the elements it walks or makes (one for a
constant-time native), declared beside each native, so no native's work escapes the budget. Every backend counts the same events, so exceeding it panics at the same point on every run
and every retry, and a panic commits nothing (§14). A host also caps a committed snapshot's size. Heap limits
stay the host's (a worker's limits, mapped to a panic, as engine limits already are).

*Rejected:* wall-clock deadlines and budgets per activation (a retry may pass or fail differently).

## 10. Checker bugs and diagnostics found

- **`select` cases see each other's narrowing.** Each case body runs from the facts its sibling cases left, which
  is unsound: a value assigned in one case is read as assigned in another, checks clean and crashes. Cases fork
  and join facts as `if` and `match` branches do, in one shared home.
- **`Json` isn't inferred as `Json`.** Inference binds a type variable to the recursive alias's unfolded union, so
  `await runtime.delegate fetch()` over an extern returning `Json` fails to find a `fromJson`. A variable binds to
  the type as written.
- **Inference ignores the expected result.** `Field<String?>` fails `FormNode` because `T?` given `String?`
  infers `T = String`; §8.1 says the expected result type takes part.
- **A mapped struct has no JSON form in generic code.** `Group<M>.Seen` (a struct mapped over `M`'s keys) isn't
  `Encodable` even when every entry is. It meets a codec trait when each entry's type does, chosen at
  instantiation.
- **Messages:**
  - a `keyof` argument mismatch says "Expected K, found String"; it names the keys (`"days" | "person"`) and the
    literal as written, tuples included;
  - a variant named like a prelude type (`case Cancelled(…)` in `enum Outcome`) is rightly refused, since §5.3
    requires qualifying it, but the message says to write `Outcome.Cancelled`;
  - a possible cycle through a disposable (5725) suggests a `sendable` or `inert` parameter;
  - a shared-value error (5230) names the other holder, once.

## 11. The forms example

The FormBuilder example stays an example; a host writes its own forms library. Its gaps are fixed there:

- **`required` means "must be answered" on every field type**, and `required: false` gives an optional field
  (`Field<T?>`). With the inference fix this is one rule: an unanswered required field shows "Required", and a
  refused submission always names the field to fix (today it can be refused with `{}`).
- `serve` reports the current value with each `show`, for drafts (needs the mapped-struct codec above).
- The generator writes imports by module path, so the library works under any mount, and a cleared number or
  date field is unanswered again.

Asynchronous sources need no change: an awaited lookup with a loading state runs on today's library, the driver
awaiting between views.

## Not in this proposal

- **Cross-context calls from `ista` code** are proposal 9's `runtime.call(key) f(args)`. Across apps they go
  through the host by key and JSON, since closures don't cross programs.
- **Split bundles** exist already: a built module imports `istalang/live`, so a bundler shares the runtime between
  releases; a host pins its version per release and builds with `--release`.
- **Moving the forms library out of `examples/`**: a host writes its own.
- Later, each its own proposal: JSON import with processors, a codegen-invariant fuzz test, an outline and
  span-edit API, source maps (tracker F34).
- Found while evaluating, outside this proposal: two unlinked copies of one package give an opaque 5100 where
  §13.2 promises a message naming both copies.

## Interplay with proposal 10

Proposal 10 (upgrading persistent work) holds every release in one build and owns the choice of release: a host's
call into a context is new work, as an invocation a context starts is. With it, "program" in §1 and §3 reads
"release", and an extern's type is per release. Proposal 10 carries §2's change to §14's `main` sentence. Its rule
that a committing `await` stands at statement level is a restriction; a host freezing the language subset its apps
use wants it landed first.

## Spec changes

- **§2.2:** `typeof` is a keyword only in a type before `(`.
- **§5.1:** a named top-level, non-generic function is a compile-time value; the constant walk computes the
  function conversions a body would (a capture-free plain function as an async function type).
- **§5.2:** `typeof(<value path>)` beside `keyof`; a computed (mapped) struct type crosses when its entries do.
- **§9:** tool annotations stand on `const`, `ista const` and extern constants.
- **§12:** the budget panic.
- **§13.2, §17.1:** "exactly one `main`" becomes "at most one"; a `programs` entry names the entry module.
- **§14:** *Versioning*'s `main` sentence; effect keys; budgets (a step over budget panics, nothing commits).
- **§15.4:** each `select` case's body starts from the facts after the case futures, not a sibling's.
- **§17.2:** "Checked at deploy … refuses a program whose extern declaration has a different type" becomes "a host
  binds each program's externs"; its two statements on extern constants and snapshots become one.
- **§17.3:** the host may call an `ista` start into a context (beside "never starts ista code", "never calls program
  functions directly" and "three forms"); activation, answers, `create`, effect keys, budgets.
- **§19.2:** `runtime.keyOf`.
