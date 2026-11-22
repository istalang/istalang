/**
 * A value's fields and tuple items by what its type is (§4.2, §4.5, §8.1, §8.2; proposal 21, Rule 6):
 * a struct's field, or, on a type known only per instantiation or a meet, one it stores, else one a
 * trait of its constraints requires, and how a read reaches it (surface/checked-field.ts
 * `FieldRead`); the tuple it is laid out as, a meet's parts' met. Whether one may be written is
 * writes.ts'. One rule for a read, a call, conformance, a flow and what tools list. A union has no field
 * (§4.2): a value of it is a value of one member.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { type FieldRead, type FoundField, structFieldOf } from '../../../surface/checked-field.ts';
import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { meetOfAll } from '../../algebra/index.ts';
import { sameConstraint } from '../../identity/identity.ts';
import { isOpaque, outerLayoutOf } from '../../type/computed-types.ts';
import type { Constraint, FieldMember, TupleType, Type } from '../../type/index.ts';
import { isPrimitive, literalType } from '../../type/primitives.ts';
import { askLaidOut, type LaidOutPart } from '../../type/value-guarantees.ts';
import { requiredFields, requiredFieldType } from '../constraints.ts';
import { knownConstraints, structConstraintsOn } from '../known-constraints.ts';
import { isStructType } from '../struct-keys.ts';

/**
 * The field `name` of `type`, read on the type its value is laid out as, a difference's left side
 * (proposal 21, Rule 6; §4.2): a struct's, or, on a type known only per instantiation or a meet, one
 * it stores (`storesField`), else one a trait of its constraints requires (§8.1, §8.2). Where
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
  if (storesField(checker, type, name)) {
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
 * The fields a value of `type` has, as tools list them: the items of the tuple it is laid out as,
 * named by position (§4.5); else each part's (Rule 6), a struct's own and those its constraints
 * require or its struct constraints name, each read as `fieldOf` reads it. A union has none (§4.2).
 */
export function fieldMembersOf(checker: CheckerContext, type: Type): readonly FieldMember[] {
  const tuple = laidOutTupleOf(type, checker.typeRules);
  if (tuple !== undefined) {
    return tuple.elements.map((item, index) => ({ name: String(index), type: item }));
  }
  const names = askLaidOut(
    type,
    (part) => fieldNamesOn(checker, part),
    (each) => each.flat(),
  );
  return [...new Set(names)].flatMap((name) => fieldOf(checker, type, name)?.member ?? []);
}

/** The names of the fields a value of `part` has, as `fieldMembersOf` lists them. */
function fieldNamesOn(checker: CheckerContext, part: LaidOutPart): readonly string[] {
  const own = checker.fieldsOf(part);
  if (own !== undefined) {
    return own.map((field) => field.name);
  }
  return [
    ...knownConstraints(checker, part).flatMap(({ trait }) =>
      requiredFields(trait).map(({ name }) => name.text),
    ),
    ...structConstraintsOn(checker, part).flatMap((model) =>
      model.named.map((entry) => entry.name),
    ),
  ];
}

/**
 * The tuple a value of `type` is laid out as at its outer level, its parts' tuples met (the banner);
 * a part of no tuple form, a type parameter, tells nothing. Undefined where none is a tuple.
 */
export function laidOutTupleOf(type: Type, rules: AlgebraRules): TupleType | undefined {
  const tuples = askLaidOut(
    type,
    (part): readonly TupleType[] => (part.kind === 'tuple' ? [part] : []),
    (answers) => answers.flat(),
  );
  const met = tuples.length === 0 ? undefined : meetOfAll(tuples, rules);
  return met?.kind === 'tuple' ? met : undefined;
}

/**
 * Whether a value of `type`, known only per instantiation or a meet, stores the field `name`: a
 * part gives it (`partFieldType`), so `x.a` on `{ a: Int? } & T` reads it.
 */
function storesField(checker: CheckerContext, type: Type, name: string): boolean {
  return askLaidOut(
    type,
    (part) => partFieldType(checker, part, name) !== undefined,
    (answers) => answers.some(Boolean),
  );
}

/**
 * The type the field `name` of `type` has in every instance (§8.1): each part, as it is laid out,
 * gives it (`partFieldType`), and it is their meet; undefined where a part leaves it to an
 * instance, which may narrow it.
 */
export function fixedFieldTypeOf(
  checker: CheckerContext,
  type: Type,
  name: string,
): Type | undefined {
  const parts = askLaidOut(
    type,
    (part): readonly Type[] | undefined => {
      const field = partFieldType(checker, part, name);
      return field === undefined ? undefined : [field];
    },
    (answers) => (answers.includes(undefined) ? undefined : answers.flatMap((each) => each ?? [])),
  );
  return parts === undefined ? undefined : meetOfAll(parts, checker.typeRules);
}

/**
 * The type a part of a value's layout gives the field `name`: a struct's field, or one a struct
 * constraint on it names; undefined where it leaves the field to an instance.
 */
function partFieldType(checker: CheckerContext, part: LaidOutPart, name: string): Type | undefined {
  if (isStructType(part)) {
    return structFieldOf(checker, part, name)?.member.type;
  }
  return namedByConstraint(checker, part, name)
    ? checker.typeRules.fieldType(part, literalType(name))
    : undefined;
}

/** Whether a struct constraint on `type` names the field `name`, the value's own type's. */
function namedByConstraint(checker: CheckerContext, type: Type, name: string): boolean {
  return structConstraintsOn(checker, type).some((model) =>
    model.named.some((entry) => entry.name === name),
  );
}
