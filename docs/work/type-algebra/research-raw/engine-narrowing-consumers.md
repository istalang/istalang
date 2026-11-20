---
description: how patterns, tests, exhaustiveness and existing narrowing are typed, what proposal 19 needs from the type engine, and which downstream units consume narrowed or joined types, on 2026-11-20 — read before building proposal 21's narrowing operations or proposal 19
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, narrowing, research]
---

# Patterns, tests, narrowing and their consumers, for the type engine

Evidence, not design. Probed on `main` at `9677c976`; `src/` is unchanged since `4d93595d`, so the
probes in `consumers-deep.md` and `../../narrowing/research-raw/narrowing.md` still hold. Paths
are under `src/compiler/` unless they start with `src/editor/` or `src/codegen/`; `checker/` is
`src/compiler/checker/`. Line numbers are as of this commit. New probes were run with
`node --import ./scripts/ista-text-hook.ts src/cli/main.ts check main.ista` on files in the
session scratchpad (`p1/`, `p2/`); their results are quoted where used.

This complements `consumers-deep.md` (defects D1–D6, the query table) and does not repeat its
inventory of overloads, type matches, fits and joins.

## 1. Patterns and tests today

### 1.1 Entry points

| Construct | Entry | Path | What it returns or records |
|---|---|---|---|
| `x is P` | `checkIs(context, node: Is): Type` | `checker/constructs/expressions/control/match.ts:73`, dispatched by `expressionHandlers.Is` (`constructs/expressions/expressions.ts:81`) | `Bool`; `checkPattern` declares the binders; `decideComparison(node, false)` only when `cantMatch(tests)` |
| `match` | `checkMatch(context, node: Match, expected): Type` | `match.ts:35` | per case: `remainingType` → `checkPattern(…, subject, remaining)`; a case that `cantMatch` warns 5422 (`heldNoValue`) and is `decisions.ruleOut`; then `reportCoverage` → `analyze` (5400 missing, 5401 unreachable) |
| a pattern that may fail | `checkPattern(context, pattern, subject, remaining = subject): WalkedPattern` | `checker/constructs/patterns/matching.ts:66` | `subjectPart(unfolded(subject), unfolded(remaining))`, `walkPattern`, `variables.declare(name, type)` per `namesBound`, `patterns.record(pattern, walked)` |
| the walk | `walkPattern(context, pattern, part: ValuePart): WalkedPattern` (`tests`, `bindings`, `shape`) | `checker/constructs/patterns/walk/index.ts:78` | one walk for `is`, `match`, targets (`walkTargets`, :94) |
| `==`, `!=` | `checkEquality(context, left, right, comparison)` | `checker/constructs/expressions/operators/decided-conditions.ts:55` | `fitEqualSides`, then `decidedEquality` → `decideComparison(node, equal === (op == '=='))` both ways |
| a condition | `decidedValue(context, condition): boolean \| undefined` | `decided-conditions.ts:30` | Kleene over `Parenthesized`, `not`, `and`/`or` (`decidedLogic`, :87), leaves read `decisions.decidedAt` |
| `if` | `checkIf` → `checkCondition` | `constructs/expressions/control/control.ts:22`, `:58` | the only caller of `decidedValue` (tsm callers); rules out a branch decided false and every later one after a branch decided true |

`while` (`constructs/statements/loops.ts:30`, `context.expect(node.condition, boolType)`),
comprehension filters (`constructs/expressions/collections/comprehensions.ts:42`, `context.expect`)
and case guards (`match.ts:46`, `expectSettled`) never call `decidedValue`: an `is` or `==` in them
still decides and warns at its leaf, but nothing is ruled out.

The model a walk produces (`checker/surface/checked-pattern.ts`):

- `PatternTest` (:149): a `TypeTest` (`variant`, `downcast {from: AnyType, to}`, `member {union, members}`),
  `equal {value, negated}`, `compare {site, value, relation}`, `or {alternatives}`, `never`.
- `PartStep` (:53): tuple position, `member {union, member}`, `variantField {variant, index, type}`,
  `downcast {to}`, array steps, struct steps.
- `PartBinding.narrowedFrom` (:131): "the type the part's value is of, when `type` holds only some
  of its values". `cantMatch(tests)` (:189): a `never` test, or an `or` none of whose alternatives can.
