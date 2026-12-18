/**
 * What a type is built from (../type/index.ts): the types one level down, a type with them
 * replaced, and what walking them finds, the type parameters, nominal and `any` types a type
 * mentions and whether it holds the error type.
 *
 * A type rebuilt with every part it is built from unchanged is the very type, never a copy, so what
 * is memoized per type object (identity/type-keys/index.ts, ../type/type-children.ts, here) stays
 * found however often a type is substituted or respelled. Only a type computed from others is built
 * again whatever its parts: a use left unreduced reduces once rebuilt (`mapChildren`, as a type
 * match's case is instantiated, ../../resolution/type-matches/type-matches.ts).
 */

import { mappedItems } from '../../../../foundation/structures/equality.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { normalFormFrom } from '../algebra/normal-forms.ts';
import { mapRecursive } from '../algebra/recursion/index.ts';
import { mappedAsWritten } from '../type/alias-uses.ts';
import { reducedComputed } from '../type/computed-reduction.ts';
import {
  type ComputedType,
  isComputed,
  type MatchType,
  type RecursiveType,
} from '../type/computed-types.ts';
import type {
  AnyType,
  DifferenceType,
  ErrorType,
  MeetType,
  OpenKey,
  Type,
  UnionType,
} from '../type/index.ts';
import {
  boundParameters,
  isLeafType,
  typeChildren,
  withChildrenAsWritten,
} from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** Each type's parameters (`openKeysIn`). */
const mentionedParameters = new WeakMap<Type, readonly OpenKey[]>();

/** Each type's `any` types (`anyTypesIn`). */
const mentionedAnyTypes = new WeakMap<Type, readonly AnyType[]>();

/** Each type's computed types (`computedTypesIn`). */
const mentionedComputed = new WeakMap<Type, readonly ComputedType[]>();

/** Each type's type `match` uses (`matchUsesIn`). */
const mentionedMatchUses = new WeakMap<Type, readonly MatchType[]>();

/** Each type's meets (`meetsIn`). */
const mentionedMeets = new WeakMap<Type, readonly MeetType[]>();

/** What a type built from no other mentions, but a parameter: none, as asked of most types. */
const noParameters: readonly OpenKey[] = Object.freeze([]);

/**
 * The type parameters and the variables of open systems `type` mentions, each once, in order of
 * appearance: what a substitution may replace in it; not the parameters it binds: an `any` type's
 * `Self`, a mapped struct type's parameter.
 */
export function openKeysIn(type: Type): readonly OpenKey[] {
  if (type.kind !== 'parameter' && type.kind !== 'variable' && isLeafType(type)) {
    return noParameters;
  }
  return memo(mentionedParameters, type, () => {
    if (type.kind === 'parameter') {
      return [type.declaration];
    }
    if (type.kind === 'variable') {
      return [type.variable];
    }
    const mentioned = new Set(typeChildren(type).flatMap(openKeysIn));
    for (const bound of boundParameters(type)) {
      mentioned.delete(bound);
    }
    return [...mentioned];
  });
}

/** Whether `type` mentions `key` (`openKeysIn`). */
export function mentions(type: Type, key: OpenKey): boolean {
  return openKeysIn(type).includes(key);
}

/** Whether `type` mentions a key among `keys` (`openKeysIn`). */
export function mentionsAnyOf(type: Type, keys: Pick<ReadonlySet<OpenKey>, 'has'>): boolean {
  return openKeysIn(type).some((key) => keys.has(key));
}

/** The `any` types `type` is or is built from, outermost first. */
export function anyTypesIn(type: Type): readonly AnyType[] {
  return memo(mentionedAnyTypes, type, () => {
    const inner = typeChildren(type).flatMap(anyTypesIn);
    return type.kind === 'any' ? [type, ...inner] : inner;
  });
}

/** The types computed from types not known yet that `type` is or is built from, outermost first. */
export function computedTypesIn(type: Type): readonly ComputedType[] {
  return memo(mentionedComputed, type, () =>
    isComputed(type) ? [type] : typeChildren(type).flatMap(computedTypesIn),
  );
}

