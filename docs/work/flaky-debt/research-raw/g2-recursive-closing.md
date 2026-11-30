---
description: G2 research. Why "substitutes then closes as it closes then substitutes" fails at random seeds (B152, B164, B205, B212), the one root cause in recursive closing, and the fix plan.
owner: tech-lead
status: active
applies_to: checker
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, recursive-types, type-algebra, rule-4, closing]
---

# G2: recursive closing vs substitution

## Verdict

- **One root cause for all four rows.** Closing a group of bodies (`algebra/recursion/closing.ts`)
  rebuilds a union that holds no recursion through the rules-free union core (`coreUnionOf`), so
  Rule 4 (inclusion: a primitive goes into an `any` member whose traits it meets) never runs. Then
  `recursiveOf`'s merge pass (`algebra/recursion/index.ts`) merges only types that name a node of
  the graph, so a recursion-free union that closing rebuilt is never merged, as long as the group
  has a graph at all.
- **Substitution and `Self` play no part.** The defect is already in the closed generic type, with
  no substitution. The property only *shows* it: substituting into the closed type rebuilds that
  union through `unionOf` (`parts/type-parts.ts` `rebuiltBy`), which runs Rule 4. The tracker rows'
  explanations (an `any` binding `Self`, a duplicate made by substitution) are wrong.
- **The property is right.** By §4.2 (docs/spec/04-types/02-unions.md, "A set."), `Int |
  any(Stringable)` is `any(Stringable)`, and a recursive alias's members join a union. The
  close-then-substitute side gives the normal form. The substitute-then-close side (plain closing)
  is wrong.
- **Fix:** in `closing.ts` `rebuiltFrom`, build a type that holds no recursion through the
  algebra's constructors (`unionOf`, `meetOfAll`, `differenceOf`) using the group's rules. Then
  delete `recursiveOf`'s graph-less "merge every non-leaf" branch, which becomes a no-op. I
  prototyped this in a scratch copy: all 7 seeds pass, 20,000 runs each of this property and of the
  bisimulation property pass, and all of `src/compiler` passes (248 files, 8,679 tests). `tsc` and
  depcruise are clean, and biome reports formatting only.

## 1. Reproduction

vitest can't take a seed from the command line, so I ran the property with `node` (type
stripping) and `fc.check`, with the test's exact parameters (`numRuns: 300`, `examples:
[[unionUnderBoundSelf, boolType, 0]]`). The example shifts the replay paths, so a replay without it
fails with "Unable to replay". Script: `/tmp/g2/repro.ts`.

| Seed / path | Row | Failing body (index) | subst→close (closing) | close→subst |
|---|---|---|---|---|
| 1615101051 / `51:2:0:1:2:2:1:1:1:1:1:1:1:3` | B212 | `Int \| A0`, A0 = `Shows \| fn(T)->T` | `\|<Int,any{1<>},fn(Int)->Int>` | `\|<any{1<>},fn(Int)->Int>` |
| -839901402 / `131:3:1:1:2:2:2:3:3:3:3:3` | B212 | `Shows \| A2`, A2 = `Int \| (T)` | `\|<(Int),Int,any{1<>}>` | `\|<(Int),any{1<>}>` |
| -2139821833 / `131:3:3:2:2:3:3:4:4:4:3:3:3:3` | B205 | `Int \| A2`, A2 = `Shows \| any(Pairs<Int,T>&Holds<Self>)` | `\|<Int,any{18…},any{1<>}>` | `\|<any{18…},any{1<>}>` |
| 842141962 (fresh shrink) | B164 | `Int \| A0`, A0 = `Shows \| any(Holds<T>)` | `\|<Int,any{19<Int>},any{1<>}>` | `\|<any{19<Int>},any{1<>}>` |
| 1252063061 / `90:2:0:…:11:11` | B152 | `Int \| fn(T)->Int \| A0`, A0 = `Shows \| (Int)` | `\|<(Int),Int,any{1<>},fn…>` | `\|<(Int),any{1<>},fn…>` |
| 1349390312 / `69:4:3:3:7:7:7:7:7:16:14:17` | B164 (P6 QA) | `T \| A0`, A0 = `Shows \| Int \| any(Holds<Self>)` | `\|<Int,any{19<'19>},any{1<>}>` | `\|<any{19<'19>},any{1<>}>` |
| -1917848117 (fresh shrink) | B212 | `Int \| any(Pairs<T,A0>) \| A0` | keeps `Int` | absorbs `Int` |

All seven have the same shape. The group has a recursive body somewhere, so a graph exists. The
failing body is a union holding a primitive (`Int`, or `T` made `Int`) beside an unguarded use of
a body that closes **no** cycle and holds `any(Shows)` (`any{1<>}`/`any{13<>}` is `Shows`; per
`showingRules` it takes every primitive). The `any(Holds<Self>)`/`any(Pairs…)` members are
bystanders.

The flake rate with the test's settings is about 13% per run (8 of 60 seeds × 300 runs fail on
main). A 20,000-run sweep on main fails by run ~421.

**Deterministic repro, no substitution** (`/tmp/g2/min.ts`):

```
bodies: A0 = Shows | (Int)        (closes no cycle)
        A1 = Int | A0             (unguarded use of A0)
        A2 = fn(Int) -> A2        (recursive: makes a graph)
