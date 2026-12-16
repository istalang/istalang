---
description: cross-check of proposal 26 (hosted apps) against the Chysta host's own design (design.md §2–§3, spec.md, designs/ round4 and contracts, debts.md), against proposals 9, 10, 12, 24 and the done proposals and tracker, and against the spec's terms in §17 and §14; read before rewriting proposal 26, editing proposal 10 or 9 for hosted apps, or wording any host-facing requirement
status: active
last_verified: 2026-12-15
tags: [research, proposal-26, hosted-apps, crosscheck, proposal-10, proposal-9, spec-17, host]
---

# r6-crosscheck: proposal 26 against the host design, other proposals and the spec's terms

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

Scout id: r6-crosscheck. Questions (the "items" of this report):
1. Fidelity of P26 to the host's design: what it dropped, misstated or over-asked; whose job each is.
2. Overlap/contradiction with proposals 10, 9, 24, 12, `docs/proposals/done/` and `docs/work/tracker.md`.
3. Spec model check of "context", "start", "key", "extern", "segment", "main" in P26.

## Sources read

- Host: `design.md` (all, esp. §2.3, §2.4, §2.11, §3), `spec.md` §2 (D1–D16) and §5.1, `plan.md` (MVP),
  `debts.md`, `designs/vuna-contracts.md` §3 (activation API), `designs/vuna-round4.md` §8,
  `designs/medo-round4.md` §8–9, `designs/zami-round4.md` §3–4, `designs/ista-interface.md` §1, §11–13,
  `designs/sample-app/WALKTHROUGH.md` §10 (supersedes ista-interface §11 in part).
- Istalang: `docs/proposals/done/26-hosted-apps.md`, `9-native-runtime.md`, `10-upgrading-persistent-work.md` (full),
  `24-context-parameters.md` (status), `12-variadic-tuples.md` (grep), `done/18-packages.md` §Identity,
  `docs/work/tracker.md` (milestones, F-items), spec §17.1–17.4 (full), §14 (full; one file), §7.1 context constants.
- Code: `src/runtime/host/index.ts` (`createRuntime`), `src/runtime/host/binding.ts` (`HostBinding`),
  `src/runtime/host/live-runs/open-runtimes.ts`, `src/stdlib/runtime/runtime.ista` (`call`, `run`, `delegate`, `_jobs`),
  `src/runtime/run/compiled/in-process.ts` (`compiledInProcess`).
- dist: `dist/cli/main.js` dated at HEAD's commit time (Dec 15 01:40); not stale for these checks.

## Repros (scratch: `/private/tmp/claude-501/s/797839531921/scratchpad/r6-crosscheck/`)

`a.ista` — a host-facing live start that calls into a context, beside an ista entry:

```ista
import * as runtime from '/std/runtime'
import Inbox from '/std/inbox'
ista const answers = Inbox.create<Int>()
ista async fn runCase(n: Int) -> Int:
  const a = await answers.receive()
  a + n
ista fn deliver(a: Int): answers.send(a)
live async fn startCase(key: String, n: Int) -> Int:
  await runtime.run(key) runCase(n)
live async fn deliverTo(key: String, a: Int):
  await runtime.run(key) deliver(a)
```

```
$ ista build a.ista --start deliverTo --out o2.js
ista: a.ista declares no 'live async fn main()'.            # M2's gap
# after appending `live async fn main(): return`
$ ista build a.ista --start runCase --out o1.js
ista: a.ista has no function a host may start named 'runCase'.   # §17.3: never starts ista code
$ ista build a.ista --start deliverTo --start startCase --out o2.js
exit 0  (o2.js, 275921 bytes)                                 # live starts calling into contexts build today
```

`b.ista` — durable signal as an `Inbox` in an `ista const`, filled by a second call into the same context:

