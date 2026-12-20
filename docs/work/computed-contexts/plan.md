# computed-contexts

Rewrite hosted-app's kit so that making and reading states/computeds is checked by context params
(`design.md`). Evidence: `research/kit-reads.md`.

## Process
Three phases. The two independent ones run in parallel, and then the phase that depends on both:
- **P1**, a compiler change, and **P2**, a structural change to the kit, share no files and run in
  parallel.
- **P3** needs both: the lambda rule, and a kit without `Bind`.
- Each phase gets a reviewer and qa, except that P2 skips qa (see P2).
- A merge review closes the task, because no single phase review sees the merged whole.

## P1 · Lambda context rule
- A `fn(…): …` lambda takes its context clause from its expected function type, as a block lambda
  does (B915).
- Spec §6.1/§6.4 states the rule once, for both forms.
- **Acceptance:**
  - a conformance case: a `fn(): …` lambda passed where `fn() using{g: G} -> R` is expected reads
    `g` from that clause, not from the function around it;
  - the existing context-parameter conformance cases still pass;
  - B915 is closed in the tracker.

## P2 · Editable and Reactive replace Bind
- `Bind`, `bind()` and `shows()` are replaced by `Editable<T>`, a wider `Reactive<T>` and
  `state.field("x")`.
- Generated input components take `Editable`. Steps' `current` takes `Reactive`, and its
  `revisit` takes an `Editable<V>?`.
- Only a prop typed `Editable` routes edits.
- Every app and test is updated.
- Behaviour is unchanged.
- **Acceptance:**
  - `hosted-app:test`, `hosted-app:check` and the slow TS tests pass with no expected output
    changed;
  - no `Bind`, `bind(` or `shows(` is left;
  - a test: an edit sent to a `Reactive` prop holding a State (`when(shown:)`, Steps' `current`)
    is refused, and the state keeps its value.
- **Verification:** qa is skipped, because the change is behaviour-preserving and the existing
  suites above cover every drawing and input.

## P3 · Kit on context params
- Setup and Reading contexts replace `_scoped`, `setting`, `_here` and `_track`'s transient.
- The Reading clause runs through the trait, encode and codegen chain.
- `mount` stops passing results out through `Shared`.
- Handlers move to `runs { … }`, run under the untracked Reading.
- The two computeds made inside computeds are hoisted.
- onboarding's own `Setup` is renamed.
- `README.md` is updated, and so is `istalang-wishlist.md:22-24`, which this task fulfils.
- **Acceptance:**
  - `hosted-app:test`, `hosted-app:check` and the slow TS tests pass;
  - `uikit/kit/phases.test.ts` checks snippets against the uikit package and asserts each of these
    as a compile error:
    - `state()` inside `computed{}` (5554);
    - `s()` in setup (5554);
    - `c()` in setup (5554);
    - `computed()` inside a computed (5554);
    - `state()` in a function with no clause (5553);
  - a test: a handler awaiting across a remount reads and writes the new mount's state without a
    panic;
  - the kit has no `transient`, no `setting` and no `Shared` in `mount.ista`;
  - one `drawing()` advances the graph's clock by one view's tick.
