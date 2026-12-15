/**
 * What building a type needs of the program it belongs to (§4.2, §8.1): the rules types/ can't
 * judge alone, since they look at declarations, conformance among them, which resolution/ owns
 * above this layer. The checker implements them once (../../wiring/program/program-type-rules.ts)
 * and hands them to every constructor that needs them, so a type is normalized alike however it was
 * reached: written, substituted, joined by inference, made optional or widened.
 *
 * - The rules are passed where a type is built, never stored in what describes one: a type or a
 *   substitution is data a later checker may take over (foundation/structures/memo/entries/), while
 *   the rules answer for the program of the checker building it.
 * - A type computed from others (`T.Data`, `S["meta"]`, §8.1) is reduced here once its parts
 *   allow, so substituting a type parameter in one gives the type it then names.
 * - A rule may need types built by the same rules (conformance substitutes signatures, which may
 *   hold the very union being normalized), so the checker answers each question once per key and a
 *   question reached again while it is answered takes a stand-in
 *   (foundation/structures/memo/entries/).
 * - The algebra (../algebra/) reads declarations only through it: membership in an `any` type,
 *   what a nominal value is built from, what bounds a type parameter or a computed type not reduced
 *   yet, and what traits imply of each other. It holds no state: the algebra's own tables are
 *   registered where the checker is built.
 * - How a question past its budget is decided is the caller's policy (`budgetHolds`), read where an
 *   answer becomes a choice (answers.ts `budgetReadingOf`), never by the algebra, whose
 *   answers stay the same either way.
 */

import type { WellKnownDeclaration } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AliasDeclaration } from '../../../syntax/declarations/type-declarations.ts';
import type { Answer } from './answers.ts';
import type { MappedParts } from './computed-types.ts';
import type { Condition } from './conditions/conditions.ts';
import type { AwaitedType } from './functions/futures.ts';
import type {
  AnyType,
  NominalType,
  OpenKey,
  TraitBound,
  Type,
  VariedDeclaration,
} from './index.ts';
import type { Variance } from './variance-lattice.ts';

