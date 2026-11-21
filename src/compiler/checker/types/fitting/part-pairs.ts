/**
 * The parts a value converted part by part (§8.1) converts, each paired with the part of the type
 * it goes into. Lowering rebuilds a value by them (lowering/functions/fits/parts.ts), and the
 * lifetime rule reads by them which values go into an `any` (rules/lifetimes/dispatch.ts), so the
 * two never disagree on what goes where.
 *
 * - A union's value converts as the member it holds: each member into the whole type.
 * - A struct's or a shape's value into a shape, field by field, by index in the one name order
 *   every struct lays its fields out in (types/type/field-order.ts).
 * - A function, as the per-form table relates its parts: what the other takes into what it takes,
 *   but a `&`, passed on as it is; what it gives into what the other gives, or into the value of
 *   the future the other gives (§6.4).
 * - Tuples element by element; an array's items, a map's values; another nominal type's fields,
 *   every variant's for an enum, and none of a host's, whose JSON a wider type reads alike.
 * - A product, a tuple or a shape, whose part is a union splits by it (proposal 21, note 3):
 *   `(Int, String | Bool)` holds the values of `(Int, String) | (Int, Bool)`, two forms of one set
 *   only factoring would join, so a value of the first goes where the second is expected as each of
 *   its products does, told apart by the member its union part holds (`productSplitOf`). A nominal
 *   type's arguments never split it, its instances being no union of one another (Rule 4's
 *   variance), and a recursive type isn't read through, so splitting ends.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../check.ts';
import { unfolded } from '../type/computed-types.ts';
import { argumentVariances, type FormVariance, formPositions } from '../type/form-variance.ts';
import { type ResultFit, resultFitOf } from '../type/function-types.ts';
import type {
  FieldMember,
  FunctionType,
  NominalType,
  TupleType,
  Type,
  UnionType,
} from '../type/index.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { futuresOf, wellKnownArguments } from '../type/well-known.ts';

/** What pairing parts reads of the program. */
export type PartRules = Pick<Checker, 'fitOf' | 'fieldsOf' | 'variantsOf' | 'wellKnownType'> & {
  readonly typeRules: Pick<TypeRules, 'varianceOf' | 'awaitedOf'>;
};

/** A part of the value converted, and the part of the type it goes into. */
export type PartPair = readonly [from: Type, to: Type];

/** The pairs of parts converting a value of `given` into `target` part by part converts. */
export function partPairs(rules: PartRules, given: Type, target: Type): readonly PartPair[] {
  const [from, to] = [unfolded(given), unfolded(target)];
  if (from.kind === 'union') {
    return from.members.map((member) => [member, to]);
  }
  if (to.kind === 'anonymous') {
    const fields = rules.fieldsOf(from) ?? [];
    return formPositions(to).flatMap(({ type: other, variance }, index) => {
      const field = fields[index];
      return field === undefined ? [] : directed(variance, field.type, other);
    });
  }
  if (
    (from.kind === 'function' && to.kind === 'function') ||
    (from.kind === 'tuple' && to.kind === 'tuple')
  ) {
    return formPairs(rules, from, to);
  }
  if (from.kind === 'nominal' && to.kind === 'nominal') {
    return collectionPairs(rules, from, to) ?? fieldPairs(rules, from, to);
  }
  return [];
}

/** How the result of a function of type `from` fits where `to` is expected, as the checker found. */
export function resultFitBetween(
  rules: Pick<Checker, 'fitOf' | 'wellKnownType'>,
  from: FunctionType,
  to: FunctionType,
): ResultFit {
  const fits = (given: Type, expected: Type) => rules.fitOf(given, expected) !== undefined;
  return (
    resultFitOf(from.result, to.result, fits, futuresOf(rules)) ??
    unreachable('A function converted part by part gives what fits.')
  );
}

/**
 * A tuple's or a function's parts paired as the per-form table relates them
 * (../type/form-variance.ts): a contravariant one the other way round, `to`'s into its own, a
 * covariant one into `to`'s, a function's result as its result fits, and none that relates only
 * the same set (a `&` parameter) or by an order (a mark and a sendability), which no conversion
 * changes.
 */