```ista
live async fn main() -> Int:
  const rt = await runtime.Runtime.open(runtime.hostStore())
  const c = rt.call("case1") runCase(1)
  _ = await rt.call("case1") deliver(41)
  match await c:
    case Ok(v): v
    case Err(e): -1
```
`$ ista run b.ista` → `42`.

`c.ista` — idempotent start as the program's job, a context constant as the flag (P9's rule):

```ista
ista const started = new Shared<Int>{value: 0}
ista fn start(n: Int) -> Bool:
  if started->value != 0: return false
  started->value = n
  true
# main: rt.call("case1") start(1), then rt.call("case1") start(2)
```
`$ ista run c.ista` → `[true,false]`.

`d.ista` — user-keyed map through `json` (a codegen-invariant spot check):
`json.parse<Map<String, Int>>("{\"__proto__\": 1, \"constructor\": 2, \"a\": 3}")` then stringify →
`"{\"__proto__\":1,\"a\":3,\"constructor\":2} size=3"` (no prototype write).

---

## Item 1 — Fidelity to the host design

**Repro:** `a.ista`, `b.ista`, `c.ista`, `d.ista` above. The rest is document comparison.

**What the host asks of istalang** (design.md §3, ranked), against P26:

| Host #3 item | P26 | Finding |
| --- | --- | --- |
| 1 Pure activation API (no residency, no sole store driver; timers, jobs, spawns, logs returned) | M6 | **Partly dropped.** M6 lists outputs only. It drops the *inputs* the design's `activate(program, instance, new\|resume(snapshot), wakes, now, externs, limits)` needs (§2.4; `vuna-contracts.md` §3): the wakes the host delivers (due timers, job results, children's ends), the segment clock `now` (DB clock), the per-activation extern map, the limits. It drops spawned instances and watcher wakes from the outputs, both already host-visible facts in §17.3 ("Learn of spawned instances", "Wake watchers"). |
| 2 Host-started durable entries + durable signals by key | M1; signals "worked around" | Signals: legitimately dropped, `b.ista` shows an `Inbox` in an `ista const` filled by a call into the context works today (§7.1 context constants). Host-started entries: M1 **misstated** (see Q2/Q3): the spec route is a live start calling into a context, which builds today (`a.ista`); the gaps are M2, M6 and "accepted" (P9 `Call.accepted()`). |
| 3 Per-activation externs; one name one type per program | M5 only | **Dropped half.** M5 keeps the type check per program. The per-activation extern *map* (design §2.3 "The runner builds the extern map per activation, as closures over (org, installation, release, instance, case)") is gone. The walkthrough's drop of "P-5's per-call context" (job identity) was a different thing; tenant scoping still needs it. Today `HostBinding.externs` is fixed per `createRuntime(binding)` (`src/runtime/host/binding.ts`, `src/runtime/host/index.ts`), and each runtime memoizes compiled programs (`byHash`), so a runtime per activation recompiles. It belongs in M6's inputs. |
| 4 Resource budgets, precompiled bundles | X6 | Kept as X6. "Precompiled bundles" dropped: the durable runtime compiles a Definition in process with `new Function` (`src/runtime/run/compiled/in-process.ts` `compiledInProcess`); only the live build ships code. For the server this is not a CSP issue (Node), so it is the host's preference, not a requirement; worth one line in M6 ("activate a built module or a Definition"). |
| 5 Program interface: externs with types, starts, JSON Schemas | M3 | Kept, and widened (reach per start, `--const`, from ista-interface P-4). **Over-ask:** "a diagnostic at a span for a host-level check" asks the toolchain to run host rules. The smallest form is spans in the export (each constant field's and extern's source span); the host words its own diagnostic. |
| 6 JSON import with processors (owner decision D10: "the generator is part of the istalang toolchain") | absent | **Dropped.** Istalang's job by the owner's decision, post-MVP (plan.md "What remains"). Today the FormBuilder generator is a TS script run by an npm script (`examples/FormBuilder/package.json` `generate`); no `processor` exists in src or spec. P26 should list it under later, citing D10. Overlaps M8 Packages (`/std/package` would declare processors). |
| 7 Forms library out of `examples/` | C7–C11 | Bugs kept; "out of examples" and `ui.Node` dropped. `ui.Node` is the host's (`chysta` library owns it, design §2.5). Moving FormBuilder to a versioned package is istalang's, but it is packaging, not language. |
| 8 Split bundles + server-side source maps | X7 | Split bundles kept. Source maps **dropped, already tracked**: tracker F34 (source maps for the JS module). For the server, attributable panics are already possible: a build without `--release` keeps names and source locations in traces (§17.3 "Building a program"). Only browser bundles built `--release` need F34. P26 should cite F34, not re-ask. |
| 9 Codegen invariant (no user-keyed property access on ordinary objects) + fuzzing | absent | **Dropped; istalang's job** (only the compiler can promise it; D12 makes it the one security wall). `d.ista` shows the map/json path holds for `__proto__`/`constructor`. The ask is a CI property test over generated code, a non-functional requirement. Add as an X item. |
| 10 Language-core freeze for the apps subset | absent | Legitimately not a requirement: a governance commitment, not something to build. The host's own mitigation is pinning the runtime per release (design §2.11, O4). But see Q2: P10's rule 4 restricts the language, which a freeze must account for. |
| 11 `ista outline` + span edits | absent | **Dropped; partly exists.** Outline is in the language service (`src/editor/language-service/outline/document-symbols.ts`), and the formatter is an API (`istalang/formatter`). Neither is exported as a CLI/API for a host. Istalang's (toolchain surface), post-MVP. List under later. |
| 12 Proposal 10 later | absent | Should be named in P26 as the "later" path, with the conflicts of Q2. |

