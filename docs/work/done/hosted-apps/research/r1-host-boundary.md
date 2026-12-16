---
description: scout r1-host's research on proposal 26's host-boundary items M1 (host calls ista in a context by key), M2 (build without main), M5 (extern types per program), M6 (activation API), X5 (ista calls another context), X6 (budgets), against spec §14, §15, §17, the host runtime (src/runtime/host), /std/runtime, istalang/live and proposals 9 and 10; read before designing host-started context calls, the activation API, per-program extern checks or run budgets
status: active
last_verified: 2026-12-15
tags: [research, hosted-apps, host, runtime, contexts, jobs, externs, budgets, proposal-26]
---

# r1-host: the host boundary (M1, M2, M5, M6, X5, X6)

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

## Setup and staleness

- `dist` was built Dec 14 18:07; 18 commits touched `src` after it (optimizer, lowering, analysis). None of them touch
  `src/runtime/host`, `src/stdlib/runtime`, `src/runtime/program.ts`, `src/cli` (except `commands/test.ts`) or
  `lowering/synthesized/boundary`, so dist is good enough for every repro below.
- Scratch: `/private/tmp/claude-501/s/797839531921/scratchpad/r1-host/{a,b,c,d,m5}`. Host-API repros drive
  `dist/runtime/host/index.js` (`createRuntime`) directly from a `drive.mjs`, as Chysta's runner would.

## The one-paragraph answer to the key question

The spec's **context** is what the proposal means by one: "instances in the host's store, each named by its key"
(§17.1), made by its first call, holding `ista const`s per context. Two things the proposal assumes about it are
wrong: (1) a context has **no outcome** and never finishes; only each *call* into it has an answer, and an answer
whose caller has gone "reach[es] nobody" (§17.1); (2) **every call starts a new invocation** (§17.1, and proposal 9:
"Running something once is the program's job"), so M1's idempotency is not a runtime property. As for the host API:
§17.3 already describes a **per-instance, host-driven** model (start, inspect, wake watchers, retry/terminate, learn
of spawned instances, receive logs), and `createRuntime` implements it (`wake` loads one instance from the store,
`Advanced` returns state with the next timer, spawns and committed logs; `inspect` gives waypoints). What it lacks
for M6 is exactly three things: **(a)** a host call into a context that doesn't go through a live run's
`Runtime.open` (which resumes the *whole* store), **(b)** serving a context's jobs without a resident live loop,
**(c)** hearing the answer of a host-made call in whichever later activation it ends. Everything else M6 lists
(timers, waypoints, logs, spawns) is already returned.

---

## M1 · The host calls an `ista` function in a context by key

### 1. Repro

Program `r1-host/b/cases.ista` (excerpt):

```ista
ista const cancels = Inbox.create<String>()
shared struct _Started { yes: Bool = false, result: String = "" }
ista const _started = new _Started{}

ista async fn process(who: String) -> String:
  if _started->yes: return "already"          # idempotency, in the context
  _started->yes = true
  const days = await runtime.delegate lookup(who)
  const reason = await cancels.receive()
  _started->result = `${who} (${days}d) cancelled: ${reason}`
  _started->result

ista fn cancel(reason: String): cancels.send(reason)

live async fn open(key: String, who: String):          # today's M1: a live wrapper per entry
  const rt = await Runtime.open(hostStore())
  const c = rt.call(key) process(who)
  drop c
live async fn cancelCase(key: String, reason: String): await runtime.run(key) cancel(reason)
live async fn serveFor(ms: Int):                        # a runner holding a runtime open
  const rt = await Runtime.open(hostStore())
  await time.delay(time.Duration{value: ms})
  drop rt
live async fn result(key: String) -> String: await runtime.run(key) resultOf()
live async fn main(): ()
```

`drive.mjs` makes one `memoryStore()` and a fresh `createRuntime` per step (a "process"), deploys, and starts:

```
P1: start open(case1)                        start -> finished; inspect case1 waiting ["/pkg/cases:16:16","job"]
P2 (fresh process): re-open(case1)           start -> finished; inspect case1 waiting [... "job"]   (guard said "already")
P3: cancelCase(case1)                        start -> finished; lookups run: 0
P4: wake(case1) without opening a runtime    wake -> waiting; job still unserved
P5: serveFor(200)                            [P5] job lookup(ann); inspect case1 waiting ["/std/runtime:221:26"]
P6: result(case1)                            start -> finished "ann (12d) cancelled: late"
```