- Walk-internal `ValuePart {type, path, narrowedFrom?: UnionType | AnyType}`
  (`walk/parts.ts`), `Selection {test, part, decided, shapeOf}` and `Leaf {tests, shape}`
  (`walk/pattern-tests.ts:13`, `:29`).

### 1.2 The selection step: three relations by the part's kind

`takeSelecting` (`walk/index.ts:231`) first handles a part of type `Never` (binds at `Never`, tests
nothing, `anyShape`), then asks `selectionOf` (`walk/selections.ts:53`):

| Part's type | Path | Relation | Result |
|---|---|---|---|
| `any` and a literal pattern | `literalThroughAny` (:146) | `literalMembers([anyType], literal)` | a `member` test through the `any`, binds the literal, guard (`shapeOf → undefined`) |
| `any` and a struct, call, or name not naming the `any` | `downcastSelection` (:126) → `downcastOf` (`walk/kinds/downcasts.ts:38`) | `downcastTargetOf` → `traitObjects.mayHold`; `unheld` → `ruledOut` | a `downcast` test, the part typed `to`, guard |
| a union (or `narrowedFrom` a union) | `memberTaken` (`walk/members.ts:75`) | the pattern-types cascades (§1.3) | a `member` test, or `ruledOutSelection` when none selected |
| anything else | `namesOtherType` (:83), gated on shallow `isKnown` | variant: declaration identity; type/primitive: `!namesOwnType` (`sameType`) | `ruledOutSelection` or `undefined` (taken as it is, no test) |

There is no meet for a non-union, non-`any` part: the answer is "ruled out" or "nothing". This is
D1 (`x: "a"`, `x is String` → always false).

### 1.3 What each pattern form selects of a union (`candidates`, `walk/members.ts:260`)

| Form | Code | Relation |
|---|---|---|
| literal | `literalSelected` (:298) → `literalMembers` (`types/written/pattern-types.ts`) | own member (`sameType`), else members equal to its base, else `[literal]` via `holdingMember` |
| range | `bound = node.start ?? node.end`, `literalSelected(bound.value)` (:269–272) | the start bound's literal only (D3: `case 1..=3` on `1 \| 2 \| 3` runs for `1` only) |
| tuple | `kindMembers({kind: 'tuple', count})` | arity |
| array | `kindMembers({kind: 'array'})` | is an `Array` |
| name | `namedMembers` → `membersNamed` / `membersOfType` | own member; all members of a union alias it names (all, or nothing); literal members of that base; `[type]` when an `any` member may hold it |
| call pattern | `namedMembers(node.callee)` | enums declaring the variant (`variantOwners`) |
| struct | named: `namedMembers(node.type)`; `struct{…}`: `kindMembers({kind: 'shape', fields})` | named type, or anonymous members with those fields |
| other | `members` | every member |

`selectsMember` (:132) skips selection for a name naming the part's own union (`namesOwn`, :158),
and for binding names. `memberTaken` returns `decided: true` for a type pattern or a one-value
member (`hasOneValue`), else the rest of the pattern is taken against the member through a
`member` step. Several members where one must be named report 5418 (`severalMembers`).

### 1.4 Leaves

| Leaf | Code | Tests | Shape | Ruled out when |
|---|---|---|---|---|
| literal | `literal` (`walk/kinds/comparisons.ts:38`) | `equal` | `literalShape` / `nullaryShape` / `memberShape(None)` (`valueShape`, :114) | `none`: `isKnown(part.type) && fitOf(noneType, part.type) === undefined` (:41); else `decidedEquality(...) === false` (:51) |
| field `==`/`!=` | `comparison` (:64) | `equal` negated or not; nothing when decided to pass | counts only for `==` with a value fitting the field (:102) | `equal === negated` (:95) |
| ordering, range | `comparison` (implicit `compare`), `rangeLeaf` (`walk/kinds/ranges.ts:19`) | `compare` | `undefined` (guard) | never; a non-`Int` part or bound is error 5414 |
| referring name | `reference` (`walk/kinds/references.ts`) | variant: `variant`; a type: none (matches all, as `_`); a constant: `equal` (guard) | variant shape / `anyShape` / guard | via `namesOtherType` before it |
| or-pattern | `takeAlternatives` (`walk/index.ts:300`) | `or`, live alternatives only | `or` of shapes, `undefined` if one is a guard | every alternative `cantMatch` → `takeRuledOut` (:280) |

