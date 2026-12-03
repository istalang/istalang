/**
 * The fields a declaration or a `{…}` type writes, resolved where written (`declaredFields`), and
 * the field a field's declaring node declares (§5.2, §8.2, §5.3), as its owner's layout has it: a
 * struct's, an enum variant's, an anonymous struct's `{…}` type's, or a trait's required field,
 * typed where it is written. Annotations, which read a field's declared type, and the tools'
 * denotations, which show it, read fields here, each finding the owner its own way: one from the
 * module's items, the other from the node's ancestors.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { Field } from '../../../../syntax/declarations/fields.ts';
import { validFields } from '../../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { DeclaredStruct } from '../../../../syntax/declarations/structs.ts';
import type {
  EnumDeclaration,
  TraitDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { StructType } from '../../../../syntax/types/structs.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { FieldMember, Type } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';

/**
 * What declares a field: a struct, an enum through one of its variants, an anonymous struct or a
 * trait.
 */
export type FieldOwner = DeclaredStruct | EnumDeclaration | StructType | TraitDeclaration;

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
  node: Field,
): FieldMember | undefined {
  const declaredBy = (fields: readonly FieldMember[] | undefined) =>
    fields?.find(({ declared }) => declared?.node === node);
  switch (owner.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
    case 'EnumDeclaration':
      return declaredBy(declaredMembers(checker, owner));
    case 'StructType': {
      const type = checker.resolvedTypeOf(owner);
      return declaredBy(type === undefined ? undefined : checker.fieldsOf(type));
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

/**
 * The fields of a struct declaration, an enum variant or an anonymous struct type, their types
 * resolved in `module`, where they are written, but not substituted. A field whose default gives
 * its type has its parameter's in `defaults`, the function its declaration's fields read as
 * (syntax/declarations/field-defaults.ts), whose defaults are checked to infer it (§5.2, §6.1).
 * Each written type resolves through `resolve`, the checker's resolution unless a recursive group
 * is closing.
 */
export function declaredFields(
  checker: CheckerContext,
  module: ModuleId,
  fields: readonly (Field | Invalid)[],
  { defaults, resolve = (node) => checker.resolveType(module, node) }: FieldResolution = {},
): readonly FieldMember[] {
  return validFields(fields).map((field, index) =>
    declaredField(checker, module, { field, index }, { defaults, resolve }),
  );
}

/** A field, and its position among its declaration's valid fields, its default's parameter's. */
interface PositionedField {
  readonly field: Field;
  readonly index: number;
}

/**
 * A field typed as `declaredFields` types it, alone: a written type needs no default checked.
 */
export function declaredField(
  checker: CheckerContext,
  module: ModuleId,
  { field, index }: PositionedField,
  { defaults, resolve = (node) => checker.resolveType(module, node) }: FieldResolution = {},
): FieldMember {
  const type =
    field.type === undefined ? defaultedType(checker, index, defaults) : resolve(field.type);
  return {
    name: field.name.text,
    type,
    declared: {
      kind: field.kind === 'DeclaredField' ? 'nominal' : 'structural',
      node: field,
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

/** The type field `index`'s default gives it: its parameter's in `defaults`, read in order. */
function defaultedType(
  checker: CheckerContext,
  index: number,
  defaults: FunctionDeclaration | undefined,
): Type {
  return (
    (defaults === undefined ? undefined : checker.parametersOf(defaults)[index]?.type) ?? errorType
  );
}
