---
description: disposables, holders, must-use values, drop, disposal order and cycles, weak references, graceful disposal and onExit; read before changing lifetimes or disposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-18
tags: [language, spec]
---

# 16. Lifetimes and disposal

Pending futures, slots and inboxes, and revertible messages are **disposable**: they satisfy the built-in `Disposable` trait, and the runtime calls `dispose` when nothing holds them anymore. Code never calls `dispose`, or names it as a value except as a test's mock target (§18); it releases a value with `drop`. Only a value with an identity of its own can be disposable, so only a shared struct (§5.4) or an extern type may be. That is how user code gets a disposable resource: `fn dispose(self: Lease)` makes the shared struct `Lease` disposable, and a `dispose` declared for an extern type a host provides makes it disposable too. A plain struct that declares `dispose` is a compile error, because copies of a value have no single identity to dispose.

**Every heap value is counted.** The runtime counts the holders of every heap value but what lives behind a handle's seam (§7.2): a disposable's, to dispose it as its count reaches zero, and every other's, so a write changes a value in place only while it has one holder, and copies it while another holds it. A constant, the constant pool and the JSON an instance wrote a value as (§19.2) are held for good: such a value is never changed in place, so `let p = ORIGIN; p.x = 1` copies, and `ORIGIN` stays. The cycle rule below holds only for values reaching a disposable; any other value needs no count of zero to go.

A program's `dispose` is found the way an operator's function is (§13.1), beside the type it disposes: in the module declaring that type. It is plain code: it takes the value as its one parameter, returns unit, and can't be `async`. The value can't outlive its disposal, so inside `dispose` it is used only as `*self` (or `self->field`) or passed to an extern function, or to a std function whose `@Keeps` stands for it (§5.5); storing it, copying it into a variable, capturing it or passing it to any other function is a compile error.

```ista fragment
trait Disposable:
    fn dispose(self: Self)
```

**Holders.** A disposable value is held by whatever the running instance can still reach it through: named variables, struct fields, array and map elements, closure captures and values waiting in a slot, of the executions that are live, and through other values held so. Copying a value that contains a disposable handle adds a holder, overwriting a variable or field releases the old value, and returning a value hands it to the caller. When a block ends, it releases everything its variables hold, and each disposable losing its last holder is disposed (§7.1). A variable whose type may reach no disposable (`Inert`, §7.4) releases its value at its last use instead, which no program sees but by what its writes copy (§7.2); one whose type may reach one holds it to its block's end, so a guard such as a lease lasts that long however early its last use. Handing such a value over at its last use is a move where the receiver is released no earlier: a variable of the same or an enclosing block, the function's result, the variable's own next value, or a `mut` parameter of a call whose result the same statement assigns to that variable or returns. **Temporaries**, such as the result of `parent.deref()` used inside one expression, are released at the end of their statement. The temporaries of a header, such as an `if` or `while` condition or a `match` subject, are released when it has been evaluated, before the body runs.

Some holds are implicit:

- A pending `take`, `read` or `put` holds its slot, so a waiting receiver keeps the slot alive. A slot's queue of waiting operations holds nothing.
- An async call's execution is held through its future. A running call holds its own future until it suspends, so a call that releases the last holder of its own future runs on, and is stopped at its next `await`.
- A transient's cell (§7.1) is held by the outermost call of its function and by each call nested in it that shares it, an async call's execution keeping the cells visible where it started, so it is released when the last of them ends. The cycle rule takes an async call's future to hold the transients of every call its execution may be nested in, directly or through other functions, and of every call it may make, at any depth, so a future kept where one of those may reach it is a compile error; a `WeakRef` to it, or keeping it elsewhere, avoids one. Code calling a function value, or a requirement no instance has chosen a witness of, may run any function the program hands such code (one named as a value, a closure's code, a witness a call or an `any` value is given) and what that reaches, so its futures hold those functions' transients, and a future one of them makes holds the transients of the code that may run it. A transient of a function the call is neither nested in nor may reach is no part of its future, whichever modules the program holds.
- A resolved future holds its value. A pending resolver holds its callbacks, and a `Resolver.at` one the resolver it decides, so a resolver lives as long as something that can still decide it. A registration holds one of its ends, as what the resolver comes down to deciding says: a wait's case, or a callback, through any `Resolver.at` ones. A wait's resolvers are held from the wait down: a wait holds its case resolvers that are awaited, registered or decided by awaited `Resolver.at` ones, each of them its awaited `Resolver.at` ones, and each the futures it is registered on. A callback's are held from its futures up: a future holds the pending resolvers registered on it. So what an awaitable starts by registering its resolver on it lives as long as the wait, and a callback as long as the future it is registered on: on a long-lived future, until that future resolves or is let go of, even once what the callback would decide is decided. A callback doesn't keep the future it is registered on: let go of, that future is disposed, which cancels the callback (§15.2). A callback holds nothing it started: a cold awaitable mapping, through `Resolver.of`, a future it started itself lets go of that future, and its resolver panics as dropped, so it registers its resolver or a `Resolver.at` of it instead, or maps the value in an async function. A pending resolver let go of is cancelled, but a wait's never registered, which panics (§15.2).
- A callback a resolver readied holds the values it is called with until it runs. An instance that finishes or ends runs none still pending, and lets go of what they hold.
- A `WeakRef` and a `disposed()` future watch what they refer to without holding it.

