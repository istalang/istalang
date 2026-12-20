/**
 * The parameters a lambda takes that no text declares: a block's `it` (§6.5), and a lambda's
 * `__context` where it writes no `using` clause and the function type it is expected as takes one
 * (§6.1); and which parameters, those or a function's `__caller`, no text declares.
 */

import { contextParameter } from '../../../foundation/language/well-known/index.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { BlockLambda, Lambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Identifier, NodeOf } from '../../syntax/tree/node.ts';
import { startOf } from '../../syntax/tree/span-order.ts';
import type { Entity } from './index.ts';
import type { VariableEntity } from './variables.ts';

/**
 * A parameter a lambda takes, which no text declares: a block's `it` where the function type it is
 * expected as takes exactly one, named so, else one it ignores, named nothing (§6.5); or a lambda's
 * `__context` (§6.1). It stands where a written parameter does, at the lambda's start, with
 * nothing of one written.
 */
export interface UnwrittenParameter extends NodeOf<'UnwrittenParameter'> {
  readonly lambda: Lambda;
  readonly name: Identifier | undefined;
  readonly pattern: undefined;
  readonly type: undefined;
  readonly defaultValue: undefined;
  readonly isRest: false;
}

/** A parameter of `lambda` no text declares, named `name` where it binds one. */
export function unwrittenParameter(
  lambda: Lambda,
  name: Identifier | undefined,
): UnwrittenParameter {
  return {
    kind: 'UnwrittenParameter',
    span: startOf(lambda.span),
    lambda,
    name,
    pattern: undefined,
    type: undefined,
    defaultValue: undefined,
    isRest: false,
  };
}

/**
 * The variable a block lambda's `it` declares (§6.5), where the function type it is expected as
 * takes exactly one parameter, which the checker decides. Nothing binds a use of `it` to it by
 * scope; the checker does.
 */
export function implicitParameterEntity(module: ModuleId, block: BlockLambda): VariableEntity {
  return memo(implicitParameters, block, () => {
    const name: Identifier = {
      kind: 'Identifier',
      span: startOf(block.span),
      text: implicitParameterName,
    };
    return { kind: 'variable', module, name, owner: unwrittenParameter(block, name) };
  });
}

const implicitParameterName = 'it';

/**
 * The variable holding the `__context` of a lambda writing no `using` clause (§6.1, §6.4, §6.5),
 * where the function type it is expected as takes one, which the checker decides: the lambda
 * provides its fields to the calls in it, as a function's written clause does. No text names it.
 */
export function lambdaContextEntity(module: ModuleId, lambda: Lambda): LambdaContextEntity {
  return memo(lambdaContexts, lambda, () => {
    const name: Identifier = {
      kind: 'Identifier',
      span: startOf(lambda.span),
      text: contextParameter,
    };
    return { kind: 'variable', module, name, owner: unwrittenParameter(lambda, name) };
  });
}

const lambdaContexts = new WeakMap<Lambda, LambdaContextEntity>();

/** The variable holding a lambda's unwritten `__context`, declared by the parameter no text writes. */
type LambdaContextEntity = VariableEntity & { readonly owner: UnwrittenParameter };

/** Whether `name` is `it`, which may name a block's parameter (§6.5). */
export function namesImplicitParameter(name: Identifier): boolean {
  return name.text === implicitParameterName;
}

const implicitParameters = new WeakMap<BlockLambda, VariableEntity>();

/**
 * Whether `entity` is a parameter no text declares, so no tool goes to or renames it: a block's
 * `it`, or a parameter the parser adds (`Parameter.isImplicit`), a function's `__context` and the
 * `__caller` its pattern binds (§6.1).
 */
export function isImplicitParameter(entity: Entity): boolean {
  return (
    entity.kind === 'variable' &&
    (entity.owner.kind === 'UnwrittenParameter' ||
      (entity.owner.kind === 'Parameter' && entity.owner.isImplicit))
  );
}
