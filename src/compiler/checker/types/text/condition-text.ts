/**
 * A condition (types/type/conditions.ts) as a message writes it: its alternatives joined by `or`,
 * each conjunction's parts by `&`, a shape as `struct { … }` with each entry's condition after its
 * field, `: T` for an exact type and ` is …` for the rest.
 *
 * A trait the caller hides (`hidden`) is left out: a bound the toolchain adds, such as the default
 * `DataKind<"simple">`, means what writing nothing means, so a message says only what was written.
 */

import type { Condition, Conjunction, Shape } from '../type/conditions.ts';
import type { TraitBound } from '../type/index.ts';
import { constraintText, typeText } from './type-text.ts';

/** Which traits a message leaves out of the conditions it writes. */
export type HiddenTraits = (bound: TraitBound) => boolean;

/** `condition` as a message writes it. */
export function conditionText(condition: Condition, hidden: HiddenTraits): string {
  return condition.alternatives
    .map((conjunction) => conjunctionText(conjunction, hidden))
    .join(' or ');
}

/** A shape as a message writes it: `struct` alone where it names no field. */
export function shapeText(shape: Shape, hidden: HiddenTraits): string {
  const entries = [
    ...shape.entries.map(({ field, condition }) => `${field}${entryText(condition, hidden)}`),
    ...(shape.others === undefined ? [] : [`[_]${entryText(shape.others, hidden)}`]),
  ];
  return entries.length === 0 ? 'struct' : `struct { ${entries.join(', ')} }`;
}

/** What follows a field's name in a shape: `: T` for an exact type, ` is …` for the rest. */
function entryText(condition: Condition, hidden: HiddenTraits): string {
  const [only, ...others] = condition.alternatives;
  const exact = others.length === 0 ? only : undefined;
  return exact?.exactly !== undefined && exact.traits.length === 0 && exact.shape === undefined
    ? `: ${typeText(exact.exactly)}`
    : ` is ${conditionText(condition, hidden)}`;
}

function conjunctionText(conjunction: Conjunction, hidden: HiddenTraits): string {
  const { memberOf, within, exactly, traits, shape } = conjunction;
  return [
    ...(memberOf === undefined ? [] : [`in ${typeText(memberOf)}`]),
    ...(within === undefined ? [] : [`within ${typeText(within)}`]),
    ...(exactly === undefined ? [] : [`exactly ${typeText(exactly)}`]),
    ...traits.filter((trait) => !hidden(trait)).map(constraintText),
    ...(shape === undefined ? [] : [shapeText(shape, hidden)]),
  ].join(' & ');
}
