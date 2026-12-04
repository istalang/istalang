/**
 * A condition (types/type/conditions/conditions.ts) as a message writes it, in the spellings a
 * source writes (proposal 22): its alternatives joined by `or`, each conjunction's relations by
 * `and`, its traits and shape as one bare meet, a shape as braces with each entry's condition after
 * its field and a colon. A conjunction asking only `within U` is bare `U`, as a site reads a bare
 * type, unless `U` is braces, which a condition reads as a shape.
 *
 * A trait the caller hides (`hidden`) is left out: a bound the toolchain adds, such as the default
 * `DataKind<"simple">`, means what writing nothing means, so a message says only what was written.
 */

import type { Condition, Conjunction, Shape } from '../type/conditions/conditions.ts';
import type { TraitBound, Type } from '../type/index.ts';
import { constraintText, typeText } from './type-text.ts';

/** Which traits a message leaves out of the conditions it writes. */
export type HiddenTraits = (bound: TraitBound) => boolean;

/** `condition` as a message writes it. */
export function conditionText(condition: Condition, hidden: HiddenTraits): string {
  return condition.alternatives
    .map((conjunction) => conjunctionText(conjunction, hidden))
    .join(' or ');
}

/** A shape as a message writes it: `{}` where it names no field. */
export function shapeText(shape: Shape, hidden: HiddenTraits): string {
  const entries = [
    ...shape.entries.map(({ field, condition }) => `${field}: ${conditionText(condition, hidden)}`),
    ...(shape.others === undefined ? [] : [`[_]: ${conditionText(shape.others, hidden)}`]),
  ];
  return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
}

function conjunctionText(conjunction: Conjunction, hidden: HiddenTraits): string {
  const { memberOf, within, exactly, traits, shape } = conjunction;
  const bare = [
    ...traits.filter((trait) => !hidden(trait)).map(constraintText),
    ...(shape === undefined ? [] : [shapeText(shape, hidden)]),
  ];
  const relations = [
    ...(memberOf === undefined ? [] : [`in ${typeText(memberOf)}`]),
    ...(within === undefined ? [] : [withinText(within, memberOf, exactly, bare)]),
    ...(exactly === undefined ? [] : [`exactly ${typeText(exactly)}`]),
  ];
  return [...relations, ...(bare.length === 0 ? [] : [bare.join(' & ')])].join(' and ');
}

/** `within U`, bare where it is all a conjunction asks and `U` reads as a type where it stands. */
function withinText(
  within: Type,
  memberOf: Type | undefined,
  exactly: Type | undefined,
  bare: readonly string[],
): string {
  const text = typeText(within);
  const alone = memberOf === undefined && exactly === undefined && bare.length === 0;
  return alone && !writtenAsBraces.has(within.kind) ? text : `within ${text}`;
}

/** The types a message writes as braces. */
const writtenAsBraces: ReadonlySet<Type['kind']> = new Set(['anonymous', 'mapped']);