closed: A1 = |<(Int),Int,any{1<>}>    expected |<(Int),any{1<>}>
without A2 (no graph): A1 = |<(Int),any{1<>}>   (correct)
nested, A2 = (A1, A2): ~[(|<(Int),Int,any{1<>}>,~0)]   (wrong inside a node body too)
```

## 2. Mechanism

1. `bodiesOf` builds `Int | A0` with `unionOf`. `A0` is still a placeholder (a parameter), so
   nothing merges yet.
2. `closedOnce` (closing.ts) puts the bodies into a `TermGraph`. Body 1 holds a placeholder, so it
   is a term. `GraphNodes.name` makes it no node, because it reaches itself through no cycle, and
   `build` rebuilds it in place with `rebuiltFrom`. Its children (`Int`, `any(Shows)`, `(Int)`)
   hold no recursion, so `rebuiltFrom` takes the `coreUnionOf(children)` branch. That branch
   flattens, dedupes and merges literals, but **skips Rule 4**. Its comment states the reason:
   "since it reaches no recursive type to flatten or fold into". That reason is wrong. Rule 4
   needs a closed graph only for members that hold recursion. A recursion-free union can be merged
   right there.
3. `recursiveOf` (recursion/index.ts) is meant to finish Rule 4 once the graph has closed:
   - with no graph (`graph === undefined`), `isBuilt = !isLeafType`, and it merges everything.
     That is why the group without A2 is correct.
   - with a graph, `isBuilt = graphPlaceOf(type, graph, bound) === 'built'`, which is true only for
     types that name a node or mention a bound `Self`. A body that closed to a plain type (one of
     `holding`), or a recursion-free union nested in a node body, counts as a `'part'`. A part is
     assumed to have arrived already normalized by `unionOf`, so it is never merged.
4. close-then-substitute: `substitute` → `mapChildren` → `rebuiltBy` → `unionOf(members, rules)`
   runs Rule 4 on the same union, so `Int` goes.

The order-dependence is therefore not about a trait object's conformance staying unknown while
the group is open, and not about `Self`. It comes from two definitions of "a type closing built"
(`!isLeafType` with no graph, "names a node" with one) and a rebuilder that leaves Rule 4 to a
pass that can't see its output.

### Reach in production

The bug is low or nil in production today. Alias groups are the members of one recursion component
(`alias-recursion.ts` `groupOf`), and type-match groups hold only uses with a `recursive` verdict
(`type-matches.ts` `#closed`). Every placeholder in them resolves to a body on a cycle, so every
term holding one names a node and gets merged. The test kit deliberately generates bodies that
close no cycle (forwarding bodies). The `RecursiveGroup` contract allows them, and `GraphNodes.name`
handles them ("a body that closes no cycle… rebuilds in place"). The constructor is wrong for
inputs it accepts. Other paths that hit the same branch: `withTermsReduced` (reduced computed types
as bodies, `others`), and `mapRecursive`. Neither is proven to reach it.