### 1.5 What binds, and what remains after a case

- **Meet, union part:** `leftOf(part, selected)` (`walk/members.ts:116`): the members of
  `part.type` that a selected member `hasMember`s; all of them → `part.type`; none →
  `selecting(membersOf(unionPart(part) ?? part.type))`. Callers: `memberTaken` (:93) and
  `partSelected` (`walk/kinds/alternatives.ts:22`, or-patterns).
- **Meet, literal against its base:** `literalPart` (`walk/selections.ts:168`): binds the literal
  type where `sameType(baseOf(literal), part.type)` (`case 1 as n` on `Int | String` binds `n: 1`).
- **Meet, `any` part:** the downcast target (`downcastOf`), or `castSelected` (`alternatives.ts:49`)
  joining targets with `unionOf`.
- **Empty:** `takeRuledOut` binds at `Never` and pushes `neverTest`.
- **Difference, `match` only:** `remainingType(checker, subject, cases: CaseShape[]): Type`
  (`exhaustiveness/remaining.ts:18`), sole caller `checkMatch` (match.ts:40). Only for a union
  subject, only whole members: a member survives when the probe `memberShape(member, anyShape)` is
  still useful after the unguarded earlier cases, one `analyze` per member per case. No member
  left, or all left → `subject`. `subjectPart` (:38) turns it into `{type: remaining,
  narrowedFrom: subject}` (identity comparison `remaining === subject`).
- `unionPart` (`walk/members.ts:61`): a later case still selects among the subject's whole union
  (`narrowedFrom`), and only what binds is narrowed.

Today's remaining types (probe `p1/`):

| Code | Binder's type today | Proposal 21 |
|---|---|---|
| `x: Int \| String`, `case 1:` then `case v:` | `Int \| String` | `Int - 1 \| String` (Rule 14.4) |
| `x: Bool`, `case true:` then `case f:` | `Bool` | `false` (Rule 7) |
| `x: any Stringable`, `case Int:` then `case rest:` | `any Stringable` | `any(Stringable) - Int` (Rule 6) |
| `x: "a" \| "b"`, `case "a":` then `case v:` | `"b"` | `"b"` |
| an enum, `case Approved:` then `case d:` | the enum (non-union → `subject`) | variant-level difference (note 2) |

### 1.6 "Always true" and "always false"

- Recorded by `decideComparison(context, node, value)` (`decided-conditions.ts:82`): `decisions.decide`
  plus warning 5421 (`decidedCondition`, `checker/diagnostics/patterns.ts:94`). Callers: `checkEquality`
  (both ways) and `checkIs` (false only).
- Stored in `FlowDecisions` (`checker/rules/flow/flow-decisions.ts`): `PassTable<Expression, boolean>`
  (`decide`/`decidedAt`) and `PassTable<Block, true>` (`ruleOut`/`isRuledOut`); read through
  `CheckedBody.decidedOf` / `isRuledOut` (`surface/checked-body.ts:369`, `:375`), by
  `wiring/body/facts/index.ts:300,314`, the flow builder and lowering.
- `is` is never decided true (D6). `isFlow` (`rules/flow/build/control.ts:161`) has only the
  `decidedOf(node) === false` path; `ifFlow` (:53) handles a whole condition decided either way.
- Probes (`p2/`): `x: Int`, `x is String` → 5421 always false; `x: Int | String`,
  `if x is Int … elif x is String …` → no warning.

## 2. Exhaustiveness

- **Judge:** `reportCoverage` (`match.ts:92`) → `analyze(signatureOf(checker), subject, cases)`
  (`exhaustiveness/exhaustiveness.ts:116`), Maranget usefulness over shapes. `missing` → 5400 with
  `witnessText` (`shapes.ts:177`); `unreachable` → 5401. A case is `guarded` when it has a guard
  or its shape is `undefined` (`match.ts:55`); a ruled-out case is never added.
