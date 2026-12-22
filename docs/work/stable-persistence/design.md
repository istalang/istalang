---
description: design of stable persistence — the final state where a snapshot written by one compiled program is read by another (a newer toolchain, another build of the same sources, a later release) by meaning instead of by index; durable keys, function fingerprints, keyed parks, the per-program legend and translation at restore; internal, no language change; read before changing keys, parks, snapshots, the store or restore, and before implementing proposal 10
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [design, runtime, persistence, snapshot, keys]
---

# Stable persistence: design

**Goal.** A snapshot stays positional and compact, and each compiled program records once what its
positions mean. Any later program can then read the snapshot by meaning. Nothing in the language
changes. Proposal 10 (`docs/proposals/10-upgrading-persistent-work.md`) builds its releases on it.

Today every persisted reference is an index: functions, dictionaries and types by their place in the
program's tables, a frame by its park's instruction position and every register by number, a
struct's fields by offset. Any change to the program, or to the compiler, moves them, and the store
refuses a snapshot whose program it can't run (`unknownDefinition`).

Research, raw: `research/stable-references.md`, `research/stable-frames.md`,
`research/stable-values.md`.

## 1. One durable key per persisted thing

- **One spelling, checker-owned.** One module spells durable keys for functions and types, and
  serves the checker's caller keys, lowering's entry keys and table keys alike. It lives
  checker-side (lowering imports the checker, never the reverse); lowering reads it through the
  checker's surface (`CallerKeyQueries`, widened). Today's two type walks (caller keys'
  `#typeKey` and lowering's `tableKey`, both `typeKeys.keyWith` over qualified identities) become
  one, the identity spelling a parameter where the two uses genuinely differ.
- **Functions.** Its rule is §6.1's callers' keys, which already exists and is stated in the spec:
  - a declaration: its module's canonical name and its own name, kept apart (`Approval.render` of
    `/pkg/main` and `render` of `/pkg/main.Approval` stay two keys), and its parameters' types,
    spelled by the structural walk table keys use. Never its place among the overloads.
  - a nested function or lambda: its parent's key, then its type where no sibling shares it, else
    its normalized code (source text without comments and layout, §6.1).
  - **Ties are a parameter.** Where siblings still tie, callers get no key (§6.1, warned, as
    today) and entries, which must be total, take their ordinal among the tied siblings. A tie is
    the only place the two uses differ.
  - a field-loop pass: its owner's key, its ordinal among the owner's field loops and the field's
    name (never a block id or an offset).
  - The offset spelling (`id@offset`, `EntryKeys.node`) and the overload position go.
    `entry-keys.ts` keyed overloads by position because "a signature can hold types only an
    instantiation reduces". Should two top-level overloads still spell one key from their declared
    parameter types, they are a tie like any other: the ordinal among the tied, and the case is
    named in P1's report.
  - Caller keys change with this spelling (module and name apart) and their golden is regenerated:
    no program or persisted state relies on any key yet.
- **Instances.** A folded or unfolded generic instance is named by its member key: its entry key
  and its type arguments' table keys. A shared (folded) entry's own key is never persisted.
- **Types.** The table key, computed today and dropped, is kept.
- **Variants.** By name. A union's or `any`'s variant name is already its member's table key.
- **One ordering rule.** Functions, types and dictionaries are each numbered by their key's
  spelling, so alike entries stand together, which a built module compresses by (numbered by the
  keys' digests, a large form's module was 11 KB larger in brotli). Their digest arrays
  (`functionKeys`, `typeKeys`, `dictionaryKeys`, `keyNumberOf`) sit in the Definition, never in the
  run tables. A digest collision refuses the build, per kind.
- **Instances sharing an entry with no dictionary** are listed on it, by key and captures' types
  (`sharing`): a function value of one says which entry it runs, not which instance it is.
- **Variant fields in name order,** like struct fields: one layout rule for both.

## 2. Source identity: fingerprints and sites

