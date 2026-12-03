/**
 * A condition (types/type/conditions.ts) as a message writes it: its alternatives joined by `or`,
 * each conjunction's parts by `&`, a shape as `struct { … }` with each entry's condition after its
 * field, `: T` for an exact type and ` is …` for the rest.
 *
 * A trait the caller hides (`hidden`) is left out: a bound the toolchain adds, such as the default
 * `DataKind<"simple">`, means what writing nothing means, so a message says only what was written.
 *
 * A shortfall (`shortfallText`) is a clause a diagnostic finishes ("it needs …"). A field known
 * only by its entry is read for its type here, where a message needs it, never while judging.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { Condition, Conjunction, Shape, Shortfall } from '../type/conditions.ts';
import type { TraitBound, Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { keyedFieldType, type TypeRules } from '../type/type-rules.ts';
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

/** How a shortfall's message reads conditions: which traits it hides, and the field types. */
export interface ShortfallWording {
  readonly hidden: HiddenTraits;
  readonly rules: TypeRules;
}

/** `shortfall` as the clause a diagnostic finishes. */
export function shortfallText(shortfall: Shortfall, wording: ShortfallWording): string {
  return handlerOf(shortfallTexts, shortfall)(wording, shortfall);
}

/** Each kind of shortfall's clause. */
const shortfallTexts: Handlers<ShortfallWording, Shortfall, [], string> = {
  notOneMember: (_, { union }) => `isn't one member of ${typeText(union)}`,
  notExactly: (_, { exactly }) => `isn't ${typeText(exactly)}`,
  notWithin: (_, { within }) => `isn't within ${typeText(within)}`,
  unmetTrait: (_, { bound }) => `doesn't meet ${bound.trait.name.text}`,
  noAlternative: (wording, { each }) =>
    each.length === 0
      ? 'a condition no type meets'
      : each.map((lacking) => shortfallText(lacking, wording)).join(', nor '),
  noStruct: (_, { subject }) => `${typeText(subject)} is no struct type`,
  noField: (_, { subject, field, inEveryPart }) =>
    `${typeText(subject)} has no field '${field}'${inEveryPart ? ' every part names' : ''}`,
  othersUnknown: (wording, { subject, asked }) =>
    `${typeText(subject)}'s other fields aren't known to be ${askedText(asked, wording)}`,
  entryUnknown: (wording, { owner, field, asked }) => {
    const type = keyedFieldType(wording.rules, owner, literalType(field));
    return `${fieldText(field, type)} isn't known to be ${askedText(asked, wording)}`;
  },
  // What a field's own type isn't, or, after `in`, what a struct it holds lacks.
  entry: (wording, { field, type, lacks }) => {
    const clause = shortfallText(lacks, wording);
    return saidOfSubject.has(lacks.kind)
      ? `${fieldText(field, type)} ${clause}`
      : `in ${fieldText(field, type)}, ${clause}`;
  },
};

/** The shortfalls whose clause is said of their subject, unnamed, rather than naming a struct. */
const saidOfSubject: ReadonlySet<Shortfall['kind']> = new Set([
  'notOneMember',
  'notExactly',
  'notWithin',
  'unmetTrait',
]);

function fieldText(field: string, type: Type): string {
  return `field '${field}: ${typeText(type)}'`;
}

/** What an entry's condition asks, as a message says it: its exact type, else what was written. */
function askedText(condition: Condition, { hidden }: ShortfallWording): string {
  const [only, ...others] = condition.alternatives;
  const exactly = others.length === 0 ? only?.exactly : undefined;
  return exactly === undefined ? conditionText(condition, hidden) : typeText(exactly);
}