function formPairs(
  rules: PartRules,
  from: TupleType | FunctionType,
  to: TupleType | FunctionType,
): readonly PartPair[] {
  const others = typeChildren(to);
  return formPositions(from).flatMap(
    ({ type: part, role, variance }, index): readonly PartPair[] => {
      const other = others[index];
      if (other === undefined) {
        return [];
      }
      if (role === 'result' && from.kind === 'function' && to.kind === 'function') {
        const fit = resultFitBetween(rules, from, to);
        return [fit.kind === 'value' ? [part, other] : [fit.value, fit.into]];
      }
      return directed(variance, part, other);
    },
  );
}

/** The pair a conversion of `part` into `other`, related by `variance`, converts. */
function directed(variance: FormVariance, part: Type, other: Type): readonly PartPair[] {
  switch (variance.kind) {
    case 'contravariant':
      return [[other, part]];
    case 'covariant':
      return [[part, other]];
    default:
      return [];
  }
}

/**
 * An array's or a map's arguments the runtime rebuilds it at, those its declaration gives covariant
 * (`Array<gives T>`'s items, `Map<K, gives V>`'s values), paired; undefined for any other type.
 */
function collectionPairs(
  rules: PartRules,
  from: NominalType,
  to: NominalType,
): readonly PartPair[] | undefined {
  const collection =
    wellKnownArguments(rules, wellKnown.array, from) ??
    wellKnownArguments(rules, wellKnown.map, from);
  if (collection === undefined) {
    return undefined;
  }
  const variances = argumentVariances(from, rules.typeRules);
  return zipped(from.arguments, to.arguments).filter(
    (_, index) => variances[index]?.kind === 'covariant',
  );
}

/** A struct's fields, or every variant's, paired; none for a host's value. */
function fieldPairs(rules: PartRules, from: NominalType, to: NominalType): readonly PartPair[] {
  const fields = (type: NominalType): readonly FieldMember[] =>
    rules.fieldsOf(type) ?? (rules.variantsOf(type) ?? []).flatMap((variant) => variant.fields);
  return paired(fields(from), fields(to));
}

function paired(from: readonly FieldMember[], to: readonly FieldMember[]): readonly PartPair[] {
  return zipped(
    from.map((field) => field.type),
    to.map((field) => field.type),
  );
}

function zipped(from: readonly Type[], to: readonly Type[]): readonly PartPair[] {
  return from.flatMap((part, index): readonly PartPair[] => {
    const other = to[index];
    return other === undefined ? [] : [[part, other]];
  });
}

/** Where a product's first union part is, a position per product read through, and that union. */
export interface ProductSplit {
  readonly path: readonly number[];
  readonly union: UnionType;
}

/** The first union part of `type`, a product, as `ProductSplit` says; undefined where it has none. */
export function productSplitOf(type: Type): ProductSplit | undefined {
  if (type.kind !== 'tuple' && type.kind !== 'anonymous') {
    return undefined;
  }
  for (const [index, part] of typeChildren(type).entries()) {
    if (part.kind === 'union') {
      return { path: [index], union: part };
    }
    const inner = productSplitOf(part);
    if (inner !== undefined) {
      return { path: [index, ...inner.path], union: inner.union };
    }
  }
  return undefined;
}

/** `type`, a product, with its part at `path` replaced by `part`. */
export function withPartAt(type: Type, path: readonly number[], part: Type): Type {
  const [index, ...inner] = path;
  if (index === undefined) {
    return part;
  }
  const parts = typeChildren(type);
  const replaced = parts.map((each, at) => (at === index ? withPartAt(each, inner, part) : each));
  return withTypeChildren(type, replaced);
}

/** The products `type` splits into by its first union part, one per member; undefined for none. */
export function splitProducts(type: Type): readonly Type[] | undefined {
  const split = productSplitOf(type);
  return split?.union.members.map((member) => withPartAt(type, split.path, member));
}
