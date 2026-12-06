/**
 * What an empty collection literal can be a value of, as a constraint scope reads it before
 * checking it (../postponed.ts): with no item to tell, only what it goes into decides what it
 * builds. `[]` builds an array, a map or a struct it goes into, and `[:]` a map or a struct.
 *
 * With nothing it goes into, one initializing a local with no annotation is an `Array` or a `Map`
 * whose type arguments the local's uses decide (proposal 21, Rule 3): its declaration's parameters,
 * inferred at the literal as a call's are at the call, held open
 * (wiring/body/scopes/open-locals.ts).
 */

import type { WellKnownDeclaration } from '../../../../../foundation/language/well-known/index.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { ArrayLiteral, MapLiteral } from '../../../../syntax/expressions/collections.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Admits } from '../../../types/fitting/expected.ts';
import { collectionTarget } from '../../../types/fitting/expected.ts';
import { Inference } from '../../../types/inference/infer.ts';
import { callSite } from '../../../types/inference/variables.ts';
import { parameterType, type Type } from '../../../types/type/index.ts';
import { wellKnownOf } from '../../../types/type/well-known.ts';

/** What `node`, an empty `[]`, can be a value of. */
export function emptyArrayAdmits(context: BodyContext, _node: ArrayLiteral): Admits {
  return (expected) => collectionTarget(context.checker, expected) !== undefined;
}

/** What `node`, an empty `[:]`, can be a value of. */
export function emptyMapAdmits(context: BodyContext, _node: MapLiteral): Admits {
  return (expected) => {
    const kind = collectionTarget(context.checker, expected)?.kind;
    return kind === 'map' || kind === 'declared';
  };
}

/**
 * The type of `node`, an empty literal of the collection `declaration`, where it initializes a local
 * with no annotation: its type arguments left open for the local's uses (the banner); undefined
 * anywhere else.
 */
export function openCollection(
  context: BodyContext,
  node: ArrayLiteral | MapLiteral,
  declaration: WellKnownDeclaration,
): Type | undefined {
  const items = node.kind === 'ArrayLiteral' ? node.elements : node.entries;
  const generic = context.checker.wellKnownType(declaration);
  if (items.length > 0 || generic?.kind !== 'nominal') {
    return undefined;
  }
  const parameters = typeParametersOf(generic.entity.declaration.typeParameters);
  const inference = new Inference(parameters, context.checker.fitting, undefined, {
    site: callSite(node),
  });
  const open = parameters.map((parameter) => inference.open(parameterType(parameter)));
  const variables = open.flatMap((type) => (type.kind === 'variable' ? [type.variable] : []));
  return context.locals.openLocal(node, inference, variables)
    ? wellKnownOf(context.checker, declaration, open)
    : undefined;
}
