---
description: proposal 30 of docs/proposals, a draft with open questions — `where` on an `implements` clause (proposal 29), asserting a generic type's conformance under conditions its type parameters don't declare (`Box<T>` sendable where `T` is); read before designing conditional conformance or extending proposal 29's clause
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [proposal, language, traits, generics, draft]
---

# Proposal: `where` on the `implements` clause (draft)

**Draft.** It states the need, a sketch and the questions to settle before it is specified. It
builds on proposal 29, which ships the clause without `where`.

**Motivation.**
- Proposal 29 checks a generic type at its own type parameters, each standing for any type its
  declared conditions allow. Most of a generic type's conformances hold only under more:
  `struct Box<T> { v: T }` is `Sendable`, `Inert`, `Encodable` exactly where `T` is, since those are
  derived from what values hold (§7.4, §8.4), and `fn toString<T: Stringable>(self: Box<T>)` makes
  `Box<T>` `Stringable` exactly where `T` is.
- Today such a conformance can only be asserted by declaring the condition on the type,
  `struct Box<T: Sendable>`, which narrows every use of `Box`.
- Prior art: Rust's `impl<T: Eq> Eq for Box<T>`, Swift's `extension Box: Equatable where T: Equatable`,
  C#'s `where T : …`. In each, the condition also makes the conformance; here it would only qualify
  an assertion, conformance staying structural (§8.2).

## Sketch

```ista
struct Box<T> implements Sendable & Stringable where T: Sendable & Stringable:
    v: T

fn toString<T: Stringable>(self: Box<T>) -> String: String(self.v)
```

- The clause's check runs with each named parameter standing for any type meeting both its declared
  conditions and its `where` entry. `Box<Socket>` stays an ordinary type that isn't sendable.
- `where` changes only the check: the type's own conditions, and every use of it, stay as declared.
- It follows the clause, so proposal 29's clause grammar is unchanged by it.

## Open questions

1. **Entry separator.** `where T: A, U: B`, as the head's type parameters and Swift and Rust
   separate them; or `where T: A and U: B`, which reads as logic but makes `and` both join one
   entry's condition (§8.5) and separate entries, telling them apart by lookahead (`and Name :`),
   which the body's `:` defeats: in `where T: Sendable and Stringable:` the last `Stringable:` reads
   as an entry. Review 2 of proposal 29 recommends the comma.
2. **One `where` per clause, or per trait.** One `where` asserts every trait under all its entries
   together: `Box<T> implements Sendable & Stringable where T: Sendable & Stringable` claims less than
   "sendable where `T` is, stringable where `T` is". Is the weaker claim enough, or is a per-part
   form (`implements (Sendable where T: Sendable) & …`) or a repeated clause worth its second form?
3. **Derived traits.** `Sendable`, `Inert`, `DataKind` and derived codecs of a generic type are
   always conditional on what its parameters hold. Should the clause infer that condition (assert
   `implements Sendable` and have it hold "where every held parameter is"), so `where` is needed only
   for traits met through witnesses? Or always write it, one rule for every trait?
4. **What a `where` entry is to the toolchain.** For witness search to see its conditions (a codec's
   `toJson` for a `T: Encodable`), an entry must be a real type parameter node, not an extra condition
   on the head's own (`TypeParameterType.meeting` drops out of witness candidates). About 33 files
   assume every type parameter node is a declared parameter; rename and references must treat the
   entry's `T` as the head's (research: `docs/work/implements-clause/research/where-clause-cost.md`).
   Is there a representation that avoids the audit, such as checking against a fresh instance of the
   declaration whose parameters carry the extra conditions?
5. **Entries naming several parameters.** `where T: Convertible<U>` relates two parameters; their
   entries must agree under substitution. Allowed, or one parameter per entry with conditions naming
   only declared ones?
6. **Other relations.** Only `extends` conditions (traits, shapes), or also `within`, `in`, `exactly`
   (`where K in Status`)? And `or` between entries, which would run the check once per alternative?
7. **Elsewhere.** Does `where` belong only on the clause, or also on functions (conditions written
   after the signature, as Rust and C# allow) and on a trait's head (a marker trait's rule, such as
   "every field is sendable", which proposal 29 left out)? One grammar for all, or the clause alone?
8. **The editor's stubs.** A stub for a requirement under `where` takes the entry's conditions on its
   own type parameters (`fn toString<T: Stringable>(self: Box<T>)`): the entry's, or only those the
   requirement's signature needs?

## Estimated cost

From the research above: 6–9 files beyond proposal 29's, mostly the same ones, 100–160 production
lines and 150–250 test lines, the type-parameter audit of question 4 being the main risk.
