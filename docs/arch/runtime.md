---
description: how the run executes compiled code — one Run per instance, the World they meet through, arrivals, segments and commits, seeds, outcome encoders, function slots (mocks), snapshots, the host runtime (start, activate, retry, terminate, inspect), holders and disposal; read before changing src/runtime, the snapshot format, or the prelude's futures, resolvers, waits and slots
owner: toolchain
status: active
applies_to: src/runtime, src/stdlib/prelude (async section)
last_verified: 2026-12-09
last_updated: 2026-12-25
tags: [runtime, run, snapshot, durability, lifetimes, futures]
---

# The run

Compiled code (docs/arch/codegen.md) runs on one runtime, `src/runtime/run/`, whatever host starts it:
`ista run`, `ista test`, a built module (`istalang/live`) or an embedding host. There is no
interpreter; a live run is a run that never commits.

## One run per instance

- Every instance is a `Run` (`run/run.ts`) of its own: its objects, ready queue, timers, transients,
  holders' counts, and the program's code instantiated over it (`function(rt)`, made once per
  program, `run/compiled/instantiation.ts`: a built module's, or compiled in process), so nothing one instance holds is ever another's. A run reads the program's run tables (docs/arch/definition.md, Run tables), never its Definition, and what only traces and messages read from the code's debug information, which a release build lacks (`Traces.nameOf`, docs/arch/codegen.md, Traces). A run's `instance` names it and says whether it is durable
  (ista) or the live run a host started.
- Runs meet only through a `World` (`run/instances/world.ts`): a call into a context, a spawn, a wait on an
  instance's end, each given the future it settles. What crosses is a sendable value, deep-copied
  (`copied`), so no composite is counted by two runs.
- **Arrivals.** Whatever reaches a run from outside (an answer, an end, a host's filling, a mock's
  answer from another instance) arrives as a turn of its own (`Arrivals.arrive(object, turn)`, `run/instances/arrivals.ts`), never
  inside another run's step. The turn names the object it acts on, and acts on it in whichever run
  of the instance it lands in: once a rerun replaced the run (below, `Arrivals.succeededBy`), on the object
  of the same id its snapshot read back. The world advances instances in the order their oldest
  waiting turns arrived across runs (`Arrivals.first`), so what settles first runs first (spec §15.1).
  At an instant timers come due, the instances' fire first and run to their commits, so what a
  context answers because of them reaches a live run before its own timers due then decide what
  waited on both (`DurableWorld.fireDue`).
- The one `World` is `host/durable-world.ts`, made from the one host binding (`host/binding.ts`:
  natives, clock, seed, store, reports, budget). The host runtime makes one per host call that runs
  code, bound to what that call gives (`HostEntry`: its externs, its budget laid over the runtime's
  field by field, each field checked), over the host's store (`host/entries/hosting.ts`); an
  activation's is scoped to one instance and what it spawns there. `startLive`
  (`runtime/program.ts`) runs over a memory store that ends with the start, a test's world
  (`testing/test-world.ts`) over its own, answering what the test asks. Every driver drives it with
  the one loop, `runUntil` (`host/world-driving.ts`).

## What the run does and what the prelude does

Decision 6 of the ir-first design gives the run primitives only (`run/run-primitives.ts`, the `run`
capability the prelude's natives call). A future is the run's object, a token that settles once
and then calls what the prelude keeps waiting on it (`_wait`): a call's, a host's filling, a
timer's (`time.at`; the timers due at one instant settle as one event, in the order set,
`run/executions/timers.ts`), a watch on a referent's disposal (`disposed()`, `Run.disposedOf`) or on another instance's end
(`run/instances/end-watches.ts`). Futures one event settles call what waits on them in its order
(`run/executions/settling.ts`). The other primitives are park and unpark of an execution, `_later` (enqueue a
closure call), weak references, cells, stopping a disposed call and, in a test build, function
slots, which the testing library makes its mocks of.
Everything above them is Istalang in the prelude:

- **Futures** are run objects carrying what waits on them as the prelude keeps it, a `_Waiters`
  record made as something first comes to wait (`_waitersMade`, the `_wait` primitive): the
  resolvers registered, in order, whether a case waiting on it lost, what runs each time something
  comes to wait (`_whenAwaited`) and what it keeps until it settles (`_keeps`). `onAwait` drops the
  resolvers registered before it that can't decide any more as it registers one (`_registeredOn`,
  `_pruned`, by `_standing`: pending, lost, withdrawn, or idle), and `_givenUp` reads a future a
  case lost on, with nothing left that may decide, as given up. The run calls the record's
  `arrived` as the future settles, each resolver deciding as `tryResolve` does, the first deciding,
  and its `disposed` as the future is disposed first, as code its disposal runs (§16), cancelling
  each and letting go at once of what it kept. An
  event calls its futures' records future by future in its order, each future's resolvers in
  registration order, deciding at once, so a race's losers take nothing. A `disposed()` watch's
  future, which nothing holds between two waits on it, is made anew once disposed (`watchFuture`). What the
  run's own listeners settle in turn (a mock's answer) settles together after the event
  (`Run.settleTogether`). A widened call's future follows the call's (prelude `_converted`, spec
  §6.4): a resolver registered on the call's future as no wait is (`_registeredOn`), reaching the
  follower weakly, settles it within the call's event, its value converted. It stands as the
  follower does (`Follows`): dropped once the follower is gone, idle while it is given up on, so
  the call's future is given up on with it. Each wait on the follower runs the call's future's
  `_whenAwaited` hooks (`_awaitedNow`), so a slot serves it where it stands; what runs them keeps
  the call's future until the follower settles, and lets go of it at once as the follower is
  disposed first, so the call stops as an unwidened one does. The call's future stays as it is
  for whatever else reaches it, with no execution between.
