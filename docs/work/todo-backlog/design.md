---
description: the state the todo-backlog task leaves — each TODO.md issue, the batch it is fixed in, and what is true once it is — read before building or examining any of its phases
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, design]
---

# todo-backlog: design

The 33 open items of `TODO.md` checked on main `a8302d1880` (evidence, repro programs and
causes: `research/*.md`; a "TODO line" there is the line before the cleanup), and the rows of
`docs/work/tracker.md` that are a copy of one or sit in the same code (their tracker id is given;
they were read, not re-run: each phase reproduces its rows first and reports one that no longer
holds). Each has an id here; phases and tests name issues by id. An issue is done when its
sentence under "Then" is true, a test that was red before the fix holds it, and its line is gone
from `TODO.md` or its row from the tracker.

Rules for every fix:

- **Red first.** A test reproducing the issue fails before the fix. A language-level one (`.ista`
  in, diagnostics or a run value out) is a conformance case under the spec section stating the
  rule; the rest sit beside their code.
- **The cause, not the instance.** Where research names a cause wider than the reported program
  (K2, R3, C5, T2), the fix and its tests cover the family.
- **No compatibility.** No users: formats, fingerprints and names move freely, once per phase.
- **Nothing new beside something old.** A fix that needs a helper reads `docs/reuse/` first; a new
  reusable unit gets its line there in the same commit.

## P1 · Copy rule (spec 7.2)

| Id | Issue | Then |
|---|---|---|
| K1 | a second keep of one value through another holder (`let grid = [row]`, `grid.push(row)`) checks clean and panics in `ista test` | 5232 is reported wherever a variable's whole value is kept twice with no clone, whatever made each holder (literal, call, variable, state); parts are K7 |
| K2 | a temporary passed by `&` is copied into a new cell while its register still holds it (`lowering/flow/places`, `referenceOf`); seen as a map literal building a user type | the temporary moves into the cell: no copy in the IR, in a test build or any other |
| K3 | false 5231 on reading an `Int` field of a shared struct through `->` | reading a field whose type never copies raises no copy event |

One meaning of "kept" serves K1 and whatever K3 needs: `kept-twice.ts` and the copy events share
the holder identity, they do not each derive one.

## P2 · Endless instantiation (5111)

| Id | Issue | Then |
|---|---|---|
| E1 | a constant's call into an endless instantiation overflows the stack in the side lowering | 5111, from the same rule `UsedCode` asks for a build, asked before a side program is lowered |
| E2 | `check` accepts a cycle whose growing edge and closing edge are in different modules; a build refuses it | `check` reports 5111 on the module that closes the cycle; `check` and build agree on every program the build uses (a cycle in code no start reaches is `check`'s alone) |

One expansion rule with one question ("does this set of functions grow endlessly"), asked by the
module check, the constant evaluator and the build. No second cycle finder.

## P12 · Endless instantiation through `any`

| Id | Issue | Then |
|---|---|---|
| E3 | found by P2's QA, the same on main: a generic requirement called through `any(Trait)` has no edge to the witnesses it dispatches to, so no asker sees the cycle: `check` is clean and lowering overflows (as a constant, `check` overflows). Program in the tracker row P2 files | 5111 under `check` and build alike |

The reach rule records no conversion into `any`. The edge is made where a value is converted into
`any(Trait)`, as a constraint's witness edge is made at the call choosing it, so a module's check
stays lazy; the phase confirms that choice against the code first and comes back if it doesn't hold.

## P3 · Lifetimes analysis

| Id | Issue | Then |
|---|---|---|
| L1 | a trace has two shapes, `Trace` (`via.ts`) and sets of `TraceSource` (`traced-row.ts`), with a converter each way | one shape, the set of sources; `sourcesOf` and `traceOf` are gone |
| L2 | `readThrough` and `readMovedOut` hand reads on a pair at a time, so node numbering can lose one | both take everything, then hand on, as `#contained` does; a property test shows the result does not depend on node order |
| L3 | a straight chain of ~300 functions (200 with `&` parameters) overflows the stack in `grain-run.ts`; past 600, in `foundation/structures/graphs/closed-sets.ts` | a chain of 5,000 checks; neither walk recurses per callee |
| L4 | tracker P68: `componentIn` walks reachability and components from each declaration, O(n²) on a chain | one pass shared across declarations; the same change that makes L3's second walk iterative |

Order inside the phase: L1 (structural, no result changes), L2 (its own commit, results may
change), L3. The deep walks reuse the graph structures of `docs/reuse/structures-and-invariants.md`.

## P4 · Resolution and messages

| Id | Issue | Then |
|---|---|---|
| C1 | a requirement whose own type parameter is bounded by a trait naming `Self` can't be met (5101) | the witness's parameter bounds are compared after `Self` is mapped |
| C2 | `it()` where `it` is a function: 5103; `(it)()` compiles | a bare call of a name resolves a visible value of function type, the implicit `it` included |
| C3 | a suite function whose test title interpolates an `Int` gets 5951 | the suite rule refuses host externs and handles, not std natives (`Int.toString`, `Float.toString`) |
| C4 | `drop` on a future parameter advises `mut` or `esc`, both refused for a future | 5705 offers only words the parameter's type takes |
| C5 | 5214 for a function that exists but isn't imported (an instance function, a trait's function on a union) and 5100 for `Err("text")` on `Result<Int>` don't say what to write | 5214 names the import that brings the function in; `Err`/`Ok` infer their missing argument from the expected type, or the message names the annotation to write |

