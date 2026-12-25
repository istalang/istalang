/**
 * The checker's table over expression kinds, one entry per kind (architecture: Registries): each
 * handler takes the body's context, the node, and the type its position expects, and gives the
 * node's type; the context records it. What an expression a constraint scope checks only once it
 * knows what is expected of it can be a value of is read in postponed.ts.
 */

import type { Handlers } from '../../../../foundation/structures/kind-table.ts';
import type { Reference } from '../../../syntax/expressions/calls/index.ts';
import type { Upcast } from '../../../syntax/expressions/index.ts';
import type { BodyContext, Standing } from '../../contexts/body/body-context.ts';
import type { CoreExpression } from '../../surface/body/sugars.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType, floatType } from '../../types/type/primitives.ts';
import { checkLambda } from '../closures/lambdas.ts';
import { checkDereference } from './access/dereference.ts';
import { checkAppliedFunction } from './access/function-values/function-values.ts';
import { checkIndex } from './access/indexing.ts';
import { checkMemberAccess } from './access/member-access.ts';
import { checkName } from './access/names.ts';
import { checkCall } from './calls/calls.ts';
import { checkComprehension, checkFieldComprehension } from './collections/comprehensions.ts';
import { checkArray, checkMap } from './collections/joining-literals.ts';
import { checkAwait } from './control/await.ts';
import { checkIf } from './control/control.ts';
import { checkIs, checkMatch } from './control/match.ts';
import { checkPropagate } from './control/propagate.ts';
import { checkSelect } from './control/select.ts';
import { literalAt } from './literals/literal-types.ts';
import { checkDurationLiteral } from './literals/literals.ts';
import { checkTuple, checkTupleElement } from './literals/tuples.ts';
import { checkBinary, checkUnary } from './operators/operators.ts';
import { checkNamedLiteral, checkStructLiteral } from './structs/structs.ts';
import { checkNone } from './structs/variants.ts';

/** Missing and invalid nodes were reported by the parser. */
const alreadyReported = (): Type => errorType;

/**
 * `&x` anywhere but a whole call argument, which the call checks (calls/calls.ts): the parser
 * reported it, so only `x` is checked, for what else it may hold.
 */
const misplacedReference = (context: BodyContext, node: Reference): Type => {
  context.expression(node.expression);
  return errorType;
};

/**
 * `x as T` (§10.2): `x` fitted to `T`, and of type `T` whatever narrowing knows of `x`, so nothing
 * known narrows the value read.
 */
const checkUpcast = (context: BodyContext, node: Upcast): Type => {
  const type = context.resolveType(node.type);
  context.expect(node.expression, type);
  return type;
};

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
export const expressionHandlers: Handlers<
  BodyContext,
  CoreExpression,
  [Type | undefined, Standing],
  Type
> = {
  Identifier: checkName,
  IntegerLiteral: (context, node, expected) => literalAt(context, node, node.value, expected),
  FloatLiteral: () => floatType,
  StringLiteral: (context, node, expected) => literalAt(context, node, node.value, expected),
  // A literal decides nothing (§11.1): its outcomes are the facts where it stands, both ways.
  BooleanLiteral: (context, node, expected) => literalAt(context, node, node.value, expected),
  Parenthesized: (context, node, expected) => context.expression(node.expression, expected),
  Binary: checkBinary,
  Unary: checkUnary,
  Call: checkCall,
  StructLiteral: checkStructLiteral,
  NewStructLiteral: checkNamedLiteral,
  MemberAccess: checkMemberAccess,
  TypeApplication: checkAppliedFunction,
  TupleElement: checkTupleElement,
  BlockExpression: (context, node, expected) => context.block(node.block, expected),
  If: checkIf,
  DurationLiteral: checkDurationLiteral,
  NoneLiteral: checkNone,
  ArrayLiteral: checkArray,
  MapLiteral: checkMap,
  Comprehension: checkComprehension,
  FieldComprehension: checkFieldComprehension,
  Tuple: checkTuple,
  Lambda: checkLambda,
  Reference: misplacedReference,
  Index: checkIndex,
  Propagate: checkPropagate,
  Dereference: checkDereference,
  Await: checkAwait,
  Is: checkIs,
  Upcast: checkUpcast,
  Match: checkMatch,
  Select: checkSelect,
  Missing: alreadyReported,
  Invalid: alreadyReported,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.