- **Constructors** (`shapes.ts`): `signatureOf` (:50) → arrays by length (`{items}`), else
  `constructorsOf` (:62): recursive → unfolded; member parameter → its union's members'
  constructors flattened (`fitting.memberUnionOf`); else `ownConstructors` (:84) then
  `declaredConstructors` (:110).
  - `Bool`: `true`, `false`. `Unit`: one tuple. tuple: one. literal: one, keyed by
    `literalValueKey`.
  - union: one per member, keyed `member:${typeKeys.typeKey(member)}` (`memberKey`, :123),
    arguments `[]` for a one-value member, else `[member]` (a member's value is matched inside).
  - enum: its variants with their field types (`checker.variantsOf`); struct: one (`fieldsOf`).
  - anything else (`Int`, `String`, a handle, a type parameter, **an `any` type**): `undefined`, an
    infinite set covered only by a wildcard.
- **`any` values:** a downcast, a literal through an `any` and a refused selection on an `any`
  part are guards (`shape: undefined`, `walk/index.ts:242`, `selections.ts:137`, `:160`), so a
  `match` on `any Stringable` with `case Int` and `case String` misses `_` (probe `p2/`). In a
  union holding an `any` member, `case Int` selects `[Int]` through it and builds
  `memberShape(Int)`, a key no union constructor has, so the `any` member stays uncovered.
- **Variants with an empty payload count:** `match r: case Ok(v): v` on `Result<Int, Never>` is error
  5400 "doesn't handle Err(…)" today (probe `p2/`; proposal 21 Rule 8 removes it).
- **Literal and base never meet in one union** (`normalizedMembers` merges them), so a literal pattern
  on a base member is `memberShape(base, literalShape)`, covered only by a wildcard.
- Cost: `remainingType` calls `analyze` cases × members times, rebuilding `signatureOf` each call.

## 3. Narrowing that exists today

**Names never narrow.** `decided-conditions.ts:14`: "Nothing narrows: an undecided condition leaves
its operands' types as they are." A name's type is per entity:
`checkName` → `entityValueType` (`constructs/expressions/access/names.ts:88`) → `variableType`
(:148) = `declaredOutsideBodies(…) ?? context.variables.typeOf(variable)`;
`VariableScope.typeOf` (`constructs/statements/variables.ts:124`) reads the type declared for the
name (`PassTable` by `Identifier`). Every expression's type is recorded per node per pass by
`BodyChecker.#record` (`wiring/body/body-checker.ts:290`), so one name having different types at
different reads is representable in `CheckedBody.typeOf`; nothing computes it.

Flow-sensitive typing that does exist:

| Mechanism | Where | Scope of the "fact" |
|---|---|---|
| `is` and `case` binders typed by what the pattern selects (`leftOf`, `literalPart`, downcast, `remainingType`) | §1.5 | a fresh name, declared once (`variables.declare`), visible where the binder says |
| where `is` bindings are visible | `binder/module/flow.ts`: `bindCondition` (:41: `Is`, `and` passes on, `or` hides via `hideUnderOr`, other nodes end), `underCondition` (:83: `if`/`elif`/`while`/comprehension/case guard), `bindConditionValue` (:75) | binder `Scope`; `not` is walked as a plain expression; nothing after an early exit |
| an optional chain's links work on the present type | `OptionalChains.#baseOf` (`access/optionals.ts:99`) via `presentType`; `linked` (:84) wraps once | within one chain |
| `a ?? b` checks `b` against the inner type | `checkNullish` (`optionals.ts:119`) | the right operand |
| a decided condition rules out branches | `checkIf`, `checkMatch` | ruled-out bodies are neither checked nor lowered |

**Early exits:** nothing. A block's type is the last statement's (`Return` → `Never`,
`constructs/statements/statements.ts:46`), returned by `BodyContext.block` (body-checker.ts:351)
into `Branches.add` (`control/branches.ts`) as a `Produced` (`rules/agreement.ts:50`), but **no
record keeps a block's type**: `CheckedBody` has `typeOf(Expression)` only. The flow builder's
`leaves(node)` (`rules/flow/build/index.ts:180`) is syntactic (`Return`, `Break`, `Continue`), so a
`panic(…)` tail is `Never` to the checker but not "leaves" to the builder.

**The flow IR does not carry narrowing.** `CheckedBody.flowOf(root, checker)`
(`surface/checked-body.ts:425`) is derived from what checking recorded, after checking; its
consumers are drops (`body-checker.ts:211`), lifetimes (`rules/lifetimes/lifetimes.ts:331`),
parametricity (`rules/parametricity/opaque-parameters.ts:161`) and lowering
(`lowering/functions/index.ts:281,300`, `frame-variables.ts:177`). It has the branch facts —
`BranchTest` `is {value, test: TypeTest}` and `present {value}` with `[holds, fails]` successors
(`surface/flow-ir.ts:219`) — but `FlowValue` types are fixed per value (a variable's is
`declaredTypeOf`, `flow-builder.ts:266`), and `solve.ts`'s `ForwardRule` runs only over a built
flow. A name read is `named()` (`rules/flow/build/expressions.ts:82`) → `builder.read`
(`flow-builder.ts:285`): a `copy` with no fit out of the variable, which lowering's `copied`
(`lowering/flow/operations.ts:260`) turns into an alias of the variable's register. Pattern binders
are the one narrowing the flow knows: `bind` (`build/parts.ts:290`) reads along
`[...path, ...narrowing(binding)]` (`narrowing`, :326: a `member` step `{union: narrowedFrom,
member: binding.type}`), lowered by `stepRead` → `outOfUnion`
(`lowering/flow/parts.ts:135`).

Probe `p1/`: `while x is Int: return x` on `x: Int?` → error 5001 "Expected Int, found Int?".

## 4. What proposal 19 requires

Columns: the engine operation (proposal 21), the code it replaces or extends, and what is not
type algebra. "cover(P)" is the type an `is` test checks; "sure cover" is the part of it whose
values certainly match.

| P19 rule | Engine operation | Existing code replaced or extended | Not type algebra |
|---|---|---|---|
| R1 `x is not P` | none | — | `Is` gains `negated` (`syntax/expressions/index.ts:288`), `isParselet` (`parser/grammar/expressions/operators.ts:180`), formatter, binder (`bindCondition` treats it as binding nothing), refusal of a binding pattern |
| R2 holds: `x`'s type meets cover(P) | **meet**, for every part kind; cover(P) built from a pattern | `memberTaken`/`candidates`/`leftOf` (union), `literalPart`, `downcastOf`/`literalThroughAny` (`any`), `namesOtherType` (non-union: only "ruled out"), `takeRuledOut`, pattern-types cascades (`membersNamed`, `membersOfType`, `literalMembers`, `kindMembers`, `instancesNamed`) | the test's result recorded on the `Is` node (the walk already records `CheckedPattern` per pattern) |
| R2 fails / `is not` holds: difference | **difference** by the sure cover | `remainingType` (union subjects, whole members, `match` only, `CaseShape[]` input), `subjectPart`; `presentType` is today's `T? - None` | — |
| R2 `x == none`, `x != none` | `T & None`, `T - None` | `checkEquality`/`fitEqualSides`/`decidedEquality` (no fact); `presentType`, `presentPart`, `fitOf(None, T)`, `holdsNone` (D4) | recognizing an equality with a `none` side as a test |
| R2 where a test holds/fails; `not`/`and`/`or` | sequential meet/difference along `and`-holds and `or`-fails; **union** (`\|`) for `or`-holds | `decidedValue`/`decidedLogic` combine booleans only; binder `bindCondition` combines scopes | the region: a read's ancestors over `if`/`elif`/`else`, `while`, sides of `and`/`or`, `not`; derived per read, per pass (`PassTable`) |
| R2 after an early exit | as fails | — | "the body always leaves": no recorded block type (§3); the flow builder's `leaves` is syntactic |
| R2 what narrows | none | `Variables.isChangeable` (`variables.ts:112`, `let` or `&` parameter); `contextConstantRead` (`names.ts:130`, accessor call); `FieldRead` kinds (`surface/checked-field.ts`: `position`/`named` stored, `required` may be a getter, `keyed`); `declaredOutsideBodies` (top-level constants are globals) | a path key (entity, field names, tuple positions); excluding `->`, index, calls, getters |
| R3 variant facts | meet with a variant (proposal 21 note 2: "variants … are atoms inside"); difference by a variant for a failed test | `TypeTest.variant`, `PartStep.variantField`, `namedVariant`, `walk/kinds/variant-calls.ts`; `remainingType` has no variant level; `FieldRead` has no variant kind; `lookup/members.ts` reads `checker.variantsOf(type)` | a variant kind of field read; completion's receiver fact |
| R4 always true / false | **emptiness, three-valued**: meet empty → false; difference empty → true; "not yet" → silent | `decideComparison` (false only for `is`), `cantMatch`/`neverTest` producers (5 + or-pattern), `decidedEquality`, `isKnown` gates; D6 | the `else:` hint needs the last test of an `if`/`elif` chain (syntax) |
| R4 `??`, `?.`, `x?` on a non-optional warn | "may be none" = `T & None` non-empty; present part = `T - None` | `presentType` (`types/unions/unions.ts:100`) in `checkNullish`, `#baseOf`, `linked`; `needsOptional` 5406 (`diagnostics/patterns.ts:45`); `x?` on an optional is proposal 6 (today `checkPropagate`, Result only, 5403) | one warning code |
| R4 `case None` made unreachable → 5422 | emptiness of the subject's meet with `None` | free once the subject read is narrowed: the walk's union selection rules it out (`heldNoValue`) | — |
| printing | `A - B`, `A & B`, `any(X)` | `typeText` (`types/type/type-text.ts:107`) prints `any ${constraints}` (:134); no difference or meet kind exists in `Type` (`types/type/index.ts:327`) | — |

**Dependencies on proposal 21's operators.** Rule 2's examples need `-` printed
(`Int - 1 | String`, `any(Stringable) - Int`), `&` as an internal form (variant facts; `T & X` in a
generic body; proposal 12's `A[0] & any(Awaitable)`), and the call-like `any(X)` printed. Rule 2's
"meet" and "difference" cite proposal 21 Rule 1 and Rule 14.4.

**Not type algebra** (regions and facts): region derivation; early-exit detection; the
what-narrows predicate and path keys; storing narrowed reads per pass; postponed lambdas
(`constructs/expressions/postponed.ts:243`, `scopes.whenSolved`) checked after their branch;
`is not` syntax; `== none` as a test; the variant field read and completion fact; the flow
builder's narrowed read; the shared fact store with proposal 12 §7.

## 5. Downstream consumers of narrowed or joined types

### 5.1 The checker, after a narrowed read

A narrowed read recorded through `#record` reaches every consumer of the expression's type with no
change: overload choice, fits (`context.fit`), `match` subjects (`checkMatch` reads
`context.settled(node.subject)`), member access, optional chains, and a declaration inferred from
it (`const y = x`; review finding 2). Instantiation (`wiring/body/facts/instantiation.ts:240–310`)
substitutes pattern tests and `PartStep.member` (`union`, `member`), dropping `narrowedFrom` where
the union collapsed (`sameType(from, type)`); a narrowed type holding `T - None` or `T & X` reduces
there by substitution.

### 5.2 Flow builder (`checker/rules/flow/build/`)

- `named()` reads a variable through a `copy` at the variable's declared type
  (`expressions.ts:97–105`); a narrowed read needs `readAlong` (`build/parts.ts:109`) with a
  `member` (union), `downcast` (`any`) or variant step, as `bind` does for binders.
- `ifFlow`/`isFlow`/`binaryFlow` read `decidedOf`; `nullishFlow` (`control.ts:289`) and
  `closeChain` (`chains.ts:62`, re-asks `fitOf`) branch on `present`.

### 5.3 Lowering (`src/compiler/lowering/`)

| Unit | Type question | API |
|---|---|---|
| `flow/operations.ts:131` `constantOf` | `holdsNone = union \|\| any \|\| None` (a kind test) | `isPrimitive` |
| `flow/operations.ts:260` `copied` | none: a fitless copy out of a variable aliases its register | flow IR |
| `flow/parts.ts:39` `partRead`, `:97` `stepRead` | `member` → `outOfUnion`; `inside` → `insideOptional` | `PartStep`, `Part` |
| `values/members/holdings.ts:49` `holdingOf` | where M sits in H: `sameType`/`baseOf` for a non-union, `hasMember`, base member, `traitObjects.holdingMember` | checker `identity`, `unions`, `traitObjects` |
| `values/members/index.ts:82` `outOfUnion` | union → union `remapped`, `outOfAny`, `literalIn`, `readHeld` | `hasMember`, `sameType`, `hasOneValue` |
| `values/members/tests.ts:31` `branchOnMembers` | member tests; a literal merged into its base compared by value | `hasMember`, `sameType`, `baseOf` |
| `values/optionals.ts:34,50` | `branchOnPresent`, `insideOptional`; `optionalType` accepts only `union`/`any` (else `unreachable`) | — |
| `functions/fits/index.ts` `convertedValue`, `partsConverted` (`converting` entries, :146) | acts on a recorded `Fit`; re-asks `fitOf` for parts | `Fit`, `changesLayout` |
| `tables/type-table/index.ts:136` `reference` | every checker `Type` kind → a Definition reference; `parameter`/`keys`/`mapped`/`match`/`error` are `unreachable`, the switch is exhaustive over `Type` | `Type.kind` |

A difference or meet kind has no case in any of these. A failed `x is 1` on `Int | String`
(`Int - 1 | String`) read through a `member` step needs `outOfUnion`/`holdingOf` to place
`Int - 1` where `Int` is held, and `reference` to give `A - P` a layout (proposal 21 Rule 6: "A
value of `A - P` has `A`'s" guarantees).

### 5.4 Codegen

`src/codegen/` imports nothing from the checker; it emits from Definition instructions and type
entries. Narrowed and joined types reach it only through lowering's type table.

### 5.5 Editor (`src/editor/language-service/`, through `checker.lookup` and type modules)

| Feature | Reads | Narrowing effect |
|---|---|---|
| hover on a name | `named(site)` with `site.body?.typeOf(site.name)` (`checker/lookup/denotations/named.ts:42–45`), printed by `typeText` | the narrowed type, once recorded on the read |
| member completion | `body.chainOf(link)?.base ?? body.typeOf(access.target)`, then `lookup.membersOf(module, value, access)` (`completion/places/member.ts:203–208`; `checker/lookup/members.ts:54`, variants via `checker.variantsOf`) | narrowed type free; a variant fact per receiver needed for Rule 3 |
| inlay hints | declaring names only (`inlay-hints.ts`) | a `const y = x` gets the narrowed type |
| pattern completion | `matchedTypeOf` (recorded `part.narrowedFrom ?? part.type`, `walk/index.ts:213`), `membersNamed`, `literalMembers`, `kindMembers` | the narrowed subject's union |
| expected literals | `membersOf(expected)` filtered to `literal` (`completion/expected.ts`) | local literal scan |
| signature help | `presentType(callee)` (`signatures/signature-help.ts:63`) | a fourth "may be none" consumer |
| type links | `nominalsIn` (`types/parts/type-parts.ts`) | must walk any new type kind |

## 6. Quality flags

- `checker/constructs/patterns/exhaustiveness/exhaustiveness.ts` (404 lines),
  `walk/kinds/variant-calls.ts` (412), `rules/flow/build/flow-builder.ts` (404): over the 400-line limit.
- Three walks over `not`/`and`/`or`, each its own: binder `bindCondition` (regions),
  `decidedValue`/`decidedLogic` (decisions), flow `binaryFlow`/`guarded` (code). Proposal 19's
  facts would be a fourth.
- Double standard on conditions: `if` runs `checkCondition` (records and rules out); `while`,
  comprehension filters and case guards only `expect` the condition.
- "Nothing left" punned with "not narrowed": `remainingType` returns `subject` when no member is
  left, and `leftOf` falls back to every selected member (`remaining.ts:32`, `members.ts:125`);
  the empty case is `Never` elsewhere (`takeRuledOut`).
- `subjectPart` decides narrowing by reference identity (`remaining === subject`, `remaining.ts:39`).
- Selection uses three relations by part kind (`selectionOf`): `mayHold` for `any`, the member
  cascade for unions, `sameType` otherwise (D1's root).
- Four "may be none" answers: `presentType`, `presentPart` (`types/unions/common-type.ts:58`),
  `fitOf(noneType, …)` (`comparisons.ts:41`), lowering's `holdsNone` (D4).
- Two definitions of "leaves": the checker's `Never` type and the flow builder's syntactic
  `leaves` (`build/index.ts:180`); no block-type record.
- Two `isChangeable`s: the checker's (`variables.ts:112`, a reference known from the written `&`
  or the expected function type) and the editor's syntactic one
  (`completion/places/grammar/index.ts:47`, written `&` only).
- `remainingType` cost: cases × members × `analyze`, `signatureOf` rebuilt each time.
- `isFlow` has no decided-true path, matching `checkIs` (D6).
- A union holding an `any` member: `case Int` builds a `member:Int` constructor key no union
  constructor has (§2); correct by accident of the open set.

## 7. Against proposals 19 and 21

1. **P19 implementation note 3 is stale against P21.** It says narrowing reads `walk/members.ts`
   and `exhaustiveness/remaining.ts` "so no second rule says what a pattern selects". `remainingType`
   takes `CaseShape[]` from a `match`, works on union subjects and whole members only, and returns
   `Int | String`, `Bool` and `any Stringable` where P19 Rule 2 (via P21 Rule 14.4, Rule 7) needs
   `Int - 1 | String`, `false` and `any(Stringable) - Int` (§1.5 probe). P21 note 1 replaces both
   with meet and difference.
2. **Variant facts: P19 Rule 3 vs P21 note 2.** P19: "the name keeps its enum type; only its member
   reads gain the variant's fields". P21: "variant facts are meets". A meet changes the name's type;
   and a failed test's `Decision - Approved` is not printable, since P21 Rule 6's `-` takes a
   literal, `None`, a type name, an `any(X)` or tuples, and a variant is no type (§5.3), while Rule
   6 says messages print what can be written.
3. **`or` needs a union, and P21's join builds none.** P21 Rule 5: "A join builds no new union,
   except §4.2's `None`". P19's `or`-holds narrowing (`x is Int or x is String`) needs the set
   union `|` (Rule 6), and P19 says it combines "as the checker already combines them when it
   decides a condition", where `decidedLogic` combines booleans only. P21 Rule 1's list of derived
   questions doesn't name it.
4. **Region store: P19 vs P12.** P19 note 2 and its research: "Derive it; don't keep a push/pop
   stack". P12 implementation note 6: facts go "into one store scoped to a branch in the body
   context". Review finding 1 already makes the region shared.
5. **"A `T?` reads as a `T`."** For a type parameter `T`, P21 Rule 6 keeps `T - None` unreduced in
   the generic body; P19's table and rule text say `T`.
6. **Sure cover vs cover.** P21 Rule 1 defines narrowing as "the difference where it fails". For a
   pattern whose cover isn't a testable type (`Ok(1)`, a non-`==` comparison, a constant, a guard,
   an array length), subtracting the whole cover is wrong: a failed `x is Ok(1)` leaves `Ok`s.
   Neither proposal says the failing side subtracts only what surely matches; today's analogue is
   exhaustiveness's `guarded` flag and `remainingType` counting only unguarded cases.
7. **Lowering of differences is unplanned.** P19 note 5 asks for a `readAlong` step; P21's notes
   cover syntax, printer, fmt and hover (note 10) and an `any`'s tag (Rule 1). Neither mentions the
   type table's `reference`, `holdingOf`, `outOfUnion`, `branchOnMembers` or `typeKey` learning
   `A - P` and `A & B` (§5.3), nor the decoder for `Int - 0` beyond note 7's one line.
8. **Early exit: "anything of type `Never`".** No block type is recorded, and the flow builder's
   `leaves` is syntactic (§3). P19 also covers only an `if` body that leaves, not an `else` that
   leaves, an `elif` chain, a `match` whose other cases leave, or what holds after a `while`.
9. **Regions P19 omits that the binder has:** comprehension filters and case guards
   (`underCondition`, `binder/module/flow.ts:35`), as review finding 4 says.
10. **"Not yet" and `const` locals.** P21 Rule 3 leaves a `const`'s open type arguments open until
    its scope ends (`const hold = holder()`), and P19 narrows a `const`. A test on such a name meets
    a type not settled yet; P19 doesn't say whether the narrowed read is unreduced, settles first,
    or waits.
