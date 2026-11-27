---
description: raw scout report — proposal 18 (packages) checked against the current spec (syntax of its samples, § refs, privacy/ADL/externs/traces interactions, spec edits it omits); read when implementing a packages phase that edits the spec or the manifest schema
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [packages, research, spec]
---

# Proposal 18 vs the spec (scout, opus, commit 3aaaefff8)

**Brief:** find every place where `docs/proposals/18-packages.md` is invalid, stale or inconsistent
against the current `docs/spec/**`: syntax of each code sample, the manifest's compile-time const,
every § reference, `_` privacy / re-exports / ADL / externs / tests / programs / persistence
interactions, and spec text the proposal's edit list omits. Evidence per finding.

**Report (unedited):**

Proposal 18's manifest sample does not compile under the current spec; several other spots are invalid, stale or silent. Most § numbers survived the 2026-11-19 split. (Samples checked with `ista check` on a scratchpad copy; original: 3 errors; corrected spelling in 2 below: exit 0.)

## 1. Code samples

1. **L59–61 `programs:` with `main: "/app/main"`** → §3.2 *Indented values*, "What it builds": "names as keys … → `T{…}` or `struct{…}`"; a map needs "quoted keys". Compiler: error 5001 "Expected Map<String, String>, found struct { main: String, reindex: String }". → **invalid**. Fix: `"main": "/app/main"`, `"reindex": "/app/tools/reindex"`.
2. **L63–72 `Source.Git:` / `Source.Path:` / `Source.Symlink:` with indented args** → §3.2 "Named form": "a variant named there is a compile error naming its call (§5.3)"; §5.3 "Only by its call": "a block below it (§3.2) [is a] compile error". Error 5139. → **invalid**. Fix: `"/lib/http-router": Source.Git(url: "github.com/owner/router", ref: "v1.4.2")` (or bare `Git(` … `)` with one arg per line — §5.3 "Qualified names" allows bare variants where the enum is expected; §2.1 line breaks separate items in parens; verified).
3. **Struct construction `Package:` + indented fields** → §3.2 "Named form", §5.2. → ok.
4. **Map with quoted string keys, indented** (`links`) → §3.2 "Entries", "Map keys". → ok.
5. **`[:]` / `[]` as field defaults** → §3.3: "Where a `Map` is expected, `[]` is an empty map"; empty literal "takes its type arguments from an expected type". → ok.
6. **`homepage: String? = none`** → §5.2 *Field defaults*, §5.1. → ok.
7. **`Git(url: String, ref: String, dir: String = "")`, bare `Local`** → §5.3 "Declaration": defaults trail; "A variant without fields is its name alone". → ok.
8. **`import Package, Source from '/std/package'`** → form ok; leading-`/` path not defined by current §13.1 and rejected by `src/foundation/language/names/import-paths.ts`. → ok once §13.1 is edited.
9. **Comments** → §2.1. → ok.
10. **Field named `ista`** → §2.2: `ista` is a keyword only "among a head's modifiers". → ok.
11. **Hyphens in path segments** (`http-router`, `package-lock.ista`) → §13.1 only says "names separated by `/`"; never defines characters; §2.1 identifiers allow no `-`. → **ok-but-unclear**; new §13.1 should state segment characters.

## 2. Compile-time value and names

12. §5.1: "A top-level `const` can hold a literal, `none`, … or a tuple, struct, enum variant, array or map built from these values". → ok; §5.1 still right.
13. `package`, `lock` absent from §2.2 reserved/contextual lists and §19.1 prelude. → ok. Trap: `import * as package from '/std/package'` clashes with `const package` (§13.1).
14. Variant names `Path`, `Symlink`, `Local`: no prelude/std clash. → ok.

## 3. § references

15. §13.1, §13.2, §17.1, §17.3, §19.2, §5.1 still match topics. `last_verified: 2026-11-18` predates the split.
16. **"§17.3: `ista run` and `ista build` with programs"** → §17.3 *Running a program locally* specifies only `ista run <entry>`; `ista build` not found in `docs/spec/`. → **gap**.
17. **"An argument containing `/` or ending in `.ista` is a file path, as today"** → not in spec; CLI behaviour. → ok-but-unclear.
18. **"(resolves tracker F1)"** → F1 cites §13.1's `ista.json` root, which the current §13.1 no longer says. → **stale ref** in F1.

## 4. Interactions

