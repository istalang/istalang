/**
 * The fields a declaration or a `{…}` type writes, resolved where written (`declaredField`,
 * `structTypeMembers`), and the field a field's declaring node declares (§5.2, §8.2, §5.3), as its
 * owner's layout has it: a struct's, an enum variant's, a `{…}` type's, or a
 * trait's required field, typed where it is written. Annotations, which read a field's declared
 * type, and the tools' denotations, which show it, read fields here, each finding the owner its own
 * way: one from the module's items, the other from the node's ancestors.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { DeclaringField, Field } from '../../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { nameDeclaredBy } from '../../../../syntax/declarations/index.ts';
import type { DeclaredStruct } from '../../../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { Parameter } from '../../../../syntax/expressions/closures/parameters.ts';
import type { FieldEntry, FieldsNode } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { FieldMember, Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';

/**
 * What declares a field: a struct, an enum through one of its variants, an anonymous struct or a
 * trait.
 */
export type FieldOwner = DeclaredStruct | EnumDeclaration | FieldsNode | TraitDeclaration;

/** All checked fields in source order, with variants traversed in declaration order. */
export function declaredMembers(
  checker: Pick<CheckerContext, 'declaredFieldsOf' | 'declaredVariantsOf'>,
  owner: DeclaredStruct | EnumDeclaration,
): readonly FieldMember[] {
  return owner.kind === 'EnumDeclaration'
    ? checker.declaredVariantsOf(owner).flatMap((variant) => variant.fields)
    : checker.declaredFieldsOf(owner);
}

/** The field `node` of `module` that `owner` declares; undefined when it declares none so. */
export function declaredFieldOf(
  checker: CheckerContext,
  module: ModuleId,
  owner: FieldOwner,
  node: DeclaringField,
): FieldMember | undefined {
  const declaredBy = (fields: readonly FieldMember[] | undefined) =>
    fields?.find(({ declared }) => declared?.node === node);
  switch (owner.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'EnumDeclaration':
      return declaredBy(declaredMembers(checker, owner));
    case 'Fields': {
      const type = checker.resolvedTypeOf(owner);
      // A mapped type's keys may be open, so its layout's fields can't be listed; its written
      // fields can.
      return declaredBy(type?.kind === 'mapped' ? type.named : type && checker.fieldsOf(type));
    }
    case 'TraitDeclaration': {
      if (node.kind !== 'FieldDeclaration' || !owner.members.includes(node)) {
        return undefined;
      }
      const type = checker.resolveType(module, node.type);
      return { name: node.name.text, type, declared: { kind: 'structural', node, module, type } };
    }
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/** A field, and its position among its declaration's valid fields, its default's parameter's. */
interface PositionedField {
  readonly field: Field;
  readonly index: number;
}

/**
 * A declared field, its type resolved in `module`, where it is written, but not substituted. A
 * field whose default gives its type has its parameter's in `defaults`, the function its
 * declaration's fields read as (syntax/declarations/field-defaults.ts), whose defaults are checked
 * to infer it (§5.2, §6.1). A written type resolves through `resolve`, the checker's resolution
 * unless a recursive group is closing.
 */
export function declaredField(
  checker: CheckerContext,
  module: ModuleId,
  { field, index }: PositionedField,
  { defaults, resolve = (node) => checker.resolveType(module, node) }: FieldResolution = {},
): FieldMember {
  const type =
    field.type === undefined ? defaultedType(checker, index, defaults) : resolve(field.type);
  return fieldMember(module, field, type);
}

/**
 * The fields a struct type's named entries declare, each of the type `typeOf` gives; an entry it
 * gives none is no field.
 */
export function structTypeMembers(
  module: ModuleId,
  node: FieldsNode,
  typeOf: (entry: FieldEntry) => Type | undefined,
): readonly FieldMember[] {
  return node.entries.flatMap((entry) => {
    if (entry.kind !== 'FieldEntry' || entry.field.kind !== 'Identifier') {
      return [];
    }
    const type = typeOf(entry);
    return type === undefined ? [] : [fieldMember(module, entry, type)];
  });
}

/** The field `node` declares in `module`, of `type`: nominal for a declaration's own field. */
function fieldMember(module: ModuleId, node: DeclaringField, type: Type): FieldMember {
  return {
    name: nameDeclaredBy(node).text,
    type,
    declared: {
      kind: node.kind === 'DeclaredField' ? 'nominal' : 'structural',
      node,
      module,
      type,
    },
  };
}

/**
 * How written fields' types resolve: through a default's parameter, and how a written type does.
 */
interface FieldResolution {
  readonly defaults?: FunctionDeclaration | undefined;
  readonly resolve?: ((node: TypeNode) => Type) | undefined;
}

/**
 * The type field `index`'s default gives it: its parameter's in `defaults`, typed alone, so a
 * default reading another field of its struct reaches that field's type only.
 */
function defaultedType(
  checker: CheckerContext,
  index: number,
  defaults: FunctionDeclaration | undefined,
): Type {
  const parameter = defaultParameterOf(defaults, index);
  return defaults === undefined || parameter === undefined
    ? errorType
    : checker.defaultedTypeOf(defaults, parameter);
}

/** The parameter of `defaults`, the function a struct's fields read as, holding field `index`'s. */
export function defaultParameterOf(
  defaults: FunctionDeclaration | undefined,
  index: number,
): Parameter | undefined {
  return defaults?.parameters.filter((node) => node.kind === 'Parameter')[index];
}
