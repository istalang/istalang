/**
 * A value's fields and tuple items by what its type is (§4.2, §4.5, §8.1, §8.2; proposal 21, Rule
 * 6): a struct's field, or, on a type known only per instantiation or a meet, one it stores, else
 * one a trait of its trait bounds requires, and how a read reaches it
 * (surface/fields/checked-field.ts `FieldRead`); a tuple's items by position, read off the tuple it
 * is laid out as (../../algebra/layout.ts).
 * Whether one may be written is ../../../resolution/calls/part-writes.ts'. One rule for a read, a
 * call, conformance, a flow and what tools list. A value of a union is a value of one member, so a
 * union has only the fields every member stores, read by name from the member it is (proposal 22
 * decision 35), as an open type under a union condition has those every alternative names.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import {
  declaredFieldAtKey,
  type FieldRead,
  type FoundField,
  structFieldOf,
} from '../../../surface/fields/checked-field.ts';
import { meetOfAll } from '../../algebra/index.ts';
import { laidOutElementsOf } from '../../algebra/layout.ts';
import { alternativesOf } from '../../conditions/condition/index.ts';
import { guaranteedBy, shapeEntryOf, typeBoundOf } from '../../conditions/reading/guarantees.ts';
import { openTypeBoundOf } from '../../conditions/reading/open-bounds.ts';
import { sameTraitBound } from '../../identity/identity.ts';
import { isOpaque } from '../../type/computed/computed-types.ts';
import type { FieldMember, TraitBound, Type } from '../../type/index.ts';
import { keyName, literalType } from '../../type/literals.ts';
import { isPrimitive } from '../../type/primitives.ts';
import { outerLayoutOf } from '../../type/recursive-types.ts';
import { traitModuleOf } from '../../type/traits/trait.ts';
import { askLaidOut, type LaidOutPart, narrowsOpen } from '../../type/value-guarantees.ts';
import { knownOf, knownShapeOf, knownTraitsOf } from '../conditions/known.ts';
import { getterNamed, getterResultFor, requirementsOf } from '../trait-record.ts';
import { sharedFieldOf, storedFieldOf } from './field-types.ts';

/**
 * The field `name` of `type`, read on the type its value is laid out as, a difference's left side
 * (proposal 21, Rule 6; §4.2): a struct's, or, on a type known only per instantiation or a meet,
 * one it stores (`storedFieldOf`), else one a trait of its trait bounds requires (§8.1, §8.2).
 * Where several require it, a value of the type holds a value of each one's field type, so it reads
 * as their meet, through the first (`take` on `any(Takes<Int>) & any(Takes<String>)` is a `fn(Int |
 * String) -> Int`); `through`, where they hold it, reads it alone, as conformance asks.
 */
export function fieldOf(
  checker: CheckerContext,
  type: Type,
  name: string,
  through?: TraitBound,
): FoundField | undefined {
  const laidOut = outerLayoutOf(type);
  if (laidOut.kind === 'nominal' || laidOut.kind === 'anonymous') {
    return structFieldOf(checker, laidOut, name) ?? openSpreadFieldOf(checker, type, name);
  }
  const stored =
    storedFieldOf(checker, type, name) === undefined
      ? undefined
      : checker.typeRules.fieldType(type, literalType(name));
  if (stored !== undefined) {
    return {
      member: {
        ...(declaredFieldAtKey(checker, type, name) ??
          shapeEntryDeclaring(checker, type, name, stored)),
        name,
        type: stored,
      },
      read: namedFieldRead(checker, type, name),
    };
  }
  const bounding = boundFieldOf(checker, type, name);
  if (bounding !== undefined) {
    return bounding;
  }
  const shared = sharedFieldOf(checker, type, literalType(name));
  if (shared !== undefined) {
    return { member: { name, type: shared }, read: namedFieldRead(checker, type, name) };
  }
  const requiring = knownTraitsOf(checker, type).flatMap((each) => {
    const getter = getterNamed(checker.traitRecordOf(each.trait), name);
    return getter === undefined ? [] : [{ traitBound: each, getter }];
  });
  const own = requiring.find(
    (each) => through !== undefined && sameTraitBound(each.traitBound, through),
  );
  const [first] = requiring;
  const read = own ?? first;
  if (read === undefined) {
    return undefined;
  }
  // A value meeting each trait bound holds a value of each one's field type (Rule 6).
  const types = (own === undefined ? requiring : [own]).map((each) =>
    getterResultFor(checker, each.traitBound, each.getter, type),
  );
  const { traitBound, getter } = read;
  const module = traitModuleOf(checker, traitBound.trait);
  // A converted trait's getter is written by no declaration: its bound says where its field was.
  const source =
    getter.declaration === undefined || module === undefined
      ? traitBound.declared
      : { node: getter.declaration, module };
  return {
    member: {
      name,
      type: meetOfAll(types, checker.typeRules),
      ...(source === undefined
        ? {}
        : { declared: { kind: 'structural', ...source, type: getter.result } }),
    },
    read: { kind: 'required', on: type, required: { traitBound, getter } },
  };
}

/**
 * The field `name` of a struct spreading a type not known yet, `type` laid out as one, stored by
 * name as its row's are (§5.2).
 */
function openSpreadFieldOf(
  checker: CheckerContext,
  type: Type,
  name: string,
): FoundField | undefined {
  const open = checker.openSpreadOf(outerLayoutOf(type));
  const found = open && fieldOf(checker, open.row, name);
  return found && { member: found.member, read: { kind: 'named', on: type, name } };
}

