/**
 * A type match's struct pattern (../../types/type/fields/struct-constraint-model.ts) substituted,
 * as an instantiation reaches it. Construction, not representation: substituting reads the
 * program's rules (parts/substitution.ts). Phase 3 of type conditions makes a pattern a
 * `Condition`, which `substituteCondition` substitutes, and this goes.
 */

import {
  type Substitution,
  substitute,
  substituteConstraint,
} from '../../types/parts/substitution.ts';
import type {
  EntryRule,
  StructConstraintModel,
} from '../../types/type/fields/struct-constraint-model.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';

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