The bisimulation property ("keys two closed types alike exactly when…") can in principle hit the
same defect, because its reference absorbs primitives under `Shows`. It passed 20,000 runs on main,
so it is rare.

## 3. Fix plan

**Owner of the cause:** `algebra/recursion/closing.ts` `rebuiltFrom`, the place that builds the
type. Normalize at construction (AGENTS.md): every path that builds a recursion-free type builds it
through the algebra's constructors.

### Change (small, about 40 lines net, 2–3 files)

1. `closing.ts`:
   - `rebuiltFrom(type, children, rules)`: if the children hold recursion, keep the current
     behavior (a raw `{ kind: 'union', members }` for a union, `withTypeChildren` for anything
     else). Otherwise build through the constructors: `unionOf(children, rules)`,
     `meetOfAll(children, rules)`, `differenceOf(of, minus, rules)`, and `withTypeChildren` for
     other kinds.
   - Drop the `coreUnionOf` import. Import `{ differenceOf, meetOfAll, unionOf } from
     '../index.ts'`. No cycle: `algebra/index.ts` imports nothing from `recursion/`, and
     `recursion/index.ts` already imports `../index.ts`. depcruise is clean in the prototype.
   - `GraphNodes` takes `rules` (`closedOnce` passes `group.rules`). `reducedOver` already has
     `rules`.
   - Rewrite `rebuiltFrom`'s TSDoc and the banner bullet on rebuilt classes.
2. `recursion/index.ts`:
   - `mapRecursive`'s `rebuiltWithin` passes `rules`.
   - Delete the graph-less branch: `if (graph === undefined) return closed;`, `isBuilt` becomes
     `graphPlaceOf(...) === 'built'` alone, and the `isLeafType` import goes. This removes the
     double standard for "built". The prototype passes all compiler tests with it.
3. **DRY (recommended in the same change):** `parts/type-parts.ts` `rebuiltBy` is a second table
   that rebuilds union, meet and difference through the same constructors. Give it one home in the
   algebra, e.g. `builtFrom(type, children, rules)` in `algebra/index.ts` (union →
   `unionOf`, meet → `meetOfAll`, difference → `differenceOf`, else `undefined`). Both `rebuiltBy`
   (after mapping, keeping its unchanged-members shortcut) and closing's recursion-free branch call
   it. Update the `docs/reuse/types-and-fitting.md` line that says `coreUnionOf` is "what closing a
   graph… builds", and the `identity.ts` `coreUnionOf` TSDoc ("merging none, it is what closing a
   recursive graph builds"): closing now builds through the core only a union that holds
   recursion.

### Test that goes red first

In `closing.test.ts`, a deterministic example independent of fast-check:

```ts
it('merges a member into an any member it meets where a body closes to no node', () => {
  // A0 = Shows | (Int) closes no cycle; A1 = Int | A0; A2 = fn(Int) -> A2 makes a graph.
  const specs: Spec[] = [
    { kind: 'union', leaves: ['Shows'], parts: [{ kind: 'tuple', elements: [{ kind: 'primitive', name: 'Int' }] }] },
    { kind: 'union', leaves: ['Int'], parts: [{ kind: 'unguarded', body: 0 }] },
    { kind: 'function', parameter: { kind: 'primitive', name: 'Int' }, result: { kind: 'body', body: 2 } },
  ];
  const [, holder] = closed(bodiesOf(specs));
  expect(typeKeys.typeKey(holder)).toBe(typeKeys.typeKey(closed(bodiesOf(specs.slice(0, 2)))[1]));
});
```