And `ista build` refuses an ista start (with a `main` present, see M2):

```
$ node dist/cli/main.js build cases.ista --out o2.js --start cancel
ista: cases.ista has no function a host may start named 'cancel'.     (exit 1)
$ node dist/cli/main.js build cases.ista --out o1.js --start startCase --start cancelCase   (exit 0)
```

### 2. Spec

- §17.3: "A host may start a top-level function … that isn't generic … It never starts ista code, which live code
  calls in a context." "Communication across this boundary takes only three forms … The host never calls program
  functions directly."
- §17.1: "`rt.call(key) f(args)` … runs its trailing lambda, an ista function, in the context named `key`, made …
  when the store has none by that key … Every call starts a new invocation … an invocation an earlier process
  started runs to its end once resumed, its answer reaching nobody."
- §17.1 *Opening a runtime*: "opens a runtime over the host's store … and resumes the work persisted there: every
  context and instance that hasn't ended runs on from its last commit."

### 3. Code

- Startable rule: `src/foundation/language/starts.ts` `isStartable` (`!shape.isIsta`). Start entries:
  `lowering/synthesized/boundary/starts.ts` (decode args from `Json`, call, `encode` outcome).
- Host start: `src/runtime/host/programs.ts` `started` → `world.liveRun` → `run.callInstance({kind:'entry'})`.
- Context call: `DurableWorld.invokeIn(caller, key, into, answer)` (`src/runtime/host/durable-world.ts`) — takes the
  program and options from the *live* caller (`this.#live.of(caller) ?? unreachable('A context call of no live
  run.')`), loads or makes the context, refuses another program's (`otherProgram`), feeds an `invoking` input.
- `Runtime.open` → `DurableWorld.open` → `OpenRuntimes.open(…, () => this.#resume())`; `#resume` reads
  `store.instances()` and loads **every** active snapshot.

### 4. Verdict

- **Calling by key: already possible** through a live wrapper started by the host (P1, P3, P6), but at the price of
  a whole-store resume per call, a wrapper per entry, and a runtime that serves jobs only while that live run lasts
  (P1–P4: the job never runs; P5: it runs only once something holds a runtime open). So **real gap** for a
  stateless host, though not a semantic one: M1 is exactly `runtime.run(key) f(args)` with the live run removed.
- **Idempotency: proposed fix is wrong.** It contradicts §17.1 ("Every call starts a new invocation") and proposal
  9's decision ("Nothing joins or caches calls. Running something once is the program's job, with a context
  constant as a flag, or with `once`"). It also conflates *making* a context with *calling* into it. Already
  possible: P2's `_started` guard runs inside the context's segment, so it is atomic; `bpms/inbox.ista`'s `deliver`
  already does this with its `asks` map.
- **Build: real gap**, but it is M6's API, not `ista build`'s: today a built module cannot keep contexts at all
  (see M6 §3, `startLive` uses `memoryStore()` per start).

### 5. Smallest design

**A context start**: the startable rule gains a second shape, and the host API one call.

- `isStartable` stays for live/simple starts; a new `isContextStartable(shape)` = top-level, has a body, not
  generic, by-value parameters, **ista** (sync or async). The checker's codec checks are the same (args `Decodable`,
  result `Encodable`). Lowering lists it in the Definition's `starts` with the same two entries (`function` decoding
  `Json`, `encode`) plus a kind `context` (semantics, not layout: "runs in a context").
- Host API: `call(key, {function, arguments, options}) → Promise<Advanced & {answer?}>` (or part of M6's
  `activate`). It is **defined as** "start `live async fn(): await runtime.run(key) f(args)`" with no live run:
  `invokeIn` is generalized to take `{program, options}` instead of a live caller (one line: today it only reads
  those two from `#live.of(caller)`), and the invocation's closure is the start's `function` entry with the decoded
  `Json` arguments as `passed` (`CallInto` already has `passed`).
