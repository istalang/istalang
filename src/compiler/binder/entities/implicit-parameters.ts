/**
 * A block's implicit parameter `it` (§6.5): the entity a block without parameters binds; and which
 * parameters, `it` or a function's `__caller` (§6.1), no text declares.
 */

import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { isCallerParameter } from '../../syntax/declarations/functions.ts';
import type { BlockLambda } from '../../syntax/expressions/closures/lambdas.ts';
import type { Identifier, NodeOf } from '../../syntax/tree/node.ts';
import { startOf } from '../../syntax/tree/span-order.ts';
import type { Entity } from './index.ts';
import type { VariableEntity } from './variables.ts';

/**
 * A parameter a block lambda takes, which no text declares (§6.5): its `it` where the function type
 * it is expected as takes exactly one, named so, else one it ignores, named nothing. It stands
 * where a written parameter does, at the block's start, with nothing of one written.
 */
export interface BlockParameter extends NodeOf<'BlockParameter'> {
  readonly block: BlockLambda;
  readonly name: Identifier | undefined;
  readonly pattern: undefined;
  readonly type: undefined;
  readonly defaultValue: undefined;
  readonly isRest: false;
}

/** A parameter of `block` no text declares, named `name` where it is its `it`. */
export function blockParameter(block: BlockLambda, name: Identifier | undefined): BlockParameter {
  return {
    kind: 'BlockParameter',
    span: startOf(block.span),
    block,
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
    return { kind: 'variable', module, name, owner: blockParameter(block, name) };
  });
}

const implicitParameterName = 'it';

/** Whether `name` is `it`, which may name a block's parameter (§6.5). */
export function namesImplicitParameter(name: Identifier): boolean {
  return name.text === implicitParameterName;
}

const implicitParameters = new WeakMap<BlockLambda, VariableEntity>();

/**
 * Whether `entity` is a parameter no text declares, so no tool goes to or renames it: a block's
 * `it`, or the `__caller` the parser gives a function reading it (§6.1).
 */
export function isImplicitParameter(entity: Entity): boolean {
  return (
    entity.kind === 'variable' &&
    (entity.owner.kind === 'BlockParameter' ||
      (entity.owner.kind === 'Parameter' && isCallerParameter(entity.owner)))
  );
}
