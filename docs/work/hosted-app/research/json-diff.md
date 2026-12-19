---
description: raw findings for picking a generic JSON diff/apply library to sync state between server and browser by consecutive-state patches — candidates, maintenance, size, array diff quality, patch format, apply safety, mutation, measured numbers; read before adding the dependency
status: active
last_updated: 2026-12-18
---

# Generic JSON diff/apply library: research

Measured on 2026-12-18, Node 26.9, every candidate installed into a scratch folder outside the repo
(nothing installed in the repo). Sizes: `esbuild --bundle --minify --format=esm --platform=browser` over
the named imports a sync needs, then `gzip -9`. Downloads: npm's last-week API.

## 1. Already in the repo

Nothing. Neither `package.json` (root, `examples/`) nor `package-lock.json` holds a JSON diff/patch library.
The only near hit is `dequal` (deep equality), a transitive dependency. A dependency would be added new.

## 2. Candidates at a glance

| Package | Version (released) | Weekly dl | min / gz (what a sync imports) | Deps | Module | Types | Patch format |
|---|---|---:|---:|---|---|---|---|
| [fast-json-patch](https://www.npmjs.com/package/fast-json-patch) | 3.2.0 (2026-12-17) | 18.1 M | 11.3 KB / 4.0 KB | 0 | CJS + `module: index.mjs`; Node named imports fixed in 3.2.0 | bundled | RFC 6902 |
| [rfc6902](https://www.npmjs.com/package/rfc6902) | 6.0.0 (2026-12-14) | 485 k | 10.1 KB / 3.5 KB | 0 | CJS only (`exports.x =`, Node named imports work) | bundled | RFC 6902 |
| [jsondiffpatch](https://www.npmjs.com/package/jsondiffpatch) | 0.7.7 (2026-10-29) | 3.6 M | 16.6 KB / 5.3 KB (+RFC 6902 formatter: 7.6 KB gz) | 1 (`@dmsnell/diff-match-patch`, only for text diffs) | ESM | bundled | own delta (magic-number arrays), formatter to RFC 6902 |
| [microdiff](https://www.npmjs.com/package/microdiff) | 1.6.0 (2026-08-02) | 9.0 M | 0.9 KB / 0.5 KB | 0 | ESM + CJS | bundled | own (`CREATE/REMOVE/CHANGE`, path arrays); **no apply** |
| [json-merge-patch](https://www.npmjs.com/package/json-merge-patch) | 1.0.2 (2021-07-21) | 1.0 M | 3.0 KB / 1.2 KB | 1 | CJS | `@types/` | RFC 7386 |
| [just-diff](https://www.npmjs.com/package/just-diff) + [-apply](https://www.npmjs.com/package/just-diff-apply) | 6.0.2 (2023-03) / 5.5.0 (2022-12) | 9.3 M | 2.9 KB / 1.3 KB | 0 | ESM + CJS | bundled | RFC 6902-like, path arrays |
| [json-diff-ts](https://www.npmjs.com/package/json-diff-ts) | 5.1.2 (2026-11-20) | 1.2 M | 5.7 KB / 2.2 KB | 0 | ESM + CJS | bundled | own changeset |
| [immutable-json-patch](https://www.npmjs.com/package/immutable-json-patch) | 6.0.3 (2026-06-24) | 379 k | 3.8 KB / 1.4 KB | 0 | ESM + UMD | bundled | RFC 6902; **apply only**, no diff |
| [@n1ru4l/json-patch-plus](https://www.npmjs.com/package/@n1ru4l/json-patch-plus) | 0.3.0 (2026-07-20) | 7 k | 7.9 KB / 2.5 KB | 0 | ESM + CJS | bundled | jsondiffpatch-style delta |
| [immer](https://www.npmjs.com/package/immer) patches | 11.2.15 (2026-12-16) | 104 M | 16.0 KB / 6.2 KB | 0 | ESM | bundled | RFC 6902-like, path arrays |
| [mutative](https://www.npmjs.com/package/mutative) | 2.0.2 (2026-11-01) | 1.7 M | n/m | 0 | ESM | bundled | as immer |
| [json-joy](https://www.npmjs.com/package/json-joy) | 18.30.0 (2026-09-08) | 84 k | n/m (2.2 MB unpacked, 19 deps) | 19 | — | bundled | RFC 6902 + extensions |
| [@sanity/diff-patch](https://www.npmjs.com/package/@sanity/diff-patch) | 7.0.0 (2026-09-22) | 2.5 M | n/m | 1 | ESM | bundled | Sanity mutations |
| newer, tiny: nano-rfc6902, mini-rfc6902 (≈150/wk), rfc6902-ordered (13 k/wk, rfc6902 fork + key order) | 2026 | — | — | — | — | — | — |

Out before measuring, with the reason:
- **immer / mutative**: they record patches from a draft recipe (`produceWithPatches`), not a diff of two
  given states. The producer would have to write every change through immer: app coupling, the opposite of the brief.
- **json-joy**: **relicensed AGPL-3.0-only** in v18 (`npm view json-joy license`; 17.x was Apache-2.0), and huge.
- **@sanity/diff-patch**: emits Sanity mutations, not a generic format.
- **nano-/mini-rfc6902**: ≈150 downloads/week, no track record.

## 3. Maintenance

- **fast-json-patch** ([Starcounter-Jack/JSON-Patch](https://github.com/Starcounter-Jack/JSON-Patch), 2.0 k★, 72 open
  issues). Dormant 2022-03 → 2026-11, then revived: 3.1.2 (2026-11-21, provenance, bundler), 3.1.3 (2026-12-08,
  [prototype pollution through inherited properties](https://github.com/Starcounter-Jack/JSON-Patch/releases/tag/v3.1.3),
  #342/#348: `replace /constructor/assign` used to replace `Object.assign`), 2.2.2 backport, 3.1.4 packaging,
  3.2.0 (2026-12-17, [named imports under Node ESM](https://github.com/Starcounter-Jack/JSON-Patch/releases/tag/v3.2.0)).
- **rfc6902** ([chbrown/rfc6902](https://github.com/chbrown/rfc6902), 384★, 14 open issues). Steady: 5.2.0 (2026-02),
  5.3.0 (07), 5.4.0 (10), 5.5.0 (11), 6.0.0 (2026-12-14). 6.0.0 ([README changelog](https://github.com/chbrown/rfc6902#changelog)):
  `diffArrays` rewritten (iterative, prefix/suffix trimming, `isEqual` instead of sub-diffs; "10% edited, N=2000:
  OOM → ~200 ms"), prototype-pollution hardening (`__proto__` rejected, only own members resolved, RFC 6901 index
  validation), `move` per RFC 6902 §4.4 (#118). Tested against [json-patch-tests](https://github.com/json-patch/json-patch-tests). Built with TypeScript 7.
- **jsondiffpatch** ([benjamine/jsondiffpatch](https://github.com/benjamine/jsondiffpatch), 5.4 k★, 63 open): active, last push 2026-10-29.
- **microdiff** (3.9 k★): active, but diff-only.
- **json-merge-patch**: last release 2021. **just-diff(-apply)**: last release 2022–2023.
- **immutable-json-patch** (59★, josdejong, author of svelte-jsoneditor): active, 2 open issues.

## 4. Measured behaviour

State shape: `{ version, items: Record[] }`, `Record = { id, title, done, tags[2], meta{owner, score} }`, N=1000
≈ 94 KB of JSON. Inputs deep-frozen, so a diff or apply that mutates its input throws. Each patch is
`JSON.stringify`ed, parsed back and applied; "round trip" = the applied result deep-equals the target.
Scripts: scratch only, not in the repo.

### 4.1 Patch size (bytes of JSON) and diff time

| Scenario (N=1000) | fast-json-patch | rfc6902 | jsondiffpatch, no hash | jsondiffpatch, hash `id`\|JSON | json-merge-patch | just-diff | json-diff-ts key=`id` | microdiff |
|---|---|---|---|---|---|---|---|---|
| insert 1 mid | 2835 ops / 166 KB | 1 op / 145 B | 82 KB | 131 B | 96 KB (whole array) | 2835 ops / 176 KB | 204 B, **round trip wrong** | 2835 ops / 227 KB |
| remove 1 mid | 2829 ops / 165 KB | 1 op / 37 B | 82 KB | 128 B | 96 KB | 176 KB | 197 B | 227 KB |
| edit 1 nested field | 60 B | 60 B | 54 B | 54 B | 96 KB | 65 B | 207 B | 81 B |
| move 10→900 | 5049 ops / 294 KB | 2 ops / 170 B, 111 ms | 145 KB | 37 B (move op), 173 ms | 96 KB | 312 KB | **0 ops, round trip wrong** | 403 KB |
| deep-equal clone | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| same keys, other order | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| set a value to `null` | ok | ok | ok | ok | **round trip wrong** (null = delete) | ok | ok | — |
| own data key `"constructor"` | ok | ok | ok | ok | **round trip wrong** | **apply throws** | ok | — |

- Every diff was deterministic (same input → byte-identical patch) and none mutated its frozen inputs.
- Deeply equal values (distinct instances, any key order) produce no op in every library.
- **Index-based** (fast-json-patch, just-diff, microdiff): an insert/remove/move rewrites the array's tail
  field by field; the patch is **larger than the whole state** (166 KB patch for a 94 KB state).
- **LCS** (rfc6902 by deep equality, no hint; jsondiffpatch only with an `objectHash`): minimal patches.
  jsondiffpatch without a hash matches objects by position → as bloated as index-based.
- **json-diff-ts with `embeddedObjKeys`** treats keyed arrays as unordered: a move gives 0 ops and an insert
  lands at the wrong index. Lossy for ordered state.

### 4.2 Large arrays: diff time and patch size by N

| Scenario | N | fast-json-patch | rfc6902 | jsondiffpatch hash=`id` | jsondiffpatch hash=JSON (app-agnostic) |
|---|---:|---|---|---|---|
| 1% in-place edits | 1 000 | 4 ms / 0.6 KB | 53 ms / 0.6 KB | 10 ms / 0.4 KB | 51 ms / 2.1 KB |
| | 2 000 | 5 ms / 1.2 KB | 391 ms | 6 ms | 205 ms |
| | 5 000 | 3 ms / 3.2 KB | **2.5 s** | 12 ms | 2.3 s |
| | 10 000 | 9 ms / 6.3 KB | **10.8 s** | 50 ms | 6.2 s |
| edit head + append tail | 10 000 | 6 ms / 0.2 KB | **7.2 s** / 0.2 KB | 20 ms | 4.4 s |
| insert head + edit tail | 1 000 | 2 ms / **322 KB** | 58 ms / 0.2 KB | 3 ms / 0.1 KB | 34 ms |
| | 10 000 | 8 ms / **3.3 MB** | **5.6 s** / 0.2 KB | 20 ms | 3.3 s |
| single insert mid | 10 000 | 5 ms / **1.7 MB** | 3 ms / 0.1 KB | 17 ms | 20 ms |
| 1% edits + 10 inserts | 10 000 | 11 ms / 3.2 MB | **25 s** / 8 KB | 7.2 s / 5.5 KB | — |

State at N=10 000 ≈ 966 KB. Reading:
- **fast-json-patch is O(N)** always, but any length change near the head sends more than the state itself.
- **rfc6902 is quadratic** once changes sit at both ends of an array (prefix/suffix trimming can't help):
  fine to N≈1 000 (≤ ~130 ms worst seen, usually < 5 ms), seconds from N≈5 000.
- jsondiffpatch is fast only with an identity hash (`id`), which is app knowledge; with a generic hash it is
  quadratic like rfc6902 and its patches are larger.
- **Generic bound for rfc6902**: `createPatch(input, output, diff)` takes a hook called on every pair; returning
  ops overrides the default. A 12-line hook that, when `input.length × output.length` exceeds a budget,
  diffs the array index-by-index (recursing with itself) and adds/removes the tail gave, for "1% edits +
  insert head": N=1 000 → 6 ms / 206 KB, N=10 000 → 47 ms / 2.1 MB, round trip exact. App-agnostic; a budget
  of ~10⁶ cells keeps LCS (minimal patches) to N≈1 000.

### 4.3 Apply: safety and mutation

Malicious RFC 6902 patches on `{a:1}`: `add /__proto__/polluted`, `add /constructor/prototype/polluted`,
`replace /constructor/assign`, `copy from /constructor`; for delta formats, a `JSON.parse`d `{"__proto__": …}` delta.

| Applier | Pollution | Legit own key `"constructor"` | Mutates target | Validation |
|---|---|---|---|---|
| fast-json-patch 3.2.0 | all 4 rejected (TypeError / missing path) | ok | opt-out: `applyPatch(doc, ops, validate, mutateDocument=false)` deep-clones the **whole** doc (`JSON.parse(JSON.stringify)`), no structural sharing | `validate=true` checks every op |
| rfc6902 6.0.0 | all 4 rejected (`MissingError`) | ok | **yes, in place**; returns a per-op result list (null or Error), so the caller checks it | per-op errors, RFC 6901 indices strict |
| immutable-json-patch | clean (`__proto__` silently ignored) | **fails: "Path does not exist"** | no; **structural sharing** (untouched subtrees keep identity, verified) | throws on bad path |
| jsondiffpatch `patch` (delta) | clean | ok | yes (clone first via `jdp.clone`) | none |
| jsondiffpatch RFC 6902 formatter `patch` | clean | **rejects "constructor"** | yes | — |
| just-diff-apply | rejected | **rejects "constructor"** | yes | — |
| json-merge-patch | clean | **drops "constructor"** | yes | — |
| **@n1ru4l/json-patch-plus** | **POLLUTED `Object.prototype`** | ok | no (returns new) | none |
| **json-diff-ts** | **POLLUTED `Object.prototype`** | ok | yes | none |

## 5. Per candidate, the verdict

- **rfc6902**: best diff quality with zero app knowledge (LCS over deep equality; a move is emitted as
  `remove` + `add` carrying the value, never `move`);
  RFC 6902 output, plain JSON; hardened and correct on edge keys; active (6.0.0 this week); 3.5 KB gz, 0 deps;
  diff never mutates. Costs: CJS only (Vite pre-bundles it; Node ESM named imports work), apply mutates in
  place (clone first, or apply into the receiver's own copy), quadratic on large arrays with edits at both
  ends, boundable through its `diff` hook (§4.2).
- **fast-json-patch**: the most used, freshly revived and hardened, RFC 6902, ESM build, `validate` and
  non-mutating apply flags, O(N) diff. But index-based arrays: an insert/remove/move near the head costs more
  bytes than the whole state; a sync would need a "send the full state when the patch is larger" guard.
- **jsondiffpatch**: excellent when given `objectHash` (identity), which is app knowledge; generic hashes are as
  slow as rfc6902 with bigger patches. Own delta format (magic numbers `[v, 0, 0]`, `_t: 'a'`); its RFC 6902
  applier rejects a legit `"constructor"` key. Larger (5.3 KB gz).
- **microdiff**: tiny and fast, but no apply (hand-rolling it is out), index-based.
- **json-merge-patch (RFC 7386)**: cannot express `null` values, replaces arrays wholesale, drops
  `constructor`/`prototype` keys, unmaintained since 2021.
- **just-diff(-apply)**: index-based, rejects `constructor` keys, unmaintained since 2023.
- **json-diff-ts**: keyed arrays are unordered (lossy), prototype pollution on apply.
- **@n1ru4l/json-patch-plus**: the prior art closest to this use (graphql-live-query sends diffs of consecutive
  results), but needs an identity hash, has 7 k downloads/week and is **prototype-pollutable**.
- **immutable-json-patch**: apply only; worth knowing for a React receiver (structural sharing), but it fails
  on a legit `"constructor"` key and adds a second library.

## 6. Recommendation

**rfc6902 6.0.0.** It is the only maintained library whose diff is minimal on arrays **without any hint from
the app**: an insert, remove or move in a list of records is one or two ops, where index-based diffs send more
than the state. Its output is standard RFC 6902, plain JSON, deterministic, and its apply is hardened and
handles every JSON key. Zero deps, 3.5 KB gz, typed, released this week with the array rewrite and the
hardening.

Conditions for using it:
- Apply into a copy the receiver owns (`structuredClone(state)` then `applyPatch`), and treat any non-null
  entry in `applyPatch`'s result list as a failed sync (resend the full state).
- If states can hold arrays past ~1 000 records, pass the generic cost-bounding `diff` hook (§4.2) so a
  diff stays in milliseconds; patches then degrade to index-based for those arrays only.
- A React receiver that relies on reference identity of untouched subtrees gets a new tree from clone+apply;
  if that matters, structural sharing is a separate decision (immutable-json-patch does it but fails on a
  `"constructor"` key).

**Runner-up: fast-json-patch 3.2.0.** Choose it if states are large and change mostly in place: O(N) diff
at any size, the widest use (18 M/week), freshly hardened, RFC 6902 (patches interchange with rfc6902's), and
a built-in non-mutating, validating apply. Its cost is bytes: list inserts/removals/moves rewrite the array
tail, so the sender needs a "patch larger than the state → send the state" guard.