**Round-4 findings P26 carries:** `Json` as job result (C2), generic codecs (X4), mount keys (C4), annotations on
extern constants (X3), optional fields / unanswered error (C7, C8), generator bug (C9), async sources (C10).
**Carried but misstated:** job identity (vuna T6) is "worked around" by `random.uuid()` drawn in the segment (§14
Determinism: a re-run draws the same values), which is right, but it leaves tracker F6 and F30 and P9's
`jobKey()` alive as a second way (Q2).

**M6 misstatements inside the item:**
- "run its ready executions and jobs until all wait. It returns … the jobs it queued" — a job is a
  `sendable live async fn() -> R` closure (§14 `delegate`; `runtime.ista` `_Job.run`), not data. It can't be
  returned to a host to run (§17.2: a function type has no JSON form). The design's `jobs: {id, key: ExternKey,
  arguments}` (vuna-contracts §3) is only true for a job whose body is one extern call. The activation must run
  jobs itself; returning them is an over-ask. Whether a still-pending job may be abandoned at idle and re-run at the
  next activation (allowed by §14's at-least-once) is the real design question, for the M6 scout.
- "the extern effects of committed segments, which a discarded segment never yields" contradicts §14: "Extern
  effects aren't transactional … If a segment is discarded, the effects of extern calls it made remain, and a
  re-run calls them again." Extern calls are the host's own synchronous code; the runtime holds no "extern
  effects". What the host needs is the commit/discard boundary per segment, so its externs can buffer and flush
  (vuna-round4 §8: "The host buffers their effects per segment, which §14 leaves to it"). Rephrase: "tells the
  host each segment's commit or discard".

**Whose job** (summary): istalang — activation inputs (wakes, now, externs, limits), commit boundaries, budgets,
codegen invariant, JSON processors (D10), outline/span-edit API, F34. Host — durable-signal bookkeeping (via M1
calls), effect buffering per segment, precompiled-bundle policy, `ui.Node`, binding externs per release by lock,
the language-freeze policy.

**Verdict:** P26 is faithful on the MVP spine (M1–M6 map to host #1–#5) but drops host #6, #9, #11 and the
inputs half of #1 and #3, misstates two parts of M6, and over-asks in M3 (diagnostics) and M6 (jobs as data).

**Smallest design (edits to P26):** M6 gains inputs (instance state, wakes, now, externs, limits) and outputs
spawned instances and segment commit/discard boundaries, drops "extern effects" and "jobs as data"; M3's
diagnostic becomes "spans in the export"; a "later" section lists JSON processors (D10), outline/span edits,
codegen-invariant property test, F34 for browser source maps, P10.

**Blast radius:** spec §17.3 (host interface: activation), §14 (unchanged if effects stay non-transactional);
`src/runtime/host/` (`HostBinding` split into per-runtime and per-activation parts); `src/codegen/` tests for the
invariant; toolchain CLI/API for outline.

**Adjacent:** host design §2.2 says "Every data operation is an `await` … the runner performs the operation …
keyed by `(instance, op seq)`", which assumes the host sees an op sequence; with jobs as closures the stable key is
`(instance name, job number)` (`runtime.ista` header: "a job's number and its instance's name are its stable key"),
which the host never sees today. The `random.uuid()` op key in `bpms/data.ista` is what actually carries it.

---

## Item 2 — Overlaps and contradictions with other proposals and trackers

### 2a. Proposal 10 (upgrading persistent work)

| # | P10 says | P26 / host says | Who yields, and the edit |
| --- | --- | --- | --- |
| 1 | "A build holds every release" (rule 1; decision 1). "Several processes on one store running different builds" is *Left for later*. | M5: "two releases of one app run side by side in one store", each its own program definition; host: each release an immutable build with its pinned runtime (design §2.1, §2.11). | **Update P10.** Both can hold: P10 must say how an extern's type is checked when it differs between releases. Add to P10 rule 1: "An extern's type is per release; a host binds each extern by key and release." M5 is then worded "per definition (release)", not "per program". |
| 2 | §17.1 change: "Work a context starts runs on the newest release." | Host: running cases finish on their start release (§2.11). M1's `deliver` is a call into an existing case context. | **P26 states the pre-P10 rule** in M1: a call into an existing context runs on that context's release (today a runtime serves only instances of its own program, `open-runtimes.ts` header). P10's rule supersedes it when it lands. No P10 edit. |
| 3 | Function identity: "its module and name, with its parameter types only for an overloaded name" (rule 1). | §17.3 host key always holds parameter types (`/pkg/purchase.chargeCard(String, Int)`); M4 adds field-path keys (`/pkg/app.app.forms.approve.run`). | **Double standard, update P10:** one spelling. P10 should reuse §17.3's key (always with parameter types) as a function's identity; M4 extends §17.3 with field paths. |
| 4 | Rule 2: "A boundary function named as a value runs at the target release when called." §14 today: a sendable function value "goes only to an instance of the same program". | M4: "Decoding a key gives the function back only in the same program." | **Reword M4:** "in the same program, or, once P10 lands, at the target release of the key's function." Otherwise a stored key in an Inbox item (written by r1) can't resume a case moved to r2. |
| 5 | Spec changes rewrite §14 *Versioning*, which holds "When a new version is deployed, its host starts its `main`." | M2 edits the same sentence ("if it has one"). | **Update P10's spec-changes list** to carry M2's wording, so whichever lands second doesn't revert the other. |
| 6 | Rule 4: "a committing `await` stands at statement level" — `f(await a(), await b())` becomes an error. A **restriction**. | Host #10: freeze an apps subset before outside builders; brief: P26 only extends. | **Flag to the human:** if P10 rule 4 is kept, land it (or warn on it) before the apps-subset freeze, or app code written now breaks. P26 adds nothing; P10 should note the hosted-apps freeze. |
| 7 | P18 (done) Identity: "A version, ref or source change keeps every name, so proposal 10 moves frames … majors included." | C4: extern keys hold the mount path; two majors at one mount have the same keys. | See 2c: C4 yields to P18. |

### 2b. Proposal 9 (native runtime)

| # | P9 says | P26 says | Who yields, and the edit |
| --- | --- | --- | --- |
| 1 | `runtime.call(key) f(args)` from ista code (Contexts). | X5 restates it. | **Drop X5 as an item**; reference P9 ("needs P9's ista `runtime.call`"). Tracker: P9 "not planned: a plan of its own". |
| 2 | "Every call starts a new invocation. Nothing joins or caches calls. Running something once is the program's job, with a context constant as a flag, or with `once`." Spec §17.1 agrees: "Every call starts a new invocation, alongside any already running there." | M1 *Idempotency*: "a call that would make a context already in the store starts nothing new." | **Drop the idempotency clause from M1.** Already possible (`c.ista` → `[true,false]`). `once` (P9) is not in the stdlib (`rg 'fn once' src/stdlib` → none); the flag works now. |
| 3 | Spec change: "A host starts live code only (proposal 8), and persistent work runs in the runtimes the program opens." §17.3: "It never starts ista code, which live code calls in a context." | M1: "the host starts an `ista` function in a context"; "`ista build` must accept these functions as starts". | **M1 yields.** A live start calling `runtime.run(key)`/`rt.call(key)` builds today (`a.ista`). M1's real residue is M2 (no `main`), M6 (a runtime scoped to the activation instead of `Runtime.open` resuming the whole store, `open-runtimes.ts`), and P9's `call.accepted()` so a start returns once the invocation is persisted instead of when a days-long case ends. Host-call-into-context may then be sugar in the host API, lowered to that live call, not a second entry kind. |
| 4 | Jobs: `runtime.jobKey()`, the job's key for dedup. Tracker F30 keeps it open; F6 asks idempotency keys for extern calls. | Worked around: `random.uuid()` drawn in the segment as the op key. | **Two ways for one problem.** The uuid needs nothing new (§14 Determinism). Recommend closing F6 and F30 by the recipe and dropping `jobKey()` from P9, or else P26 names F30 as the one way. Human's call. |
| 5 | *Left for later*: "Several processes sharing one store"; "Scheduling: … loading and unloading them [contexts]". "One process per store, for now." | M6: activate one context and let it go idle; stateless runners. | **No contradiction if the host's store is one installation** (design §2.2: serial per installation by lease). P9's left-for-later list should point to P26 M6 for loading/unloading. |
| 6 | `Call<R, K>` with `accepted()`, `key()`; `rt.delete(key)`. | P26 never names them. | M1/M6 should cite `accepted()` (start acknowledgment) and `delete` (case cancel/cleanup) as P9 parts the host needs. |

### 2c. Done proposals

- **P18 packages (done).** Identity: "Externs are keyed by these paths … A host therefore binds a package's externs
  under the app's mounts, and binds each copy separately." And: a module's name never holds a version, so
  saved state survives upgrades (P10 depends on it). **C4 contradicts a decided rule; C4 yields (drop it).**
  The host fixes the mount (`/lib/chysta`) and picks the extern map by the release's lock (zami-round4 §3 item 2,
  vuna-round4 T5); M5's per-definition check resolves two majors with one key. P26's own "A mount is two segments"
  note reads P18 correctly.
- **P8 async kinds (done):** ista code reaches a host's live extern only through a job; host starts live code
  only. Same contradiction as 2b#3.
- **P14 inert functions (done):** C6's first case (two callbacks given together, 5725, cleared by typing both
  `sendable`) is the case P14's `inert fn` was made for ("callbacks kept in handles … pass §7's cycle rule").
  The C6 write-up should say whether `inert` clears it before asking for a diagnostic change.
- **P15 stable host references, P13 transients:** no overlap. ista-interface §11 rejected P24/transients for the
  viewer (explicit argument), consistent.

### 2d. Proposal 24 (context parameters)

Archived, not taken. No overlap. Only a naming hazard: P24's "context" (implicit parameters) is not §17.1's.
No edit.

### 2e. Proposal 12 (variadic tuples)

No contradiction. Touch point: C3 (key-typed parameter diagnostics over `K in keyof(R)`) lives in the same
`keyof` machinery P12 extends to tuple keys (`Int` positions). C3's fix should be written over keys generally
(struct field names and tuple positions), not field names only. Tracker F3 marks P12 WIP.

### 2f. Tracker (`docs/work/tracker.md`)

| Tracker | Relation to P26 |
| --- | --- |
| F4 upgrading running instances | = P10; host's "later". P26 should cite it. |
| F5 queries without an inbox round trip | the host's case status (design §2.8, §2.9 "case status") goes through `cases.stage` effects instead; no conflict, P26 may note F5 as the alternative. |
| F6 idempotency keys for extern calls; F30 `runtime.jobKey()` | answered by P26's uuid recipe; two ways (2b#4). |
| F34 source maps | host #8's source maps; P26 dropped instead of citing. |
| M8 Packages "planned" | home for JSON processors (D10) and C4's resolution. |
| P9 "not planned: a plan of its own" | X5, M1's `accepted()`, M6's load/unload all depend on it. |

**Verdict:** two real contradictions where P26 must yield (M1 idempotency vs §17.1/P9; C4 vs P18), one where M1's
framing yields to §17.3/P9 (host starts live code only), one duplicate (X5 = P9), one double standard to fix in
P10 (function keys), and four P10 edits (extern types per release, M2's §14 wording, key spelling, freeze note).

**Blast radius:** P10 and P9 texts; P26 rewrite; tracker F6/F30 closure; no code.

---

## Item 3 — Spec model check of P26's terms

| Term | Spec sense (quote) | P26 use | Misuse and correct reading |
| --- | --- | --- | --- |
| **context** | §17.1: "Ista code runs in contexts: instances in the host's store, each named by its key." Spawned instances are not contexts: "A key holds no `/`, which only a spawned instance's name does". | "a **case** is a context" ✓. Description: "host-started contexts". M6: "given a context, run its ready executions". | (a) A host doesn't start a context; a context is "made if new" by a call into it (§17.1). Say "host calls into contexts". (b) M6 must activate a context *and the instances it spawned* (`<key>/<n>`), each with its own snapshot; "context" there should read "instance (a context or one it spawned)". |
| **start** | §17.3 *Start*: the host starts "live or simple code … as a live run"; "It never starts ista code, which live code calls in a context." `ista build --start` names such starts. | M1 heading says "calls"; body: "the host starts an `ista` function in a context", "`ista build` must accept these functions as starts". M3 "every start's key, mark". "It starts a case (a service's `start`)". | (a) Starting ista code is exactly what §17.3 forbids; the spec verb for entering a context is *call* (§17.1 "Calling into a context"). M1 should be "the host calls into a context", built on a live start (Q2 2b#3). (b) "start" is also the host's entry name (`start` function, "service's start"), punning with §17.3's Start; rename the host's entry or quote it. (c) M3's "mark" of a start is always live or unmarked under §17.3. (d) "starts nothing new" (M1) misreads §17.1's "Every call starts a new invocation". |
| **key** | Four spec senses: context key (§17.1, no `/`); host key of a start/extern, "the module's path, the function's or constant's name and its parameter types" (§17.3); a job's stable key, instance name + job number (`runtime.ista` header; P9 `jobKey`); type-level keys, `keyof` (P4, P12) and map keys. | M1 "named by a key" (context ✓); M4 "stable key" for a function value, "keyed by its constant and field path"; M6 "jobs … each with a stable key"; C3 "keys of R"; C4 "extern keys"; "op key". | Each use is a real spec sense, but one proposal uses all four unqualified. Write "context key", "host key (§17.3)", "job key", "field key". M4's field-path key (`/pkg/app.app.forms.approve.run`) is **new spelling**: §17.3 keys a top-level constant by name only ("a top-level constant holding a sendable lambda"); a field inside it has no key today. The "op key" is the program's own value (`random.uuid()`), no spec term. |
| **extern** | §17.2: implementation in the host; values cross as JSON; "A function type, even a sendable one (§6.4), has no JSON form, so it never crosses." §14: "Extern effects aren't transactional." | M3 "every extern's key, kind and type" ✓. M4 repro passes a function to `extern fn _file`. M6 "the extern effects of committed segments, which a discarded segment never yields". X3 "slots are extern constants". | (a) M4 contradicts §17.2's sentence above and §14 *Versioning* ("a sendable function value goes only to an instance of the same program, through `spawn`"); P26 should cite both as the rules it changes. (b) M6's "extern effects" contradicts §14; the runtime yields commit/discard boundaries, the host owns the effects. (c) "slot" is the host's word for a bound extern constant, but `Slot<T>` is a prelude type (§19.1 `extern shared struct Slot<T>`) and §14 says "Slot operations are exactly-once". Use "binding" or "bound extern constant". |
| **segment** | §14: "The code between two `await`s runs in memory. Its effects … commit atomically at the next `await`." | "committed segments", "a discarded segment" ✓. "A mount is two segments (§13.1)". | Correct in both senses (path segment is P18's word too). Only the M6 claim attached to it is wrong (see extern). |
| **main** | §17.1: "Every program has exactly one `live async fn main()`, taking nothing." §14: "When a new version is deployed, its host starts its `main`." | M2 quotes both ✓. M1: "Without it the only route is a resident live `main` holding a `Runtime` for the life of the version." | M1's claim misreads §17.3: a host may start any top-level live function, and a live start that calls `runtime.run(key) f(args)` builds today with a stub `main` (`a.ista`). The residency comes from `Runtime.open` resuming and serving the whole store while the live code runs (§17.1 *Opening a runtime*), not from `main`. |
| **activation** (not a spec term) | — | M6, X6. | Define it in P26 (one run of an instance's ready work until all waits, then idle) or tie it to §17.3's "advancing an instance". |
| **signal** (not a spec term) | — | "Durable signals for answers". | Fine as host vocabulary; the spec reading is "a call into the context that sends into a context-constant `Inbox`". |
| **job** | §14 `delegate`: a `sendable live async fn() -> R`, run by the runtime serving the instance, at least once. | M6 "run its … jobs", "the jobs it queued". | See Item 1: a job is code, not a host record; it can't be "returned" to the host. |

**Verdict:** "segment" and "main" (in M2) are used in the spec's sense. "context" (start vs make; spawned
instances), "start" (ista starts, `start` pun), "key" (four senses, one new), "extern" (function values,
effects, "slot"), "job" (as data) and "main" (in M1's "only route") are misused as listed.

**Smallest design:** a terms paragraph at P26's top fixing these readings, and rewording M1, M4, M6 and X3 as
the table says. No language change follows from the term fixes themselves.

**Blast radius:** P26 text only.

## Adjacent issues

- `src/runtime/host/binding.ts` `HostBinding` mixes per-runtime parts (natives, store, seed) with what M6 needs
  per activation (externs, clock); splitting it is the code side of host #3.
- `runtime.ista` documents a job's stable key (instance name + job number) that no host can see; P9's `jobKey()`,
  tracker F6/F30 and the uuid recipe are three answers to one question.
- `ista build` demands `main` even when every `--start` is a live function (`a.ista`), which is M2.
- Host design §2.5 ("validation is the first segment of the start") was already corrected by zami-round4 §3.1
  (ista code calls nothing live, §9.1); P26 follows the corrected version (validation as a live start). No action.
