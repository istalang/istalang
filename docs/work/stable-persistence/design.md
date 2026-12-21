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

- **Functions.** One key spelling, shared by entry keys and the checker's caller keys (one home):
  - a declaration: its module, its name and, for an overloaded name only, its written parameter
    types (never its place among the overloads);
  - a nested function or lambda: its parent's key, then its name where it has one, else its type
    where no sibling shares it, else its normalized code, else its ordinal among the siblings still
    tied (entry keys must be total);
  - a field-loop pass: its owner's key, its ordinal among the owner's field loops and the field's
    name (never a block id or an offset).
  - The offset spelling (`id@offset`) and the overload position go.
- **Instances.** A folded or unfolded generic instance is named by its member key: its entry key
  and its type arguments' table keys. A shared (folded) entry's own key is never persisted.
- **Types.** The table key, computed today and dropped, is kept. The type entry's `name` label
  derives from it.
- **Variants.** By name. A union's or `any`'s variant name is already its member's table key.
- **One ordering rule.** Functions, types and dictionaries are each numbered by the 64-bit digest of
  their key (`spellingDigest`), and their digest arrays (`functionKeys`, `typeKeys`,
  `dictionaryKeys`) sit in the Definition and in the run tables. A digest collision refuses the
  build, per kind.
- **Variant fields in name order,** like struct fields: one layout rule for both.
- **Capture names.** A function entry keeps its captures' names, in capture order.

## 2. Function fingerprints

A function's **fingerprint** hashes, independent of the compiler:

- its declaration's canonical syntax tree, positions excluded (nested functions included);
- the definitions of the types it mentions;
- the signatures of the functions it calls.

Equal fingerprints mean an unchanged function, so a frame of it can move to another program. A
toolchain upgrade changes no fingerprint unless the function is std's and std changed. The syntax-tree
walk (`nodePath`, below) is the same one keyed parks use: one walk.

## 3. Keyed parks

- `park` gains two operands:
  - `site`: the path of its `await` or `select` node in its declaration's syntax tree, positions
    excluded, plus the field name inside a field-loop pass;
  - `keeps: [{register, key}]`: every register live after it, each with its meaning:
    - a variable: its declaring name's path;
    - a temporary: its site's path and its role (`cursor`, `step`; `key`, `value`, `field`), never
      allocation order; the flow IR gains the role where one site makes several temporaries;
    - a wait's internals: the site and `#wait`, `#case<i>`, `#future<i>`;
    - a run-time field loop's counter, count and struct.
- `keeps`' registers are schema registers, so every optimizer pass renames them as it renames any
  operand: no optimizer or codegen change.
- **A validator** checks, per park, that what is live after it (but its `dst`) is within `keeps`,
  and that keys and sites are unique per entry. It runs over every optimized corpus entry.
- **The snapshot writes only what a park keeps,** in `keeps` order. Dead registers (about 4% of an
  instance today) are no longer persisted; restore fills the rest with nothing. `transients` name
  a keep, not a register.

## 4. The legend

A program's **legend** says what each of its persisted indexes means. It derives from the run
tables (memoized by their hash) and is written in its own small format, `istalang-legend`, through
`formats/format.ts`:

- functions: key, fingerprint, capture names, and per park its label, site and keep keys;
- dictionaries: member keys;
- types: key, kind, and fields and variants by name, each field's type by key;
- the program's release version, when proposal 10 gives it one.

The store keeps a legend per program hash, written at every deploy, of a Definition and of a built
module alike (today a built module's deploy writes nothing). Snapshots are unchanged in what they
name: their program's hash.

## 5. Translation at restore

- **A snapshot of the running program** restores as today, with no translation.
- **A snapshot of another program** is translated when the store can't run its own program: no
  Definition is stored for it, its format is no longer readable, or it was a built module no longer
  deployed. `translated(snapshot, from: Legend, to: Legend)` builds one plan per pair of legends
  (memoized) and walks the snapshot once:
  - functions, dictionaries and types by key, through `definition/references.ts` `renumbered`;
  - a frame: its function by key with an equal fingerprint, its park by site, its registers by keep
    key;
  - a closure's captures by name;
  - variants by name;
  - a struct or variant whose key matches but whose shape differs, by code-free rules: a field in
    both recurses, a removed field is released (§16), an added field takes its declared default,
    else `none` where its type admits it.
  - Objects keep their ids, so sharing, cells and handles keep their identity.
- **Refusal.** Anything without a counterpart (a key, a changed fingerprint, a site, a keep key, a
  field without a default, a removed variant) refuses the instance's load, with one diagnostic
  naming each unmapped item by its key. Nothing is half-translated.
- **A key-rewrite seam.** `translated` reads the target's keys through a lookup it is given,
  identity by default. Proposal 10 passes its release-mount rewrite (`/pkg/…` of release X to
  `/vX/pkg/…`) through it; this design spells no mount.
- **std and the prelude** are keyed and fingerprinted like user code. A frame paused in a std
  function a toolchain changed, or a wait whose prelude internals changed, is refused like any
  changed function.

## Not in this design

- Renames and moves (they look like a removal plus an addition), retyped fields needing user code,
  and which program an instance should run: proposal 10.
- Proposal 31's mid-function moves.
