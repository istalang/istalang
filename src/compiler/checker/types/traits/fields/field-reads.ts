/**
 * A field of a value by what its type is (§4.2, §8.1, §8.2; proposal 21, Rule 6): a struct's, or, on
 * a type known only per instantiation or a meet, one it stores (stored-fields.ts), else one a trait
 * of its constraints requires; how a read reaches it (surface/checked-field.ts `FieldRead`) and
 * whether it may be written (writes.ts). One rule for a field read, a field called, conformance and
 * what tools list. A union has no field (§4.2): a value of it is a value of one member.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { type FieldRead, type FoundField, structFieldOf } from '../../../surface/checked-field.ts';
import { meetOfAll } from '../../algebra/index.ts';
import { sameConstraint } from '../../identity/identity.ts';
import { isOpaque, outerLayoutOf } from '../../type/computed-types.ts';
import type { Constraint, FieldMember, Type } from '../../type/index.ts';
import { isPrimitive, literalType, tupleElements } from '../../type/primitives.ts';
import { requiredFields, requiredFieldType } from '../constraints.ts';
import { knownConstraints, structConstraintsOn } from '../known-constraints.ts';
import { storedFieldOf } from './stored-fields.ts';
import { fieldWriteOf } from './writes.ts';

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
  const found = laidOutFieldOf(checker, outerLayoutOf(given), name, through);
  return found && { ...found, write: fieldWriteOf(checker, given, name) };
}

/** The field `name` of `type`, as laid out, as `fieldOf` finds it, before its write is read. */
function laidOutFieldOf(
  checker: CheckerContext,
  type: Type,
  name: string,
  through: Constraint | undefined,
): Omit<FoundField, 'write'> | undefined {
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
 * How a read of the field `name` reaches it on a value of `type`, which has it, on the type the
 * value is laid out as (a difference as its left side, proposal 21 Rule 6): by name on a type known
 * only per instantiation or a meet over one, and on `Never`, which an instantiation may reduce a
 * meet to where no value reaches the read; by position on a struct.
 */
export function namedFieldRead(
  checker: Pick<Checker, 'fieldNamed'>,
  type: Type,
  name: string,
): FieldRead {
  const laidOut = outerLayoutOf(type);
  if (isOpaque(laidOut) || laidOut.kind === 'meet' || isPrimitive(laidOut, 'Never')) {
    return { kind: 'named', on: laidOut, name };
  }
  const found = structFieldOf(checker, laidOut, name);
  if (found === undefined) {
    unreachable(`A type with a field '${name}' its constraints name has none.`);
  }
  return found.read;
}

/**
 * How a read by a key of the type `key` reaches its field on a value of `type`: as its name does,
 * when the key is one name; by the key's value, when it may be several or isn't known yet.
 */
export function keyedFieldRead(
  checker: Pick<Checker, 'fieldNamed'>,
  type: Type,
  key: Type,
): FieldRead {
  return key.kind === 'literal' && typeof key.value === 'string'
    ? namedFieldRead(checker, type, key.value)
    : { kind: 'keyed', on: type, key };
}

/**
 * A struct's fields, a tuple's elements, or what the constraints on `type` require or its struct
 * constraints name, as read.
 */
export function fieldMembersOf(checker: CheckerContext, type: Type): readonly FieldMember[] {
  const elements = tupleElements(type);
  if (elements !== undefined) {
    return elements.map((element, index) => ({ name: String(index), type: element }));
  }
  const names = [
    ...knownConstraints(checker, type).flatMap(({ trait }) =>
      requiredFields(trait).map(({ name }) => name.text),
    ),
    ...structConstraintsOn(checker, type).flatMap((model) =>
      model.named.map((entry) => entry.name),
    ),
  ];
  const constrained = names.flatMap((name) => fieldOf(checker, type, name)?.member ?? []);
  return (
    checker.fieldsOf(type) ?? [...new Map(constrained.map((each) => [each.name, each])).values()]
  );
}
