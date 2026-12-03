---
description: sizing option B for the 5721 over-rejection of two closures sharing a disposable (try/catch's canonical shape) — its cause, exact form, soundness, cost, and simpler alternatives (lazy separation, WeakRef workaround)
owner: tech-lead
status: active
applies_to: src/compiler/checker/rules/lifetimes, src/stdlib/_attempts, docs/spec/16-lifetimes-and-disposal, docs/spec/12-errors-and-panics, docs/work/done/static-lifetimes
last_verified: 2026-12-02
last_updated: 2026-12-02
tags: [exit-outcomes, lifetimes, cycles, research]
---

# Two closures sharing a disposable (5721) — option B

**Verdict: B does not fix the canonical program, in any caller-side form.** Both closures *write into
what they share* (`log.send` writes into the inbox), and they don't even reach `op_call` as lambdas
(the work arrives inside a `Tried`, the handler in a `catch` thunk's result) — seeing them would need
field labels, which static lifetimes decided against (design.md §5.7). The fix has to be callee-side:
only require separation where the callee later relies on it ("lazy separation", alternative L). A
`WeakRef` workaround works today.

## 1. The cause — confirmed, with one correction

The rule is `separate` in `src/compiler/checker/rules/lifetimes/analysis/unseen.ts:87-125`, design.md
§5.5: "an unknown call … relies on each input it doesn't reach sharing nothing with each it does".
When the body calls a function value, for each live relevant input the call doesn't reach it adds
`share(holder = that input, value = each input the call reaches)` (the called parameter itself counts
as reached, `calledInput` in `body.ts`); requirement kind `share` (`summaries/summary-items.ts:27`),
checked at the caller in `checkAt` (`analysis/calls/calls.ts`) with `state.reach.shares`, failure
`violate('call')` → 5721.

Correction: the trigger is two values that may *share*, not two inputs. `typesBreak(share)` filters
each pair by type: a plain `fn` "may hold anything", so two function values always pass; a `Node`
input beside a closure capturing it usually doesn't (probed: `justCall(fn: touch(n), n)` accepted,
`twoInts(fn: touch(n), fn: touch(n))` refused). The 5721 message ("'two' writes one of what it is
given here into another") is wrong for this case: `two` writes nothing; it relies on separation.

A narrow fix already exists — **the producer** (`summaries/producer.ts`, `analysis/calls/direct-call.ts`,
a7c6b4f18, 2026-11-24): a sync, non-recursive, `&`-free callee with an irrelevant result calling one
nullary parameter first before observing shared state → the caller replays that closure's own summary
and applies the callee's rest. One callback, never two, never async; `op_call` is async and calls
`self._work` through a field.

**Why the requirement exists — stale facts in the callee.** The callee keeps a precise view of the
inputs the unknown code doesn't reach; unknown code writing into an object they share makes it wrong:
a stale path (the callee re-reads `box->item` after the call as the value it was before) or a stale
reach (after `a()` puts `h` into the box, what `b()` returns reaches `h`). Both leak a disposable in a
cycle; both are refused today:

```ista
ista fn stale(a: ista fn() -> Int, box: Box, y: Node):
  _ = a()
  y->next = box->item     # caller: stale(ista fn(): putItem(box, w), box, y), where w.next = y
ista fn atk(a: ista fn() -> Int, b: ista fn() -> Node, h: Node):
  _ = a()
  h->next = b()           # caller: atk(fn: putItem(box, h), fn: itemOf(box), h) → h.next = h
```

Through a relay (`relay(f, box, y)` forwarding to `stale`) only the separation requirement catches
it (5721 "holding Box"); called directly, the producer catches `stale`/`atk` precisely ("holding
Node"), and `atk` also gets a second 5721 from `share(a, b)`. Disjoint captures (`atkApart`,
`freshCaller`) are accepted.

**What the requirement does not guard: new edges.** Every function value's writes are checked against
the declaration graph where the value is made (a closure in `captureClosure` → `escapingCycles` →
5722; a named function in `checkEscapingCalls(kind 'closure')`), so an edge unknown code adds can't
close a cycle. The requirement is needed only for stale facts.

## 2. What B would be, precisely

Probes today (each must fail and does):

| Program | Result |
|---|---|
| `two(ista fn(): sent(log,1), ista fn(): sent(log,2))` | 5721 |
| same, closures bound to `const`s first | 5721 |
| `two(a, a)` | 5721 |
| closures capturing `log` and `other` (disjoint) | accepted |
| the canonical `worker` | 5721 ×2 (holders `Tried<Future<Never>,…>` and `ista async fn() -> Never`) |
| spec §12:50's own `await try { await ship(item) } catch fn(e): release(item)`, `item: Node` reaching a disposable | 5721 |

B's mechanism: a `share` requirement records which input's call created it (today: nothing). At the
caller, `share(X, P)` is discharged when `P` is bound to a known closure (`state.callees` kind
`closure`; survives copies keeping the value, so a `const`-bound lambda qualifies) whose summary is
"quiet": no `effects`, `reassigns`, `leaks`, `unseen` false, `calls` empty. Closure summaries already
exist (`MadeClosure.summary`, applied by `calledBack`); B computes nothing new.

| Case | B |
|---|---|
| lambda written at the call / bound to a `const` | qualifies |
| closure from an outer capture or a parameter | no (unknown); when the requirement lifts, its origin maps to the caller's parameter, so a caller further up can apply B |
| generic callees | fine (requirement types are substituted) |
| overloads | fine (after resolution) |
| postponed / trailing lambdas | fine (the IR still makes the closure at the call) |
| `catch fn e:` | missed: the thunk `{ catch(fn(e): h) }` (§12) is the known closure; the handler is in its result's `_handler` field |
| `try { work }` | missed: the work goes to `try`, stored in `Tried._work`; `op_call` gets a struct — seeing through needs "the result's `_work` field is the `work` parameter" = field labels |
| async callees | fine in principle (the callee closes over every escaped value by type at its first suspend anyway) |
| futures holding transients | fine (transients are globals, already reached) |
| `any`, function values in fields | never (never a known closure) |

Even with field labels: `log.send` writes a `Queued` holding a put future into the inbox
(`src/stdlib/inbox/inbox.ista:91`) — an effect on its own input — so neither closure is quiet. The
relaxed "writes only into objects the other side doesn't reach" still refuses it (both reach `log`).
The handler's reach really grows; that's harmless only because `op_call`/`_cancellable` rely on
nothing about the handler afterwards — which only the callee can know.

## 3. Soundness

B with quiet closures is sound (a quiet call changes no relation and no path). "Writes none of what it
reaches into anything else", if writing into the closure's own captures is allowed, is unsound:
`atk`'s `a` writes only into its capture `box`; discharging `share(b, a)` would accept `h.next = h`
wherever the producer doesn't apply (e.g. through `relay`). Stay sound: discharge only quiet closures,
or check effect holders against `X` in the caller's state (still refuses the canonical case). Keying
on the left-out input's type ("an `fn` has no paths") is unsound too (`atk`, and `&`). Risk for any
fix: missing a fact that can go stale — through-paths (`endPath`), captured cells (`cellMayChange`),
`&` places (unknown code reassigning a captured `let` also passed by `&`), future settlement
(`settlement` paths), reach sets.

## 4. Cost of B

| Part | Lines |
|---|---|
| origin `called?: Input` on `Requirement`, key, `sameSummary` (`summary-items.ts`, `summary.ts`) | ~15 |
| `separate` passes the origin (`unseen.ts`) | ~10 |
| `checkRequirement` skips quiet bound closures + `quiet(summary)` (`calls.ts`) | ~20 |
| lifting maps the origin to the caller's input (`body.ts lift`) | ~10 |
| tests | ~80 |

New checker concepts: a requirement's origin; "quiet". No new recorded inputs (the caller already
reads the closure's summary); a summary's identity gains one field. Spec: none (§16 already says "a
call whose callee would close one"); one line each in design.md §5.5, findings.md. Diagnostics
unchanged. Corpus rows flipping: none by reading (every expected 5721 row is a reach-kind write by a
native or a holder: `lifetimes/invalid-callbacks` 29, 36, `invalid-writes` 21, `holders/*`). Gives
users: two callbacks that only read a shared handle. Nothing for try/catch.

## 5. Alternatives

**L — lazy separation, callee-side (recommended to prototype).** `separate` stops requiring at the
call; it records the pair as pending in `FlowState` (pending sets joined by union) and emits
`share(X, G)` only when a later fact relies on X's pre-call relations: a lift or local check whose
source/holder is X or derived from X (`liftedPairs`, `checkAt`); re-reading a through-path rooted in X
as the same value; a summary projection relating X (effects, result). A later unknown call of a
pending X reaches what the first was given too, instead of requiring (both calls' code is
type-checked). Accepts `two(a, b)` / `a() + b()` (relying on nothing after); `stale`, `atk`,
`testing._queueOf` (`make()` then `opened->queues.push(made)`) still emit the same requirement — no
regression. Cost ~100–150 lines over `unseen.ts`, `flow-state.ts`, `body.ts`, `summarize.ts`,
`paths.ts`, plus new `cyclic-programs.ts` cases (stale path, stale reach, `&`). No summary-shape
change, no new recorded input, no spec change (§16 already states the precise rule). Open:
`_cancellable`'s result is a type parameter `T`, so projecting the result against `handler` may still
emit a requirement; it drops only if the emitted requirement takes the type of the place relying on
it (`T` is `Never`/`Int` here). Main risk: a missed consumer = an unsound acceptance; soups and oracle
are the net.

**G — unknown calls reach everything escaped, as in closures (`separates` always false).** ~5 lines,
accepts the canonical case, but reverts C3's fix for "a write after an unknown call related to every
escaped value" (`testing.post`, `sendRevertible`; findings.md "Removed in C3"); simulated by moving
`stale`'s body into a closure → 5720 in the callee itself. Rejected.

**A declared parameter contract ("calls this, keeps nothing").** = G opted in per parameter; new
language surface for a checker precision issue, and promises the wrong thing — what matters is the
callee's reliance, which L computes.

**Write summaries in function types.** Effect types, ≥ proposal 14 in size; still refused (`send`
writes into its own input).

**`inert fn` parameters.** Not applicable (they capture an `Inbox`, not inert).

**Workaround today (probed clean):** the handler reaches the log through a `WeakRef`:

```ista
const weak = WeakRef(log)
await try { while true: log.send(…) } catch fn e: weak.deref()?.send("flushed")
```

## 6. Recommendation and risks

1. Don't build B (cheap, ~55 lines + tests, but misses its purpose).
2. Regardless of L: give share-born 5721 its own wording or code (`Violation` kind `'separation'`,
   ~20 lines in `findings/finding.ts`, `findings/reports.ts`, `diagnostics/lifetimes.ts`). Spec §12:50
   and cheat sheet line 155 show `try … catch fn(e): release(item)`, refused whenever `item` reaches a
   disposable: either land L before exit-outcomes ships, or switch those examples to the `WeakRef` form
   and add one §16 "Cycles" sentence (two function values given to one call may not share a value
   reaching a disposable; hold one side through a `WeakRef`).
3. If the canonical shape must check, prototype L behind the soups. Gate: canonical `worker` and
   §12:50 check clean; `stale`, `atk`, `relay` stay refused; every `cyclicPrograms` case still fails;
   std still checks.
4. Risks: L's consumer list is where soundness lives; `_cancellable`'s generic result may keep one
   requirement alive unless typed by the relying place; findings.md's accepted over-rejection
   `logNode(cb, x, x)` changes status under L — update that line in the same commit.