- **Resolvers** are shared structs of `decide` and their state, a `_Resolution<K>` (`state`,
  `cancels`, what it comes down to deciding: a wait's case, the resolver a `Resolver.at` one decides,
  a callback, or a follower, `Follows`), which takes no value: only what passes a value on is compiled per awaited type, the
  rest once per mode (ir-first B116). `resolve` panics on a second resolve; one resolved to no effect
  (state 4) stays cancellable.
- **Waits** (`_Wait`): `_caseResolver` decides the wait and unparks the call, reaching the wait
  weakly; the wait's call holds the futures its cases' chains are registered on until the wait is
  let go of (`_awaiting`, `Execution.awaiting`, spec §16), a hold the run keeps since no value could
  without a cycle the analysis of lifetimes refuses. A trace reads the same holds for the calls
  awaiting the outermost one running (`Executions.awaitChain`, spec §12), so no caller link is
  written per call and a segment run again from its snapshot reads the same chain. `_parking`, emitted before every `park`, marks
  every case known; losers are cancelled once the wait is decided and its
  cases known (`_losersCancelled`). A `select` with `else` (`_decided`) takes back its call's resume
  (`_stayRunning`) and *withdraws* its cases, so it gives up on nothing.
- **Slots** are shared structs: `contents: Array<T>` (one item while full) and one queue of
  operations holding their futures weakly, so an operation its holders let go of leaves the queue;
  a waiting put's value sits in an `_Offer` its future alone holds, the queue reaching it weakly,
  so the value goes as the put settles or is let go of, a `select`'s loser included (spec §16, §15.4);
  one given up on (every case awaiting it lost) is passed over, and served where it stands once
  awaited again (`_whenAwaited`). A take is served only while something waiting on it may still
  take its value (`_taken`: a resolver that may decide, or a call into the instance waiting on it,
  `_followed`), so a
  take nothing waits on keeps its place, and one only a losing case waited on consumes nothing
  (§15.4), whichever operation serves the slot meanwhile.
  Reads at the head are one event and a take after them the next, so a `select` the reads decide
  has cancelled a losing take before it is reached. `put`, `take` and `read` carry `@Keeps` (below).
