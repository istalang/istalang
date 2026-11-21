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
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../check.ts';
import { unfolded } from '../type/computed-types.ts';
import {
  argumentVariances,
  type FormVariance,
  formPositions,
  roleVariance,
} from '../type/form-variance.ts';
import { type ResultFit, resultFitOf } from '../type/function-types.ts';
import type { FieldMember, FunctionType, NominalType, TupleType, Type } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';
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
    return fields.flatMap((field, index) => {
      const other = to.fields[index];
      return other === undefined ? [] : directed(roleVariance('item'), field.type, other.type);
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
