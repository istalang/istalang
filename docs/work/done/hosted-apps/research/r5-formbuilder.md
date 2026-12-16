---
description: scout r5-forms's research on proposal 26's FormBuilder items C7 (no optional field), C8 (refusal with no node error), C9 (generator's `required` on an integer), C10 (synchronous sources, no Loading), C11 (serve reports no value until a valid submit), against spec §6.4, §8.1, §8.2, §15, §17, examples/FormBuilder, examples/bpms-app and the Chysta host's forms requirements (design §2.5, §3 change 7, spec §4.5); repros at main, verdicts, smallest designs; read before rewriting those items, planning the forms library's next version, or touching generic-function-value / witness inference
status: active
last_verified: 2026-12-15
tags: [research, hosted-apps, forms, formbuilder, checker, inference, witnesses, async, drafts, proposal-26]
---

# r5-forms: FormBuilder items (C7, C8, C9, C10, C11)

## Brief

Scout id: r5-forms. Items C7–C11 of `docs/proposals/done/26-hosted-apps.md`; report `r5-formbuilder.md`.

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

## Setup and caveats

- Repo at `f29312e31`. `dist/` was built 2026-12-14 18:07; the last `src` commits (`24ab9ec93`, `cbbfe51a5`,
  `7df54cabc`, up to 21:39 the same day) are definition/lowering/analysis refactors. **dist is a few hours stale**;
  every finding below is a checker or library behaviour those refactors don't touch.
- Scratch package: `/private/tmp/claude-501/s/797839531921/scratchpad/r5-forms/pkg/` holds a copy of
  `examples/FormBuilder/form-builder/{computed,forms}` (tests removed) under a `package.ista`, since a `Source.Path`
  link must be repository-relative (error 6021). Minimal checker repros are in `…/r5-forms/mini/`.
- `ista` below is `node /Users/arash/Projects/istalang/dist/cli/main.js`.

## The big picture first

The five items are not five unrelated bugs. Two are toolchain issues that FormBuilder surfaced, three are its
prototype edges:

| Item | Where the fault lies |
|---|---|
| C7 | **Checker bug** (inference ignores the expected result when a generic function fits a function type, §6.4/§8.1/§8.2), plus a one-line follow-up in `Field.read`. |
| C8 | **FormBuilder double standard**: presence is enforced in `Field.read()` but shown only by an `answered()` check the author must remember. |
| C9 | **Misuse plus a generator gap**: the schema allows `required` only on text and arrays (FormBuilder spec §4.4), but the generator never validates the JSON, so the mistake surfaces as error 5001 in generated code. |
| C10 | **FormBuilder design decision** ("Sources return at once", its spec §4.3 and §7), not a language limit. Awaited lookups with a Loading state already work in today's language (proof below). |
| C11 | **FormBuilder seam gap**, blocked in generic code by the same codec-derivation gap as **X4**. |

The Chysta host's own design already names the deeper change: design §3 change 7, "Forms library out of
`examples/`: serve from a value, path-based keys, outcome fields, translatable messages, cached sources, one widget
registry". C8, C9, C10 and C11 are requirements on that library's next version, not language items. Path-based
keys (design §2.5: "node keys are path-based (`items[r1].qty`), so drafts survive layout edits") change how C8 and
C11 should be solved. The language-level asks are only C7's inference fix and X4's codec derivation (which C11
needs).

---

## C7 · No optional field: `Field<String?>` doesn't meet `FormNode`

### 1. Repro

`pkg/c7.ista`:

```ista
import Graph from './form-builder/computed/computed'
import Field, Group from './form-builder/forms/model'

struct Model:
  reason: Field<String>
  note: Field<String?>

fn open() -> Group<Model>:
  Group.make<Model>(new Graph{}, none)
```

```
$ ista check c7.ista
c7.ista:8:14: error 5134: Field 'note: Field<String?>' doesn't meet FormNode, so Model doesn't meet { [_]: FormNode } (§8.1).
```

Narrowed (`pkg/c7b.ista`, `need<N: FormNode>(f)` with `f: Field<String?>`):

```
error 5101: Field<String?> doesn't satisfy FormNode: it needs 'make' giving Field<String?>, where the one declared gives Field<String>.
```

Minimal, without FormBuilder (`mini/i.ista`):

```ista
struct G { n: Int = 0 }
trait Node:
  type Data
  type Seen: Inert
  fn Self.make(g: G, data: Self.Seen?) -> Self
  fn seen(self: Self) -> Self.Seen

struct Box<T: Inert>:
  w: Shared<T?>
  v: T?
  type Data = T
  type Seen = T?

fn Box.make<T: Inert>(g: G, data: T?) -> Box<T>: Box{v: data, w: new Shared<T?>{value: data}}
fn seen<T: Inert>(self: Box<T>) -> T?: self.v

fn need<N: Node>(n: N) -> Unit: ()
fn try(b: Box<String?>):
  need(b)
```

```
i.ista:20:3: error 5101: Box<String?> doesn't satisfy Node: it needs 'make' giving Box<String?>, where the one declared gives Box<String>.
```

Without the `w: Shared<T?>` field (`mini/f.ista`) it checks clean: a value struct is covariant in `T`, so the wrongly
inferred `Box<String>` still fits `Box<String?>`. A handle makes `T` invariant, and the wrong inference shows. Field
holds handles (`Source`, `Shared`, `Computed`), so it hits this.

The same bug outside traits, a generic function named as a value (`mini/k.ista`):

```ista
fn mk<T: Inert>(data: T?) -> Box<T>: Box{w: new Shared<T?>{value: data}}
fn try():
  const f: fn(String?) -> Box<String?> = mk
```

```
k.ista:7:42: error 5001: Expected fn(String?) -> Box<String?>, found sendable fn(String?) -> Box<String>.
```

A direct call infers correctly: `const a: Box<String?> = Box.make(s)` checks clean (`mini/j.ista`).

### 2. Spec

- §8.2 Structural conformance: "A witness fits the requirement's function type as any function value fits one (§6.4)".
- §6.4 Type arguments after a function's name: "…the expected function type inferring the type parameters they
  leave out". The same section's last sentence: a generic function named as a value is chosen "by the parameter
  types they give, and by what they give of its result, its result then inferring the type parameters that remain".
- §8.1 inference: `fn f<T>(x: T?)` given an `Int?` bounds `T` *from below* by `Int`. The priority list puts
  "1. the type it must be exactly" (an invariant type argument) and "2. inside the result, … its expected type" before
  "3. the join of what it was given". With the expected result `Box<String?>` and `Box` invariant, `T` must be
  `String?`; the lower bound `String` agrees with it. The spec gives `T = String?`.
- §4.2: `T??` is `T?`, so `Field<String?>.Seen` is `String?` and `Self.Seen?` is `String?`. Nothing in the spec
  forbids an optional field.

### 3. Code

- `src/compiler/checker/resolution/conformance/witnesses/declared-witness.ts`, `chooseWitnessAmong`: builds
  `callArguments` from the required *parameters* only and calls `chooseAsValue(checker, candidates, callArguments,
  { boundGoals })`. The required result is judged only after instantiation ("Its result is judged once it is
  instantiated (../conformance.ts)"), so `T` is settled by the parameters' lower bound, `String`.
- `src/compiler/checker/resolution/choosing/choice.ts`, `chooseAsValue`: takes `written`, `site` and `boundGoals`,
  with **no expected result**. Its other callers, `constructs/expressions/access/function-values/named-functions.ts`
  (lines 384, 436, 483), have the same hole, which is the `mk` repro.
- `examples/FormBuilder/form-builder/forms/model.ista`: `Field.make<T: Inert>(graph: Graph, data: T?) -> Field<T>`,
  and `read<T>(self: Field<T>) -> Result<T>` gives `Err("unanswered")` on `none`.

### 4. Verdict

**Real gap, but a checker bug, not a FormBuilder feature.** The checker violates §6.4/§8.1 when a generic function
fits a function type: an expected function type, a witness, or a static requirement giving `Self`. Fixing it alone
isn't enough: with the checker fixed, `Field<String?>.read()` still gives `Err("unanswered")` on `none`, so an
empty optional field would refuse the form (C8's symptom). FormBuilder needs a one-line change too.

### 5. Smallest design

1. **Checker:** `chooseAsValue` takes the expected result (`expected?: Type`) and gives it to inference as a call's
   expected type is given (§8.1 rules 1–2). `chooseWitnessAmong` passes `required.result()`, and the
   named-function paths pass the expected function type's result. One fix serves witnesses and function values.
2. **FormBuilder `model.ista`:** `Field.read` tests the value against `T` itself, so an optional `T` takes `none`:

   ```ista
   fn read<T: Inert>(self: Field<T>) -> Result<T>:
     match self.value.read():
       case T as v: Ok(v)
       case _: Err(Error{message: "unanswered", code: "unanswered"})
   ```

   Verified to dispatch per instantiation today (`mini/main.ista`, `ista run`):
   `read<String>(none), read<String?>(none), read<String?>("x"), read<String>("x")` prints
   `"false true true true"`.
3. **Generator and schema:** an optional field is `Field<T?>`. Say it in the JSON with `required: false`, which
   joins C9 below.

Alternatives weighed:
- *An `Optional<N>` wrapper node* (Data `N.Data?`, read giving `Ok(none)` when the inner one is unanswered). It works
  today without the checker fix, but it adds a second way to say "may be empty" beside the type, and a wrapper
  where `Field<String?>` is what every programmer writes. It loses on least surprise and on one-shape-per-concept.
- *Changing `Field.make`'s parameter to `Field<T>.Seen?`*: the same inference, the same error.
- *Writing the type argument at each use*: impossible here, since the witness call is implicit.

### 6. Blast radius

- Checker: `resolution/choosing/choice.ts`, `conformance/witnesses/declared-witness.ts`,
  `constructs/expressions/access/function-values/named-functions.ts`. Tests: `witness-fitting.test.ts`, the
  function-value tests. Inference can only get more precise here, but `chooseAsValue` also ranks overloads, so
  run the full checker suite.
- Spec: §6.4 and §8.2 already say it. At most, one clarifying sentence in §8.2: "a witness's type parameters are
  inferred from the requirement's result too, as a function value's are (§6.4)".
- No IR, codegen or runtime impact.
- FormBuilder: `model.ista` (`Field.read`), generator (`required: false` → `Field<T?>`), and the renderer:
  `renderer/value-text.ts` keeps "the field's last value" when a number or date input is emptied ("encodes to
  nothing"), so a user can't clear an optional number. It must send `Set(key, "null")`.

### 7. Adjacent

- The inference hole is general: any `const f: fn(A?) -> H<A?> = g` over an invariant `H` fails. It is not
  forms-specific; worth its own line in the rewritten proposal (a C-item for the checker).

---

## C8 · A refusal with nothing to fix

### 1. Repro

`pkg/c8.ista` has a field with no checks, and an integer field whose default gives `none`:

```ista
struct Model:
  reason: Field<String>
  days: Field<Int>
# views: FieldView{key: "reason", field: m.reason, …}   (no checks)
#        FieldView{key: "days", field: m.days, …, default: fn(): none}
live async fn main() -> String:
  const a = show(clone(_open().validate(struct{reason: none, days: 3})))
  const b = show(clone(_open().validate(struct{reason: "x", days: none})))
  `${a} | ${b}`
```

```
$ ista run c8.ista
"Err {} | Err {}"
```

The second case is a hole the proposal doesn't list. The generator skips `answered()` for a field with a default
(`generate.ts:751–760`), so a default that gives `none` also refuses with `{}`, even from generated code.

### 2. Spec

FormBuilder spec §4.4: "Every stored field must be answered unless it has a default (or is computed)." `checks.ista`
header: "The generator adds answered() to every stored field without a default or computed value". Presence is
therefore a model rule (`read()`) that the view shows only if a check repeats it.

### 3. Code

- `forms/model.ista` `read<T>(self: Field<T>)` → `Err(unanswered)` on `none`; `Group.read` propagates with `?`.
- `forms/form.ista` `result`: `if not drawn.valid: return Err(problems(drawn.nodes))`, then
  `match self.model.read(): … case Err(...): Err(problems(drawn.nodes))`. When the view is valid but the model
  isn't, `problems` finds no node error, which gives `{}`.
- `forms/views.ista` `FieldView.draw` computes errors only from `self.checks` and `parseError`. `DynamicView.draw`, by
  contrast, derives "Required" from its own value (`if self.value.value.read() == none: ["Required"]`): the library
  already does both, a double standard.
- `VariantView`: its tag's presence also depends on `checks.answered()` "where its picker is the variant's"
  (`generate.ts:920`), the same hole for a hand-written variant.

### 4. Verdict

**Real gap, in FormBuilder.** It is a double standard: one rule (presence) has two homes, `Field.read` and
`checks.answered()`, and they can disagree. No language change.

### 5. Smallest design

Presence gets one home, the node's `read()`, and the view shows what `read()` says:
- `FieldView.draw` adds "Required" when its field's `read()` is `Err` (it already reads the field, so this is
  no extra tracking); `VariantView.draw` does the same for its tag. `DynamicView` already does.
- Delete `checks.answered()`. The generator stops emitting it, and bpms `leave/request.ista` and `approve.ista` drop
  it. With C7, an optional field is `Field<T?>`, whose `read()` never fails, so it shows nothing.
- `Form.result`: once every unanswered stored field has a view saying so, the `case Err(...)` branch after a valid
  view is a broken invariant. Make it `panic` naming the model error, or, as a safety net for a field no view
  draws, return the model error keyed by the field's path. Never return `{}`.

Deeper alternative, aligned with Chysta's path-based keys: `FormNode.read()` returns `Result<Data, Problems>` keyed
by path (`days`, `items[r1].qty`), so the model reports presence itself and views only present. This removes the
"field with no view" corner and makes server errors path-keyed, which design §2.5 asks for. It is a larger change
(every node's `read`, `Problems` keys, renderer error placement). It belongs to the library's next version with
path-based node keys, not to a bug fix.

Alternatives that lose:
- *Keep `answered()` and lint for its absence*: two homes stay.
- *Make the generator always emit it*: hand-written forms (bpms) still miss it.

### 6. Blast radius

FormBuilder `views.ista`, `checks.ista`, `form.ista`, `generator/generate.ts`, `form.test.ista`, the generated
`*.gen.ista` (regenerate), and bpms `leave/request.ista`, `leave/approve.ista`. No spec, IR or runtime impact.

### 7. Adjacent

- A `Hidden` field is excluded correctly: `Hidden.read()` is `Ok(none)` while hidden, and its view draws nothing.
  This stays consistent under the design.

---

## C9 · Generator: `required` on an `integer` emits `Check<String>`

### 1. Repro

`r5-forms/pkg/c9/c9.form.json`: one `integer` field with `"constraints": { "required": true, "min": 1 }`.

```
$ node examples/FormBuilder/form-builder/generator/generate.ts …/c9.form.json > c9.gen.ista   # exit 0
$ ista check c9/c9.gen.ista        # after re-pointing the imports, see Adjacent
c9/c9.gen.ista:52:18: error 5001: Expected Check<Int>, found Check<String>.
 52 |         checks: [checks.required(fn(): true), checks.min(fn(): 1)]
```

### 2. Spec

FormBuilder spec §4.4: "**`required` means non-empty:** text not `""`, an array at least one item. It exists only on
text and arrays." `schema/form-spec.ts` `FieldTypes.integer.constraints` is `Range<number> & { multipleOf? }`, with
no `required`.

### 3. Code

- `generator/generate.ts:735–773` `checks()`: emits `checks.required(…)` for any field kind with `required`, and
  skips `answered()` when `required === true`.
- The generator reads the JSON "loosely typed (form-spec.ts has the precise types)". `form-spec.ts` is enforced only
  on TS copies of the two sample forms in `form-spec.test.ts` (`as const satisfies FormDocument`). No real
  `.form.json` is ever checked against it.

### 4. Verdict

**Misuse of the schema, exposed by a real generator gap.** `required` on an integer isn't in the schema, and an
integer field is already "answered" by default. The real bug is that the generator accepts an invalid document and
the error appears in generated code, far from the JSON.

### 5. Smallest design

- The generator validates the document before generating and reports a schema error at the JSON path
  (`root.children[0].constraints.required: not allowed on integer`). Derive the validator from `form-spec.ts`
  (one source of truth) rather than restating the rules.
- Better, and least surprise for anyone who knows JSON Schema or HTML: let `required` mean *presence* on every type,
  with "non-empty" folded in. `required: false` makes an optional field (`Field<T?>`, C7). The default stays
  "must be answered". On text, the renderer sends `none` for an emptied input, so `""` and unanswered are one state
  and `checks.required` disappears. On arrays, `required` stays `minItems: 1`. This removes a concept ("answered"
  vs "non-empty") and joins C7, C8 and C9 under one rule. It changes FormBuilder spec §4.4: a simplification for
  the user to decide.

### 6. Blast radius

FormBuilder generator, `form-spec.ts`, `form-builder-spec.md` §4.4, `checks.ista` (`required`), and the renderer's
text encoding for the second option. No language impact.

### 7. Adjacent

- **Generated imports are filesystem-relative.** The repro's module imported
  `'../../../../../../../../../Users/arash/Projects/istalang/examples/FormBuilder/form-builder/forms/checks'`: the
  generator computes the path from the JSON's location to the library. Once the library leaves `examples/` and is
  mounted (`/lib/forms`, as bpms does), generated code must import by mount.

---

## C10 · Sources are synchronous

### 1. Repro: the claim is a design choice, and the alternative works today

Synchronous sources are FormBuilder's stated decision, not a language limit:
- FormBuilder spec §4.3: "An expression calls one as it calls any function, and it returns at once, so nothing in a
  form waits: there is no loading state".
- FormBuilder spec §7: "Sources return at once | Nothing waits: no loading states, no tasks".
- `src/sources/geo.ista`: `extern fn countries(region: String) -> Array<Country>`.

**Proof that awaited sources with a Loading state work in today's language, over today's FormBuilder library,
unchanged** (`pkg/c10.ista`, `pkg/c10b.ista`, `pkg/c10b.host.mjs`):

```ista
enum Loaded<V> { Loading, Ready(value: V) }

struct Lookups<V: Inert>:
  cache: Source<Map<String, V>>          # in the graph: a computed reading it reruns when it is set
  pending: Shared<Array<String>>         # a memo the view fills, read only by the driver (as List's `made`)

fn get<V: Inert>(self: Lookups<V>, key: String) -> Loaded<V>:
  const cached = self.cache.read()
  if cached.has(key): return Ready(cached[key])
  if not self.pending->value.includes(key): self.pending->value.push(key)
  Loading

# Between views: awaits what the view asked for, then sets it.
live async fn settle<V: Inert>(self: Lookups<V>, fetch: live async fn(String) -> V) -> Bool:
  const keys = clone(self.pending->value)
  self.pending->value = []
  if keys.length() == 0: return false
  let next = clone(self.cache.read())
  for k in keys: next[k] = await fetch(k)
  self.cache.set(next)
  true

live async fn cities(country: String) -> Array<String>:   # the awaited source
  await time.delay(5ms)
  if country == "de": ["berlin", "hamburg"] else: ["paris"]
```

A city `FieldView` takes `Options.Rows(from: fn(): _choices(rows()), resolve: fn(): _has(rows(), m.city.seen()))`
with `rows() = lookups.get(m.country.seen() ?? "")`.

Server (validate awaiting its sources until nothing is pending):

```ista
live async fn validate(esc value: Group<Model>.Seen) -> Result<Group<Model>.Data, Problems>:
  …
  let result = clone(form.validate(value))
  while await lookups.settle(cities): result = clone(form.result())
  result
```

```
$ ista run c10.ista
"Ok berlin | Err {\"city\":[\"Invalid choice\"]}"
```

Browser (serve races the next event against pending lookups, holding the event future across turns, §15.4):

```ista
  let event = nextEvent()
  while true: {
    …submitted check as in form.serve…
    show(form.view.drawn.read().nodes[0])
    if lookups.pending->value.length() == 0: {
      form.apply(await event)
      event = nextEvent()
    } else:
      await select:
        case event as e: {
          form.apply(e)
          event = nextEvent()
        }
        case lookups.settle(cities): ()
  }
```

```
$ ista run --host c10b.host.mjs c10b.ista      # host: events 50 ms apart; show logs the city node
show: city options [] errors []                       <- drawn while the lookup is out: Loading
show: city options ["\"paris\""] errors []
show: city options [] errors []                       <- country set to "de": Loading again
show: city options ["\"berlin\"","\"hamburg\""] errors []
show: city options ["\"berlin\"","\"hamburg\""] errors []
"5 trees, {\"city\":\"berlin\",\"country\":\"de\"}"
```

A first attempt that called `nextEvent()` afresh in every `select` lost events: the losing call is aborted (§15.4
"Losers are released… async calls are aborted"), and the scripted host had already shifted its event. Holding the
future in a variable outside the `select` is the documented fix (§15.4 "A future taken from a variable declared
outside the `select` is held by that variable"). The library's driver must do this.

### 2. Spec

- §17.2: "An `extern live async fn` gives a live future, which its host resolves"; "A JavaScript host may give back
  a promise instead". So an awaited host source is an ordinary extern.
- §17.2 Marks: "Ista code reaches a host's `live` extern only through a job (`runtime.delegate`, §14)." A server
  validation run as `ista` code (Chysta design §2.5: "checking a start form is the first segment of the start")
  awaits its lookups as jobs. One run as a live run (bpms WALKTHROUGH §4: "runs the same function with
  `Check(value)`, as a live run outside any case") awaits the extern directly.
- §15.2 and §15.4: `select` over an extern's future and an async call, and `futures.first` for a dynamic set.
- Why not an async computed: a computed's evaluation is an `inert fn() -> T` run inside `_track`, whose transient
  `view` spans the outermost read (`computed.ista`). An `await` inside would interleave other reads of the same graph
  mid-view, and §16 takes every async call's future to hold every transient (the cycle rule). The pull model is
  synchronous by construction. Awaiting belongs to the driver, between views, where events already are.

### 3. Code

- `form-builder/computed/computed.ista`: `computed(eval: inert fn() -> T)`, `_track` (transient view).
- `form-builder/forms/form.ista`: `serve` awaits only `nextEvent()`; `validate` is simple code with no await.
- `form-builder/forms/views.ista`: `Options.Rows(from: inert fn() -> Array<Choice<T>>, …)`; `Node.Field` has no
  loading flag.
- bpms `bpms/forms.ista` `run(open, input, check: sendable live async fn(Group<M>.Data) -> Problems?)`: server-only
  checks **already await** (`leave/request.ista` awaits `daysLeft(person)`), but only after the form's own checks
  pass, outside the graph, with keys written by hand (`"days"`).

### 4. Verdict

**Proposed framing is wrong: no language gap.** An async source is possible in the language today, and "a server
check can't await a lookup" is false (bpms's `check` awaits; the proof awaits inside the graph). What is missing is
FormBuilder support: its spec rejected loading states on purpose. Chysta design §3 change 7 already asks for
"cached sources", which is exactly this design.

### 5. Smallest design (FormBuilder, no language change)

- A `Lookup<K, V>` (the `Lookups` above) in the forms library: a cache `Source` in the form's graph and a pending
  memo. Expressions call `lookup.get(k)`, which gives `Loaded<V>`; options and rules treat `Loading` as "not
  decided" (no "Invalid choice" while loading; the proof's `resolve` gives false while loading, which the library
  should not do).
- `serve` races the held `nextEvent()` future against `settle` while anything is pending; `validate` loops
  `settle` until nothing is pending. Sources become `extern live async fn` in the browser.
- `settle` written once over the mark (`K fn … <K in Persistence>`, as `/std/futures` is), so the same library serves
  a live validation run and an `ista` one awaiting jobs. That settles the Chysta-vs-bpms split below without
  choosing for the host.
- `Node.Field` (and `Repeat` for rows from a lookup) gains `loading: Bool`, additive in the tree contract.

Alternatives that lose:
- *Async computeds* break the pull model's one-view invariant and the transient (above), and spread `await` to
  every `read()`. That is a language-level redesign for a library concern.
- *Preloading all data into sync externs* (the research's workaround): unbounded data in the browser; useless for
  search.
- *Server-only checks after the form's own* (bpms today): the errors don't show while filling, and their keys are
  hand-written.

### 6. Blast radius

FormBuilder `computed/` or `forms/` (new `Lookup`), `form.ista` (`serve`, `validate` become async drivers;
`validate` gets a mark), `views.ista` (Loading-aware options and rules), `tree.ista` plus `renderer/tree.ts`
(`loading`), the generator (sources as lookups), `form-builder-spec.md` §4.3 and §7. bpms `forms.run` calls the
async `validate`. No spec, IR or runtime change.

### 7. Adjacent

- **Contradiction between the host's docs and the example.** Chysta design §2.5 runs server validation inside the
  activation (first segment of the start or resume); bpms WALKTHROUGH §4 and §7 run it as a separate live run
  outside any case. The mark of `validate` (and so how lookups are awaited) follows from that choice. The proposal
  should say which.
- `extern live async fn` sources keyed by module path carry C4's mount-path problem: the browser host binds
  `/lib/forms/…` keys per app mount.

---

## C11 · `serve` reports nothing until a valid submit

### 1. Repro

By reading the code (no run needed): `form.ista`

```ista
extern live async fn nextEvent() -> FormEvent
extern live fn show(tree: Node)
live async fn serve<M: { [_]: FormNode }>(self: Form<M>) -> Group<M>.Seen:   # value only on a valid submit
```

The tree holds each *drawn* field's JSON under its node key, but not hidden values, locals, or a value by path, so the
host can't rebuild `Seen` from it.

The obvious fix fails today (`pkg/c11.ista`):

```ista
extern live fn draw(tree: Node, value: json.Json)
live async fn serve2<M: { [_]: FormNode }>(self: Form<M>) -> Group<M>.Seen:
  …
  draw(self.view.drawn.read().nodes[0], json.toJson(self.model.seen()))
```

```
error 5101: Group<M>.Seen doesn't satisfy Encodable: it needs every value inside it to be sendable.
```

After bounding the associated type in the trait (`type Seen: Inert & Encodable & Decodable` in `FormNode`; the
library still checks clean with it):

```
error 5101: Group<M>.Seen doesn't satisfy Encodable: it needs 'toJson' as Encodable declares it.
```

A mapped struct type over bounded associated types (`{ [F in keyof(S)]: S[F].Seen }`) derives no codec in generic
code. This is **X4**'s gap ("in a generic function over `M`, `Group<M>.Seen` isn't `Decodable`"). At a concrete type
it works: `json.stringify(model.seen())` in `c10b.ista` runs.

### 2. Spec

§17.4 and §8.4 derive codecs for structs whose fields have them. Whether that holds for a mapped type whose fields
are associated types bounded `Encodable` is X4's question (not my item; flagged). Chysta design §2.5: "**Drafts** are
saved unvalidated `Seen` JSON (service drafts in `ista_apps.drafts`, task drafts on the waiting signal)".

### 3. Code

`form.ista` `serve`, `show`. `renderer/form-session.ts` `serveForm` keeps only the last tree. Drafts load already:
`Group.make(graph, draft)` sets each field `edited: true`, so a default doesn't overwrite a loaded value.

### 4. Verdict

**Real gap in FormBuilder's seam, blocked in generic code by X4.** The host's need is right: drafts as `Seen` JSON by
path survive layout edits, while an event log keyed by positional node keys (`n12`) doesn't.

### 5. Smallest design

- One seam: `extern live fn show(tree: Node, value: json.Json)`. The value is `Seen`, encoded on every draw. Forms
  are small, so do it plainly (simplicity first). If it ever costs, a `Computed` of the encoded value reruns only on
  change.
- Needs X4's fix: codec derivation for mapped types over associated types bounded `Encodable`/`Decodable`, with
  `FormNode` declaring `type Seen: Inert & Encodable & Decodable`. One fix serves X4 and C11.
- Until then, a workaround with no language change: `serve` takes `encode: inert fn(Group<M>.Seen) -> json.Json`,
  which the concrete form's entry fills with `json.toJson`. It is ugly, and bpms's generic `forms.run` must thread
  it.

Alternatives that lose:
- *A separate `draft(value)` extern*: a second seam carrying what each `show` already implies.
- *The host replays events*: keys are positional and version-bound; replay re-runs code.
- *A `Save` event ending `serve` with the value, then a restart*: it loses the live graph and run per save.
- *Rebuilding `Seen` from the tree*: hidden values and locals are missing, and keys aren't paths.

### 6. Blast radius

FormBuilder `form.ista` (seam), `model.ista` (the `Seen` bound), `renderer/form-session.ts` and `form-builder-spec.md`
§6.3. The checker for X4. No IR or runtime impact; `json.Json` is already a valid extern parameter (the `draw`
declaration above checks clean).

### 7. Adjacent

- The same X4 gap blocks a generic `validate(value: Json)` in the host library. bpms decodes at the start boundary
  instead (proposal 26's own X4 note).

---

## Adjacent issues across items

1. **Inference ignores the expected result for generic function values and witnesses** (C7 root,
   `choosing/choice.ts` `chooseAsValue`). It is general, not forms-specific.
2. **X4 blocks C11**: codecs for mapped types over bounded associated types in generic code.
3. **Presence has two homes** (`read()` and `answered()`), and `DynamicView` derives "Required" while `FieldView`
   doesn't: a double standard inside FormBuilder (C8).
4. **The generator never validates its JSON**; `form-spec.ts` types bind only TS copies in tests (C9).
5. **The generator emits filesystem-relative imports**; a mounted library needs mount imports.
6. **Renderer can't clear a number or date field to unanswered** (`value-text.ts`). Optional fields (C7) need
   `Set(key, "null")`.
7. **Host docs and example disagree** on where server validation runs: inside the activation (Chysta design §2.5)
   or as a separate live run (bpms WALKTHROUGH). This decides `validate`'s mark and how lookups are awaited.
8. **Overlap with C4**: `nextEvent`, `show` and source extern keys embed the library's mount path
   (`formExternKeys(library)` in `renderer/form-session.ts`).
9. **Path-based keys** (Chysta design §2.5 and §3 change 7) are the deeper item: they make C8's errors and C11's
   drafts path-keyed by construction, and they belong in the rewritten proposal as the forms library's
   next-version requirement, grouping C8–C11.
10. Proposal 24 (archived, context parameters) touched `computed.ista`'s transient. There is no conflict, but its
    analysis supports keeping awaits out of computeds (C10).

## Recommended rewrite of C7–C11 in proposal 26

- **C7 → a checker item**: "a generic function fitting a function type (value or witness) infers from the expected
  result too (§6.4, §8.1)". FormBuilder's `Field.read` follow-up goes under the library item.
- **C8–C11 → one item, "forms library next version"**, citing Chysta design §3 change 7: presence in one home (C8),
  a validated schema with `required` as presence (C9), awaited `Lookup`s with Loading in `serve` and `validate`
  over the mark (C10), `show(tree, value)` (C11, after X4), path-based keys, imports by mount.
- **X4** gains C11 as a second consumer.
