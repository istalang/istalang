/**
 * A field of a type by what the type is (§8.1, §8.2): a struct's, or, on a type known only per
 * instantiation, one a trait of its constraints requires or one its struct constraints name
 * (types/traits/known-constraints.ts). One rule for a field read, a field called and conformance.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import { type FoundField, namedFieldRead, structFieldOf } from '../../surface/checked-field.ts';
import { sameConstraint } from '../identity/identity.ts';
import { unfolded } from '../type/computed-types.ts';
import type { Constraint, Type } from '../type/index.ts';
import { literalType } from '../type/primitives.ts';
import { requiredFields, requiredFieldType } from './constraints.ts';
import { knownConstraints, structConstraintsOn } from './known-constraints.ts';

/**
 * The field `name` of `type`: a struct's, or, on a type known only per instantiation, one its
 * struct constraints name, stored, else one a trait of its constraints requires (§8.1, §8.2),
 * `through`'s first where they hold it: an `any` type met from two holds one trait twice, each
 * requiring the field at its own type (`any(Conv<Int>) & any(Conv<String>)`).
 */
export function fieldOf(
  checker: CheckerContext,
  given: Type,
  name: string,
  through?: Constraint,
): FoundField | undefined {
  const type = unfolded(given);
  if (type.kind === 'nominal' || type.kind === 'anonymous') {
    return structFieldOf(checker, type, name);
  }
  // A struct constraint naming the field says the type stores it, which code may write.
  const named = structConstraintsOn(checker, type).some((model) =>
    model.named.some((entry) => entry.name === name),
  );
  if (named) {
    return {
      member: { name, type: checker.typeRules.fieldType(type, literalType(name)) },
      read: namedFieldRead(checker, type, name),
    };
  }
  const known = knownConstraints(checker, type);
  const isOwn = (each: Constraint) => through !== undefined && sameConstraint(each, through);
  for (const constraint of [...known.filter(isOwn), ...known.filter((each) => !isOwn(each))]) {
    const field = requiredFields(constraint.trait).find((each) => each.name.text === name);
    if (field !== undefined) {
      return {
        member: {
          name,
          type: requiredFieldType(checker, constraint, field, type),
          declared: {
            node: field,
            module: checker.moduleOf(constraint.trait),
            type: checker.resolveType(checker.moduleOf(constraint.trait), field.type),
          },
        },
        read: { kind: 'required', on: type, required: { constraint, field } },
      };
    }
  }
  return undefined;
}