- Spec: §17.3 *Start* gains "or call an ista function in a context by key, as live code's `rt.call(key) f(args)`
  does"; "three forms" becomes four, or the call is described as that reduction.
- `ista build --start` accepts context starts (same `namesStart`).
- Idempotency: none in the runtime. Document the context-constant guard (§17.1 example) and, for bpms, put it in
  the library's `start` wiring once.

Alternatives weighed:
- *Generated live wrappers* (`live async fn x(key, …) = runtime.run(key) f(…)`): what works today; loses to a
  whole-store `Runtime.open` per call and keeps job serving tied to a resident live run.
- *A generic std live function `runtime.callByKey(key, fnKey, json)`*: needs reflection from a function key to an
  entry, a second dispatch mechanism next to `starts`. Loses on "one way per problem".
- *A runtime `ifAbsent` flag*: one line, but a second way to say "once" beside the context constant that §17.1 and
  proposal 9 already chose.
- *Pull instead of push* (the case delegates `await answers(key).receive()` on a host queue, §15.3 *Durable queues*,
  §14 example): the job waits for days as live code, so it needs exactly the resident runtime M6 removes.

### 6. Blast radius

`foundation/language/starts.ts` (+ its readers: checker, lowering, Definition validation), `lowering/synthesized/
boundary/starts.ts`, `definition/tables` (`starts[].kind`), `runtime/host/durable-world.ts` (`invokeIn`),
`runtime/host/programs.ts` / new host call, `cli/compile-entry.ts` messages, §17.3, `docs/arch/boundary.md`
*Starting runs*. No codegen or IR instruction change. Tests: host-call round trip, unknown/other-program key,
`crashEveryAwait` options inherited, JSON refusal before anything runs, build `--start` of an ista function.

### 7. Adjacent

- `inspect` of a context shows the job loop's parked `_nextWork` invocation as a wait (`/std/runtime:221:26`, P5)
  long after the runtime that made it is gone; an operator sees a phantom wait. It is rung out only by the next
  `_takeOver`.
- §17.1 promises a context that runs another program refuses the call (`otherProgram`, `run/instances/instances.ts`:
  "The context '…' runs another program."); proposal 10 says "Work a context starts runs on the newest release".
  Today the host must route a call to `programOf(key)`; with proposal 10 that flips. M1's host call should take the
  program from the context (`programOf`) so it survives the flip.

---

## M2 · A build for a host's starts needs no `main`

### 1. Repro

`r1-host/a/cases.ista` without `main`:

```
$ node dist/cli/main.js build cases.ista --out o1.js --start startCase --start cancelCase
ista: cases.ista declares no 'live async fn main()'.      exit 1
$ node dist/cli/main.js build cases.ista --out o3.js
ista: cases.ista declares no 'live async fn main()'.      exit 1
```

With `live async fn main(): ()` appended, the first build exits 0 (276 KB, keys `/pkg/cases.startCase(String,
String)`, `/pkg/cases.cancelCase(String, String)`).

### 2. Spec

- §17.1: "Every program has exactly one `live async fn main()`, taking nothing."
- §17.3 *Building*: "Each `--start <function>` keeps only the starts it names … `main` is then one only if named."
- §14 *Versioning*: "When a new version is deployed, its host starts its `main`."

§17.3 already makes `main` optional *in the output* under `--start`; only the input rule demands it.

### 3. Code

`src/compiler/compile.ts` `compile`: `const main = mainOf(program, entry); if (main === undefined) return {kind:
'noMain'}` before looking at `starts`. `lowering/lower.ts` `lowerProgram` uses `main` only to compute `mainKey`
(listed only if chosen) and asserts it is startable; the Definition's `purpose.main` is already optional
(`...(mainKey === undefined ? {} : { main: mainKey })`). `runtime/host/boundary/starts.ts` `startOf` already refuses
a start with no key when the program has no `main`.

### 4. Verdict

**Real gap**, tiny, and the spec is half there already.

### 5. Smallest design

`compile`: require `main` only when `starts === undefined` (`ista run`, a build of every start); `lowerProgram`
takes `main?`. Spec §17.1: "A program has at most one `live async fn main()` … `ista run` needs it; a build of named
starts doesn't." §14 *Versioning*: "its host starts its `main`, if it has one". Error when `--start` is given and
names nothing remains as it is.