| C6 | tracker F19, its message half: a `for` over a union of iterables reports 5100 asking for type arguments nobody can write | it says the union's members don't agree on one `Iterable` |

## P5 · Tools at their edges

| Id | Issue | Then |
|---|---|---|
| T1 | `ista fmt` throws on a body-less `shape` followed by a comment at the end of the file | every comment is printed: a fast-check property formats declarations with comments at every position |
| T2 | `ista fmt` on a std source of this repository targets `std:<name>` (tracker B921, the same issue) | `fmt` reads and writes the file it was given; `prelude.ista` and `json.ista` are canonical |
| T3 | `ista run` stays alive until the timer that lost a `select` ends | the losing wait is cancelled (`Clock.until`'s `cancelled`); the process ends with the result |
| T4 | `LiveProgram.start` with `function: undefined` starts `main` | a `function` key that is present and undefined is refused as an unknown key; only an absent key means `main` |
| T5 | a host type's `dispose` no mock replaces panics in a test | it does nothing (spec 18); `unmockedDispose` asserts the instance's result |
| T6 | `checkExamples` runs no constant calls (5974) | documentation examples are checked with a side runner, as a build checks them |
| T7 | `describeModule` says neither which public module owns a declaration nor whether it is an operator | it says both; `scripts/skill-std.ts` and `std-pages.ts` read them |
| T8 | the skill bench report prints one rate per model | tuning and held-out rates are printed apart, as the README quotes them |

| T9 | tracker B300: an end-of-line comment moves when the formatter breaks or joins its line (a struct turned to block form, a one-statement body joined), so formatting twice differs | a comment stays on the construct it was written after; a sampled property holds that formatting twice gives the same text, each found case pinned; comment positions not sampled are a tracker row (families that predate this task remain) |

T1 and T9 are one fix in comment placement, not two.

## P6 · Persisted identity

| Id | Issue | Then |
|---|---|---|
| S1 | a fingerprint covers an `implements` clause | the clause is left out of a declaration's fingerprinted code; the `it.fails` is a plain `it`; `withoutFingerprints` is gone |
| S2 | a saved closure of a function several instances share doesn't say which instance it is | every class of several members carries a dictionary, so a closure names its own instance through it; `sharing`, `carryingOf` and the several-members rule of `translation/plan.ts` are gone; a build that dropped another instance still takes the snapshot |

| S3 | tracker B923: a local function in a struct or variant field's default crashes `ista run` ("is keyed outside its own overload set", `rules/durable-keys`) | it runs; its key is that of a local function anywhere else |
| S4 | tracker Q224 | stale: fixed on main by 362169ba16; the row is deleted |

S1 moves fingerprints once; S2 moves the Definition format once and costs the supplier release
module about 1.35% raw (+7.3K), taken for the code it deletes: the release-size limits move with
the measurement.

## P7 · Hosting

| Id | Issue | Then |
|---|---|---|
| H1 | the host's loop (activate, take turns, wake) is hand-written three times | `istalang/host` ships it; the shop's `host.mjs`, its `remote.mjs` and `examples/hosted-app/host/executor/` use it; `how-to/node-host` shows a host of a few lines |
| H2 | one order the newest build can't take over stops the shop server from starting | the host reports it and starts the others; `frozen()` and `versions()` list it instead of throwing |
| H3 | the shop answers a payment for a terminated order "is frozen. Send this again later." | it says the order has ended |
| H4 | every restartable `main` writes `ista const running = f()` and an `ista async fn outcome()` around it | one std function starts named work or rejoins it; the 11 files holding the idiom use it (D3: `runtime.once(name) f(…)`) |
| H5 | four copies of "run the built `ista`" in `website/programs/` tests, two more in `examples/` | all six use one kit beside `builtCli()` |

| H6 | tracker Q78: `HostBinding` isn't exported, so a host can't name `createRuntime`'s parameter | exported where `istalang/host` needs it named |
| H7 | tracker B7: the package exports no store for `createRuntime` | check first: `package.json` exports `store` today; delete the row if that closes it, else export what is missing |

`istalang/host` is a layer over `runtime/host`, with no Node built-in it doesn't need (the store
and the clock come in as seams, as `live/` takes them). H2's behaviour is the package's, so the
shop gets it by using it.

