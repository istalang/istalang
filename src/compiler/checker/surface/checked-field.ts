/**
 * How a field read reaches its field, as the checker finds it and lowering emits it (§5.2, §8.2):
 * lowering reads the record and never looks a field up by name again. A read through a type
 * parameter's constraint can't be resolved by the generic body checked once; each instantiation
 * resolves it into one of the others (wiring/body/facts/instantiation.ts), by the reads here.
 *
 * A field is read by its name, `s.name`, or by a key, `s[k]` (§10.2): a key that is one name once
 * known reads as the name does, and several keys read the field the key's value names when the
 * program runs. Which read a type's field takes is decided by types/traits/fields/; this module
 * holds the records and builds a struct's own field.
 */

import { distinctItems } from '../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { SharedStructDeclaration } from '../../syntax/declarations/structs.ts';
import type { Index, MemberAccess } from '../../syntax/expressions/access/index.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import { unparenthesized } from '../../syntax/expressions/index.ts';
import type { FieldDeclaration } from '../../syntax/types/structs.ts';
import type { Checker } from '../check.ts';
import type { KeysUse } from '../types/type/alias-uses.ts';
import type { Constraint, FieldMember, Type } from '../types/type/index.ts';
import { askLaidOut } from '../types/type/value-guarantees.ts';
import { fieldsSharedBy, type VariantFieldAt } from './named-variants.ts';
import type { ResolvedCall } from './resolved-call.ts';

/**
 * A field a trait requires (§8.2): the constraint requiring it, its trait with the arguments the
 * read's type meets it at, and its field's declaration.
 */
export interface RequiredField {
  readonly constraint: Constraint;
  readonly field: FieldDeclaration;
}

/**
 * How a read reaches its field: by its position in the struct `on` the value is, in its fields'
 * order, which lowering reads, the field's `name` naming it for what reads the field itself; as
 * a trait requires it of a value of `on`, an `any` type or a type known only per instantiation (a
 * type parameter, or a type computed from one), whose own type meets it with a field it stores or
 * a getter (§8.2), which lowering decides once it knows the type; on a type known only per
 * instantiation, as a struct constraint names it, which only a struct meets (§8.1); or as the
 * field `name` each variant of the enum `on` that tests left the value has, `at` its position in
 * each (proposal 19, Rule 3), which lowering reads through the variant the value holds.
 */
export type FieldRead =
  | { readonly kind: 'position'; readonly on: Type; readonly name: string; readonly index: number }
  | {
      readonly kind: 'variant';
      readonly on: Type;
      readonly name: string;
      readonly at: readonly VariantFieldAt[];
    }
  | { readonly kind: 'required'; readonly on: Type; readonly required: RequiredField }
  | { readonly kind: 'named'; readonly on: Type; readonly name: string }
  | { readonly kind: 'keyed'; readonly on: Type; readonly key: Type };

/** What reads a field: `s.name`, or `s[k]` with a key of `s`'s type (§10.2). */
export type FieldReading = MemberAccess | Index;

/**
 * The getter among `witnesses`, those a type meets a constraint with, that meets `field`, which
 * the constraint's trait requires and the type stores none of: they follow the functions', each
 * named as the field it meets (§8.2).
 */
export function fieldGetterAmong(
  witnesses: readonly ResolvedCall[],
  field: FieldDeclaration,
): ResolvedCall | undefined {
  return witnesses.find(
    (call) => call.function.isGetter && call.function.name.text === field.name.text,
  );
}

/** A field a read finds, as the type read has it, and how the read reaches it. */
export interface FoundField {
  readonly member: FieldMember;
  readonly read: FieldRead;
}

/** The field `name` of `type` when it is a struct, declared or anonymous; else undefined. */
export function structFieldOf(
  checker: Pick<Checker, 'fieldNamed'>,
  type: Type,
  name: string,
): FoundField | undefined {
  const found = checker.fieldNamed(type, name);
  return found === undefined
    ? undefined
    : {
        member: found.member,
        read: { kind: 'position', on: type, name, index: found.index },
      };
}

/**
 * The field `name` every variant of `variants`, those tests left a value of the enum `type`, has
 * with one type (proposal 19, Rule 3); undefined where one has none of the name, or another type.
 */
export function variantFieldOf(
  checker: Pick<Checker, 'variantsOf'>,
  type: Type,
  { variants, name }: { readonly variants: ReadonlySet<string>; readonly name: string },
): FoundField | undefined {
  const found = fieldsSharedBy(checker, type, variants).find(({ member }) => member.name === name);
  return found && { member: found.member, read: { kind: 'variant', on: type, name, at: found.at } };
}

/** The stored declaration selecting this key, including a concrete part of a meet or difference. */
export function declaredFieldAtKey(
  checker: Pick<Checker, 'fieldNamed'>,
  type: Type,
  key: string,
): FieldMember | undefined {
  return askLaidOut(
    type,
    (part) => checker.fieldNamed(part, key)?.member,
    (fields) =>
      fields.find((field) => field?.declared?.kind === 'nominal') ??
      fields.find((field) => field !== undefined),
  );
}

/** The declaration of a directly addressed shared field. Its read value retains its structural layout. */
export function namedStorage(type: Type, target?: Expression): SharedStructDeclaration | undefined {
  return target !== undefined &&
    unparenthesized(target).kind === 'Dereference' &&
    type.kind === 'anonymous' &&
    type.origin.kind === 'SharedStructDeclaration'
    ? type.origin
    : undefined;
}

/**
 * The name of the field `read` reaches where the value surely stores it: by its position, by the
 * name a struct constraint gives it, which only a struct meets, or as a proven variant's;
 * undefined for a field a trait requires, which a getter may meet, and for a key.
 */
export function storedFieldName(read: FieldRead): string | undefined {
  return read.kind === 'position' || read.kind === 'named' || read.kind === 'variant'
    ? read.name
    : undefined;
}

/** A contextual type at a literal, or the actual receiver of a field lookup. */
export type KeySource = Type | KeysUse;

/** What one literal may name in the module that writes it. */
export interface LiteralKey {
  readonly nameable: boolean;
  readonly fields: readonly FieldMember[];
}

/** Instantiations of one declared field share its navigation target. */
export function distinctFields(fields: readonly FieldMember[]): readonly FieldMember[] {
  return distinctItems(
    fields,
    (first, second) =>
      first === second ||
      (first.declared !== undefined &&
        first.declared.node === second.declared?.node &&
        first.declared.module === second.declared.module),
  );
}

/** The field selected by a spelling owns its name only on a nominal row. */
export function nameableField(
  checker: Pick<Checker, 'canNameField' | 'moduleOf'>,
  module: ModuleId,
  field: FieldMember | undefined,
  storage?: SharedStructDeclaration,
): boolean {
  const declared = field?.declared;
  const fieldModule = declared?.kind === 'nominal' ? declared.module : undefined;
  const owner = storage === undefined ? fieldModule : checker.moduleOf(storage);
  return field === undefined || checker.canNameField(module, owner, field.name);
}