Alternative: entry-less builds (`ista build --start` over a package without an entry module): loses, since the
entry module is also what roots the program's module graph and the manifest's `programs` map.

### 6. Blast radius

`compiler/compile.ts`, `compiler/lowering/lower.ts`, `cli/compile-entry.ts` doc comment, `cli/commands/build.ts`
exit-code comment, §17.1, §14, §13.2 (`programs` "maps each name to the entry module declaring that `main`").
Tests: build without main with `--start`; still refused without `--start`; `ista run` still requires main.

### 7. Adjacent

The bpms stand-in `leave/dev-main.ista` goes away. §13.2's `programs` wording needs the same "at most one".

---

## M5 · Extern types checked per program, not per store

### 1. Repro

`r1-host/m5`: three programs of one package path, `main.ista` each, deployed into one store by one runtime:

```ista
# v1
struct Balance { left: Int }
extern fn balance(person: String) -> Balance
# v2: Balance gains a field
struct Balance { left: Int, carried: Int }
extern fn balance(person: String) -> Balance
# v3
extern fn balance(person: String) -> Int
```

```
v1 deployed {kind: 'finished', outcome: 3n, …}
store externs: {"body":{"/pkg/main.balance(String)":"/pkg/main.Balance"},"format":"istalang-externs","version":1}
v2 deployed
v3 refused: externChanged The program declares externs differently from before: /pkg/main.balance(String): Int, not /pkg/main.Balance.
```

### 2. Spec

- §17.2 *Checked at deploy*: "The runtime refuses a program whose extern declaration has a different type from the
  one it already holds under that name, so one name always means one type."
- §14 *Versioning*: "how what the host provides deals with versions is up to the host."
- §17.1: "an instance on another version waits for a run of its own" — versions already share one store.

### 3. Code

`src/runtime/host/boundary/extern-signatures.ts` `recordExternSignatures(store, definition)`: compares
`entry.host.declaredType`, **a type's key spelling**, per extern key, against one store-wide record; called from
`createRuntime().deploy`. Host externs are one table per runtime (`HostBinding.externs`), and `HostCall` tells an
extern only `instance` and `resolver()` — not the program it was called from.

### 4. Verdict

**Real gap, but the proposal's motivating example is a misread**: a changed `Balance` is *not* refused (v2 deployed),
because the check compares type *names*, not structures. What is refused is a change of the spelled type (v3), e.g. a
library major changing a result type under the same key (C4). The check is both too weak (structural changes slip,
so §17.2's "one name always means one type" is not what the code enforces) and too strict (two programs can't
declare one key differently).

### 5. Smallest design

Move the policy to the host, where §14 already puts versioning, and give the host what it needs to apply it:

- Drop the store-wide registry (`extern-signatures.ts`, `InstanceStore.readExterns/writeExterns`). Within one
  Definition a key has one declaration by construction, so "per program" needs no check at all.
- `DeployedProgram` exposes its externs' keys and declared types (it overlaps M3's interface export; one source).
- `HostCall` gains `version` (the program hash, what `runtime.version()` reads), so one host table can dispatch per
  program; and/or M6's `activate` takes the externs per activation (Chysta's "per-activation externs"), which
  already works by constructing the binding per runtime.
- §17.2: "Checked at deploy" becomes "A host binds each program's externs; a host serving several versions learns
  which one calls."