Both are spelled from **normalized code**: the formatter's canonical output at unbounded width,
comments dropped, living beside the formatter (the checker's durable keys import it, a layer
edge `dependency-layers.mjs` allows) (`normalizedCode(tree, node): NormalizedCode`, its `text` and `spanOf(inner)`,
an inner node's span in that text, which the printer maps). The formatter is already the one
home of "what is layout", so reformatting, comments and every layout the formatter rewrites
(line breaks as `,`, a body on its header's line, clarifying parentheses, brace or indented
structs) spell one text, while structure (a statement moved out of an `if`) stays apart.
Rejected: flat source text with whitespace collapsed (it makes different code alike, so a
fingerprint would miss a real change), and a second canonical rendering from the tree (a second
home of layout rules, tied to the tree's shape).

- An ista instance's **fingerprint** (a `fingerprint` on its entry, or on its dictionary where
  instances share the entry) covers its text and what each place in that text resolves to. No other
  instance has one: simple code and externs have no frame, and a live run persists none. It hashes:
  - its declaration's normalized code (nested functions included);
  - each place's type, by its position, never the set of types mentioned: two inferred results
    swapping their types leave that set, and the text, alone;
  - the types so reached and its type arguments, **transitively** through field and variant types,
    each as its durable key (§1), its declaration's normalized code, its parts' keys in order, and
    whether it may reach a disposable and the `dispose` taking it, declared apart from it;
  - for a nested function, each capture's type and whether it is a cell, which its outer function
    decides;
  - each function it calls statically, at its place, as its durable key (§1), the normalized
    code of its signature (the declaration without its body) and the context it needs, which its
    body decides (§6.1). A call through a closure or a trait's
    dictionary covers only the static signature it calls through (the function type, the trait
    method); the callee is code of its own, judged by its own fingerprint where it is paused, and
    simply runs as the newer program's where it is called later.
- **What its frames keep** is part of it: at each park, the site, and each keep's key and register
  type by key, of the instance's own registers before folding. A fact the list above misses then
  refuses the frame, where it would have read a value as another type. Not in the legend, compared at
  restore: a shared entry's registers state one member's types, so it had none of its own to compare.
- Identity is never spelled a second way: keys come from §1's module, code from normalized code.
- Code lowering builds with no body (a conversion's wrapper, a host extern's) has no text: its
  fingerprint is of its lowered code, every reference by key.
- Equal fingerprints mean an unchanged function, so a frame of it can move to another program. A
  toolchain upgrade changes a fingerprint only where std's source or the formatter's canonical
  output changed; either refuses a restore, never misleads one.
- A **position** within a function is a span (start and end) in the function's normalized code,
  so nested expressions starting together (`f(x)`, `f(x).y`) stay apart. Equal
  fingerprints mean equal normalized code, so positions agree exactly where frames may move, and
  differ only where the fingerprint already refuses. A **site** is its `await`'s or `select`'s
  position, plus the field name inside a field-loop pass; a **local** is its declaration's
  position.

## 3. Keyed parks

- `park` gains two operands:
  - `site`: as §2 spells it;
  - `keeps: [{register, key}]`: every register live after it, each with its meaning:
    - a variable: its local's position (§2);
    - a temporary: its expression's position and its role (`cursor`, `step`; `key`,
      `value`, `field`), never allocation order; the flow IR gains the role where one site makes
      several temporaries;
    - a wait's internals: the site and `#wait`, `#case<i>`, `#future<i>`;
    - a run-time field loop's counter, count and struct.
- **`keeps`' registers are reads of the park** (`operandsOf` returns them), so liveness keeps them
  alive across it and live-after-but-`dst` equals `keeps` exactly. This is what makes the snapshot
  carry no dead register, keeps the optimizer from coalescing two keeps, and gives debug and
  release builds the same keep set.
- `keeps`' registers are schema registers, so every optimizer pass renames them as it renames any
  operand: no optimizer or codegen change.
- **A validator** checks, per park, that what is live after it (but its `dst`) is within `keeps`,
  and that keys and sites are unique per entry. It runs over every optimized corpus entry.
- **The snapshot writes only what a park keeps,** in `keeps` order. Dead registers (about 4% of an
  instance today) are no longer persisted; restore fills the rest with nothing. `transients` name
  a keep, not a register.

## 4. The legend

A program's **legend** says what each of its persisted indexes means. It derives from the run
tables and the **program's keys** (what they don't say, read off the Definition), and is written in
its own small format, `istalang-legend`, through `formats/format.ts`:

- functions: key, an ista instance's fingerprint (any other is mapped by its key alone), captures by
  name and type, the instances sharing it, and per park its label, site and keep keys;
