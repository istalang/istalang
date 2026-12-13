/**
 * A value a call gives (`GivenValue`): its one form, equality, what any of several alternatives
 * gives, and the value over renamed inputs. Its parts known apart (proposal 25B, S1) join as one
 * rule: kept only where every alternative gives the same parts apart. Its items join by union: the
 * whole's relations still hold for an alternative saying none, so what any says only adds.
 */

import { compareOrdered } from '../../../../../foundation/language/values/order.ts';
import type { Input } from '../input.ts';
import { type GivenValue, relationKey, unrelatedValue } from './summary-items.ts';
import { canonical, sameBy } from './summary-lists.ts';

const sameRelations = sameBy(relationKey);

/** Whether two values a call gives say alike. */
export function sameValue(first: GivenValue, second: GivenValue): boolean {
  return (
    first.reachesItself === second.reachesItself &&
    sameRelations(first.relations, second.relations) &&
    sameKeys(first.parts, second.parts) &&
    [...(first.parts ?? [])].every(([key, part]) => {
      const other = second.parts?.get(key);
      return other !== undefined && sameValue(part, other);
    }) &&
    (first.items === undefined || second.items === undefined
      ? first.items === second.items
      : sameValue(first.items, second.items))
  );
}

/** `value` in its one form: its relations and parts in their keys' order. */
export function canonicalValue({ relations, reachesItself, parts, items }: GivenValue): GivenValue {
  return {
    relations: canonical(relations, relationKey),
    reachesItself,
    ...(items === undefined ? {} : { items: canonicalValue(items) }),
    ...(parts === undefined
      ? {}
      : {
          parts: new Map(
            [...parts]
              .sort(([first], [second]) => compareOrdered(first, second))
              .map(([key, part]) => [key, canonicalValue(part)]),
          ),
        }),
  };
}

/**
 * What any of `values` may give: each part apart only where every one gives the same parts apart,
 * since one giving its parts unknown may give any of them as anything its whole relates to.
 */
export function joinedValue(values: readonly GivenValue[]): GivenValue {
  const [first] = values;
  const known = first?.parts;
  const apart =
    known !== undefined && values.every(({ parts }) => sameKeys(parts, known))
      ? new Map(
          [...known.keys()].map((key) => [
            key,
            joinedValue(values.map(({ parts }) => parts?.get(key) ?? unrelatedValue)),
          ]),
        )
      : undefined;
  const items = values.flatMap((value) => (value.items === undefined ? [] : [value.items]));
  return {
    relations: values.flatMap(({ relations }) => relations),
    reachesItself: values.some(({ reachesItself }) => reachesItself),
    ...(apart === undefined ? {} : { parts: apart }),
    ...(items.length === 0 ? {} : { items: joinedValue(items) }),
  };
}

/** `value` over inputs renamed by `input` (none where it gives none). */
export function mappedValue(
  { relations, reachesItself, parts, items }: GivenValue,
  input: (each: Input) => Input | undefined,
): GivenValue {
  const value: GivenValue = {
    relations: relations.flatMap((relation) => {
      const mapped = input(relation.input);
      return mapped === undefined ? [] : [{ ...relation, input: mapped }];
    }),
    reachesItself,
    ...(items === undefined ? {} : { items: mappedValue(items, input) }),
  };
  return parts === undefined
    ? value
    : {
        ...value,
        parts: new Map([...parts].map(([key, part]) => [key, mappedValue(part, input)])),
      };
}

/** Whether two values give the same parts apart, or neither gives any. */
function sameKeys(first: GivenValue['parts'], second: GivenValue['parts']): boolean {
  return first === undefined || second === undefined
    ? first === second
    : first.size === second.size && [...first.keys()].every((key) => second.has(key));
}