**Must-use values.** The following types require explicit use (§6.1).

- a future (§6.1)
- a value of a type declared `@MustUse` (§5.5), as `Result` is (§12)
- a disposable
- a union with a must-use member (§4.2)
- any value holding one of these, at any depth: a struct or tuple with a future in it, an `Array` of futures, a `Result?`

A bare expression of a must-use type is an error (5025). Consume it with `await`, `match` or `?`, return it, or store it. `_ = e` evaluates and discards the value. It can acknowledge an ignored failure, as in `_ = audit.record(event)` for a `Result` containing only ordinary data. Discarding a value whose static type contains a disposable is an error, including a disposable variant payload, an optional future, or a type parameter with the condition `Disposable`. A field a shape names counts as stored (§8.6), including when its entry is `Disposable`. Each wildcard in a declaration or assignment destructuring follows the same rule, including `..._` for the remaining fields. A parameter, loop or testing pattern can ignore a part already owned by its caller, iterable or subject.

The check uses what the type guarantees. A plain closure may capture a future, an unconstrained type parameter may stand for one, and a `Holder` stores values behind closures. Discarding such an opaque value releases its actual holdings at runtime. A last reference discarded this way can cancel a future.

`drop x` releases an owned variable early when its type may reach a disposable. A holder, closure with unknown captures, or unconstrained type parameter qualifies. Definitely inert variables, references to a caller’s place, plain parameters, whose value the call holds (only a `mut` or `esc` one holds its own, §6.1), outer captures, transients and top-level constants cannot be dropped. A use reached from a drop is an error (5704) until the variable is assigned again. Other references continue to own the value.

In the common case nothing is stored anywhere else, so a disposable lives exactly as long as the function that created it. That isn't forced, though: storing, returning or sending a disposable keeps it alive, and doing so is the developer's choice.

- **Deterministic.** Disposal happens when the last holder's block ends, never at snapshot time, because `dispose` has visible effects.
- **Synchronous.** `dispose` can't `await`. It can send signals, retract messages and mark work as aborted. An async call that must clean up gracefully does so in a `try`'s handler, which its disposal calls (below).
- **Ordered.** Values that lose their last holder at the same block exit are disposed in reverse creation order. A value held by another one being disposed loses its last holder only once that disposal is done, so a holder is disposed before what it holds, and its `dispose`, a `Deferred`'s function included, never sees a disposed value.
- **Atomic.** The effects of disposal commit with the segment in which the block ends.
- **Within one instance.** Holding never crosses instances: disposable handles aren't sendable (§7.4), and what the host provides is owned by the host.
- **Cycles.** No cycle of holding may pass through a value that reaches a disposable, so each disposable's holders can be counted and it is disposed when the count reaches zero. A write that may close such a cycle is a compile error, and so is a call whose callee would close one with what it is given, or at the types it is given. A parent that holds its children and is reached back from them, for example, is held by them through a `WeakRef`: `child->parent = WeakRef(node)`, read with `deref()`. A cycle of inert values (§7.4), which reach no disposable, is allowed: a closure calling itself through the `let` it is assigned to, or a listener of type `inert fn` capturing the very handle that keeps it (§6.4). A plain function value may hold anything, since its type doesn't say what it captured. What it may give back that no caller sees bound, a value read through a `WeakRef` and a global (any global, not which), follows it wherever it is held or passed, so a call storing what calling it gives is judged as a call running its code where it is made would be; an `any` value gives back what the witnesses put into it may. A value read through `deref()` into a local no `await` outlives is no hold the rule counts: a call may so release the last holder of its own future.

**What disposing does,** as implemented by the standard library:

| Value | Disposing it |
| --- | --- |
| `Future` of an async call | stops the call where it waits, or at its next `await` if it is running, releasing its variables: its `onExit` cleanups run, and a pending `try`'s handler is called with `Cancelled` |
| a job's future (`runtime.delegate`'s, §14) | withdraws the job: one not yet run never runs, and a running one is cancelled, its live future disposed |
| a pending `take`, `read` or timer | drops the wait without consuming / cancels the timer |
| a live future a host's extern gave (§17.2) | cancels its resolver: its `onCancel` callbacks run once, telling the host, and a later `resolve` does nothing |
| `Slot` or `Inbox` | it dies, along with the values in it |
| `Revertible<T>` holder | retracts the message if it hasn't been received |
| `Deferred` (from `onExit`) | calls its function |

In every case, each `disposed()` future watching the value resolves afterwards.

**Resolvers.** A resolver is one-shot: a second `resolve` panics, and `tryResolve` gives whether it took the value, for races. One its holder lets go of unresolved panics the wait it was to resume, its trace standing where it was let go (§12), which names who dropped it. One whose future is disposed first is cancelled: its `onCancel` callbacks run once, at once in live code and when the disposing segment commits in a persistent instance, so a disposal a crash discards cancels nothing.