Main gives `|<(Int),Int,any{1<>}>` against `|<(Int),any{1<>}>`. Add a nested case too: body 2 =
`(A1, A2)`, where the union inside the node body must also lose `Int`. Optionally add the shrunk
B212 group (seed -839901402's specs, `intType`, index 0) to the property's `examples`, beside
`unionUnderBoundSelf`.

### Tracker

Merge B152, B164, B205 and B212 into one row, closed by this fix. Correct the description: the
fault is closing, not substitution or `Self`.

## 4. Risks

- **Performance:** closing now asks `isBelow` for recursion-free unions it rebuilds. These are rare
  in real groups (see reach above), and `recursiveOf` already asked the same question when no graph
  existed. The `src/compiler` suite time is unchanged within noise (357 s, loaded machine).
- **Order of construction:** `unionOf` in `GraphNodes.build` runs while `nodes` is still filling.
  This is safe only because the branch handles recursion-free children, which touch no node. Keep
  the `holdsRecursion` guard first.
- **Bound `Self`:** with the fix, a union `mapRecursive` rebuilds that mentions a bound `Self` but
  names no node (`Int | Self` inside `any(Holds<…>)`) is merged by `unionOf` at once, where before
  `recursiveOf` merged it with `mergedUnionOf`. For a recursion-free union, `unionOf` =
  `folded(mergedUnionOf(...))` and `folded` is the identity, so the result is the same.
- **Keys may change** for programs whose closed graphs held such a union. None does in the suite.

## 5. Quality issues seen while tracing

1. **Double standard for "built"** in `recursiveOf`: with no graph, `!isLeafType`. With one,
   `graphPlaceOf === 'built'`. This is the direct enabler of the bug (fixed above).
2. **Wrong rationale in a comment:** `rebuiltFrom`'s TSDoc and the `coreUnionOf` TSDoc say a
   recursion-free union "reaches no recursive type to flatten or fold into" and so needs only the
   core. Rule 4 doesn't need that.
3. **Two rebuild-by-rules tables:** `type-parts.ts` `rebuiltBy` and closing's `rebuiltFrom`, plus
   `recursiveOf`'s `merged`/`reducedOnceClosed`. They encode the same knowledge (union → merge,
   meet/difference → reduce). See fix step 3.
4. **Same-family gap (unverified):** `withTermsReduced` reduces only computed types that name a node
   (`termsOver`/`reducedOver` check `namesNodeOf`). A recursion-free computed type that closing
   rebuilt from a placeholder (a `match A0 {…}` over a forwarding body) stays unreduced. It is
   unreachable from alias and type-match groups (all their bodies are on cycles), but the
   `RecursiveGroup` contract allows it. `builtFrom` could take computed types too (via
   `reducedComputed`) if a test shows it.
5. **Misleading test name and rows:** "never past a trait object binding Self" describes the
   substitution's `Self` mapping, which is right, but four rows were filed as separate `Self`- or
   substitution-made-duplicate problems. The P5 property "keys each body alike against the same
   group written as a larger graph" stays `it.skip` for speed (separate debt).
6. **Replaying a seed needs the `examples`:** an `examples` entry shifts every replay path, so the
   seeds in rows can't be replayed without copying `unionUnderBoundSelf`, which isn't exported.
   Recording only the shrunk counterexample (the specs JSON) in rows would make them durable.
   `/tmp/g2/repro.ts` shows the pattern.

## Artifacts

- `/tmp/g2/repro.ts`: replays every seed with the test's exact settings.
- `/tmp/g2/min.ts`: deterministic repro (with graph, without graph, nested).
- `/tmp/g2/many.ts <root> <runs>`: sweeps both properties.
- `/tmp/g2/rate.ts`: flake rate at 300 runs.
- `/tmp/g2/prototype.diff`: the prototype fix (closing.ts + recursion/index.ts), against HEAD
  e9f9bb8c7. Only formatting differs from biome's.