- dictionaries: member keys, fingerprints, captures' types;
- types: key, kind, whether it may reach a disposable, and fields and variants by name, each field's
  type, with the function computing the fields a declaration gives defaults;
- context constants: name and type.

A program's **identity** hashes its run tables and its keys, so one identity has one legend. **A built
module embeds the keys only where its program makes instances** (a context's start, or an extern
taking an ista function): a browser's live module carries none, nor any frame's instructions.

Types are spelled by table key, the identity the tables number by. The interface format
(`formats/interface.ts`, proposal 26) is not reused: it describes JSON crossing to a host, written
only with `--interface`, and holds no positions; the legend describes layout, for every deploy.

The store keeps a legend per program hash, written at every deploy, of a Definition and of a built
module alike (a program making no instances has none). Snapshots are unchanged in what they
name: their program's hash.

## 5. Translation at restore

- **One path.** Every snapshot read from the store is `translated` from its program into the one
  running it. Its own gives it back as it is. Another's builds one plan per pair of legends
  (memoized) and walks the snapshot once:
  - functions, dictionaries and types by key; a function value of an entry several
    instances share with no dictionary, only where every one of them is there and they still run alike;
  - a frame: its function by key with an equal fingerprint (a shared entry's frame by its
    member's key: the shared entry's own key moves as members join), its park by site, its registers by keep
    key;
  - a closure's captures, and context constants, by name, each of the same type;
  - variants by name;
  - a struct or variant whose key matches but whose shape differs: a field in both recurses, a
    removed field is released (§16), an added field takes its declared default by running the
    struct's fields entry with that field omitted (user code: its failure refuses the load), else
    `none` where its type admits it.
  - a shared struct's cell says whose it is (`shared`), since its struct's type, an anonymous one,
    changes with its fields; the row is the shared struct's.
  - a std type's added field has no default to run, only `none`: an entry the std alone decides is
    lowered alike for every program, so none is lowered for the few that persist.
  - what a removed field held is disposed as its type declares, so its type must still be in the
    program: one whose last use was that field isn't, declared or not, and the snapshot is refused.
  - a type that comes to reach a disposable, or no longer does, is as any other: a snapshot says
    nothing of how holders are counted, which the running program's types decide as it is read back.
    A function whose key spells the type is keyed by its disposability too, so a closure of a lambda
    capturing it has no counterpart then, and the snapshot is refused.
  - Objects keep their ids, so sharing, cells and handles keep their identity.
- **Which program is running:** its own while the store can run it; else the one the host activates
  or starts, or, for `retry`, `terminate` and `inspect`, which name none, the one deployed last.
- **A default is computed as something first reads its field,** another default among them, so no
  order over the instance's objects is needed; two reading each other refuse the load.
- **A map two of whose keys become equal,** their type having lost the field telling them apart,
  refuses the load: which value to keep isn't the runtime's to choose.
- **Defaults and releases run in a run of the instance's own that reaches no other,** before anything
  resumes, where the world runs the instance; it is then written at once, so they happen once, and the
  log records they wrote leave with it.
- **Terminating needs no translation:** a panicked instance the running program can't stand for ends
  as terminated, nothing it held disposed.
- **Refusal.** Anything without a counterpart (a key, a changed fingerprint, a site, a keep key, a
  field without a default, a removed variant) refuses the instance's load (a failing default too), with one diagnostic
  naming each unmapped item by its key. Nothing is half-translated.
- **No key is rewritten on the way.** Proposal 10's release mounts (`/pkg/…` of release X as
  `/vX/pkg/…`) need more than a lookup here, which a seam would have hidden: a legend holds only
  digests of key spellings, so a path in one can't be rewritten; and fingerprints hash the keys of
  the types and callees they reach, so a remount changes the fingerprint of every function naming
  one. That design starts from keeping the mount out of both spellings, or from both spellings kept.
- **An instance read only for how it ended** (a watched one, in a world that doesn't run it) is
  translated no further than its status, and disposes nothing: whoever watches it needs no more, and
  isn't refused for what it holds.
- **std and the prelude** are keyed and fingerprinted like user code. A frame paused in a std
  function a toolchain changed, or a wait whose prelude internals changed, is refused like any
  changed function.

## Not in this design

- Renames and moves (they look like a removal plus an addition), retyped fields needing user code,
  and which program an instance should run: proposal 10.
- Proposal 31's mid-function moves.