/**
 * The uses of type `match` aliases `type` is or is built from, outermost first, a use's arguments
 * read too: what a case's type reaches (§4.6).
 */
export function matchUsesIn(type: Type): readonly MatchType[] {
  return memo(mentionedMatchUses, type, () => {
    const inner = typeChildren(type).flatMap(matchUsesIn);
    return type.kind === 'match' ? [type, ...inner] : inner;
  });
}

/**
 * The meets `type` is or is built from, outermost first: each of a type not known yet, since the
 * algebra reduces any other (Rule 6).
 */
export function meetsIn(type: Type): readonly MeetType[] {
  return memo(mentionedMeets, type, () =>
    type.kind === 'meet' ? [type] : typeChildren(type).flatMap(meetsIn),
  );
}

/** Whether `type` is, or is built from, the error type. */
export function mentionsError(type: Type): boolean {
  return errorIn(type) !== undefined;
}

/** The error type `type` is, or the first it is built from; undefined for none. */
export function errorIn(type: Type): ErrorType | undefined {
  if (type.kind === 'error') {
    return type;
  }
  for (const child of typeChildren(type)) {
    const found = errorIn(child);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * Rebuilds the value from its mapped children and maps its spelling alongside them. Substitution
 * supplies a spelling map because a member operand also names its instantiated bound.
 */
export function mapChildren(
  type: Type,
  map: (child: Type) => Type,
  rules: TypeRules,
  mapSpelling = map,
): Type {
  const built = rebuiltBy(type, map, rules) ?? mapParts(type as Exclude<Type, Rebuilt>, map);
  return mappedAsWritten(type, built, mapSpelling);
}

/**
 * The types a program's rules build: a union, normalized, a meet and a difference, reduced, a
 * recursive type, whose graph closes again normalizing its unions alike, and the types computed
 * from others.
 */
type Rebuilt = UnionType | MeetType | DifferenceType | RecursiveType | ComputedType;

/**
 * The value rebuilt by `rules` from its parts as `map` gives them, when building it takes the
 * rules: a union, meet or difference through its constructor (`normalFormFrom`), a recursive
 * type, whose graph closes again (algebra/recursion/closing.ts), or a computed type, which may
 * reduce (../type/type-rules.ts); undefined for any other type.
 */
function rebuiltBy(type: Type, map: (child: Type) => Type, rules: TypeRules): Type | undefined {
  switch (type.kind) {
    case 'union': {
      const members = mappedItems(type.members, map);
      return members === type.members ? type : normalFormFrom(type, members, rules);
    }
    // Built again even unchanged: one `mapParts` respelled stays unreduced until rebuilt here.
    case 'meet':
    case 'difference':
      return normalFormFrom(type, typeChildren(type).map(map), rules);
    case 'recursive':
      return mapRecursive(type, map, rules);
    default:
      return isComputed(type) ? reducedComputed(type, map, rules) : undefined;
  }
}

/**
 * `type`, neither a union nor a recursive type, with each type it is built from, one level down,
 * replaced by what `map` gives, still of its kind, `type` itself when `map` changes none; its alias
 * comes along, as `mapChildren` says. Building one of these takes no rule of the program: only a
 * union and a recursive type's graph normalize members, a meet and a difference reduce through the
 * algebra, and a computed type reduces, which `mapChildren` does. A computed type, a meet or a
 * difference kept as it is, its parts respelled (`unaliased`), stays of its kind here.
 */
export function mapParts<Mapped extends Exclude<Type, UnionType | RecursiveType>>(
  type: Mapped,
  map: (child: Type) => Type,
): Mapped;
export function mapParts(
  type: Exclude<Type, UnionType | RecursiveType>,
  map: (child: Type) => Type,
): Type {
  const children = typeChildren(type);
  const mapped = mappedItems(children, map);
  return mapped === children ? type : withChildrenAsWritten(type, mapped);
}