Alternatives: *per-program check keyed by hash* (keep the registry as `hash → key → type`): checks nothing a single
Definition can violate; dead code. *Structural comparison* (hash the type's definition): fixes the weakness but keeps
the over-restriction M5 is about. *Opt-out flag*: two policies.

### 6. Blast radius

`runtime/host/boundary/extern-signatures.ts` (delete), `runtime/store.ts` (two members fewer; `cli/directory-store.ts`,
memory store), `runtime/host/index.ts` deploy, `runtime/host/boundary/host-natives.ts` `HostCall`,
`docs/arch/boundary.md`, `docs/reuse/runtime-and-persistence.md` if it lists the format, §17.2. No IR/codegen change.

### 7. Adjacent

- **Proposal 10 contradiction:** it puts every release in one build ("A build holds every release"). Then "per
  program" no longer separates releases: one Definition holds two declarations of one extern key with different
  types, and the key alone can't tell the host which. `HostCall.version` must then be the *calling frame's release*,
  which is exactly what proposal 10 makes `runtime.version()` return. Design M5's `version` as "what
  `runtime.version()` reads in the calling code" and it survives proposal 10.
- §17.2 contradicts itself: "keeps it outside instance snapshots" vs *Deterministic reads* "keeps that value in its
  snapshot" (the code does the latter, `pinned`).
- Two program identities: `createRuntime` keys by the Definition's hash, a built module by its run tables' hash
  (`run-tables.ts` `embeddedTablesOf`). A snapshot written by one can't be bound by the other.

---

## M6 · A runtime API that activates a context without a resident runtime

### 1. Repro

The M1 run above is the repro: P1–P4 show a context whose job is never served once the live run that opened the
runtime ends (`wake` fires only due timers: `Resident.wake(at)` returns false with no due timer); P5 shows the job
served only while a live run holds `Runtime.open` for a while; P6 shows the only way to read a call's outcome after
the caller has gone is another call. And a fire-and-forget effect is withdrawn (`r1-host/d`):

```ista
ista async fn work() -> String:
  const f = runtime.delegate send("fire-and-forget")
  drop f
  await time.delay(time.Duration{value: 50})
  await runtime.delegate send("awaited")
  "done"
```
```
$ node dist/cli/main.js run main.ista --host host.mjs
HOST send awaited
"done"
```

### 2. Spec

- §17.3 lists a per-instance host: *Inspect*, *Wake watchers*, *Operate*, *Learn of spawned instances*, *Receive
  logs* ("advancing an instance also gives the log records its committed segments wrote").
- §17.1: a runtime "serves their jobs too … the work runs only while the live code that opened it does."
- §14: "Extern effects aren't transactional … Idempotency is the developer's responsibility." Jobs: "queued when
  its segment commits … runs at least once, and only for committed history. Letting go of its future withdraws it."

### 3. Code — what exists against each M6 bullet

| M6 asks | Today | Where |
| --- | --- | --- |
| activate one context, no resident runtime | `wake(key)` loads **one** instance (`world.residents.get ?? world.load`) and drains; but a *call* needs a live run and `Runtime.open`, which loads **all** (`#resume`) | `host/instance-calls.ts`, `host/durable-world.ts` |
| run ready executions until all wait | `world.drain()`; `runUntil(world, done, {deadline})` returns `'idle'`/`'pastDeadline'` | `host/world-driving.ts` |
| run its jobs | only the live `_serve` loop of an open runtime (`/std/runtime` `_serve`, `_serveInstance`), lowered in as `purpose.jobServer` | `stdlib/runtime/runtime.ista`, `live-runs/open-runtimes.ts` |
| commits and outcome | each segment is written through `InstanceStore.writeSnapshot`; `Advanced.state` is `ready/waiting/finished/panicked/terminated`, but **a context never finishes** (no root invocation); a call's answer goes to a live caller or nobody | `host/instances/commits.ts`, `instance-calls.ts` `stateOf` |
| timers | `state.until` (earliest timer) | `instance-state.ts` |
| jobs queued, stable key | jobs are ista state (`_jobs` context constant); key = instance + job number, per runtime.ista's banner, but not exposed (proposal 9's `runtime.jobKey()` not implemented) | `runtime.ista` |
| extern effects of committed segments only | not for plain `extern fn` (non-transactional by §14); `delegate` gives it but only when awaited | §14, repro d |
| waypoints | `inspect(key).waitingAt` | `host/instances/waiting.ts` |
| logs | `Advanced.logs` (committed only) | `instance-calls.ts` `advanced` |
| spawns | `Advanced.spawned` | same |

Two more constraints for a stateless runner:
- `InstanceStore` is **synchronous** (`readSnapshot(name): string | undefined`), and the world's work runs
  synchronously once begun (`host-turns.ts`). A database-backed runner must prefetch. A missing snapshot in
  `watchEnd` is read as "spawned, not made yet" (`#awaitingSpawn`), so a prefetch that forgets a watched instance
  silently waits forever.