## P8 · Test tiers

| Id | Issue | Then |
|---|---|---|
| V1 | a quick-suite worker can run out of heap and die with its file unfinished while the report counts 0 failed | a worker that dies fails the run; the suite's peak heap is measured and bounded |
| V2 | the slow suite doesn't fit its 600 s limit | measured on main first; `npm run verify` passes in one go on this machine |

| V3 | tracker B269: a herd worktree has no `node_modules` of its own, so FormBuilder there runs the main checkout's `dist` and biome's type-aware rules go silent | a worktree's tests and lint run its own code: FormBuilder resolves `istalang` to its own checkout, or `herd`'s worktree gets an install; verify in a worktree fails on a change only that worktree holds |
| V4 | tracker B917: hosted-app's slow tests build their apps in 95-180 s in their hooks and time out unless run serially | they fit their limits inside `verify`; tracker P76 (`checkClashes` is ~70% of each hosted-app check) is the likely lever, taken here only if the measurement says so |

V3 comes first: every phase of this task works in such a worktree. Measure before changing anything else: the entries' timings predate six speed-ups on main. Two perf
commits sit unmerged in `.work/red-main` (`09134415db`, `a373be0b49`): evaluate them before
writing new ones.

## P9 · If without else

| Id | Issue | Then |
|---|---|---|
| G1 | `if full: items.pop()` is refused (5006), `for …: items.pop()` isn't | an `if` without `else` in statement position drops its body's value; in value position it stays 5006 (D1a) |
| G2 | `runtime.delegate charge(order.id, order.total)` captures the whole `order` | capture stays per variable; 5180 also offers reading the fields first when only fields are read (D2a) |

## P10 · The name

| Id | Issue | Then |
|---|---|---|
| N1 | the tools and the repository's docs say "Istalang" | they say "Ista": tool output, `package.json`, docs, comments (250 lines, 122 files) |
| N2 | the npm package is `istalang` | it is `ista`: `package.json`, the import `built-module.ts` writes, `examples/`, the skill bench, `docs/arch/`; `website/package.json` drops `"istalang": "file:.."` |

Left as they are, and nothing else: the domain `istalang.com`; the organisation in
`github.com/istalang/`; the checkout's folder path where old research briefs quote it;
`website/WRITING.md`'s two sentences stating the rule; `wrangler.jsonc`'s project name (renaming it
deploys a new Cloudflare project: the human's act); `docs/work/done/` and this task's own folder.

N2 moves the persisted format names with the package (`ista-definition`, `-snapshot`, `-legend`,
`-run-tables`, `-program-keys`, `-interface`, the avro logical types): nothing written under the
old names is read, and no reader of the old names is kept.

Last and alone: it touches every folder. The GitHub repository is already `istalang/ista` (the old path redirects): the phase changes
the paths that name it and the checkout's remote.

## P11 · Copies through closures and handles (spec 7.2)

| Id | Issue | Then |
|---|---|---|
| K4 | tracker B920: a value a function value read out of a handle's state (`read()`, `call(fn(): b->order)`) is missed by the copy demands; a test build panics | 5230 |
| K5 | tracker B918: the same through a function that calls the function it was given inside a closure of its own (`tracked`, `untracked`) | 5230, without the 5180 on FormBuilder's `Form.validate` the prototype raised |
| K6 | tracker B919: the same for a value read out of a handle held in a struct and held while code runs unseen | 5230; std and the examples get the `clone`s it asks for (about 60 in the prototype) |
| K7 | found by P1's QA, the same on main: a *part* of a value kept twice is missed (`[s.xs, s.xs]`, `grid.push(s.xs)` after `[s.xs]`, `rows[0]` twice, a tuple's part, `grid.push(grid[0])`, `(s, s.xs)`) | 5232: a kept value is named by its variable and path, a whole and its part clash, elements at different keys stay apart |
| K8 | found by P1's QA: the second keep made by a local function value taking the holder by `&` (`keep(&grid, row)`) is missed | 5232 |

