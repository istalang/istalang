/**
 * A condition (types/type/conditions/conditions.ts) as a message writes it, in the spellings a
 * source writes (proposal 22): its alternatives joined by `or`, each conjunction's relations by
 * `and`, its traits and shape as one bare meet, a shape as braces with each entry's condition after
 * its field and a colon. A conjunction asking only `within U` is bare `U`, as a site reads a bare
 * type, its struct types written `struct { … }`, since a condition reads bare braces as a shape; a
 * keyword's operand is a type's site, its braces bare.
 *
 * How a caller spells its conditions is one seam (`ConditionSpelling`): a trait it hides is left
 * out, since a bound the toolchain adds, such as the default `DataKind<Never>`, means what writing
 * nothing means; and a trait's arguments are those a source writes for the condition's subject,
 * trailing ones its defaults give left out (`T: Comparable`, not `Comparable<T>`). A shape's entries
 * have subjects of their own, so their traits keep their arguments.
 */

import type { Site } from '../../../syntax/types/conditions.ts';
import { writtenTraitBounds } from '../identity/trait-bound-sets.ts';
import type { Alternative, Condition, Conjunction, Shape } from '../type/conditions/conditions.ts';
import type { TraitBound, Type } from '../type/index.ts';
import type { Writing } from './naming.ts';
import { traitBoundText, typeTextAt } from './type-text.ts';

/** How a caller spells the conditions of one subject. */
export interface ConditionSpelling {
  /** Whether a trait is left out, as one writing nothing means. */
  readonly hidden: (bound: TraitBound) => boolean;
  /** A trait's arguments as a source writes them for the subject. */
  readonly writtenArguments: (bound: TraitBound) => readonly Type[];
  /** How the text serves source, where it does (naming.ts). */
  readonly writing?: Writing | undefined;
}

/** `condition` as a message writes it. */
export function conditionText(condition: Condition, spelling: ConditionSpelling): string {
  return condition.alternatives
    .map((alternative) => alternativeText(alternative, spelling))
    .join(' or ');
}

/** A shape as a message writes it: `{}` where it names no field. */
export function shapeText(shape: Shape, spelling: ConditionSpelling): string {
  // An entry's subject is its field's type, which `spelling`'s subject isn't.
  const entries = { ...spelling, writtenArguments: storedArguments };
  const written = [
    ...shape.entries.map(
      ({ field, condition }) => `${field}: ${conditionText(condition, entries)}`,
    ),
    ...(shape.others === undefined ? [] : [`[_]: ${conditionText(shape.others, entries)}`]),
  ];
  return written.length === 0 ? '{}' : `{ ${written.join(', ')} }`;
}

/**
 * `subject` under `condition` as a binder writes it (proposal 22): `T: C` where the condition opens
 * bare, `T exactly S` where it opens with a relation's word; undefined where it asks nothing.
 */
export function boundText(
  subject: string,
  condition: Condition,
  spelling: ConditionSpelling,
): string | undefined {
  const text = conditionText(condition, spelling);
  if (text === '') {
    return undefined;
  }
  const [first] = condition.alternatives;
  const opensWithWord =
    first !== undefined &&
    ('rest' in first || conjunctionParts(first, spelling).relations.length > 0);
  return `${subject}${opensWithWord ? ' ' : ': '}${text}`;
}

/** One alternative of a condition as a message writes it, an exact type's `rest` a group. */
export function alternativeText(alternative: Alternative, spelling: ConditionSpelling): string {
  if ('rest' in alternative) {
    const { exactly, rest } = alternative;
    return `exactly ${typeTextAt('type', exactly, spelling.writing)} and (${conditionText(rest, spelling)})`;
  }
  const { relations, bare } = conjunctionParts(alternative, spelling);
  return [...relations, ...(bare.length === 0 ? [] : [bare.join(' & ')])].join(' and ');
}

/**
 * A conjunction's relations, each after its word, and what it writes bare (traits, a shape), in
 * the order written. `within U` is bare `U` where it is all the conjunction asks, its struct types
 * written `struct { … }`, since a condition reads bare braces as a shape.
 */
function conjunctionParts(conjunction: Conjunction, spelling: ConditionSpelling) {
  const { memberOf, within, exactly, traits, shape } = conjunction;
  const asked = [
    ...writtenTraitBounds(traits)
      .filter((trait) => !spelling.hidden(trait))
      .map((trait) =>
        traitBoundText({ ...trait, arguments: spelling.writtenArguments(trait) }, spelling.writing),
      ),
    ...(shape === undefined ? [] : [shapeText(shape, spelling)]),
  ];
  const withinAlone =
    within !== undefined && memberOf === undefined && exactly === undefined && asked.length === 0;
  const text = (site: Site, type: Type) => typeTextAt(site, type, spelling.writing);
  const relations = [
    ...(memberOf === undefined ? [] : [`in ${text('type', memberOf)}`]),
    ...(within === undefined || withinAlone ? [] : [`within ${text('type', within)}`]),
    ...(exactly === undefined ? [] : [`exactly ${text('type', exactly)}`]),
  ];
  return { relations, bare: withinAlone ? [text('condition', within)] : asked };
}

/** A trait's arguments as its record holds them, for a spelling with no subject to read them for. */
export const storedArguments = (bound: TraitBound): readonly Type[] => bound.arguments;
