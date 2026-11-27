/**
 * A struct constraint (§8.1) substituted, compared and spelled, over its model
 * (../type/fields/struct-constraint-model.ts). Construction, not representation: substituting reads
 * the program's rules (parts/substitution.ts), and spelling reads printing (../text/type-text.ts).
 * Resolving one from syntax is ../traits/struct-constraints.ts's.
 */

import { type Equality, sameItems } from '../../../../foundation/structures/equality.ts';
import { sameConstraint, sameNormalForm } from '../identity/identity.ts';
import { constraintText, typeText } from '../text/type-text.ts';
import type {
  ConstraintSet,
  EntryRule,
  NamedEntry,
  StructConstraintModel,
} from '../type/fields/struct-constraint-model.ts';
import type { Constraint, Type } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { sameConstraintSpelled, sameNormalFormSpelled } from './spellings.ts';
import { type Substitution, substitute, substituteConstraint } from './substitution.ts';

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

interface ConstraintComparison {
  readonly type: Equality<Type>;
  readonly trait: Equality<Constraint>;
  readonly list: <T>(equal: Equality<T>) => Equality<readonly T[]>;
}

const spelling: ConstraintComparison = {
  type: sameNormalFormSpelled,
  trait: sameConstraintSpelled,
  list: sameItems,
};

/** A signature preserves the set of requirements. Source ordering and alias spellings do not constrain a value. */
export function equalConstraintBounds(a: ConstraintSet, b: ConstraintSet): boolean {
  return compareSet(a, b, meaning);
}

function sameSetOf<T>(equal: Equality<T>): Equality<readonly T[]> {
  return (a, b) =>
    a.every((x) => b.some((y) => equal(x, y))) && b.every((y) => a.some((x) => equal(x, y)));
}
const meaning: ConstraintComparison = {
  type: sameNormalForm,
  trait: sameConstraint,
  list: sameSetOf,
};

/** Incremental reuse preserves the spelling, including the written order of nested constraints. */
export function sameStructConstraint(
  first: StructConstraintModel,
  second: StructConstraintModel,
): boolean {
  return compareStruct(first, second, spelling);
}

function compareSet(
  first: ConstraintSet,
  second: ConstraintSet,
  by: ConstraintComparison,
): boolean {
  return (
    by.list(by.trait)(first.traits, second.traits) &&
    by.list<StructConstraintModel>((a, b) => compareStruct(a, b, by))(first.structs, second.structs)
  );
}

function compareStruct(
  first: StructConstraintModel,
  second: StructConstraintModel,
  by: ConstraintComparison,
): boolean {
  const sameRule = (one: EntryRule | undefined, other: EntryRule | undefined): boolean => {
    if (one === undefined || other === undefined) {
      return one === other;
    }
    if (one.kind === 'type') {
      return other.kind === 'type' && by.type(one.type, other.type);
    }
    return other.kind === 'meets' && compareSet(one, other, by);
  };
  return (
    by.list<NamedEntry>((a, b) => a.name === b.name && sameRule(a.rule, b.rule))(
      first.named,
      second.named,
    ) && sameRule(first.others, second.others)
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