K7 and K8 are pinned as `it.fails` in `src/runtime/testing/kept-twice.test.ts`: the phase makes them plain.

As built, each "Then" above holds for the shapes its issue names and those P11's examiners added,
not for every program: a read of state through a function value the body can't name (in a
collection, a handle's state, a call's result, one of two branches', behind an `any`) is tracker
B928; a second keep through a loop inside a loop, a loop over a call's result, a spread beside a
loop or a capturing closure handed on is B929 and B930; a `clone` asked where a getter gives a
part of its argument is B927. Their roots are Q254 (a function value is no node) and Q255 (a
value kept twice is found by names, and the unnamed counts as not kept).

Same family as K1 (a program that checks clean and panics in a test build), deeper in the lifetime
summaries; the three conformance files exist and are named in the tracker rows, the prototype is
in `docs/work/done/inferred-contexts/research/5230-through-closures/`. After P1 and P3, which
change the code it builds on (D5: in this task).

## P13 · Debts

What the task made is paid in it; what it found goes to the tracker, the one place open work
lives after the task's folder moves to `done/`. `debts.md` ends with no open line.

## Decisions (the human's, 2026-12-25: every recommendation below taken)

**D1 · `if` without `else` (G1).** Today `if c: xs.pop()` is error 5006 because `pop` gives a
value, while `for …: xs.pop()` and a bare `xs.pop()` drop theirs silently.

```
if full: items.pop()        # 5006 today
for _ in 0..3: items.pop()  # fine today
```

- (a) *Recommended:* an `if` without `else` in statement position drops its body's value, as a
  loop body and a bare call do. In value position (`const x = if c: 1`) it stays 5006. Least
  surprise: Python, JS, Go, Kotlin and Swift all accept it. Cost: the spec sentence, `control.ts`,
  four conformance files.
- (b) Refuse it in loops too (Rust's rule). Consistent, but refuses much code that reads fine.
- (c) Leave as is.

**D2 · Capturing fields (G2).** `runtime.delegate charge(order.id, order.total)` captures `order`
whole, so an order holding a list needs `esc order`.

- (a) *Recommended:* keep capture per variable; make 5180 say the third way out when only fields
  are read: "or read the fields first: `const id = order.id`". Message only, a few lines.
- (b) Capture only the fields read. Removes the surprise, but capture, flow, frames and the spec
  all learn a second shape of capture (8-15 files), against "conservative and simple".

**D3 · Start or rejoin (H4).** A function of `/std/runtime`; the name and the shape are yours.
Proposed: `runtime.once("order-17") purchase(…)`, giving the same future at every program start:
it starts the work the first time and rejoins it afterwards. `runtime.run` keeps meaning "start
anew". The alternative is to change `run` itself to rejoin, with a new word for "start anew";
fewer words, but it changes what existing programs do.

**D4 · The rename (N1, N2).** In this task, as its last phase (recommended: the site and the
skill already say `ista`, and every week adds files to rename), or a task of its own.

**D5 · The deep copy misses (K4-K6).** They are the tracker's B918-B920: bigger than anything
else here (B919 is filed "big", and asks for about 60 new `clone`s in std and the examples).
Recommended: in this task as P11, after P1 and P3, since they are the same soundness hole as K1
and a clean checker that panics at run time is the worst class in the list. The alternative is a
task of their own, started when this one's P1 lands.

## Tracker rows read and left out

Near the batches, not in them, so a phase doesn't take them by reflex: P75 (state holding one
node twice; K4-K6 may need it, the phase says so if it does), Q127 and Q176 (lifetime summaries),
Q229 (decoded composites through the builders), Q225 (a program's two identities: a decision),
Q77, Q236 and Q241 (`startLive`, `WorldProgram`, extern keys on `LiveProgram`), Q153 (formatter
`/` after `>`), Q70 (test wrappers), F19's inference half. Everything else in the tracker is
features, performance or type-algebra quality with no issue of `TODO.md` in its code.
