/**
 * What a generic function's code asks that only an instantiation answers, kept as sets closed over
 * the generic functions it calls (§8.1): its own code's, and each callee's read through the call's
 * type arguments, its witnesses' and waits' calls among them.
 *
 * - Only an item naming the function's own type parameters is kept: any other is the same in every
 *   instantiation, and was judged where it is written.
 * - A cycle of calls is closed together (foundation/structures/graphs/closed-sets.ts).
 */

import { closedSets } from '../../../../../foundation/structures/graphs/closed-sets.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { CheckerContext, CheckerNote } from '../../../contexts/context.ts';
import { ownParametersOf, passingCallsOf } from '../../../rules/reach/index.ts';
import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import { substitute, substituteAny } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { mentionsAnyOf } from '../../../types/parts/type-parts.ts';
import type { AnyType, OpenKey, Type } from '../../../types/type/index.ts';

/** How a call maps the types of what its callee holds. */
export interface TypeMapping {
  readonly type: (type: Type) => Type;
  readonly any: (type: AnyType) => AnyType;
}

/** What one kind of item is. */
export interface CallItems<Item> {
  /** Unique among the revision's tables. */
  readonly name: string;
  /** The items `declaration`'s own code holds, `own` its type parameters. */
  readonly own: (declaration: FunctionDeclaration, own: ReadonlySet<OpenKey>) => readonly Item[];
  /** The type an item is kept by, where it names the function's own type parameters. */
  readonly typeOf: (item: Item) => Type;
  /** `item` with each of its types as `mapping` makes it. */
  readonly mapped: (item: Item, mapping: TypeMapping) => Item;
  /** The types that tell one item from another. */
  readonly keyedBy: (item: Item) => readonly Type[];
}

/** Each function's items, its callees' among them; none for one with no type parameters. */
export function closedOverCalls<Item>(
  checker: CheckerContext,
  { name, own: ownItems, typeOf, mapped, keyedBy }: CallItems<Item>,
): (declaration: FunctionDeclaration) => readonly Item[] {
  const items = closedSets<CheckerNote, FunctionDeclaration, FunctionCall, Item>(checker.entries, {
    name,
    own: (declaration) => ownItems(declaration, ownParametersOf(declaration)),
    identityOf: checker.typeKeys.identityOf,
    edgesOf: (declaration) => passingCallsOf(checker, declaration),
    targetOf: (call) => call.function,
    through: (caller, call, callees) => {
      const own = ownParametersOf(caller);
      const mapping = typeMappingOf(checker, call);
      return callees
        .map((item) => mapped(item, mapping))
        .filter((item) => mentionsAnyOf(typeOf(item), own));
    },
    keyOf: (item) =>
      keyedBy(item)
        .map((type) => checker.typeKeys.typeKey(type))
        .join(' '),
  });
  return (declaration) => (ownParametersOf(declaration).size === 0 ? [] : items(declaration));
}

/** How `call` maps the types of what its callee holds: by its type arguments. */
export function typeMappingOf(
  { typeRules }: Pick<CheckerContext, 'typeRules'>,
  call: FunctionCall,
): TypeMapping {
  const substitution = substitutionFor(call.function.typeParameters, call.typeArguments);
  return {
    type: (type) => substitute(type, substitution, typeRules),
    any: (type) => substituteAny(type, substitution, typeRules),
  };
}
