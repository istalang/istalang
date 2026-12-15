---
description: review of proposal 26 (hosted apps) and its edits to proposals 9 and 10, at commit af3880863 — findings with evidence and severity, and their root causes; read before revising proposal 26 or starting its design and phases
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [review, proposal-26, hosted-apps, proposal-10, proposal-9]
---

# Review: proposal 26 (hosted apps)

REVIEW: plan (proposal 26, plus the commit's edits to proposals 9 and 10)
VERDICT: changes required

This is a second opinion, not an instruction. Check each finding against the code and the spec yourself and decide
on your own. The design, plan and research were read only for context. They were not reviewed.

Severity: **high** means fix it before phases fork, **medium** means fix it in the proposal, **low** is wording.

## QUALITY: must fix

### 1. high · DRY / no double standards: §5's field-path keys are a second key scheme that §4 makes unnecessary

- **Evidence:**
  - §4 makes a named function a compile-time value, so the wiring can say `approve: approve.approve`.
  - §5 then gives two spellings to one wired function. A named function keeps `/pkg/approve.approve(…)`. A lambda
    in the same slot gets `/pkg/app.app.forms.approve.run(…)`.
  - The bpms-app WALKTHROUGH (§0) says each wiring lambda "forwards to a named function", and with X1 (§4) "the
    wiring names it directly". design.md §9 also moves the example to "wiring with named functions".
  - So the only remaining user of path keys is a forwarding lambda that §4 made pointless.
- **Cost:**
  - A second key grammar, with a field-path walk in lowering and a new rule on which values count as starts.
  - Proposal 10 has to carry a third identity form (finding 5).
  - The host's manifest gets two spellings for the same kind of entry.
  - A path key changes whenever a wiring field is renamed, which is the instability §5 itself uses to reject
    keying local lambdas.
- **Simpler:** `runtime.keyOf(f)` gives the start key of a top-level named function, or of a top-level constant
  holding a lambda (§17.3 keys these already), and `none` otherwise.
  - The `--const` export (§7) writes each function as its start key.
  - It fails the build, at the lambda's location, for a lambda that has none. That moves the "isn't wired in a
    constant" panic from run time to build time.
  - Drop "Every function value in a top-level constant's value is a start".
- **If path keys stay**, the proposal must specify:
  - how array elements and map entries are spelled in a path;
  - why two spellings beat one.

### 2. high · Spec as contract: no spec-delta list, and the "only extends" claim is false as written

- **Evidence:** the proposal changes these spec sentences without naming them:
  - §17.1, "Every program has exactly one `live async fn main()`". The same section defines a manifest
    `programs` entry as "the entry module declaring that `main`" (§13.2 too), so a program without `main` has no
    definition to be named by.
  - §17.3, "It never starts ista code, which live code calls in a context".
  - §17.3, "The host never calls program functions directly".
  - §17.3, "Communication across this boundary takes only three forms". §1 adds a fourth.
  - §17.2, "Checked at deploy. The runtime refuses a program whose extern…". §3 deletes it, without naming the
    sentence.
  - §17.4 / §6.4, functions having no JSON form. §7's export writes them as keys.
- **"Only extends" is false:**
  - §10's `select` fix rejects programs that check clean today. It says so itself: "checks clean and crashes".
  - The `Json` and expected-result inference fixes can change which overload or witness is chosen.
  - Those are bug fixes and should be said to be exempt, not counted as extensions.
- **Cost:** design.md says "each phase edits its spec sections", but no list says which. Six phases will each
  rediscover and reword §17 on their own.
- **Fix:** add a spec-changes section as proposal 10 has, one bullet per section. Restate the claim as "extends,
  except bug fixes that reject unsound programs".

### 3. high · Correctness: the effect key identifies a position, not an effect

- **Evidence:** §1 keys an extern call by (context, segment or job, position), "the same when that segment or job
  re-runs".
  - That holds for a segment, which re-runs deterministically: time is fixed, random draws are fixed (§19.2).
  - A job is live code. A re-run job that branches on a host future's result, on `select` order or on live time
    can make a *different* extern call at the same position.
- **Cost:** a host that de-duplicates by key alone skips a real effect as a "duplicate". That is silent data loss,
  in exactly the system that relies on the key.
- **Fix:** state the contract:
  - the key names a position, and a host de-duplicates by key and the call's extern key and arguments, or
  - inside jobs, the key is `jobKey()` plus a library-chosen discriminator.
  - Also say what key, if any, extern calls from live runs outside a context get (forms run server-side, §4 of the
    WALKTHROUGH). They have neither a segment nor a job.

## QUALITY: filed as debt

None. Every finding is in the proposal, which is the cheapest place to fix it.

## CORRECTNESS

### 4. high · Proposals 26 and 10 disagree on which release a host call into an existing context runs

- **Evidence:** three different answers, across the commit's own edits:
  - P26 § Interplay: "a call into an existing context runs on the context's release as proposal 10 decides".
  - P10 §6.4 edit: "A host's call by a function's start key (proposal 26) runs at the key function's *target*
    release".
  - P10's rules, unchanged: "New work runs on the newest: an invocation a context starts".
  - A target is defined per frame's release ("a frame on R targets…"), and a host call has no caller frame, so
    "the key function's target release" is undefined as written.
- **Fix:** proposal 10 owns release choice. Write the rule once there, naming whose target it is (for example, the
  context's release R's target). P26 should only reference it.

### 5. medium · Proposal 10's identity rule changed in substance, not only in wording

- **Evidence:**
  - Before: "its module and name, with its parameter types only for an overloaded name".
  - After: "… with its parameter types always".
  - Before, editing a non-overloaded function's parameter types kept its identity, so the version differed and a
    migration ran. Now the edit removes one function and adds another, so frames inside it fall under P10's
    removed-function rules.
  - The new enumeration is also redundant: "its start key, its module and name, …" are the same thing, since a
    start key is the module, the name and the parameters.
- **Fix:** if the change is intended, justify it in P10 and give it to the human as a decision. Otherwise keep the
  old rule and only map start keys onto it. With finding 1 applied, the "constant's key and field path" form goes
  away.

### 6. medium · The activation API names no program for a new context

- **Evidence:**
  - `runtime.activate('case-41', { call, externs, now })` sits on `Runtime`. Today a start belongs to a
    `DeployedProgram` (`src/runtime/host/programs.ts`, `start(name, request)`), and one `Runtime` deploys many
    programs.
  - A call into a context the store doesn't hold makes it, but nothing says which program or release that
    context runs. A runner serving many apps can't infer it.
  - The sample also omits `call.id`, which §1 says persists and design.md says the host chooses.
- **Fix:** put `activate` on the deployed program (or release), or add the program to the call. Show `id` in the
  sample.

### 7. medium · "Runs everything ready until all of it waits" leaves in-flight jobs undefined

- **Evidence:**
  - A job awaiting a host's live future (`runtime.delegate fetch()`) is neither ready nor waiting on time or an
    answer.
  - If the activation ends there, "re-runs next time" means a job longer than an activation never finishes, and
    its effect is repeated on every activation.
  - If the activation waits for it, the claim "a waiting case costs storage only" weakens for cases with outstanding
    jobs.
- **Fix:** state whether `activate` settles in-flight jobs (with a timeout owned by the host) or abandons them, and
  what the result reports for an abandoned one.

### 8. medium · Concurrency precondition missing

- **Evidence:**
  - "Any runner should be able to pick up any context" implies several processes on one store.
  - Proposal 9 still lists that as left for later: "a compare-and-swap on the root key". P10's edit says "one
    context per activation".
  - Nothing says who guarantees that two runners never activate the same context at once, or that the write-back of
    the context and its spawned instances is atomic.
- **Fix:** one sentence: the host serializes activations per context (lease), and the runtime does not check it.
  Or ask for the CAS.

### 9. medium · Cross-context watchers under activation

- **Evidence:**
  - `Instance<T>` is sendable and may be passed to another context (§17.1), whose `result()` then watches it.
  - §17.3 "Wake watchers" makes waking it the host's job.
  - The activation result lists spawned instances, logs, waypoints, answers and the next timer, but not the
    watchers of the instances that ended in it.
  - design.md §4 turns a watched instance missing from the store into a refusal. If "missing" ends up meaning "not
    loaded in this activation", a program valid today is restricted.
- **Fix:** add "watchers to wake" to the result (it is already host-visible in §17.3), or state that the case
  doesn't arise and why.

### 10. medium · Run budgets don't count work done inside natives

- **Evidence:**
  - Fuel is "one unit per loop back edge and per call", counted on the IR.
  - A std native that loops (`repeat`, string building, a sort, a `fill`) runs O(n) work for one call, so one call
    with a large `n` stalls a runner within budget.
  - design.md says "per function entry" where the proposal says "per call". It is unclear whether a call to a
    native counts at all.
- **Fix:** charge natives in proportion to their size argument, or state the gap and leave it to heap limits, which
  cover memory but not time. Use one wording (call or entry) in both documents.

## Lower-severity notes

### 11. low · §5's rejection of `Encodable` functions reuses an argument that applies to `keyOf` too

- "Could only fail at run time" is true of `keyOf(...) ?? panic(…)` as well.
- The real difference is that `keyOf` is explicit and never makes function types cross. Say that instead.
- Finding 1's build-time check removes the run-time failure altogether.

### 12. low · "`typeof` … as in TypeScript" misstates the decision

- TypeScript's `typeof` reads the narrowed type. §6 deliberately reads the declared one.
- Say "like TypeScript's, but the declared type", so no one "fixes" it back to TypeScript's behaviour.

### 13. low · New contexts made by any host call

- "Making the context if it's new" applies to every call, so `deliver` to a mistyped or unknown case key silently
  creates an empty context.
- Consider saying the host only calls non-creating starts into contexts it knows, or let the call say whether it
  may create.

## ARCHITECTURE DOC

Not touched by a proposal. Once implemented, `docs/arch/runtime.md` / `boundary.md` need the activation, the effect
key, and the loss of the extern registry.

## ROOT CAUSES

- **The proposal kept the example's workaround after removing its cause (XY).**
  - The bpms-app wires forwarding lambdas only because named functions weren't compile-time values. §4 fixes that,
    yet §5 still builds path keys for those lambdas (finding 1, and its echo in P10, finding 5).
  - Re-derive the design from the fixed language, not from the example's present shape.
- **No home for spec changes.** Without a per-section delta, contradictions with §17.1–§17.3 stay invisible, and
  "only extends" goes unchecked (finding 2).
- **Release choice is written in two proposals.** Each states its own version of one rule (finding 4). One owner,
  proposal 10, and references elsewhere.
- **Determinism is assumed past where it holds.** Effect keys, job re-runs and fuel are reasoned about as if all
  code were segment code. Jobs and natives are where it isn't (findings 3, 7, 10). The proposal should say, once,
  which code is deterministic, and derive each key and budget rule from that.

---

# Re-review at 68aeee381

REVIEW: plan (proposal 26 and its edits to proposals 9 and 10, at HEAD)
VERDICT: approve with debt

This is a second opinion, not an instruction. Check each point yourself and decide on your own.

## Findings 1–13

| # | Status | How |
|---|---|---|
| 1 | fixed | Field-path keys are dropped and listed under *Rejected*. `keyOf` covers only what §17.3 already keys. The export refuses an unkeyed function part at build time. |
| 2 | fixed | A *Spec changes* section now lists §2.2 through §19.2. "Extends" now names the bug-fix exceptions. |
| 3 | fixed | The key is stated as a *position*. Hosts de-duplicate by the key, the extern key and the arguments. Live runs outside a context carry no key. |
| 4 | fixed | Proposal 10 owns release choice. A host call is new work, so it runs on the newest release. P26 § Interplay only references this. Before proposal 10, a call through another program is refused. |
| 5 | fixed | Proposal 10's identity rule is reverted. |
| 6 | fixed | The sample is `program.activate`, with `call.id` shown. |
| 7 | fixed | The activation waits for host futures until nothing is pending or the host aborts (`signal`). Jobs still owed show in the waypoints. |
| 8 | fixed | The host leases one activation per context, and the activation's commits reach the store together at its end. |
| 9 | fixed | The result has a `wake` field listing the contexts to wake. |
| 10 | partly | Natives cost in proportion to size, but with an exemption (R1 below). |
| 11 | fixed | The rejection now gives its real reason. |
| 12 | fixed | `typeof` is described as "like TypeScript's … but never narrowed". |
| 13 | fixed | A call makes a missing context only with `create`. |

## Remaining

### R1. medium · The fuel exemption for natives leaves time unbounded by fuel

- **Where:** §9 (and design.md §6) charges in proportion to size only natives whose work grows "rather than with a
  value already built under fuel".
- **Failure scenario:**
  - Build one array of 10⁶ items, paying about 10⁶ units.
  - Loop 10⁴ times calling an O(n) native on it: sort, join, `contains`, or a structural copy.
  - That costs about 10⁴ units for about 10¹⁰ work.
  - Fuel then bounds time only as fuel × the largest value, so the guarantee depends on the host's heap cap, not
    the budget.
- **Simpler and robust:** one rule with no exemption: *a native costs units in proportion to the elements it walks
  or makes*, declared beside it. The "already built" clause is the only part that needs judging per native. Drop
  it.
- **Fix in:** P6's spec edit (§9 and design.md §6).

### R2. low · `wake` means two things (no punning)

- §1 uses `wake` both for the result field ("contexts whose watchers…") and for the host operation ("`wake`
  becomes an activation without a call").
- Rename the field, for example `watchersToWake` or `wakeContexts`.
- **Fix in:** P3.

### R3. low · "A host call is what `rt.call` already does" is no longer exact

- `rt.call` always makes a missing context (§17.1). A host call does so only with `create`.
- Say "as `rt.call`, except that it makes a missing context only when it says `create`".
- **Fix in:** P3's §17.3 edit.

R1–R3 are one sentence each. They're filed against the phases that write those spec sections (P6 for R1, P3 for R2
and R3) and need no new round of this review.

## ROOT CAUSES

The causes from the first review are addressed:

- the workaround kept after its cause was removed;
- no home for spec changes;
- release choice written in two proposals;
- determinism assumed past where it holds.

R1 is the last trace of the determinism issue: a cost rule with a judgement-based exception where one uniform rule
would hold.
