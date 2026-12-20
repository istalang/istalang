/**
 * A shortfall (types/type/conditions/shortfalls.ts) as the clause a diagnostic finishes ("it needs
 * …"), its conditions written by `conditionText`; one meeting no alternative of an `or` says,
 * against each, what the subject lacks for it. A field known only by its entry is read for its
 * type here, where a message needs it, never while judging.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { noJsonFormText } from '../../../surface/declared/json-formless.ts';
import {
  alternativeText,
  type ConditionSpelling,
  conditionText,
  storedArguments,
} from '../../../types/text/condition-text.ts';
import { traitBoundText, typeText } from '../../../types/text/type-text.ts';
import { conditionSpelling } from '../../../types/traits/trait-bounds/spelling.ts';
import type { Condition } from '../../../types/type/conditions/conditions.ts';
import type {
  FunctionUnsafety,
  Shortfall,
  Unsafety,
} from '../../../types/type/conditions/shortfalls.ts';
import type { Type } from '../../../types/type/index.ts';
import { literalType } from '../../../types/type/literals.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { keyedFieldType, type TypeRules } from '../../../types/type/type-rules.ts';

/** How a shortfall's message reads conditions: how it spells its subject's, and the field types. */
export interface ShortfallWording extends ConditionSpelling {
  readonly rules: TypeRules;
}

/** How a message words what `subject` lacks: its conditions as `conditionSpelling` spells them. */
export function shortfallWording(checker: CheckerContext, subject: Type): ShortfallWording {
  return { ...conditionSpelling(checker, subject), rules: checker.typeRules };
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
  // A type parameter meets a trait through its bounds alone (§8.1), so the bound to add is named.
  unmetTrait: (_, { type, bound }) =>
    type.kind === 'parameter'
      ? `doesn't meet ${traitBoundText(bound)}, which a type parameter meets only through its bounds, as '${typeText(type)}: ${traitBoundText(bound)}' says`
      : `doesn't meet ${traitBoundText(bound)}`,
  // Each alternative named beside what the subject lacks for it, the subject named in each clause.
  noAlternative: (wording, { each }, subject) =>
    each.length === 0
      ? 'a condition no type meets'
      : each
          .map(
            ({ alternative, lacks }) =>
              `against ${alternativeText(alternative, wording)}, ${subjectClause(lacks, wording, subject)}`,
          )
          .join('; '),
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
  unconfined: (_, { name, bound }) =>
    `'${name}' declared confined, as ${traitNameOf(bound.trait)} declares it`,
  manyFunctions: (_, { name, bound }) =>
    `a single '${name}' as ${traitNameOf(bound.trait)} declares it`,
  unprovidedContext: (_, { name, field, type }) =>
    `'${name}' reading no context its requirement doesn't give, where the one declared reads '${field}: ${typeText(type)}'`,
  wrongResult: (_, { name, wanted, given }) =>
    `'${name}' giving ${typeText(wanted)}, where the one declared gives ${typeText(given)}`,
  noGetter: (_, { name, type }) => `a field '${name}: ${typeText(type)}'`,
  neverRunsIt: (_, { name }) => `'${name}' declared for it, as it runs with no value`,
  unsendable: () => 'every value inside it to be sendable',
  uninert: () => 'every value inside it to reach no disposable',
  kindNotAmong: (_, { wanted, held }) => `a kind among ${typeText(wanted)}, not ${typeText(held)}`,
  // A parameter's values may be of whatever kind its argument is, so its bound is what says it.
  kindUnbounded: (_, { wanted, parameter }) =>
    `${typeText(parameter)} to be of a kind among ${typeText(wanted)}, which only its bound can say, as '${typeText(parameter)}: DataKind<${typeText(wanted)}>' does`,
  noAssociated: (_, { name }, subject) =>
    subject.kind === 'union'
      ? `an associated type '${name}', which a union never has, each member having its own`
      : `an associated type '${name}'`,
  associated: (wording, { name, type, lacks }) => {
    const needed = `its associated type '${name}' to meet its bound, but ${subjectClause(lacks, wording, type)}`;
    // The kind bound is most often one nobody wrote (§8.2), so the way to widen it is named.
    return lacks.kind === 'unmetTrait' && wording.hidden(lacks.bound)
      ? `${needed}; an associated type holds only simple data unless its bound allows more, as 'DataKind<Live>' does`
      : needed;
  },
  memberUnmet: (_, { member, bound }) =>
    `its member ${typeText(member)} to satisfy ${traitNameOf(bound.trait)} too`,
  notThroughMembers: (_, { name, bound, unsafety }) =>
    `'${name}' declared for it, as ${traitNameOf(bound.trait)} can't be met through its members: ${unsafetyText(unsafety)}`,
  partUnmet: (_, { part, bound }) => `its ${part} to be ${traitNameOf(bound.trait)}`,
  noJsonForm: (_, { of }) => noJsonFormText(of),
  tagTaken: (_, { tag, field }) =>
    `no field named '${tag}' in JSON, which names the variant, as '${field}' has`,
};

/** The words for each `Unsafety`, as a report gives it after the function or field it names. */
const unsafetyWords = {
  static: 'is static',
  notSelfFirst: "doesn't take Self first",
  selfAfterReceiver: 'takes Self after its receiver',
  selfResult: 'gives a type built from Self',
  selfMark: 'is of a mark built from Self',
} as const satisfies Record<FunctionUnsafety, string>;

/** `unsafety` in words, as the reports naming it give it. */
export function unsafetyText(unsafety: Unsafety): string {
  return unsafety.kind === 'selfField'
    ? `its field '${unsafety.field}' has a type built from Self`
    : `'${unsafety.function}' ${unsafetyWords[unsafety.kind]}`;
}

/** `lacks`, what `subject` lacks, as a clause naming it. */
function subjectClause(lacks: Shortfall, wording: ShortfallWording, subject: Type): string {
  const clause = shortfallText(lacks, wording, subject);
  return saidOfSubject.has(lacks.kind) ? `${typeText(subject)} ${clause}` : clause;
}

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

/** What an entry's condition asks, as a message says it: its subject is its field, not the one judged. */
function askedText(condition: Condition, { hidden }: ShortfallWording): string {
  return conditionText(condition, { hidden, writtenArguments: storedArguments });
}
