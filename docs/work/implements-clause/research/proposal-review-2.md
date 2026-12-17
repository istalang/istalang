---
description: second review of proposal 29 (revised: `implements … where`, `extends` as `&`, `todo`/`@BlocksRelease`, declare-missing-members) against spec and src; read before the next revision or before implementing it
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [proposal, review, traits, shapes]
---

# Review 2: proposal 29 (revised)

This review is a second opinion, not an instruction. Check each finding yourself before deciding.
"Confirmed" means it was reproduced with `dist/cli/main.js check`.

VERDICT: approve after fixes 1–2. Findings 3–6 are small edits to the text.

Every finding from review 1 has been addressed:
- `@BlocksRelease` replaces the `Warn` field.
- `extends` is now sugar for `&`.
- The `Encodable` implication is now declared in `.ista`.
- Generic types now take `where`.
- The check reuses the bound judgment.
- `in` entries no longer get a field from the fix.
- The vocabulary model is stated.
- The shared/extern struct and enum rules are stated.
- The blocking set is now defined.
- Stub modifiers and imports are covered.
- The minor items are covered.

The findings below come from the revision.

---

## 1. `and` both separates `where` entries and joins conditions, and the head's `:` breaks the lookahead

- **Proposal:** §1 `where`. "A name after `and` followed by `:` starts the next entry; any other `and`
  continues the entry's condition."
- **Conflicts with:**
  - The body's `:` on the same head. The proposal's own one-entry example, `where T: Sendable and
    Stringable`, sits right before the indented body's `:` on a real head. There `Stringable:` is
    "a name after `and` followed by `:`", so it is read as a second entry naming `Stringable`. That
    names no head parameter, which the proposal makes an error.
  - The proposal's own Box example: `where T: Stringable and T: Encodable` names `T` twice, and §1
    lists "a parameter named twice" as an error.
  - The principle of one meaning per token. In §8.5, `and` joins conditions. Here it also separates
    entries, and the reader has to look ahead to tell which.
- **Example:**
  ```ista
  struct Box<T> implements Stringable where T: Sendable and Stringable:   # `Stringable:` read as an entry → error
      v: T
  struct Box<T> implements Stringable & Encodable where T: Stringable and T: Encodable:  # T named twice → error
      v: T
  ```
- **Resolution:**
  - Separate entries with `,` (`where T: Stringable & Encodable, U: Comparable`), as Swift and Rust
    do and as the head's own type parameters are separated. Then `and` keeps only §8.5's meaning,
    the lookahead rule goes away, and the parser needs no special case for the body's `:`.
  - Either way, fix the Box example to `where T: Stringable & Encodable`.

## 2. `Encodable extends Sendable` leaves the host boundary needing an unnamed trait

- **Proposal:** §4: "§17.2's host-crossing types, which cross as JSON without being sendable, cross
  through the boundary's own rule, not through `Encodable`."
- **Conflicts with:**
  - Today `Encodable` means different things at different sites. `UseSite.toHost`
    (`checker/contexts/use-site.ts`) lets a disposable host type meet a codec trait without
    `Sendable`. `rules/boundary/host-boundary.ts` asks each extern parameter for `Encodable`.
    `resolution/conformance/trait-objects.ts` (`memberWitnesses`) builds `any(Encodable)` witnesses
    for a host type through `hostSite`.
  - Under sugar-for-`&`, `Encodable` is `Sendable & Encodable'`. A boundary that only wants
    `Encodable'` (the codec functions) then has no name to ask for.
  - Spec §17.2 ("parameters … must be `Encodable`… The one exception is sendability"), §8.3
    ("`Encodable` or `Decodable`, which imply it") and §7.4 all state the current model. The
    spec-changes list touches §17.2 only for the clause and §8.3 only for `any` over an extended
    trait.
- **Example:** `extern fn release(q: Queue<Order>)` with a disposable `Queue`. The boundary asks
  `Queue<Order>: Encodable`, which is now `Sendable & …`, and `Queue` isn't sendable. So either the
  boundary keeps a site-dependent `Encodable`, and the double standard the motivation removes
  survives, or the extern is refused.
