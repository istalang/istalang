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

/**
 * `subject` under `condition` as a binder writes it (proposal 22): `T: C` where the condition opens
 * bare, `T exactly S` where it opens with a relation's word; undefined where it asks nothing.
 */
export function boundText(
  subject: string,
  condition: Condition,
  hidden: HiddenTraits,
): string | undefined {
  const text = conditionText(condition, hidden);
  if (text === '') {
    return undefined;
  }
  const [first] = condition.alternatives;
  const opensWithWord = first !== undefined && conjunctionParts(first, hidden).relations.length > 0;
  return `${subject}${opensWithWord ? ' ' : ': '}${text}`;
}

/** One alternative of a condition as a message writes it. */
export function conjunctionText(conjunction: Conjunction, hidden: HiddenTraits): string {
  const { relations, bare } = conjunctionParts(conjunction, hidden);
  return [...relations, ...(bare.length === 0 ? [] : [bare.join(' & ')])].join(' and ');
}

/**
 * A conjunction's relations, each after its word, and what it writes bare (traits, a shape), in
 * the order written. `within U` is bare `U` where it is all the conjunction asks and `U` reads as a
 * type where it stands, which a condition reads as a shape where it is braces.
 */
function conjunctionParts(conjunction: Conjunction, hidden: HiddenTraits) {
  const { memberOf, within, exactly, traits, shape } = conjunction;
  const asked = [
    ...traits.filter((trait) => !hidden(trait)).map(constraintText),
    ...(shape === undefined ? [] : [shapeText(shape, hidden)]),
  ];
  const withinAlone =
    within !== undefined &&
    memberOf === undefined &&
    exactly === undefined &&
    asked.length === 0 &&
    !writtenAsBraces.has(within.kind);
  const relations = [
    ...(memberOf === undefined ? [] : [`in ${typeText(memberOf)}`]),
    ...(within === undefined || withinAlone ? [] : [`within ${typeText(within)}`]),
    ...(exactly === undefined ? [] : [`exactly ${typeText(exactly)}`]),
  ];
  return { relations, bare: withinAlone ? [typeText(within)] : asked };
}

/** The types a message writes as braces. */
const writtenAsBraces: ReadonlySet<Type['kind']> = new Set(['anonymous', 'mapped']);
