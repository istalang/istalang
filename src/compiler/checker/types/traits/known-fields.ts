/**
 * A field of a type by what the type is (§8.1, §8.2): a struct's, or, on a type known only per
 * instantiation, one a trait of its constraints requires or one its struct constraints name
 * (types/traits/known-constraints.ts). One rule for a field read, a field called and conformance.
 */

import type { CheckerContext } from '../../contexts/context.ts';
import { type FoundField, namedFieldRead, structFieldOf } from '../../surface/checked-field.ts';
import { meetOfAll } from '../algebra/index.ts';
import { sameConstraint } from '../identity/identity.ts';
import { outerLayoutOf } from '../type/computed-types.ts';
import type { Constraint, Type } from '../type/index.ts';
import { literalType } from '../type/primitives.ts';
import { guaranteedTypesOf } from '../type/value-guarantees.ts';
import { requiredFields, requiredFieldType } from './constraints.ts';
import { knownConstraints, structConstraintsOn } from './known-constraints.ts';
import { isStructType } from './struct-keys.ts';

/**
 * The field `name` of `type`, read on the type its value is laid out as, a difference's left side
 * (proposal 21, Rule 6; §4.2): a struct's, or, on a type known only per instantiation or a meet, one
 * it stores (`storedFieldOf`), else one a trait of its constraints requires (§8.1, §8.2). Where
 * several require it, a value of the type holds a value of each one's field type, so it reads as
 * their meet, through the first (`take` on `any(Takes<Int>) & any(Takes<String>)` is a
 * `fn(Int | String) -> Int`); `through`, where they hold it, reads it alone, as conformance asks.
 */
export function fieldOf(
  checker: CheckerContext,
  given: Type,
  name: string,
  through?: Constraint,
): FoundField | undefined {
  const type = outerLayoutOf(given);
  if (type.kind === 'nominal' || type.kind === 'anonymous') {
    return structFieldOf(checker, type, name);
  }
  if (storedFieldOf(checker, type, name) !== undefined) {
    return {
      member: { name, type: checker.typeRules.fieldType(type, literalType(name)) },
      read: namedFieldRead(checker, type, name),
    };
  }
  const requiring = knownConstraints(checker, type).flatMap((each) => {
    const required = requiredFields(each.trait).find((one) => one.name.text === name);
    return required === undefined ? [] : [{ constraint: each, field: required }];
  });
  const own = requiring.find(
    (each) => through !== undefined && sameConstraint(each.constraint, through),
  );
  const [first] = requiring;
  const read = own ?? first;
  if (read === undefined) {
    return undefined;
  }
  // A value meeting each constraint holds a value of each one's field type (Rule 6).
  const types = (own === undefined ? requiring : [own]).map((each) =>
    requiredFieldType(checker, each.constraint, each.field, type),
  );
  const { constraint, field } = read;
  return {
    member: {
      name,
      type: meetOfAll(types, checker.typeRules),
      declared: {
        node: field,
        module: checker.moduleOf(constraint.trait),
        type: checker.resolveType(checker.moduleOf(constraint.trait), field.type),
      },
    },
    read: { kind: 'required', on: type, required: { constraint, field } },
  };
}

/**
 * How a value of `type`, known only per instantiation or a meet, stores the field `name`: `named`
 * where a struct constraint names it, a field of the value's own type, which code may write;
 * `part` where only a meet's part laid out as a struct or shape has it, a value of the meet being a
 * value of that part (Rule 6), so `x.a` on `{ a: Int? } & T` reads it, but no write, since an
 * instance may narrow it (`{ a: Int }`); undefined where it stores none.
 */
export function storedFieldOf(
  checker: CheckerContext,
  type: Type,
  name: string,
): 'named' | 'part' | undefined {
  const named = structConstraintsOn(checker, type).some((model) =>
    model.named.some((entry) => entry.name === name),
  );
  if (named) {
    return 'named';
  }
  const inPart = guaranteedTypesOf(type).some((part) => {
    const laidOut = outerLayoutOf(part);
    return isStructType(laidOut) && structFieldOf(checker, laidOut, name) !== undefined;
  });
  return inPart ? 'part' : undefined;
}