- **Resolution:** name the codec-only part in `json`. For example, `trait JsonWritable { fn toJson… }`
  and `trait JsonReadable { fn Self.fromJson… }`, with `trait Encodable extends Sendable & JsonWritable`
  and `trait Decodable extends Sendable & JsonReadable`. The boundary then asks
  `JsonWritable`/`JsonReadable`, and `toHost`'s exception and `hostSite`'s exception both go.
  Derivation attaches to the codec-only traits. Add §17.2, §8.3 and §7.4 to the spec-changes list.
  Before deciding, check `codecDerivation`, which per the research inventory conjoins `Sendable`
  inside derivation.

## 3. `extends` expansion: normalize once, at construction

- **Proposal:** §4. "`T: O` implies `T: A` (§8.5: `extends A & B` implies `extends A`)", and
  "`any(O)` is `any(A & B & O')`".
- **Conflicts with:** `types/traits/trait-implication.ts`, which says "Traits declare no supertraits,
  so this is all one implies of another". These consumers all read a trait bound as one trait:
  implication, `any` normalization (§8.3), object safety, witness search, the `@OnUnmet` subject and
  the editor's stubs. If each of them expands `O` on its own, the rule lives in six places.
- **Example:** `any(Ordered & Comparable)` must normalize to `any(Ordered)` (§8.3 drops an implied
  trait). That only happens if the normalizer sees `Ordered`'s parts.
- **Resolution:** state in the proposal, so the implementation inherits it, that a named trait's
  parts are derived once, memoized on its declaration, and that every condition reads them through
  that one function. The bound keeps the name `O` for printing and hover. Implication then needs no
  new edge: it runs on the expanded parts.

## 4. The examples don't compile, or don't meet their own clauses (partly confirmed)

- **Proposal:** §1's code block.
- **Conflicts with:**
  - §3.1 templates: interpolation is `${…}`. So `fn toString(self: Version) -> String:
    "{major}.{minor}"` checks clean but returns the literal text `{major}.{minor}` (confirmed).
  - The clause's own check: `enum Level implements Stringable & Default` declares no `toString` and
    no `Level.default`, and §8.4 derives neither trait. `Box<T> implements Stringable` declares no
    `toString` for `Box<T>`.
- **Resolution:** write `"${major}.${minor}"` (or `self.major`). Add the missing witnesses, or mark
  those lines as the error the clause reports. This is a spec-bound example, and readers copy it.

## 5. `@BlocksRelease` and `@AliasFor`, and where the annotation may stand

- **Proposal:** §2. "`@BlocksRelease` on a function also carrying `@Warn`."
- **Conflicts with:** §5.5 "Function aliases": "The target supplies … any `@Warn` message …
  Place `@Warn` on the implementation." The proposal is silent on `@BlocksRelease` on an alias, and
  §5.5's "Where" list needs an entry for it.
- **Resolution:** one sentence. `@BlocksRelease` follows `@Warn`: it goes on the implementation, an
  alias inherits it, and it may stand only on a function (and a trait requirement, as `@Warn` may).

## 6. An extended shape's `[_]` constrains the extending shape's own fields

- **Proposal:** §4 "sugar for `&`", with the shape example.
- **Conflicts with:** nothing. It follows from §8.6: a part's `[_]` covers "every stored field no
  other entry names" *in that part*. In `LineItem = Priced & { qty: Int }`, `Priced`'s `[_]` also
  covers `qty`. A reader of `shape LineItem extends Priced { qty: … }` won't expect that.
- **Example:** with `shape Priced { price: Float, [_]: Encodable }`, writing
  `shape LineItem extends Priced { qty: Slot<Int> }` makes `LineItem` met by no type. The only
  report is §8.5's "no inhabited type", at a use.
- **Resolution:** state it in §4's shape bullet. Optionally, report it at the `extends` when the
  extending shape's own entry can't meet an extended `[_]`. That is a probe with no new semantics.

---

## Root causes

- **A grammar meaning settled by lookahead** (finding 1). When a word needs context to tell two
  roles apart, a separate token removes the rule. The head's type parameters already use `,` for
  this job.
- **Removing a hardcoded implication without removing the per-site meaning beside it** (finding 2).
  `Encodable`'s exception lived in the use site, not in the implication table. Declaring the edge
  in `.ista` is only complete once the boundary asks for a trait that means exactly "has codecs".
