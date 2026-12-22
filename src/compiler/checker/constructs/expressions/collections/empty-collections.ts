/**
 * What an empty collection literal can be a value of, as a constraint scope reads it before
 * checking it (../postponed.ts): with no item to tell, only what it goes into decides what it
 * builds. `[]` builds an array, a map or another declared type it goes into, and `[:]` a map or a
 * declared type; a declared type only through a `default()` declared for it, met or not, as its
 * literal is checked (collections.ts `checkDeclaredLiteral`, §3.3), so a candidate taking a type
 * with none, as the prelude's `take(self: Slot<T>)`, never ties with one it can be. Only the type's
 * head decides, so one whose arguments a scope is still finding is judged as any other; one whose
 * head is still open (a variable, an optional or union around one) may be anything.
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
import type { CheckerContext } from '../../../contexts/context.ts';
import { declaresDefault } from '../../../resolution/conformance/witnesses/default-witness.ts';
import { collectionTarget } from '../../../types/fitting/expected/index.ts';
import type { Admits } from '../../../types/fitting/expected/member-taken.ts';
import { Inference } from '../../../types/inference/infer.ts';
import { parameterType, type Type } from '../../../types/type/index.ts';
import { wellKnownOf } from '../../../types/type/well-known.ts';

/** What `node`, an empty `[]`, can be a value of. */
export function emptyArrayAdmits(context: BodyContext, _node: ArrayLiteral): Admits {
  return (expected, isOpen) => emptyBuilds(context.checker, { expected, isOpen }, ['array', 'map']);
}

/** What `node`, an empty `[:]`, can be a value of. */
export function emptyMapAdmits(context: BodyContext, _node: MapLiteral): Admits {
  return (expected, isOpen) => emptyBuilds(context.checker, { expected, isOpen }, ['map']);
}

/**
 * Whether an empty literal builds a value of `expected`: one of the collections `builds`, a
 * declared type with a `default()`, or anything while its head is open (the banner).
 */
function emptyBuilds(
  checker: CheckerContext,
  { expected, isOpen }: { readonly expected: Type; readonly isOpen: (part: Type) => boolean },
  builds: readonly ('array' | 'map')[],
): boolean {
  const target = collectionTarget(checker, expected);
  if (target === undefined) {
    return isOpen(expected);
  }
  return target.kind === 'declared'
    ? declaresDefault(checker, target.type)
    : builds.includes(target.kind);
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
    site: { kind: 'at', node },
  });
  const open = parameters.map((parameter) => inference.open(parameterType(parameter)));
  const variables = open.flatMap((type) => (type.kind === 'variable' ? [type.variable] : []));
  return context.locals.openLocal(node, inference, variables)
    ? wellKnownOf(context.checker, declaration, open)
    : undefined;
}