19. **`_` internal modules vs `_` declarations, test modules** → §13.1 *Exports*: `_` names "only a test module (§18) may also name, from the modules it imports"; §18: "A test module also sees the private (`_`) declarations of the modules it imports". So any test module, including another package's, sees `_` declarations of a dependency's public modules, while proposal closes `_` modules to dependents' tests. → **contradiction / double standard**.
20. **Re-exporting an internal module** (`export * from './_impl'`) → §13.1: "A re-export adds names to the public interface only". Proposal silent. → **gap**.
21. **Internal types reaching dependents, ADL and conformance** → §13.1 ADL: "A function is also found through the modules that declare its arguments' types"; §8.2 *Structural conformance*: required functions "in the module declaring one of those types". Proposal silent on whether ADL/conformance from a dependent reach an internal module. → **gap (significant)**.
22. **`endings` → `/std/_endings`** → §19.2 `endings`: "Importable like any std module, though no program needs it". → **contradiction**; §19.2 edit must change it.
23. **Primitive homes and `regex`** → §13.1 examples `strings.trim`, `math.sqrt`, "import it from `'regex'`"; §19.1 re-exports primitives "from their homes (§4.1)"; §4.1 never names the homes. → **gap** (spec's own).
24. **Prelude's identity** → §17.3 extern keys spell `prelude.Optional<T>`; proposal says only "The prelude stays implicit". → **gap**.
25. **Externs "bound by these paths"** → §13.1 "bound by module-qualified name"; §17.3 keys "the module's name … `purchase.chargeCard(String, Int)`"; §17.2 "Checked at deploy … under that name". → **gap**: §17.3 key spelling/examples need rewriting; two copies of a package = two keys the host binds separately.
26. **Hosts' own paths vs identity** → §13.1 *Paths*: "a host may use its own paths and its own module store". → ok-but-unclear.
27. **Traces and waypoints** → §12 "`at function (module:line:column)`", §18 `waitingAt` "`module:line:column`". → **gap** (spelling only).
28. **`/test` reserved root** → §18: test module = file ending `.test.ista`; no `/test` root anywhere. → ok-but-unclear.
29. **Finding sources and tests** → §13.1 *Project sources* skips `vendor/`, `node_modules/`, hidden dirs; §18 `ista test` finds modules "as `ista check` finds sources". A `Source.Path` package inside the root's tree would be checked twice (as `/app/...` and as its mount). `ista test` and dependencies' tests unstated. → **gap**.
30. **Entry form** → §17.1: "Every program has exactly one `live async fn main()`". → ok.
31. **"Running work survives upgrades …"** → current §14 *Versioning*: "An instance's code is fixed for its whole lifetime". Proposal 10 (active) matches by "its key … its module and name, with its parameter types only for an overloaded name" (consistent), `> return …`, `keep`, `restart` match; but proposal 10 *Left for later*: "Packages: a library shipping migration files for its own functions (§13.2)". → ok-but-unclear: state the claim depends on proposal 10.
32. Proposal 9 (active): "named as every declaration is, by its module and name" — consistent. Proposal 15 is done; no module-path keying. → ok.

## 5. Spec edits the proposal omits

33. Bare std imports/path mentions missing from the edit list: §5.5 (`'json'`), §6.1 (`'math'`), §7.1 (`'inbox'`), §11.3 (`'strings'`), §13.1 (sample + prose `'regex'`, `'json'`), §13.2 (`'billing/charge'`), §17.1 (`'runtime'` ×2), §18 prose (`import idle, reaches from 'testing'`), §19.2 intro (`'time'`), §20.1, §20.3, cheat sheet line 184. Outside spec: `docs/guide.md` 6 imports. `ista.json` also in `arch/architecture.md:396`, `work/tracker.md`, `audit/audit-items.md`, `review/guessed-forms.md`.
34. Also needed: §17.3 extern keys (25), §19.2 `endings` (22), §8.2/§13.1 ADL for internal modules (21), §12/§18 trace spelling (27).

## Inside proposal 18 itself

35. **Vendor folder** — "no vendor folder in `Locked` (it is `name@version`)" vs "Two paths at the same version share one folder, keyed by content": same `name@version`, different content (fork, branch commit with unchanged `version`) collides. → **contradiction**.
36. **`Path` packages** — "a folder inside this manifest's repository" + `Revision.Local` "already in the repository": a `Path` link inside a fetched dependency lives in that dependency's repo — `Local` or `Fetched`, copied or not? → **gap**.
37. **Symlinked forms identity** — sample symlinks `/lib/http-router/lib/forms` → `/lib/forms`, yet identity list shows `/lib/http-router/lib/forms/form` and the diagnostics example shows the two copies at 1.4.2 vs 1.7.0; under the sample's manifest they are one copy. → **inconsistent illustration**.
38. **"No ranges"** vs `ista: "^0.1"`; its semantics unstated. → ok-but-unclear.
39. **Finding the root** — "the directory holding `package.ista`", but not how found (upward search?). → **gap**.
