/**
 * What links producers of one generic type while they agree in an open scope (open-agreement.ts):
 * `Result.Ok(1)`, whose `E` only a default would settle, and a `return` of a `Result<Never,
 * String>`. Each fits one instance of their type, its arguments variables of the scope, so what
 * one gives of an argument bounds what another leaves open before a default settles it, as a call
 * expecting a `Result<T, E>` of them would: they agree on `Result<Int, String>` (§12).
 *
 * - The instance is made once a second producer of the type comes, so a lone one settles as it
 *   would alone. Producers of different types link each through their own, never each other.
 * - The instance only links: nothing reads what it settles to, so it reports nothing, its
 *   arguments settling by their own defaults where nothing else bounds them.
 */

import { typeParametersOf } from '../../../syntax/declarations/type-parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { settlingOf } from '../../types/inference/complete.ts';
import { Inference } from '../../types/inference/infer.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import { type NominalEntity, nominalType, parameterType } from '../../types/type/index.ts';
import type { Produced } from './agreement.ts';

/** How each producer agreeing at `node` is linked to the earlier ones of its type. */
export function headShapes(context: BodyContext, node: Expression): (each: Produced) => void {
  const first = new Map<NominalEntity, Produced>();
  const shapes = new Map<NominalEntity, (each: Produced) => void>();
  return (each) => {
    const head = unfolded(each.type);
    if (head.kind !== 'nominal' || head.arguments.length === 0) {
      return;
    }
    const linked = shapes.get(head.entity);
    const earlier = first.get(head.entity);
    if (linked !== undefined) {
      linked(each);
    } else if (earlier === undefined) {
      first.set(head.entity, each);
    } else {
      const link = shapeOf(context, node, head.entity);
      shapes.set(head.entity, link);
      link(earlier);
      link(each);
    }
  };
}

/** An instance of `entity` joining the scope, each producer fitted to it as an argument is. */
function shapeOf(
  context: BodyContext,
  node: Expression,
  entity: NominalEntity,
): (each: Produced) => void {
  const { checker, scopes } = context;
  const parameters = typeParametersOf(entity.declaration.typeParameters);
  const inference = new Inference(parameters, checker.fitting, undefined, { site: node });
  scopes.commit(inference);
  const type = inference.open(nominalType(entity, parameters.map(parameterType)));
  const settling = settlingOf(checker, parameters);
  scopes.join({ node: undefined, inference, type, settling, complete: () => type });
  return (each) => {
    inference.matchArgument(type, each);
  };
}
