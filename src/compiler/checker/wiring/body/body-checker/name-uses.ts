/**
 * A name used in a body (§6.5, §7.1): the entity it denotes, noted where a use counts. A use of
 * `it` is where checking chooses what it means, so it is chosen here, once, and read back
 * afterwards; a variable's use is noted on the function using it, for its captures, and as a read
 * of what a caller provides.
 */

import { namesImplicitParameter } from '../../../../binder/entities/implicit-parameters.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { implicitParameterUse } from '../../../constructs/closures/blocks.ts';
import { noteCallerRead } from '../../../constructs/closures/provided-contexts.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';

/** The entity `name` denotes where it is used in `context`'s body, its use noted. */
export function usedEntity(context: BodyContext, name: Identifier): Entity | undefined {
  const entity =
    namesImplicitParameter(name) && context.chosenEntityOf(name) === undefined
      ? implicitParameterUse(context, name)
      : context.entityOf(name);
  if (entity?.kind === 'variable') {
    context.functions.noteUse(context, name, entity);
    noteCallerRead(context, name, entity);
  }
  return entity;
}