- **Instance ends** cross as a plain `(Array<R>, String, String)` ending; `Instance.result()` and
  `runtime._ended` are Istalang wrappers making the `Result`. No native builds an optional, a
  `Result` or an enum: natives speak primitives (decision 8; `stdlib/values/results.ts`).
- **Outcome encoders.** An `Instance<T>` type entry carries `encoder`, the entry of `T`'s codec
  writing it, where one does (lowering's type table). An instance spawned as one calls it, in the
  instance, as its root returns (`rootInvocation`), so it ends `finished` with its outcome and that
  outcome's JSON (`encoded`, plain JSON as a host reads it, so a snapshot persists it in JSON's own
  levels, not the two a `Json` value takes for each), or panics if encoding panics or the outcome
  is too deep to persist. `outcomeText` writes `encoded` as JSON text, and a plain outcome's text
  where there is none.

`@Keeps` stands on a std function with a body when its body calls code the lifetime analysis can't
follow (closures held in a resolver; a slot's queue read back through weak references): callers read
it as a native, with exactly the summary its extern predecessor had (spec §5.5).

**Fuel** (`run/executions/fuel.ts`, §14 *Budgets*) is the run's: compiled code counts it down
(docs/arch/codegen.md); each native's call spends a unit and the cost its table entry declares
(`natives/costs.ts`), charged in `bindNatives`; a collection change spends what it adds and moves
(`changesOf`); a copy-on-write the parts it copies; `==` and a map key's hashing the steps they
walk, through the run's charging view of the program's `ValueSemantics` (`charging`), which shares
its tables; and string `+` the shorter part (`Fuel.concat`). The world refills it where a step starts: a resident's
segment (`Resident.beginSegment`) or a live run's drive. Without a budget it hands out chunks, so the
check costs the same either way. A host's `Budget` also caps a committed snapshot's UTF-8 bytes, which
`commit` checks as it checks depth.

## Holders and disposal (`run/holders/lifetimes/index.ts`)

- Lowering places every hold and let-go; the run only counts and acts. **Counted** values, every
  heap value but what lives behind a seam (proposal 25B, rule 3), are counted per holder: a run
  object on itself (counted where its type reaches a disposable), a composite node on a private
  field every constructor reserves (`definition/values/builders.ts`). A write changes a node
  in place only while it has one holder, else copies it (`owned`); **plain** values are passed over.
- A node losing its last holder releases its parts, so counts stay exact. **Pinned** holders never
  let go: the constant pool, the instances' closures and the JSON a run wrote (`written`), so a
  constant is never changed in place (`let p = ORIGIN; p.x = 1` copies). What a run kept as an
  instance's outcome is a copy no count sees, since a disposal finishing the run may change what it
  no longer counts as held.
- What loses its last holder is disposed in rounds, newest object first; what a disposed value held
  loses its holder in the next round. Code a disposal runs, a declared `dispose` or a `Deferred`'s
  function, is collected `apart` from the round disposing it, each let-go as it happens, so before
  its value is gone (spec §16) and a `select`'s losers before its winning case's body (§15.4).
- Disposal is final: an object is marked disposed as its round takes it, and a snapshot keeps the
  mark, so no later hold counts on it, a mock recording its `dispose` call included (§18), and it
  is never disposed twice.
- A native's result, a value crossing in from another instance or the host, and what a snapshot
  reads back are `adopt`ed by what receives it: the call it is passed to, or the future it settles
  (`Run.settleArrived`, the one way a value from outside settles one): a node just built (held by
  none) is held once and holds its parts in turn; anything held already, a part of an argument, is held once more. A run object is counted
  where it was made counted (`RunObject.counted`): a future, a host's resource and a variable's
  cell always, a call's handle and a weak reference never, a shared struct's cell where its type
  reaches a disposable. One storing an item
  through `&` (`push`, `setEntry`, ...) holds it first, so the item, even read from the place it
  changes, keeps its value. What a native removes through `&`
  (`pop`, `splice`, a map entry deleted or replaced) is handed to its call: its result takes the
  collection's holder over where it holds the value, the rest is let go of as it returns.
- A lend (`run/holders/lifetimes/lends.ts`, `run/compiled/places.ts`; proposal 25B, rule 7) is a
  reference to an element holding the containers on its path below the lend it was made from, on
  the run's stack of lends, which indexes the holds by node. Neither its opening nor a write
  through any reference counts those holds on the nodes above that reference's place, and such a
  write moves them to a container it copies; any other write counts them, so a missed write copies
  or replaces a held container and breaks the lends holding it, and the next access through a
  broken lend, or one made from it, or its end, panics. A termination unwinding past open lends
  ends them unchecked, innermost first.
- A test may run every write copying (`HolderTestMode.copiesEveryWrite`), which keeps value semantics
  whatever the counts say, be told of each copy, or audit every count at each commit against what
  holds it (`host/instances/snapshot/count-audit.ts`).
- A test build checks copies' causes (`HolderTestMode.checksCopyCauses`, set by every test world;
  `run/holders/lifetimes/copy-causes.ts`; spec §18): `clone` (`Lifetimes.cloned`) gives its holder
  a copy of the value's nodes, handles still shared, so no node is shared through a `clone`, and a
  write copying an `Array` or `Map`, a pinned one's included, panics.