/** The rules of the program building a type that types/ sits below. */
export interface TypeRules {
  /**
   * The associated type `name` of `of` (§5.2): a known type's own, substituted and written through
   * it; on a type not known yet, the opaque type naming it (`AssociatedOfType`), when one of its
   * constraints requires it. As `fieldType` and `keysOf`, undefined when `of` has none, and the
   * error type when it is read through a mistake: the error type, or a bound standing for one.
   */
  readonly associatedType: (of: Type, name: string) => Type | undefined;
  /**
   * The type of the field `key` names in `of` (§8.1): a known struct's field's, a struct type
   * not known yet's opaque `FieldOfType`.
   */
  readonly fieldType: (of: Type, key: Type) => Type | undefined;
  /**
   * The keys of `of` but those `without` names (§5.2): a known struct type's field names as a union
   * of String literals, `Never` for none; a struct type not known yet's, the literals its
   * constraints name beside the opaque `KeysType` of the others.
   */
  readonly keysOf: (of: Type, without: readonly string[]) => Type | undefined;
  /**
   * The mapped struct type of `parts` (§5.2), its value read through `outer` too: once its keys are
   * String literals, the anonymous struct of its named fields and one per key, the key and `outer`
   * replaced in the value together; else the opaque `MappedType`.
   */
  readonly mappedType: (parts: MappedParts, outer?: ReadonlyMap<OpenKey, Type>) => Type;
  /**
   * The use of `declaration`, an alias or associated type whose body is a type `match`, with
   * `typeArguments` (§4.6): the type of the first case matching its subject, unions distributed;
   * the opaque `MatchType` while that case isn't decided by what is known yet; `Never` for a member
   * no case matches.
   */
  readonly matchType: (declaration: AliasDeclaration, typeArguments: readonly Type[]) => Type;
  /** Whether every key `key` may be names a field of `of`, as a written `S[K]` must (§5.2). */
  readonly isKeyOf: (key: Type, of: Type) => boolean;
  /**
   * What `type` is known to meet by what it is (§8.1, §8.2), its own shapes aside: a type
   * parameter's declared union and traits, an associated type's or a field's of a type not known
   * yet, an `any` type's traits; unconstrained for a known type, which meets what its witnesses
   * make it (types/traits/conditions/known.ts `knownBoundsOf`). Every set question reads it.
   */
  readonly knownBoundsOf: (type: Type) => Condition;
  /**
   * What `type` is known to meet, its shapes included (`knownBoundsOf` to the whole condition):
   * read only once every condition is resolved, as settling a call reads its parameters' entries.
   */
  readonly knownOf: (type: Type) => Condition;
  /**
   * The type a well-known declaration names (well-known.ts `wellKnownBareType`): what a function
   * type's kind and `Send` are built from (functions/).
   */
  readonly wellKnownBareType: (declaration: WellKnownDeclaration) => Type;
  /** How each of a declaration's type parameters relates its instantiations (§8.1). */
  readonly varianceOf: (declaration: VariedDeclaration) => readonly Variance[];
  /**
   * Whether every value of `type`, no union, is a value of `target` (proposal 21, Rule 1): some
   * instantiation of each of its constraints is met, through the trait's variance, a literal's as
   * its base's; not yet while `type` holds a variable.
   */
  readonly meets: (type: Type, target: AnyType) => Answer;
  /**
   * Whether a value of `type` meets `condition` (§8.1) as a call's type argument must, its whole
   * condition judged (relations, shapes, traits), reporting nothing; not yet while that depends on
   * a type not known yet.
   */
  readonly meetsCondition: (type: Type, condition: Condition) => Answer;
  /**
   * What awaiting a value of `type` gives, where it is a future (§6.4), the program's `Future`
   * known by its entity; undefined for any other type. A future of `Never` is one of every value
   * (Rule 14.6).
   */
  readonly awaitedOf: (type: Type) => AwaitedType | undefined;
  /** What a value of `type` is built from, its type arguments substituted (Rule 8). */
  readonly partsOf: (type: NominalType) => NominalParts;
  /**
   * What `read` makes of what an open `type` is known by, joined over the cases it may be: a
   * parameter's, a variable's or an associated type's bounds (`knownBoundsOf`), a field's entry for
   * each key it may name, a struct's keys within `String`; undefined where some case reads to none.
   */
  readonly openBoundOf: (
    type: Type,
    read: (known: Condition) => Type | undefined,
  ) => Type | undefined;
  /**
   * Whether a type meeting every one of `given` meets `needed` too, whatever the type (§8.2); not
   * yet while that depends on a type not known yet.
   */
  readonly traitImplies: (given: readonly TraitBound[], needed: TraitBound) => Answer;
  /**
   * Whether a question past its budget holds where a choice is made now: never while deciding, so
   * it counts as no; only where a failed choice is asked again (`budgetHolding`), so one it alone
   * failed is reported as too large to decide, not as a mismatch (proposal 21, Rule 2).
   */
  readonly budgetHolds?: boolean;
}

/**
 * `rules` asking a failed choice again, a question past its budget holding (`budgetHolds`). Only
 * what reads the rules it is given asks so; rules a checker captured on its own (an
 * instantiation's) still count it as no, so the choice errs toward the ordinary report, never a
 * wrong "too large".
 */
export function budgetHolding<Rules extends TypeRules>(rules: Rules): Rules {
  return { ...rules, budgetHolds: true };
}

/**
 * The keys a `keysOf` answer knows: undefined both for none, which is reported where they are
 * written, and for keys read through a mistake, which says nothing more.
 */
export function knownKeys(keys: Type | undefined): Type | undefined {
  return keys?.kind === 'error' ? undefined : keys;
}

/** The type of the field `key` names in `of`, `key` already taken as one of `of`'s keys. */
export function keyedFieldType(rules: Pick<TypeRules, 'fieldType'>, of: Type, key: Type): Type {
  return rules.fieldType(of, key) ?? unreachable('A key of a struct names no field.');
}

/**
 * What a nominal type's values are built from (Rule 8): a struct's fields, an enum's variants with
 * their fields, or nothing the algebra may look into, an extern type's, which no part empties.
 */
export type NominalParts =
  | { readonly kind: 'fields'; readonly fields: readonly Type[] }
  | { readonly kind: 'variants'; readonly variants: readonly NominalVariant[] }
  | { readonly kind: 'opaque' };

/** A variant of an enum type, by name, with its fields' types. */
export interface NominalVariant {
  readonly name: string;
  readonly fields: readonly Type[];
}
