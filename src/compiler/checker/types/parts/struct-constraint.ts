/**
 * A struct constraint (§8.1) substituted, compared and spelled, over its model
 * (../type/struct-constraint-model.ts). Construction, not representation: substituting reads the
 * program's rules (parts/substitution.ts), and spelling reads printing (../text/type-text.ts).
 * Resolving one from syntax is ../traits/struct-constraints.ts's.
 */

import { sameItems } from '../../../../foundation/structures/equality.ts';
import { constraintText, typeText } from '../text/type-text.ts';
import type { OpenKey } from '../type/index.ts';
import type {
  ConstraintSet,
  EntryRule,
  NamedEntry,
  StructConstraintModel,
} from '../type/struct-constraint-model.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { type Substitution, substitute, substituteConstraint } from './substitution.ts';
import { openKeysIn, sameConstraintSpelled, sameNormalFormSpelled } from './type-parts.ts';

/** `model` with `substitution` applied to every type it holds. */
export function substituteStructConstraint(
  model: StructConstraintModel,
  substitution: Substitution,
  rules: TypeRules,
): StructConstraintModel {
  const rule = (each: EntryRule): EntryRule =>
    each.kind === 'type'
      ? { kind: 'type', type: substitute(each.type, substitution, rules) }
      : {
          kind: 'meets',
          traits: each.traits.map((trait) => substituteConstraint(trait, substitution, rules)),
          structs: each.structs.map((struct) =>
            substituteStructConstraint(struct, substitution, rules),
          ),
        };
  return {
    named: model.named.map((entry) => ({ name: entry.name, rule: rule(entry.rule) })),
    others: model.others === undefined ? undefined : rule(model.others),
  };
}

/** The type parameters `model` mentions, in every entry's types and constraints. */
export function parametersInStructConstraint(model: StructConstraintModel): readonly OpenKey[] {
  const rule = (each: EntryRule): readonly OpenKey[] =>
    each.kind === 'type'
      ? openKeysIn(each.type)
      : [
          ...each.traits.flatMap((trait) => trait.arguments.flatMap(openKeysIn)),
          ...each.structs.flatMap(parametersInStructConstraint),
        ];
  return [
    ...model.named.flatMap((entry) => rule(entry.rule)),
    ...(model.others === undefined ? [] : rule(model.others)),
  ];
}

/** Whether two struct constraints are alike in every part, as a taken-over result must be. */
export function sameStructConstraint(
  first: StructConstraintModel,
  second: StructConstraintModel,
): boolean {
  const sameRule = (one: EntryRule | undefined, other: EntryRule | undefined): boolean => {
    if (one === undefined || other === undefined) {
      return one === other;
    }
    if (one.kind === 'type') {
      return other.kind === 'type' && sameNormalFormSpelled(one.type, other.type);
    }
    return (
      other.kind === 'meets' &&
      sameItems(sameConstraintSpelled)(one.traits, other.traits) &&
      sameItems(sameStructConstraint)(one.structs, other.structs)
    );
  };
  return (
    sameItems(
      (one: NamedEntry, other: NamedEntry) =>
        one.name === other.name && sameRule(one.rule, other.rule),
    )(first.named, second.named) && sameRule(first.others, second.others)
  );
}

/** `model` as source would write it, with the `DataKind<"simple">` an entry implies, for messages. */
export function structConstraintText(model: StructConstraintModel): string {
  const entries = [
    ...model.named.map((entry) => `${entry.name}${ruleText(entry.rule)}`),
    ...(model.others === undefined ? [] : [`[_]${ruleText(model.others)}`]),
  ];
  return entries.length === 0 ? 'struct' : `struct { ${entries.join(', ')} }`;
}

function ruleText(rule: EntryRule): string {
  if (rule.kind === 'type') {
    return `: ${typeText(rule.type)}`;
  }
  return ` is ${constraintSetText(rule)}`;
}

/** A constraint set as `A & struct { … }` writes it. */
export function constraintSetText({ traits, structs }: ConstraintSet): string {
  return [...traits.map(constraintText), ...structs.map(structConstraintText)].join(' & ');
}
