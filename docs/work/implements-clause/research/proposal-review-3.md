---
description: third review of proposal 29 (rev 3: `where` moved to proposal 30, Encodable/Decodable imply nothing) against spec, src, std and examples; read before the next revision or before implementing it
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [proposal, review, traits, json, boundary]
---

# Review 3: proposal 29 (rev 3)

This review is a second opinion, not an instruction. Check each finding yourself before deciding.
"Confirmed" means it was reproduced with `dist/cli/main.js check`.

VERDICT: changes required. Only §4's "`Encodable` and `Decodable` imply nothing" bullet blocks
approval. The rest of the revision resolves review 2:
- `where` moved to proposal 30, which also removes the `and` ambiguity.
- "Expanded once" is now stated.
- A shape's `[_]` rule is stated.
- `@BlocksRelease` now follows `@Warn` on aliases.
- The §1 examples now check clean (confirmed).

---

## 1. "Encodable/Decodable imply nothing" lets ista code forge a disposable host handle (confirmed)

- **Proposal:** §4. Both traits come to mean "has codecs" everywhere, "a derived codec no longer
  asks `Sendable` of its type", and the boundary asks "`Sendable` unless a host type".
- **Conflicts with:**
  - §16 and §17.2: a disposable host type "has an identity of its own" and "a copy would be a second
    handle to the one resource" (`checker/contexts/use-site.ts`).
  - Today the only thing stopping user code from decoding one is that the codec traits require
    `Sendable`. The site restriction (`toHost`) is the safety rule itself, not an accidental double
    standard.
- **Example:**
  ```ista
  extern shared struct Lease
  extern fn dispose(self: Lease)
  fn forge(text: String) -> Result<Lease>: json.parse<Lease>(text)
  ```
  Today this is error 5101, "Lease doesn't satisfy Decodable: it needs every value inside it to be
  sendable." Under rev 3 it checks clean and mints a second handle to one host resource from any
  JSON. Each of the two holders then disposes it.
  `T.fromJson(…)` in generic code under `T: Decodable` does the same. Going the other way,
  `json.encode`, `log.info` and `testing.assertEq` start writing live handles.
- **Resolution (recommended):** drop this bullet, and its spec-changes lines for §7.4, §8.3, §8.4
  and §17.2, from proposal 29. Its motivation no longer depends on it: bullet 3 is now about naming
  composed traits. The current design states the rule in one place: the hardcoded edge plus
  `UseSite.toHost`. If unifying it is still wanted, give it its own proposal, which has to keep
  decoding host handles possible only at the boundary. One option is codec-only traits private to
  std, which user code can't name, so `trait Encodable extends Sendable & _Writes` and the boundary
  asks `_Writes`.

## 2. The rev-3 boundary rule refuses existing generic externs and nested host types

- **Proposal:** §4 and the §17.2 spec change: "an extern's parameters, results and constants must
  be `Encodable`, and `Sendable` unless a host type".
- **Conflicts with:**
  - `examples/bpms-app/bpms/_store.ista`:
    `extern live async fn insertRow<R: Encodable>(op: String, table: String, row: R) -> RowId`. `R`
    is neither known `Sendable` nor a host type, so the rule refuses it. Every generic extern in the
    examples would need `& Sendable`, and that addition shuts disposable host types out of `R`.
  - §17.2 today: a host type "still crosses to its own host, alone or *inside other values*".
    "Unless a host type" covers only the bare type, so `struct Job { lease: Lease }` would be
    refused.
- **Resolution:** this is resolved by finding 1's resolution, which leaves the boundary as it is. If
  the change is kept, the rule has to be "Sendable apart from the host-type parts", and that is
  today's `toHost` judgment restated.

## 3. Cross-proposal: proposal 27 relies on the implication rev 3 removes

- **Proposal:** §4 versus `docs/proposals/27-encodable-closures.md` (active). 27 says "`encodable`
  implies `sendable`. A lambda converts to an `encodable fn` type only if every capture is
  `Encodable` and `Decodable`."
- **Conflict:** under rev 3 a capture can be `Encodable & Decodable` without being sendable (a host
  handle), so 27's `encodable ⇒ sendable` stops holding.
- **Resolution:** finding 1's resolution keeps 27 sound. Otherwise 27 must ask `& Sendable` of
  captures. Either way, list the dependency under §4 so whichever proposal lands second knows it.

## 4. Minor: stale comment to keep in mind

`src/stdlib/json/json.ista` (above `_toJson`) says host types have codecs "though it isn't Encodable
or Decodable, which imply Sendable". That is true today and stays true under finding 1's resolution.
Edit it only if §4's change survives.

---

## Root cause

- **A safety rule read as a double standard.** Review 2 called `Encodable`'s site-dependent meaning
  a double standard. The rev-3 fix removed the site and the safety rule with it. It also widened
  proposal 29 past its own motivation. Changes to what a well-known trait admits touch handle
  identity, persistence and the host boundary, and belong in their own proposal with that
  inventory. In a type-feature proposal they ride along without one.