- An async call holds what it was given for a parameter it borrows until it ends
  (`Execution.given`); one it owns, its call handed over, its frame's register holds.
- A call hands an argument over to a `mut` or `esc` parameter its callee owns (proposal 25B,
  rule 3; run tables' `owns`). Through a function value (`Run.callValue`), the callee's entry
  decides: one it owns that the call didn't hand over is held for it, and one it borrows that the
  call handed over (an extern's, or a function doing less than its type says) is let go of once
  the call returns. An entry owning a parameter never takes the direct path
  (`Run.directArities`).
- A disposed call stops where it waits, runs no code of its own, and its frame lets go in the round
  after, its `onExit` cleanups (a pending `try`'s handler among them) running then; an ended call is
  never readied again.
- An instance finishes in the segment its root returns in (`Run.finish`): readied calls dropped,
  what holds the outcome and the calls into it still running let go of together, each call nothing
  else holds stopping; then its context constants, last made first, each disposed before the next,
  a call one holds stopping as it goes; last, newest first, the calls still suspended, held by each
  other or started by a cleanup, so a finished run keeps no call; a read of a constant let go of
  panicking (`run/instances/context-constants.ts`); a disposal panicking there ends the instance
  panicked where it stands, its termination stopping the rest. A terminated one finishes the same
  way, from where it stood before its failed segment.
- A weak reference refers to nothing from the moment its referent's last holder lets go, before its
  disposal in that round (`referentOf`, `run/holders/weak-references.ts`).

## Segments and commits (`host/durable-world.ts`)

- A durable instance is **resident** while the world holds it. A segment starts with what wakes it
  (a call into it, its spawn, a due timer, another instance's end) and ends at every park (each
  await commits, spec §15.1) or when nothing is ready. Its clock reads the time the segment started.
- At the commit the instance is written to the store (`snapshotOf`); a write the store fails
  commits nothing, the instance read back as it last committed. Then what it did to others
  leaves it: answers to callers, the instances it spawned (made only now, so a discarded segment
  spawns nothing), its end told to watchers, its log records (to the host's reports, or to the
  `Advanced` of a host call advancing it). A panicked segment never happened (spec §14): it commits
  the instance as it stood before, and its end alone leaves it, the calls still waiting hearing
  its panic. A panic unwinds to the run's outermost guarded call (`run/executions/panic-guard.ts`), even from an
  async call started within another, so no code of the instance runs past it, a host extern call
  included.
- **Inputs.** What starts a segment and every turn it takes as it runs is an input of it
  (`Run.onArrivalTaken` into `Resident.inputs`), which a segment run again applies again. A call
  made into it after a call parked still starts before the commit, which can't keep it
  (`ReadyQueue.nextInvocation`).
- **Crash at every await** (spec §18): before committing, the segment runs again from the same
  inputs on the instance as it last committed, read back, as a restart's is, into a fresh run of
  the program bound to its Definition's hash (a test binds a second build), which takes the instance
  over (`Arrivals.succeededBy`: what arrives later lands there), and stops at its first park, as the first
  run did; that run commits and the first run's effects never leave. Calls running across the rerun
  are answered as the world answered them at the last commit (`Resident.callsAtCommit`); an instance
  read from the store answers a host's call from what its snapshot keeps of it, any other no one,
  and a panicked one none, its panic having answered each (`readBackCalls`).
- **Random source** (spec §19.2 `random`): each instance has a seed of its own, derived from the
  host's `seed` and what the instance is (`instanceSeed`, each kind under a prefix of its own): a
  context's from its key; a live run's, never persisted, from its name and the count of live runs
  the host started before it (`host/live-runs/index.ts`), so the usual `main` and the context named
  after it (`runtime.id()`) draw apart, and so do two starts under one name; a spawned instance's
  a draw of its parent's (drawn as it spawns, so a rerun spawns it alike). A test's host seed is
  made from its title. Its snapshot keeps the seed and the draws made, so a
  segment run again draws the same values.
- **A panic** commits the instance as it stood before the failed segment, with the panic, the time
  the segment started and the call that started it, if one did (`replay`): its spawn's, or a call
  into it. A panic no caller hears is reported to the host (`HostReports.panicked`): a call let go
  of hears none (`Invocation.hears`).
- **Too deep to persist** (spec §14): a value nesting past `maximumDepth` panics the instance at the
  await that would commit it, named by the call that parked last.
- Extern constants are read once per instance and kept as its context constants (spec §17.2).

## Function slots (`run/instances/slots.ts`, `run/instances/held-calls/`)

In a Definition built to run tests (spec §18), the run's one mocking primitive: a function value
bound to a function-table entry's slot runs in place of the entry's calls. The testing library
makes its mocks of it (testing.ista): `mock` binds a replacement recording its calls, a `Mock`'s
`dispose` unbinds it, and `calls()` reads what it recorded, all Istalang.

- An instance's bindings (`Slots`) stack per entry: the newest wins, and unbinding one, in any
  order, brings back the one before. The snapshot keeps them (`bindings`), each function held by
  its binding.
- A call reaches the binding its instance holds, else the nearest one an instance it was spawned
  from holds (`World.runOf`). A code entry asks at its `rebound` instruction, past its prologue, with
  every parameter's value; a native is asked as its extern is called. The function an invocation
  starts with is never rebound; a widened one is the function its `wrapping` entry wraps.
- The holder runs the bound function, as a call of its own when another instance asks
  (`calledIn`, `Executions.asCall`): an input of the holder's segment (`World.callIn`), so its
  segment run again answers it again. The caller's segment run again calls again, as a host's
  extern is called again (spec §14). A host value crosses as its host's JSON and arrives as the
  caller's resource, which the caller alone disposes; other values pass as they are within one
  instance, and only sendable ones cross between two, copied.
- An async replacement's future is answered as a call into the holder is (`Invocation`), so the
  holder's run read back from a snapshot answers it alike (`Invocation.readBack`); one of the
  caller's follows it, which a run of the caller read back in its stead takes over
  (`HeldCalls.succeededBy`). Across instances the holder serves a take it gave only while the
  caller's code waits on its follower so that it may take (`_taken`, read by the caller's run once
  it has run what it had ready, and sent, whenever it changes, as an input of the holder's segment
  leaving at the caller's commit, `World.whenCommitted`); it lets go of its future once it settles
  or once the caller lets go of its own, so a mocked receive losing a `select` takes nothing.

## Snapshots (`host/instances/snapshot/`)

- `format.ts`: the persisted shape. Objects by id (cells; futures, a pending one with what waits
  on it, `waiting`, as the prelude keeps it; executions; calls that ended, which a handle may
  outlive and which keep no frame; weak references; resources; mocks), none saying whether its
  holders are counted, which the program reading it derives from its types (`Cell`); a node reached more than once (two holders, or a holder and a borrow) as an
  object of its own, `node`, under an id past the serial, every value naming it as a handle; any
  other value as a tree, with run objects as handles; frames as data (function, the
  label of the `park` it stands at, the registers that park keeps, in its `keeps` order, the rest
  read back empty, where a register may hold a `&` reference), each execution with the
  transients' cells it kept where it started, each by instance (an entry or a dictionary) and the
  transient's key (its frame's own shares are its transient registers); live executions, timers, watches of other instances' ends, the ready queue,
  the running invocations (the spawned one `root`), context constants, the serial, the seed and
  draws, spawned count, the outcome's encoder (a closure), options and status (a finished one with its outcome
  and, where encoded, its JSON).
- `write.ts`: a root walk from what the instance keeps, twice: a first pass tallies how often each
  node is reached, the second writes. Holders are not written. A weak
  reference whose `disposed()` was asked for is written with its target, though nothing names it.
- `holdings.ts`: what holds what, the one statement of it, which restoring and the count audit read.
- `restore.ts`: objects made first, then filled; every holder counted again as the writing run
  counted it (`Lifetimes.adopt`, holdings.ts), so a node shared before a commit is one node
  after it, and a write copies it as it would have. The root invocation ends the instance again as
  it returns; any other is re-answered from the resident's last commit, or dropped when its caller
  is gone. A snapshot naming an object it doesn't hold is refused (`snapshotMismatch`), as is an
  unknown format version or shape (`FormatError`), before anything of it resumes.

### In another program (`host/programs/translation/`)

An instance runs its own program while the store can (`host/programs/deployed-programs.ts`): the one deployed,
or the Definition kept. Once it can't, as when a built module was replaced, the program the host
activates or starts reads its snapshot by the older one's legend (definition.md, "Legend"), or the
one deployed last, for a host call naming none (`KnownPrograms.runs`, asked alone by `programOf`). A
snapshot another program runs is `translated` into its terms.

- `plan.ts`: how two legends meet, kept per pair. An instance by its key, one of several sharing an
  entry with no dictionary only where all of them still do (a function value of such an entry is
  one a translation left there: code making one gives each instance its dictionary); a closure's captures and a row's fields by name, each of
  the same type; a type by its key.
- `values.ts`, `frames.ts`, `index.ts`: the walk. A frame moves only to a function of an equal
  fingerprint, at the same site, its registers by keep key. A field no more is let go of; one added is
  what its declaration computes, else `none` where its type admits it. Objects keep their ids, so what
  was shared still is. Each field of the format is stated (`allOf`), so one added later fails to
  compile here until it says how it is read. A type that came to reach a disposable, or no longer
  does, needs nothing: its holders are counted by the running program's types.
- `settle.ts`: what only code can finish, in a run of the instance's own that reaches no other: the
  fields declarations compute, each as something first reads it, so a default sees what another
  fills and two reading each other are refused; a map's keys told apart again where their type lost a
  field, refused where two are equal; then disposing what a dropped field held. The instance is then written
  at once, so neither happens twice, but for a crash between the two; the log records they wrote leave
  with it, to the host call reading it or the host's reports, as a segment's do.
- **Read only for how it ended,** an instance a world doesn't run is translated no further than its
  status (`readEnd`): nothing else it holds refuses whoever watches it, or is disposed. Its outcome's defaults are
  computed at each such read, and what they log is dropped.
- **Refused whole** (`untranslatable`): whatever has no counterpart, all of it named in one message,
  or a default or disposal that panics. The store keeps the older snapshot. A panicked instance is terminated all the same
  (`Residents.heldToEnd`): read for how it panicked alone, so nothing it held is disposed, and what
  an extern holds for it is the host's to release.

## The host runtime (`host/`)

- `index.ts`: `createRuntime(binding)`, a binding without externs, gives `deploy`, `retry`,
  `terminate`, `inspect` and `programOf`. A program's identity is a Definition's or a built module's
  alike (definition.md, "Legend"); a Definition is read, validated and compiled in process
  once per identity and written to the store under it, and a built module (`istalang/live`'s
  `compiled`) is taken as it is, known until the runtime ends. Either's legend is written too.
- **A world per host call** (`hosting.ts`): each call that runs code runs in a world of its own over
  the shared store, bound to the externs it gives, so nothing of it outlives the call but what it
  committed. Which call runs an instance when is the host's to serialize.
- **Host turns** (`entries/host-turns.ts`): a world's work runs synchronously to its end once begun, and a
  host's extern runs inside it. So every host call that runs code starts on a turn of its own, one
  an extern makes included.
- `activation.ts`: `DeployedProgram.activate(context, {call?, now?, signal?, externs?, budget?})` runs one
  instance in a world scoped to it until all of it waits, what it spawns there included. A host's
  call into it (`instances/calls-into.ts` `fromHost`) persists its id and its start's encoder with
  the invocation (`Invocation.host`), so whichever world holds the instance as the call ends reports
  its answer (`instances/host-answers.ts`). Its jobs are served by the program's own job loop, in a
  live run over a runtime the activation opens (`OpenRuntimes.serving`) and closes, whose calls into
  the instance are withdrawn as the loop stops (`Invocations.withdraw`), so no instance waits on a
  loop gone. Its commits are written to the store as one batch as it ends. Its result adds to
  `Advanced` the answers, where the instance waits, and the instances that ended (`ended`).
- **Effect keys** (`run/capabilities.ts`): an instance's extern call draws one, its name and the
  call's place among its draws, so a segment run again keys its calls alike (`HostCall.effect`).
- `programs.ts`: `DeployedProgram.start(name, {function?, arguments?, crashEveryAwait?, externs?, budget?})`
  runs a live run named `name` (what `runtime.id()` reads). Its start entry decodes the arguments and calls
  the root without awaiting; the start's encoder, its outcome type's codec, runs the moment the
  root's outcome settles, and the live run finishes then: readied work never runs, suspended calls
  stop (spec §18). The instances it reached go on as far as they can without waiting.
- **Runtimes over the store** (`host/live-runs/open-runtimes.ts`, spec §17.1): opening the first one resumes the
  store's work, every instance stored there that hasn't ended read back for the world to run on, a
  scoped world's own alone.
  The earliest one open serves the jobs (`runtime._served`) of every instance running its live
  code's program that began since: running then, made since, or run again by a retry, whose panic
  ended the loop serving it. A `_Runtime` is a resource whose disposal is the runtime's own
  (`Resource.release`): it closes the runtime, and the next earliest serves. The instances' timers
  fire only while a runtime is open, or in a test's world, which drives its own; what is ready
  without waiting runs regardless, a call made through a runtime since closed included. `open`
  settles once the work it resumed ran what it had due by then (`OpenRuntimes.letOpenersGoOn`), a
  timer that came due while none was open included.
- `retry` restores a panicked instance as it stood before its failed segment and runs it again at
  the time it first started, replaying the call that started it (answering nobody: its caller heard
  the panic); what reaches it in between, a later call or the job loop's, writes nothing, so its last commit
  still says what failed (`instances/commits.ts`); `terminate` disposes what it held
  then, a `dispose` that panics stopping none of the others (`Lifetimes.disposingPastPanics`), and
  commits it holding nothing, as happens at once to an isolated instance
  (`runtime.isolate`, `terminatesOnPanic`, kept in its snapshot) whose segment panics
  (`instances/recovery.ts`); `inspect` and `programOf` read the last commit, running nothing
  (`entries/standing.ts`): state (a finished one with its outcome's JSON, where encoded), and
  where each parked execution waits (`parkedAt`: function, waypoint, source location).
- A live run nothing retries: as one ends (`LiveRuns.ended`), what it still awaits of its host is cancelled, so an
  answer on its way is refused, and the host values it still holds are released (`holders/disposal.ts`
  `letGoOfHost`), which only a panic, freezing the calls that had them, leaves any of. A host failing to release one
  is told of both failures. Rejected: disposing all it held, since a call a panic unwound through isn't parked, so it can't be stopped.
- **Residents** (`instances/residents.ts`): made new or read back from the store; watching one the
  store lacks that no spawn is making is refused, never a wait that can't end.
