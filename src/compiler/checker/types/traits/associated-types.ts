/**
 * The associated type a type has by name (§5.2): on a known type, that type's own, an alias
 * substituted for the type's arguments; on a type not known yet, the opaque type naming it, which
 * meets what its requirements' bounds say (conditions/known.ts). One whose body is no type `match`
 * and reaches itself again while expanded can't be a type (§5.2): it and every one on the cycle
 * back to it is the error type carrying it, where it would otherwise expand without end, however it
 * is reached (types/parts/substitution.ts), which each instantiation reaching it reports
 * (constructs/declarations/noted-checks/reduction-requirements.ts).
 */

import { withPushed } from '../../../../foundation/structures/collections/stack.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../../../syntax/declarations/associated-types.ts';
import { nameDeclaredBy } from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { typeKeys } from '../identity/type-keys/index.ts';
import { aliasedAs } from '../type/alias-uses.ts';
import { isMatchAlias } from '../type/computed/computed-types.ts';
import type { Type } from '../type/index.ts';
import { errorType, isPrimitive } from '../type/primitives.ts';
import { aliasAtArguments } from '../written/matches/type-match.ts';
import { associatedDeclarationsOn } from './conditions/known.ts';

/**
 * The associated type `name` of `of` (§5.2): a known nominal type's own, its declaration's alias
 * substituted for the type's arguments and written through it; on a type not known yet, the opaque
 * type naming it when one of its constraints requires it; `Never`'s is `Never`, which has no value
 * to give one (§8.2); undefined for none. Read through a mistake, the error type or a bound
 * standing for one (§8.2), it is the error type, the mistake reported where it is declared.
 */
export function associatedTypeOf(
  checker: CheckerContext,
  of: Type,
  name: string,
  underWay: Expansion[],
): Type | undefined {
  if (of.kind === 'error' || isPrimitive(of, 'Never')) {
    return of;
  }
  const declared = associatedDeclarationOf(checker, of, name);
  if (declared === undefined) {
    return unionStoodFor(of, checker.typeRules)?.kind === 'error' ? errorType : undefined;
  }
  if (of.kind !== 'nominal' || declared.kind !== 'AssociatedType') {
    return { kind: 'associated', of, name };
  }
  const instance = () => aliasAtArguments(checker, declared, of);
  const use = { kind: 'associated', of, name } as const;
  if (isMatchAlias(declared)) {
    // A type `match` body finds its own recursion as it reduces
    // (resolution/type-matches/type-matches.ts).
    return aliasedAs(instance(), use);
  }
  const failure: Type = { kind: 'error', unreduced: { use, cause: 'expandsItself' } };
  const key = `${typeKeys.typeKey(of)}.${name}`;
  const again = underWay.findIndex((each) => each.key === key);
  if (again >= 0) {
    for (const each of underWay.slice(again)) {
      each.reachesItself = true;
    }
    return failure;
  }
  const expansion: Expansion = { key, reachesItself: false };
  const type = withPushed(underWay, expansion, instance);
  return expansion.reachesItself ? failure : aliasedAs(type, use);
}

/**
 * An associated type being expanded (§5.2), by owner and name, and whether expanding it reached it
 * again: each one expanded between its two uses is on that cycle, so none of them is a type, while
 * one that only holds them is, an error type in place of each.
 */
export interface Expansion {
  readonly key: string;
  reachesItself: boolean;
}

/** What declares the associated type `name` of `of` (§5.2); undefined when it has none. */
function associatedDeclarationOf(
  checker: CheckerContext,
  of: Type,
  name: string,
): AssociatedType | RequiredAssociatedType | undefined {
  return associatedDeclarationsOn(checker, of).find((each) => nameDeclaredBy(each).text === name);
}
