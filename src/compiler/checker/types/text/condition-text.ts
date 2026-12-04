/**
 * A condition (types/type/conditions/conditions.ts) as a message writes it, in the spellings a
 * source writes (proposal 22): its alternatives joined by `or`, each conjunction's relations by
 * `and`, its traits and shape as one bare meet, a shape as braces with each entry's condition after
 * its field and a colon. A conjunction asking only `within U` is bare `U`, as a site reads a bare
 * type, unless `U` is braces, which a condition reads as a shape.
 *
 * A trait the caller hides (`hidden`) is left out: a bound the toolchain adds, such as the default
 * `DataKind<"simple">`, means what writing nothing means, so a message says only what was written.
 *
 * A shortfall (`shortfallText`) is a clause a diagnostic finishes ("it needs …"). A field known
 * only by its entry is read for its type here, where a message needs it, never while judging.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Condition, Conjunction, Shape } from '../type/conditions/conditions.ts';
import type { JsonFormless, Shortfall } from '../type/conditions/shortfalls.ts';
import type { TraitBound, Type } from '../type/index.ts';
import { literalType } from '../type/literals.ts';
import { traitNameOf } from '../type/traits/trait.ts';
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

/** How a shortfall's message reads conditions: which traits it hides, and the field types. */
export interface ShortfallWording {
  readonly hidden: HiddenTraits;
  readonly rules: TypeRules;
}

/** `shortfall`, what `subject` lacks, as the clause a diagnostic finishes. */
export function shortfallText(
  shortfall: Shortfall,
  wording: ShortfallWording,
  subject: Type,
): string {
  return handlerOf(shortfallTexts, shortfall)(wording, shortfall, subject);
}

/** Each kind of shortfall's clause, said of the subject judged. */
const shortfallTexts: Handlers<ShortfallWording, Shortfall, [subject: Type], string> = {
  notOneMember: (_, { union }) => `isn't one member of ${typeText(union)}`,
  notExactly: (_, { exactly }) => `isn't ${typeText(exactly)}`,
  notWithin: (_, { within }) => `isn't within ${typeText(within)}`,
  unmetTrait: (_, { bound }) => `doesn't meet ${traitNameOf(bound.trait)}`,
  noAlternative: (wording, { each }, subject) =>
    each.length === 0
      ? 'a condition no type meets'
      : each.map((lacking) => shortfallText(lacking, wording, subject)).join(', nor '),
  noStruct: (_, _shortfall, subject) => `${typeText(subject)} is no struct type`,
  noField: (_, { field, inEveryPart }, subject) =>
    `${typeText(subject)} has no field '${field}'${inEveryPart ? ' every part names' : ''}`,
  othersUnknown: (wording, { asked }, subject) =>
    `${typeText(subject)}'s other fields aren't known to be ${askedText(asked, wording)}`,
  entryUnknown: (wording, { field, asked }, subject) => {
    const type = keyedFieldType(wording.rules, subject, literalType(field));
    return `${fieldText(field, type)} isn't known to be ${askedText(asked, wording)}`;
  },
  // What a field's own type isn't, or, after `in`, what a struct it holds lacks.
  entry: (wording, { field, type, lacks }) => {
    const clause = shortfallText(lacks, wording, type);
    return saidOfSubject.has(lacks.kind)
      ? `${fieldText(field, type)} ${clause}`
      : `in ${fieldText(field, type)}, ${clause}`;
  },
  endless: () => unreachable('An endless search is reported as such, never worded as a lack.'),
  // A trait's lacks finish "it needs …".
  noFunction: (_, { name, bound }) => `'${name}' as ${traitNameOf(bound.trait)} declares it`,
  manyFunctions: (_, { name, bound }) =>
    `a single '${name}' as ${traitNameOf(bound.trait)} declares it`,
  wrongResult: (_, { name, wanted, given }) =>
    `'${name}' giving ${typeText(wanted)}, where the one declared gives ${typeText(given)}`,
  noGetter: (_, { name, type }) => `a field '${name}: ${typeText(type)}'`,
  neverRunsIt: (_, { name }) => `'${name}' declared for it, as it runs with no value`,
  unsendable: () => 'every value inside it to be sendable',
  uninert: () => 'every value inside it to reach no disposable',
  kindNotAmong: (_, { wanted, held }) =>
    `a kind among ${typeText(wanted)}, not ${held.map(typeText).join(' | ')}`,
  noAssociated: (_, { name }, subject) =>
    subject.kind === 'union'
      ? `an associated type '${name}', which a union never has, each member having its own`
      : `an associated type '${name}'`,
  associated: ({ hidden }, { name, type, condition, lacks }) => {
    const owned = `its associated type '${name}' (${typeText(type)}) to be`;
    if (lacks.kind === 'notOneMember') {
      return `${owned} one member of ${typeText(lacks.union)}`;
    }
    const needed = `${owned} ${conditionText(condition, () => false)}`;
    // The kind bound is most often one nobody wrote (§8.2), so the way to widen it is named.
    return lacks.kind === 'unmetTrait' && hidden(lacks.bound)
      ? `${needed}; an associated type holds only simple data unless its bound allows more, as 'DataKind<"live" | "simple">' does`
      : needed;
  },
  memberUnmet: (_, { member, bound }) =>
    `its member ${typeText(member)} to satisfy ${traitNameOf(bound.trait)} too`,
  notThroughMembers: (_, { name, bound, unsafety }) =>
    `'${name}' declared for it, as ${traitNameOf(bound.trait)} can't be met through its members: ${unsafety}`,
  partUnmet: (_, { part, bound }) => `its ${part} to be ${traitNameOf(bound.trait)}`,
  noJsonForm: (_, { of }) => `a JSON form, ${noJsonFormBecause[of]}`,
  tagTaken: (_, { tag, field }) =>
    `no field named '${tag}' in JSON, which names the variant, as '${field}' has`,
};

/** Why a type of each kind has no JSON form, after "a JSON form, ". */
const noJsonFormBecause = {
  function: 'which no function has',
  any: "which no 'any' type has",
  union: 'which a union has only as an optional or as literals',
  handle: 'which no handle has: it stays in its instance',
  host: 'which a host handle has only when a `dispose` makes it a resource',
} as const satisfies Record<JsonFormless, string>;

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

/** What an entry's condition asks, as a message says it. */
function askedText(condition: Condition, { hidden }: ShortfallWording): string {
  return conditionText(condition, hidden);
}
