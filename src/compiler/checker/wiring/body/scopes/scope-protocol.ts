/**
 * The scope protocol (docs/work/done/variance-inference/i2-scope.md §2): how each kind of expression
 * stands toward the constraint scope it is checked in, one entry per kind, so a kind added to the
 * syntax tree fails to compile until it says. BodyScopes places an expression by it; what reads a
 * part settled instead (a callee, a condition, a subject) says so where it reads it
 * (`BodyContext.settled`), and a field loop's passes each settle on their own (body-checker/index.ts
 * `fieldPasses`).
 *
 * - A literal written where a part of a joining composite takes it is fresh in the scope
 *   (`BodyContext.part`, constructs/agreement/placeholders.ts), whatever it stands as here.
 * - An expression the scope may postpone (constructs/expressions/postponed.ts) joins it, however
 *   its kind stands: a lambda, a name of functions or variants, an empty `[]` or `[:]`.
 * - A collection literal of items decided by where it goes, an expected collection type the scope
 *   doesn't hold, reads its items' types at once to agree on them, so they settle on their own; one
 *   that isn't joins as a generic literal of the scope, its items agreeing in any order.
 * - Parentheses open a scope where what they hold would, and otherwise join the current one, so
 *   what they hold is placed as it stands itself: a lambda, a name or `[]` in them is still
 *   postponed.
 * - An `if` with no `else` gives nothing: its branches' values are dropped, so they settle on their
 *   own, as a statement's do.
 * - A link of a chain, a member access (which may read a getter), an index, a tuple's element and
 *   a `->`, stands as a call does, whatever it resolves to, since standing is read before resolving:
 *   its target joins the scope it opens, as a call's argument does (`Chains.target`), so
 *   `tup().0` expected as an `Int` gives `tup` its `Int`; an index reads its key settled.
 * - An operator calling a function, arithmetic or negation, stands as the call it is (§10.2): it
 *   joins the scope around it, so `id(b + b)` with an `op_add<R>` gives `R` what `id` is expected
 *   to give; its operands settle on their own (constructs/expressions/operators/operators.ts
 *   `operandType`), so which operator it calls can be chosen while a generic one among them would
 *   still be open (`add(twice(x), x)`, 5380). Any other, a comparison, `and`, `or`, `not` or `??`,
 *   gives what its own kind says and stays a boundary.
 * - A sugar takes no place of its own: its core, checked in its place, stands as its own kind does
 *   (checker/constructs/desugaring/), so one in parentheses joins.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { chainStepOf } from '../../../../syntax/expressions/access/chains.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { isComparison } from '../../../../syntax/expressions/operators/comparisons.ts';
import { binaryOperators } from '../../../../syntax/expressions/operators/index.ts';
import type { Binary } from '../../../../syntax/expressions/operators/nodes.ts';
import { type CoreExpression, isSugar } from '../../../surface/body/sugars.ts';
import type { Type } from '../../../types/type/index.ts';

/** How an expression stands toward the current constraint scope. */
type Standing =
  /** Checked in the current scope, opening one where none is, which settles once it is checked. */
  | 'opens'
  /** Checked in the current scope; where none is open, checked as ever, opening none. */
  | 'joins'
  /** Checked with no scope current, so its parts each settle on their own. */
  | 'boundary'
  /**
   * Checked with no scope current, what it is expected to be read as given: a literal decided by
   * where it goes, whose items settle on their own.
   */
  | 'decided';

/**
 * What the protocol reads of the scopes: whether a type is open in the current one, and whether a
 * collection literal expected to be `expected` has its items' types decided by it, as a type that
 * builds collections (types/fitting/expected.ts `collectionTarget`) does, where `any(Sendable)`
 * doesn't.
 */
interface ScopeHolding {
  readonly holds: (type: Type | undefined) => boolean;
  readonly decidesItems: (expected: Type) => boolean;
}

const opens = (): Standing => 'opens';

/** Whether `node` calls a function for its operator, an arithmetic one (§10.2). */
function callsOperator(node: Binary): boolean {
  return binaryOperators[node.operator].meaning.kind === 'call' && !isComparison(node);
}
const boundary = (): Standing => 'boundary';

/** Whether a collection literal of `items` is decided by where it goes, expected as `expected`. */
function collectionStanding(
  scopes: ScopeHolding,
  items: readonly unknown[],
  expected: Type | undefined,
): Standing {
  const isDecided =
    items.length === 0 ||
    (expected !== undefined && !scopes.holds(expected) && scopes.decidesItems(expected));
  return isDecided ? 'decided' : 'opens';
}

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const standings: Handlers<ScopeHolding, CoreExpression, [Type | undefined], Standing> = {
  Call: opens,
  MemberAccess: opens,
  Index: opens,
  StructLiteral: opens,
  NewStructLiteral: opens,
  Tuple: opens,
  ArrayLiteral: (scopes, node, expected) => collectionStanding(scopes, node.elements, expected),
  MapLiteral: (scopes, node, expected) => collectionStanding(scopes, node.entries, expected),
  Parenthesized: (scopes, node, expected) =>
    standingOf(scopes, node.expression, expected) === 'opens' ? 'opens' : 'joins',
  If: (_scopes, node) => (node.elseClause === undefined ? 'boundary' : 'opens'),
  Match: opens,
  Select: opens,
  BlockExpression: opens,
  Identifier: boundary,
  TypeApplication: boundary,
  Lambda: boundary,
  IntegerLiteral: boundary,
  FloatLiteral: boundary,
  StringLiteral: boundary,
  BooleanLiteral: boundary,
  DurationLiteral: boundary,
  NoneLiteral: boundary,
  Binary: (_scopes, node) => (callsOperator(node) ? 'opens' : 'boundary'),
  Unary: (_scopes, node) => (node.operator === 'not' ? 'boundary' : 'opens'),
  Is: boundary,
  Upcast: boundary,
  TupleElement: opens,
  Reference: boundary,
  Dereference: (_scopes, node) => (chainStepOf(node) === undefined ? 'boundary' : 'opens'),
  Propagate: boundary,
  Await: boundary,
  Comprehension: boundary,
  FieldComprehension: boundary,
  Missing: boundary,
  Invalid: boundary,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** How `node`, expected to be `expected`, stands toward the current scope. */
export function standingOf(
  scopes: ScopeHolding,
  node: Expression,
  expected: Type | undefined,
): Standing {
  return isSugar(node) ? 'joins' : handlerOf(standings, node)(scopes, node, expected);
}

/**
 * Where `node` is checked: as it stands, or, when the scope may postpone it, in the current scope
 * if any, whatever its kind stands as, so it waits there for what is expected of it.
 */
export function placeOf(
  scopes: ScopeHolding,
  node: Expression,
  expected: Type | undefined,
  postponable: boolean,
): Standing {
  const standing = standingOf(scopes, node, expected);
  return postponable && (standing === 'boundary' || standing === 'decided') ? 'joins' : standing;
}
