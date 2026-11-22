/**
 * What a type is built from (../type/index.ts): the types one level down, a type with them
 * replaced, and what walking them finds, the type parameters, nominal and `any` types a type
 * mentions and whether it holds the error type.
 *
 * A type rebuilt with every part it is built from unchanged is the very type, never a copy, so what
 * is memoized per type object (identity/type-keys.ts, ../type/type-children.ts, here) stays found
 * however often a type is substituted or respelled. Only a type computed from others is built again
 * whatever its parts: a use left unreduced reduces once rebuilt (../written/type-match.ts
 * `rebuilt`).
 */

import { mappedItems, sameItems } from '../../../../foundation/structures/equality.ts';
import { memo } from '../../../../foundation/structures/memo.ts';
import { differenceOf, meetOfAll, unionOf } from '../algebra/index.ts';
import { mapRecursive } from '../algebra/recursion.ts';
import { coreUnionOf } from '../identity/identity.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { aliasedAs } from '../type/alias-uses.ts';
import { reducedComputed } from '../type/computed-reduction.ts';
import {
  type ComputedType,
  isComputed,
  isOpaque,
  type RecursiveType,
} from '../type/computed-types.ts';
import type {
  AnyType,
  Constraint,
  DifferenceType,
  ErrorType,
  MeetType,
  NominalType,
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

/** Each type written through no alias at any level (`unaliased`). */
const unaliasedTypes = new WeakMap<Type, Type>();

/** Each type's parameters (`openKeysIn`). */
const mentionedParameters = new WeakMap<Type, readonly OpenKey[]>();

/** Each type's `any` types (`anyTypesIn`). */
const mentionedAnyTypes = new WeakMap<Type, readonly AnyType[]>();

/** Each type's computed types (`computedTypesIn`). */
const mentionedComputed = new WeakMap<Type, readonly ComputedType[]>();

/** Each type's meets (`meetsIn`). */
const mentionedMeets = new WeakMap<Type, readonly MeetType[]>();

/**
 * Whether two types are alike in every part: their spelled keys are equal (identity/type-keys.ts),
 * so they are the same type, written alike at every level, at the same nodes. A checker result
 * computed again is the one before only if its types are alike so (incremental-checking.md §1),
 * since a taken-over result keeps every node its types name.
 */
export function sameNormalFormSpelled(first: Type, second: Type): boolean {
  return first === second || typeKeys.spelledKey(first) === typeKeys.spelledKey(second);
}

/**
 * Whether two trait constraints are one trait with arguments alike in every part
 * (`sameNormalFormSpelled`).
 */
export function sameConstraintSpelled(first: Constraint, second: Constraint): boolean {
  return (
    first.trait === second.trait &&
    sameItems(sameNormalFormSpelled)(first.arguments, second.arguments)
  );
}

/**
 * `type` written through no alias at any level: the type its key names (identity/type-keys.ts). A
 * result kept by a type's key is computed from it, so it never depends on how the type was spelled
 * where it was first asked for. A recursive type's graph is one spelling already, whatever aliases
 * its parts were written through (identity/type-keys.ts `spelledKey`), so only the alias it is
 * written through goes.
 */
export function unaliased<Written extends Exclude<Type, UnionType>>(type: Written): Written;
export function unaliased(type: Type): Type;
export function unaliased(type: Type): Type {
  return memo(unaliasedTypes, type, () => {
    const bare = type.alias === undefined ? type : { ...type, alias: undefined };
    switch (bare.kind) {
      case 'union': {
        const members = mappedItems(bare.members, unaliased);
        return members === bare.members ? bare : coreUnionOf(members);
      }
      case 'recursive':
        return bare;
      default:
        return mapParts(bare, unaliased);
    }
  });
}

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

/** The nominal types `type` is or is built from, outermost first. */
export function nominalsIn(type: Type): readonly NominalType[] {
  const inner = typeChildren(type).flatMap(nominalsIn);
  return type.kind === 'nominal' ? [type, ...inner] : inner;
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
 * The meets `type` is or is built from, outermost first: each of a type not known yet, since the
 * algebra reduces any other (Rule 6).
 */
export function meetsIn(type: Type): readonly MeetType[] {
  return memo(mentionedMeets, type, () =>
    type.kind === 'meet' ? [type] : typeChildren(type).flatMap(meetsIn),
  );
}

/** Whether `type` holds no type that isn't known yet: no type parameter, nothing computed. */
export function isKnown(type: Type): boolean {
  return openKeysIn(type).length === 0 && computedTypesIn(type).length === 0;
}

/**
 * Whether `type` stands for what the types not known yet it holds make it, and so tells nothing
 * until they are: a type computed from one, or a meet or a difference over one, which the algebra
 * reduces once it is (`T - None` at `T = Int` is `Int`, `T & Int` at `T = 1 | 2` is `1 | 2`).
 */
export function reducesOnceKnown(type: Type): boolean {
  return (
    isComputed(type) || ((type.kind === 'meet' || type.kind === 'difference') && !isKnown(type))
  );
}

/**
 * Whether only an instantiation decides which type `type` is, and so the witnesses it meets traits
 * with and the type `match` case it takes: a type not known yet, or one it reduces
 * (`reducesOnceKnown`).
 */
export function awaitsInstantiation(type: Type): boolean {
  return isOpaque(type) || reducesOnceKnown(type);
}

/**
 * Whether `type` waits on what inference is finding (Rule 2): it reduces once known
 * (`reducesOnceKnown`) and holds a parameter `isFinding` says is being found. One over the
 * enclosing body's parameters alone, as `S[K]` there, reduces no further while a call infers.
 */
export function waitsOnFinding(type: Type, isFinding: (parameter: OpenKey) => boolean): boolean {
  return reducesOnceKnown(type) && openKeysIn(type).some(isFinding);
}

/**
 * Whether every instantiation lays `type` out as its differences dropped say: not where a meet, a
 * difference or a computed type holds a type not known yet, which an instantiation reduces to a
 * type laid out its own way, so `T - None` is laid out as `Int` at `T = Int?`, not as `T` is, and
 * `S[K]` as `Int` or `String`.
 */
export function layoutDecided(type: Type): boolean {
  if (openKeysIn(type).length === 0) {
    return true;
  }
  if (reducesOnceKnown(type)) {
    return false;
  }
  return memo(decidedLayouts, type, () => typeChildren(type).every(layoutDecided));
}

/** Whether each type's layout is decided already (`layoutDecided`). */
const decidedLayouts = new WeakMap<Type, boolean>();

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
 * `type` with each type it is built from, one level down, replaced by what `map` gives; `type`
 * itself when `map` changes none and it is no computed type (the banner). The alias `type` was
 * written through comes along: a caller changing what it wrote drops it (../type/index.ts). A union
 * is built again by the program's `rules` (../algebra/index.ts `unionOf`), so its members may merge into
 * fewer, or into one.
 */
export function mapChildren(type: Type, map: (child: Type) => Type, rules: TypeRules): Type {
  const rebuilt = rebuiltBy(type, map, rules);
  return rebuilt === undefined ? mapParts(type as Exclude<Type, Rebuilt>, map) : rebuilt;
}

/**
 * The types a program's rules build: a union, normalized, a meet and a difference, reduced, a
 * recursive type, whose graph closes again normalizing its unions alike, and the types computed
 * from others.
 */
type Rebuilt = UnionType | MeetType | DifferenceType | RecursiveType | ComputedType;

/**
 * `type` rebuilt by `rules` from its parts as `map` gives them, written through its alias, when
 * building it takes the rules: a union, whose members may merge, a recursive type, whose graph
 * closes again (identity/recursive-types.ts), or a computed type, which may reduce
 * (../type/type-rules.ts); undefined for any other type.
 */
function rebuiltBy(type: Type, map: (child: Type) => Type, rules: TypeRules): Type | undefined {
  const rebuilt = (): Type | undefined => {
    switch (type.kind) {
      case 'union': {
        const members = mappedItems(type.members, map);
        return members === type.members ? type : unionOf(members, rules);
      }
      case 'meet':
        return meetOfAll(type.parts.map(map), rules);
      case 'difference':
        return differenceOf(map(type.of), map(type.minus), rules);
      case 'recursive':
        return mapRecursive(type, map, rules);
      default:
        return isComputed(type) ? reducedComputed(type, map, rules) : undefined;
    }
  };
  const built = rebuilt();
  return built === undefined || built === type || type.alias === undefined
    ? built
    : aliasedAs(built, type.alias);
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