**Weak references.** `WeakRef<T: Disposable>` refers to a value without holding it. Its `deref()` returns `T?`, which is `none` once the last holder has released the value. Its `disposed()` returns a `Future<Unit, Ista>` that resolves at that moment, already resolved if it has passed, and waiting on it holds nothing. `WeakRef(x)` gives the one weak reference to `x`, so two weak references are `==` exactly when they refer to the same value, also after it is disposed. Weak references aren't sendable.

**Disposing early.** To dispose something you hold before its block ends, `drop` it. A value is disposed only when its last holder releases it, so a disposed value is never observable. To stop something that other code may also need to reach, keep the only holder in a `Shared` and share that. Setting its value to `none` releases the holder, and everyone else then sees `none` rather than a disposed value:

```ista statements
const sub = new Shared<Future<Unit, Ista>?>{value: bus.subscribe(fn msg: show(msg))}
...
sub->value = none         # the subscription is disposed here
```

Code that copies the future out (`const f = sub->value`) becomes a holder itself, and keeps it alive.

**Graceful disposal.** A call that must clean up when it is disposed awaits its work in a `try` (§12): disposing the call stops it where it waits, and the handler is called with `Cancelled`.

```ista
import Inbox from '/std/inbox'

struct Job { id: Int }

fn process(job: Job): _ = job.id
fn flushPending(): return

ista async fn worker(jobs: Inbox<Job>):
    await try {
        while true:
            process(await jobs.receive())
    } catch fn(e): flushPending()        # e is Cancelled: this call is being disposed
```

- **Cleanup runs with the disposal.** Stopping the call releases its variables, running its `onExit` cleanups and the handler (after the work's own, §12), in the round after the values disposed together with its future. So a handler runs after the other values the block that let go of the call released, those made before the call included.
- **Disposal wins over a decided wait.** A call disposed after what it waits on was decided, but before it resumed, still stops: the handler runs, and the rest of the work doesn't.
- **Cleanup can't wait.** The handler is sync (§12), so it can't `await`, and its value reaches nobody.
- **Calls nothing can dispose.** An instance's root call, such as a started function, and a call that has already returned are never disposed, so their handlers never see `Cancelled`. The call a spawned instance awaits for its outcome (§17.1) is disposed only when the instance is terminated, so its cleanup runs then; when it returns, the instance finishes and disposes its outcome if that is disposable, as it does one its root returns.
- **Generic work.** A `try` whose work's outer form a type parameter decides fits no row (§12). Generic code cleans up with `onExit` and a flag instead:

```ista
ista async fn guarded<T>(work: ista async fn() -> T, release: ista fn()) -> T:
    let finished = false
    const cleanup = onExit {
        if not finished: release()
    }
    const value = await work()
    finished = true
    value
```

**Cleanup and concurrent work.** The prelude re-exports `holder`, `start` and `onExit` from `lifetimes` (§19.2). `const hold = holder()` creates a shareable owner. `hold job()` gives the holder the call as a trailing lambda (§6.5), which it makes at once, keeping its result through the holder’s callable-struct operator (§6.2). `hold start(job)` starts a zero-argument async function and keeps its future, as `hold start { … }` does a block. Each holder’s uses infer its mark (§7.1). Capturing or returning the holder extends its life. Releasing its last reference releases its contents, and simultaneous disposals follow reverse creation order.

`onExit { … }`, or `onExit f(x)`, returns a disposable `Deferred` whose release calls its trailing lambda (§6.5), which reads a captured variable when cleanup actually runs; a `const` declared before it keeps a value as it is now. Store it in a local or register it with a holder, as in `hold onExit f(x)`. The callback must give Unit and cannot await. It runs on normal exit or disposal at an await. A panic skips cleanup (§12).

```ista
struct Item { sku: String }
struct Reservation { item: Item }

fn reserve(item: Item) -> Reservation: Reservation{item: item}
fn release(reservation: Reservation): return
ista async fn ship(item: Item): return

ista async fn reserveAndShip(item: Item):
    const reservation = reserve(item)
    let shipped = false
    const cleanup = onExit {
        if not shipped:
            release(reservation)
    }
    await ship(item)
    shipped = true
```

**Example.** `processAll` keeps every job it starts in one holder, and disposes its inbox, and any job still running, as soon as it returns:

```ista
import Inbox from '/std/inbox'

struct Job { id: Int }
struct Outcome { id: Int }

ista async fn runJob(job: Job, results: Inbox<Outcome>): results.send(Outcome{id: job.id})

ista async fn processAll(jobs: Array<Job>) -> Array<Outcome>:
    const results = Inbox.create<Outcome>()
    const hold = holder()
    for job in jobs:
        hold runJob(job, results)       # runs concurrently until processAll returns
    let outcomes: Array<Outcome> = []
    while outcomes.length() < jobs.length():
        outcomes.push(await results.receive())
    outcomes
```

**No escape rule.** Because disposal follows holders, a future, slot or inbox may be returned or stored freely; doing so simply keeps it alive.