- A built module (`istalang/live`, what `ista build` makes) can't persist anything: `startLive`
  (`src/runtime/program.ts`) builds its world over `memoryStore()` per start. Only `istalang/runtime`
  (`createRuntime`) has a store, and it compiles each Definition in process (`compiledInProcess`, `new Function`).

### 4. Verdict

**Real gap, narrower than stated.** Timers, waypoints, logs, spawns and per-instance loading exist. Missing:
(a) the host call into one context (M1) without `Runtime.open`'s whole-store resume; (b) serving jobs inside an
activation; (c) the answers of host-made calls, since a context has no outcome; (d) committed-only effects for
fire-and-forget work; (e) a built module running over a host's store. "Jobs it queued" needn't be returned: they
live in the snapshot and re-run at least once (§14); the host only needs to know the context still has some, which
`waitingAt` (`job` waypoint) already tells.

### 5. Smallest design

`activate(key, {call?, externs?, now}) → Promise<Activation>` on the existing `Runtime` (`instance-calls.ts`), with
`Activation = Advanced & {answers, waitingAt}`:

1. Load the context alone (`residentOf(key)`, as `wake` does); if `call` is given, make the M1 invocation.
2. **Jobs:** open a runtime scoped to the loaded residents: `OpenRuntimes.open` takes what to resume (the whole
   store for `Runtime.open`, the activated instance and those it spawns for `activate`), and the program's existing
   `_serve` loop (`purpose.jobServer`) runs in a live run the activation owns. No new job machinery, the `.ista`
   loop stays the one implementation.
