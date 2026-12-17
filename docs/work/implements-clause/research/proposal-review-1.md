---
description: review of proposal 29 (the `implements` clause, `todo()`, `@Warn`'s `blocksRelease`, the declare-missing-members fix, `extends` on trait and shape heads) against the spec and src; read before revising or implementing proposal 29
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [proposal, review, traits, shapes]
---

# Review: proposal 29 (5-section version)

This review is a second opinion, not an instruction. Check each finding yourself before deciding.
Findings are ranked, most severe first. "Confirmed" means it was reproduced with `dist/cli/main.js check`.

VERDICT: changes required. Findings 1–3 change the proposal's rules, and 4–6 conflict with the spec or the code.

---

## 1. `Warn` with two fields breaks every `@Warn{"…"}` (confirmed)

- **Proposal:** §3: `struct Warn { message: String, blocksRelease: Bool = false }`. It says
  "`@Warn{"…"}`, with one value, keeps its meaning."
- **Conflicts with:** spec §5.2: "A struct with exactly one field may take its value without the
  field's name". The checker enforces this as error 5204. Spec §5.5 documents `@Warn{"message"}`.
  The prelude uses the form itself, at `src/stdlib/prelude/prelude.ista` (`@Warn{"write xs[a..b]"}`,
  `@Warn{"write m[k] = v"}`).
- **Example:** with `struct W2 { message: String, blocks: Bool = false }`, writing `@W2{"hello"}`
  gives `error 5204: Only a struct with exactly one field takes a value without its name; W2 has 2.`
- **Resolution (recommended):** keep `Warn` with one field. Add a fieldless prelude marker,
  `struct BlocksRelease`, so `todo` is `@Warn{"not implemented yet"} @BlocksRelease fn todo() -> Never`.
  An annotation is an ordinary struct (§5.5), so this adds no new language rule. Decide whether
  `@BlocksRelease` without `@Warn` is allowed, and what it reports. The alternative is changing §5.2
  to "one field *without a default*". That is a language-wide change that also reaches `OnUnmet` and
  `MustUse`, so it belongs in its own proposal.

## 2. §5 "Clashes" adds a merge rule that `&` makes unnecessary, and its example is unsound

- **Proposal:** §5, "Flattening" and "Clashes". Two requirements with one name become one when every
  witness of one fits the other. "That one is kept: `x: Int?` over `x: Int`." Any other pair is an
  error at the `extends`.
- **Conflicts with:** §8.2, "Several traits", and §8.3/§8.5. `T: A & B` already has a meaning:
  meeting is part by part, with no merging and no clash error. `any(A & B)` exists and is normalized
  (an implied trait drops out, §8.3). The example keeps the wrong side. A witness `x: Int` fits
  `x: Int?` (results are covariant), but a type storing `x: Int?` fails the `x: Int` requirement.
  Keeping `x: Int?` therefore lets a type meet `LineItem` without meeting the shape it extends.
- **Example:** `trait A { fn get x(self: Self) -> Int }`, `trait B { fn get x(self: Self) -> Int? }`,
  `trait C extends A & B`. Under the rule as written, a type with `x: Int?` meets `C` but not `A`.
  That contradicts "a trait implies each trait it extends".
- **Resolution:** define `trait O extends A & B { own }` as exactly the condition `A & B & O_own`,
  and do the same for shapes. Meeting, implication, `any(O)` conversion, object safety and the
  "no inhabited type" error then all follow from existing rules. Delete "Flattening" and "Clashes".
  A requirement pair no type can meet together gives an unmeetable trait, as `T: A & B` gives today.
  If an error at the `extends` is wanted, report it as a lint, not as a new merge semantics.

## 3. Trait implication would have two mechanisms

- **Proposal:** §5 "Implication": "§8.5's chain gains this edge".
- **Conflicts with:** `src/compiler/checker/types/traits/trait-implication.ts`, whose banner says
  "Traits declare no supertraits, so this is all one implies of another". It hardcodes
  Encodable/Decodable ⇒ Sendable, Sendable ⇒ Inert and Sendable ⇒ DataKind. The `any(…)` rules in
  §8.3 also name "Encodable or Decodable, which imply it".
- **Example:** once `extends` exists, `trait Encodable extends Sendable` in the `json` module says
  what the hardcoded edge says. Both mechanisms would then answer one question.
- **Resolution:** move the declarable edges (Encodable/Decodable ⇒ Sendable) into the `.ista`
  declarations with `extends`, and keep only the derived ones (Inert, DataKind) hardcoded. If that
  is wrong, state why in the proposal. First check §17.2's exception, where a disposable host type
  crosses as JSON without being sendable, and see whether it really breaks the edge.

## 4. Generic types can't assert their usual conformance, and the examples use traits that don't exist

- **Proposal:** §1 "Generic types": "A conformance holding only under extra conditions … can't be
  asserted; a `where` clause on the head could later add it."
- **Conflicts with:** the derived traits the clause lists (`Sendable`, `Inert`, `Encodable`, §8.4).
  They are derived from the fields, so for any `struct Box<T> { v: T }` they are always conditional
  on `T`. `struct Box<T> implements Sendable` therefore always fails. The only way to assert it is
  `Box<T: Sendable>`, which narrows every use of `Box`. Nothing in the spec defines a `where` clause.
  The examples rely on `Equatable` and `Hashable`, and neither exists. `==` is built in for every
  type (`foundation/language`), so the `Box<T: Equatable> implements Equatable` case cannot arise.
  `Drawable` doesn't exist either, and `Monoid` exists only as a §8.2 example.
- **Resolution:** decide now. Adding condition syntax later changes the clause's grammar. One option:
  the clause may take conditions on the head's own parameters, for example
  `struct Box<T> implements Sendable when T: Sendable`, checked with `T` opaque under that condition.
  The other option is to scope v1 to non-generic types and say so. In either case, rewrite the
  examples with real traits: `Comparable`, `Stringable`, `Default`, `Parsable`.

## 5. The check's reporting promises more than the code reports (confirmed)

- **Proposal:** §1 "The check": "compile error 5101 at the condition's part it fails, listing each
  requirement unmet". §4 triggers on "error 5101 reported at an `implements` clause".
- **Conflicts with:**
  - An unmet shape is error 5134 (`unmetCondition`), not 5101 (`resolution/conformance/parameter-bounds.ts`).
  - 5101 reports only the first missing requirement: "The first unmet ends it" in parameter-bounds.ts,
    and "the failure reported for the first it lacks" in `witnesses/meetings.ts`.
  - Other ways to fall short have their own codes: an unconfined witness, an endless search, a type
    holding both kinds.
- **Example:** `sum([Point{…}])` with `Monoid` lacking both members reports
  `5101 … it needs 'zero' as Monoid declares it` and never mentions `op_add`. A shape gives
  `5134 Point has no field 'price' …`.
- **Resolution:** make the clause one more place where a bound is judged. It should reuse
  `argumentWitnesses` (parameter-bounds.ts), which already serves calls, written types' noted checks
  and inference probes, and report exactly what a bound reports. In the spec, say "reported as an
  unmet bound is" instead of fixing the code and the list. The editor fix should ask the checker for
  the missing members. It must not parse them from the diagnostic's text or arguments.

## 6. The shape fix writes a field that fails its own entry

- **Proposal:** §4 "For a shape": `x: in Status` gives "the field typed `Status`".
- **Conflicts with:** §8.6's entry table: `x: in Status` means `S["x"] in Status`, which is one member
  of the union, never several. §8.6 "Implication" says `in Status` implies `Status`, and the converse
  does not hold.
- **Example:** `shape S { x: in Status }` and `struct P implements S {}`. Applying the fix gives
  `x: Status`, and the clause is still error 5134.
- **Resolution:** treat `in` entries like condition-only entries: no field, and the error names it.
  No single member is right for every author.

## 7. Two words for "meets", and `extends` with two meanings

- **Proposal:** §1 uses `implements` on struct and enum heads. §5 uses `extends` on trait and shape
  heads to add requirements. It rejects `struct Item extends Priced` because it "reads as `Item`
  gaining `price`".
- **Conflicts with:** §8.5, where `extends` already names the meets relation. `T extends Comparable`
  means T meets Comparable, and `S extends Priced` means S stores `price`, with nothing gained.
  `struct P implements Comparable` would assert the same relation under a second word. Meanwhile
  `trait O extends A` uses §8.5's word for a different act: declaring requirements rather than
  meeting them. A reader who learned `extends` from conditions gets a different meaning on heads, and
  a TypeScript reader gets TypeScript's meaning.
- **Resolution:** pick one model and say it in §8.5.
  - (a) Keep the TypeScript split. Then the "Rejected" paragraph must answer §8.5's reading, not
    TypeScript's, and §8.5 should note that `implements C` is the asserted form of `extends C`.
  - (b) Unify on `extends` on every head. A trait or shape head then means "anything meeting this
    also meets that", which §8.5 already reads it as.
  - Either way, the spec-changes list is missing a §2.2 entry: `extends` becomes a word after a
    trait's or shape's name.

## 8. Shape on a `shared` or `extern` struct defers to a rule the spec already states

- **Proposal:** §1 "Shapes": "Whether a `shared struct` meets one is §8.5's to say."
- **Conflicts with:** nothing, but §8.5 already says it. "A shared or extern struct converts to
  neither: its fields aren't read with `.`". §5.4 adds that a shared struct's fields are read with
  `->`. So a shape in the clause of a shared or extern struct is always an error.
- **Resolution:** state it beside the enum case ("an error at the clause, saying …"), so the
  diagnostic is specified rather than inferred.

## 9. `blocksRelease` doesn't say which uses count, or how the build sees them

- **Proposal:** §3: "`ista build --release` reports each such use as an error and builds nothing."
- **Conflicts with:** §17.3. A build prunes to what its `--start`/`--const` starts reach, and
  packages are compiled with the program. The proposal doesn't say whether a `todo()` in a module the
  build drops, in a dependency package, or in an uninstantiated generic blocks the build. Today 5915
  is a code plus a message string (`checker/diagnostics/boundary.ts`), so nothing structured tells a
  blocking use apart from a plain one.
- **Resolution:**
  - Recommended: "every blocking use the checker reports for the compiled program", which is the
    same set of warnings `check` shows. That keeps "diagnostics don't depend on the build" true.
  - Carry the flag in the diagnostic's data, not its wording.
  - Say whether dependency packages count. Recommended: yes, since shipping their `todo` is shipping
    yours.

## 10. Stub signatures: imports, modifiers, trait arguments

- **Proposal:** §4: stubs keep "parameter names, modes, mark, asyncness and own type parameters".
- **Conflicts with:**
  - §6.1/§8.2: a `confined` requirement needs a `confined` witness. The checker reports an
    unconfined witness separately (`meetings.ts`), so a stub without the modifier is itself an error.
  - A requirement from another module may name types the type's module never imported
    (`Self.Key: json.Json`, or a trait module's own structs). The stub would then not compile.
  - A trait's own type arguments must be substituted as well as `Self`
    (`Addable<T = Self>`, `Convertible<From, T = Self>`).
- **Resolution:**
  - Say "keeps every head modifier (§2.2)" rather than listing some of them.
  - Make the fix add the imports its stubs need.
  - Substitute the trait's arguments as well as `Self`.
  - For printing, reuse the hover path: `signatureOf` plus `formatTextWithin` in
    `editor/language-service/hover/hover-code.ts`, run on the substituted requirement. Don't write a
    second signature printer.

## 11. Minor

- §1 "joined by `&`": §8.5 joins conditions with `and` as well, and its "Spellings" rule accepts every
  spelling read one way, with `ista fmt` canonicalizing it. Either accept `and` in the clause or say
  why it is refused.
- §1 "Tooling" leaves out `.vscode/extensions/ista` highlighting. `test/vscode-grammar.test.ts`
  checks reserved words against the scanner, so decide how contextual `implements` and head `extends`
  are coloured.
- §2 `todo` adds a prelude name visible in every module. Say what a user module's own
  `fn todo(…)` does: overloads it, shadows it, or is an error. Grep found none in-tree.
- §5 "Rejected `within` on a head" argues against something nobody proposed. It can go.

---

## Root causes

- **Adding rules where existing ones already answer.** Findings 2, 3 and 5 share a pattern: the
  proposal writes new semantics (merging same-name requirements, a new implication edge, its own
  5101 wording) where the language already has the answer (`&` part by part, the implication table,
  how a bound is reported). Defining each feature as sugar over an existing construct (`extends` as
  `&`, the clause as a judged bound) removes most of §5's rules and most of the implementation.
- **Vocabulary and examples taken from other languages.** `Hashable`, `Equatable`, TypeScript's
  `implements`/`extends` and Swift's `where` show up where Istalang has its own model: built-in
  `==`, `extends` as the meets relation, derived marker traits. That is how findings 4 and 7 slipped
  in. Check each example against the prelude and §8.5's vocabulary before arguing from prior art.
- **Changing an existing declaration without re-reading its rules.** Finding 1 comes from editing
  `Warn`'s fields without re-checking the §5.2 short form that `@Warn{"…"}` depends on.