/**
 * Where the field `name`, of type `stored`, that the shape `type` is known by names was declared
 * (`ShapeEntry.declared`), as a member's `declared`: structural, as each instantiation lays it out.
 */
function shapeEntryDeclaring(
  checker: CheckerContext,
  type: Type,
  name: string,
  stored: Type,
): Pick<FieldMember, 'declared'> | undefined {
  const shape = knownShapeOf(checker, type);
  const source = shape && shapeEntryOf(shape, name)?.declared;
  return source && { declared: { kind: 'structural', ...source, type: stored } };
}

/**
 * The field `name` of the struct type an open `type` is within, a value of it being one of that
 * type's (proposal 22 Rule 3): `t.x` under `T: Point`; read by name, as each instantiation lays it out.
 */
function boundFieldOf(checker: CheckerContext, type: Type, name: string): FoundField | undefined {
  const bound = openTypeBoundOf(type, checker.typeRules);
  const found = bound === undefined ? undefined : structFieldOf(checker, bound, name);
  return found && { member: found.member, read: namedFieldRead(checker, type, name) };
}

/**
 * How a read of the field `name` reaches it on a value of `type`, which has it, on the type the
 * value is laid out as (a difference as its left side, proposal 21 Rule 6, but one narrowing an open
 * type, proposal 22 Rule 3): by name on a type known only per instantiation, a meet over one or a
 * union, and on `Never`, which an instantiation may reduce a meet to where no value reaches the
 * read; by position on a struct.
 */
export function namedFieldRead(
  checker: Pick<Checker, 'fieldNamed' | 'openSpreadOf'>,
  type: Type,
  name: string,
): FieldRead {
  const laidOut = outerLayoutOf(type);
  if (
    isOpaque(laidOut) ||
    checker.openSpreadOf(laidOut) !== undefined ||
    laidOut.kind === 'meet' ||
    laidOut.kind === 'union' ||
    isPrimitive(laidOut, 'Never')
  ) {
    // A difference narrowing an open type stays whole, as an instantiation reduces it.
    return { kind: 'named', on: narrowsOpen(type) ? type : laidOut, name };
  }
  const found = structFieldOf(checker, laidOut, name);
  if (found === undefined) {
    unreachable(`A type with a field '${name}' its trait bounds name has none.`);
  }
  return found.read;
}

/**
 * How a read by a key of the type `key` reaches its field on a value of `type`: as its name does,
 * when the key is one name; by the key's value, when it may be several or isn't known yet.
 */
export function keyedFieldRead(
  checker: Pick<Checker, 'fieldNamed' | 'openSpreadOf'>,
  type: Type,
  key: Type,
): FieldRead {
  const name = keyName(key);
  return name === undefined
    ? { kind: 'keyed', on: type, key }
    : namedFieldRead(checker, type, name);
}

/**
 * The fields a value of `type` has, as tools list them: the items of the tuple it is laid out as,
 * named by position (§4.5); else each part's (Rule 6), each read as `fieldOf` reads it.
 */
export function fieldMembersOf(checker: CheckerContext, type: Type): readonly FieldMember[] {
  const elements = laidOutElementsOf(type, checker.typeRules);
  if (elements !== undefined) {
    return elements.map((item, index) => ({ name: String(index), type: item }));
  }
  return [...new Set(findableFieldNames(checker, type))].flatMap(
    (name) => fieldOf(checker, type, name)?.member ?? [],
  );
}

/** The names `fieldOf` may find on `type`, each part's (Rule 6). */
function findableFieldNames(checker: CheckerContext, type: Type): readonly string[] {
  return askLaidOut(
    type,
    (part) => fieldNamesOn(checker, part),
    (each) => each.flat(),
  );
}

/**
 * The names `fieldOf` may find on `part`: a struct's own; a union's members' (§4.2); else, of each
 * alternative of what an open `part` is known by, those of the type it is within, that its trait
 * bounds require and that its struct constraints name. `fieldOf` keeps those every member or
 * alternative has.
 */
function fieldNamesOn(checker: CheckerContext, part: LaidOutPart): readonly string[] {
  const own = checker.fieldNamesOf(part);
  if (own !== undefined) {
    return own;
  }
  const open = checker.openSpreadOf(part);
  if (open !== undefined) {
    return findableFieldNames(checker, open.row);
  }
  if (part.kind === 'union') {
    return part.members.flatMap((member) => findableFieldNames(checker, member));
  }
  return alternativesOf(knownOf(checker, part)).flatMap((alternative) => {
    const { shape, traits } = guaranteedBy(alternative);
    const bound = typeBoundOf(alternative);
    return [
      ...(bound === undefined ? [] : findableFieldNames(checker, bound)),
      ...traits.flatMap(({ trait }) =>
        requirementsOf(checker.traitRecordOf(trait), 'getter').map(({ name }) => name),
      ),
      ...(shape?.entries.map((entry) => entry.field) ?? []),
    ];
  });
}

/** The field type every instance fixes, including every bounding part of a meet. */
export function fixedFieldTypeOf(
  checker: CheckerContext,
  type: Type,
  name: string,
): Type | undefined {
  const field = storedFieldOf(checker, type, name);
  return field?.fixed ? field.type : undefined;
}