3. Drive with the existing `runUntil(world, () => false, {deadline: now})`: what is ready runs, host futures that
   jobs await are waited for (Chysta's "data" seam), no future timer is waited on.
4. Dispose the activation's runtime: running jobs are cancelled, and re-run next activation (at least once, §14).
5. Return `Advanced` (state, spawned, logs), `waitingAt`, and **`answers`**: the end (encoded JSON or panic) of every
   host-made invocation that ended in this activation. A host-made invocation persists its call id and its start's
   encoder in the snapshot, as a spawned instance's `encoder` already is; this is the existing rule "a panic no caller
   hears is reported to the host" (`HostReports.panicked`) extended to returns.

Committed-only effects (d), two small pieces, no language change:
- `/std/runtime` gains `ista fn post(esc job: sendable live async fn())`: `delegate`'s queue without a result slot
  to withdraw, so it runs at least once after its commit and is never withdrawn — ~10 lines of `.ista` over
  `_Jobs`. Effects needing no answer (notify, stage) use it.
- `HostCall` gains a deterministic `effect` key: instance, segment number and the call's index in its segment, the
  same in a re-run (as random draws are, §19.2). A host upserts plain-`extern fn` effects by it (Chysta's
  `(instance, effect seq)` outbox key) and learns which segments committed from `Advanced`. Also covers the
  "job's identity is invisible to the externs it calls" workaround, i.e. proposal 9's `runtime.jobKey()`.

Store: keep it synchronous; the activation prefetches the context's snapshot, its Definition, and the snapshots of
the instances it watches into an overlay store and writes the overlay back. Make a missing watched instance a refusal
instead of `#awaitingSpawn` when it is not a child of a resident (needed for safety either way).

Built modules: `istalang/live`'s `LiveProgram` gains the same `Runtime` calls over a host-given store, binding only
its own hash; or `createRuntime().deploy` accepts a built program (`tables`, `code`, `hash`). One of the two, so the
host has one API (see Adjacent).

Alternatives weighed:
- *A pure function `activate(definition, snapshot, wakes) → (snapshot', effects)`* (Chysta's vuna design): the store
  seam is already that function's state argument split per key; making the world pure would rewrite
  `DurableWorld`/`Resident` for no semantic gain.
- *Return queued jobs for the host to run elsewhere*: a job is a live closure inside the snapshot; the host can't
  run it without loading this program and this snapshot, i.e. activating anyway.
- *Transactional `extern fn`* (buffer every plain extern call to the commit): changes §14's semantics for every
  host and breaks externs that return values within the segment.
- *An async store*: would make every snapshot read an await inside the world's synchronous turn; far larger than a
  prefetch.

### 6. Blast radius

`runtime/host/instance-calls.ts` (activate), `durable-world.ts` (`invokeIn` without live caller, resume scope),
`live-runs/open-runtimes.ts` (scope), `instances/snapshot/format.ts` + `write.ts`/`restore.ts` (host call id and
encoder on an invocation: a snapshot format version bump), `instances/commits.ts` (answers, segment numbers),
`boundary/host-natives.ts` (`HostCall.effect`, `version`), `stdlib/runtime/runtime.ista` (`post`), `live/program.ts`,
`runtime/program.ts`, `instance-state.ts`. Spec: §17.3 (activation, answers), §17.1 (a runtime's scope; "the work
runs only while the live code that opened it does" gains "or while a host activates it"), §14 (effect keys), §19.2
(`post`). No IR or codegen change. Tests: activation over a store round trip; job served within; job cancelled at
the end re-runs next time; answers across activations; crashEveryAwait yields identical effect keys; prefetch
missing a watched instance refuses.

### 7. Adjacent

- Each context keeps forever (no `delete`; proposal 9 has `rt.delete(key)` and leaves "how long an idle context is
  kept" for later). A case store grows without bound; bpms needs proposal 9's `delete`.
- arch `boundary.md` *The store's one driver*; proposal 9 and 10 both leave "several processes on one store" for
  later. M6's stateless runners rely on the host's per-key lease; the runtime must only promise it touches no other
  key in an activation, which a job calling `runtime.run(other)` breaks (X5).
- Two host APIs for one thing (`istalang/runtime` `createRuntime` + Definition vs `istalang/live` `program().start`
  + built code), with two hashes. M6 is the moment to make the built program deployable into the one `Runtime`.

---

## X5 · Ista code calls into another context by key

### 1. Repro

Already works within one program, through a job (`r1-host/c/main.ista`):

```ista
ista async fn notifyOther(other: String, text: String) -> String:
  await runtime.delegate { await runtime.run(other) post(text) }
  "sent"
```
```
$ node dist/cli/main.js run main.ista
"sent; case-b got: hello from a"
```

and as pure library sugar (`r1-host/c/sugar.ista`):

```ista
ista async fn callIn<R: Sendable & Encodable & Decodable>(key: String, esc f: sendable ista async fn() -> R) -> R:
  await runtime.delegate { await runtime.run(key, f) }
```
```
$ node dist/cli/main.js run sugar.ista
"1; case-b got: hi"
```

### 2. Spec

§17.1: "Live code reaches them through a runtime." §14 *Versioning*: "what refers to code, a sendable function
value, goes only to an instance of the same program … so nothing crosses between versions." Proposal 9 *Contexts*:
"`runtime.call(key) f(args)` in ista code … the invocation starts when the calling segment commits."

### 3. Code

`DurableWorld.invokeIn` takes only live callers (`unreachable('A context call of no live run.')`); another
program's context answers `otherProgram`.

### 4. Verdict

**Already possible within one program** (at least once, through a job, the callee's idempotency the program's, as
§14 says of every job). **Misread for "an app hands work to a case of another app"**: a closure can't cross programs
(§14), so cross-app must be a key and JSON, i.e. the host's M1 call, reached from ista code through an extern in a
job (`runtime.post` / `delegate` of a host extern `deliver(app, key, start, json)`). The exactly-once ista
`runtime.call` is **proposal 9's item** (not this proposal's to design), and it conflicts with M6's per-key
activations: a call into another key from inside an activation touches a key the runner doesn't hold.

### 5. Smallest design

- Same program: `/std/runtime` gains `callIn` (the sugar above, name to choose), documented as at-least-once. No
  runtime change.
- Across programs, or under stateless runners: host-routed, by M1's context start key and JSON; nothing in the
  language.
- Exactly-once `runtime.call` from ista code: defer to proposal 9, whose design (invocation made at the caller's
  commit, as `spawn` already is) should then also say how it is delivered when the callee isn't resident (a pending
  call persisted under the callee's key).

Alternatives: implementing proposal 9's `runtime.call` now — needs a persisted reply route between two snapshots
(today only instance *ends* have one, `watchEnd`), and a story for leases; larger than the need.

### 6. Blast radius

Sugar: `stdlib/runtime/runtime.ista`, §19.2. None elsewhere.

### 7. Adjacent

Overlaps proposal 9 (`runtime.call`, `Call` replacing `Instance`, `jobKey()`); proposal 26 should cite it rather than
restate it. The sugar needs `esc` on `f` (error 5182 without it), which a reader of §6.1 would expect.

---

## X6 · Execution-time and memory budgets per run

### 1. Repro

None applies: nothing bounds a loop. `rg -i 'budget|fuel|maxSteps'` over `src/runtime` and `src/codegen` finds
nothing; the only limits are the engine's, mapped to panics (`runtime/natives/panic.ts` `limits`: string/array
length, BigInt size, stack → "A call nests deeper than the runtime allows.").

### 2. Spec

§14: calls nest at least 1,000 deep; "Persisted values nest at most 256 levels deep … a segment that would commit
one … panics instead … so the instance stays at its last commit." §14 *Atomic segments*: "If the segment is
interrupted … by a crash or a panic, it never happened." Nothing on time or memory.

### 3. Code

Codegen emits loops as `for (;;)` at a loop header (`codegen/control/structured/index.ts`) or `for (;;) switch (pc)`
(`codegen/control/jumping.ts`). A panic discards its segment (`commits.ts`), so "nothing committed" is already the
semantics of any panic.

### 4. Verdict

**Real gap.** The "nothing is committed" half is free: it is a panic.

### 5. Smallest design

- **Time as fuel, defined on the IR**: one unit per back edge and per call entry of the Definition, so every backend
  counts the same events (principle: every backend behaves alike) and the panic is deterministic. Codegen emits a
  decrement-and-check at each loop header and function entry; the budget is per **step** (a segment, or a live run's
  stretch between two waits), so a retry fails the same way and a waiting case costs nothing. Panic: "A step ran
  longer than its budget allows." The host sets it in `HostBinding` (and `LiveStart` for the browser).
- **Memory, deterministic part**: a cap on the committed snapshot's size, checked where `write.ts` already walks it
  (the §14 depth-limit precedent). **Non-deterministic part**: heap limits are the host's (Worker
  `resourceLimits`, a QuickJS memory cap); exhaustion maps to a panic as engine limits already do.

Alternatives: *wall-clock deadline* (non-deterministic: a retry may pass or fail); *counting allocations in the run*
(cost on every value made, and natives allocate unseen); *a budget per activation* (depends on what arrived, so not
deterministic across re-runs).

### 6. Blast radius

`codegen/control/*`, `codegen/entry.ts` (prologue), the run's state (`runtime/run`), `runtime/natives/panic.ts`,
`host/binding.ts`, `live/program.ts`, `instances/snapshot/write.ts`; spec §14 (a bullet), §12 (panic messages),
§17.3 (what a host sets); `docs/arch/codegen.md`. Benchmarks (`*.bench.ts`) must show the check's cost. Tests:
fast-check that a program under budget behaves identically with and without fuel; an infinite loop panics at the
same step every run; a retry re-panics.

### 7. Adjacent

Chysta's design.md §2.4 also asks for "segments per activation", "spawns, jobs and outbox rows per activation" and a
1 MiB snapshot cap — counts the host can apply itself from `Advanced`, except the snapshot cap, which belongs to the
runtime's commit (above).

---

## Overlaps and contradictions with other proposals (summary)

- **Proposal 9**: M1's idempotency contradicts its "Nothing joins or caches calls"; X5 is its `runtime.call`; the
  job key workaround is its `runtime.jobKey()`; context deletion and multi-process stores are its "left for later",
  which M6 now needs.
- **Proposal 10**: one build holds every release, so M5's "per program" doesn't separate releases (use the calling
  frame's release, its `runtime.version()`); "work a context starts runs on the newest release" contradicts today's
  `otherProgram` refusal that M1's host call relies on.
- **Spec internal**: §17.2 extern constants "outside instance snapshots" vs "kept in its snapshot"; §17.2 "one name
  always means one type" vs code comparing type names only.
