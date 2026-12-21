/**
 * The functions completing a value persisted before its declaration gained a field
 * (definition/tables/types.ts `defaults`): for each row the program lays out that declares a
 * default, a struct's, a shared struct's or a variant's, the entry a literal leaving fields out
 * calls (§5.2), and where each field it takes stands in the row's layout.
 *
 * - **Only in a program that makes instances** (definition/analysis/instance-makers.ts), as no
 *   other persists a value, and only for a program's own types: an entry only the std decides is
 *   lowered alike for every program (../std/), so a std type's fields are never completed, and a
 *   toolchain adding one to a type an instance holds refuses its snapshots.
 * - **Rejected: a row whose fields read their context** (§6.1), which a value read back has no
 *   caller to give, and one whose defaults run live code, which no instance does.
 */

import type { FunctionId, TypeId } from '../../../../definition/table-ids.ts';
import type { FieldsEntry } from '../../../../definition/tables/instance-reference.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { substitutionOf } from '../../../checker/surface/calls/witness-closing/index.ts';
import { concreteModeOf } from '../../../checker/types/type/functions/code-marks.ts';
import type { NominalType, Type } from '../../../checker/types/type/index.ts';
import { writtenFieldGroups } from '../../../syntax/declarations/field-defaults.ts';
import { type DeclaredField, hasDefault } from '../../../syntax/declarations/fields.ts';
import { closeFunctionCall } from '../../calls/closed-calls.ts';
import type { Lowering } from '../../context.ts';
import { instanceKind } from '../../functions/modes.ts';
import { namesOnlyStd } from '../std/std-types.ts';

/** One row's completing function: its entry, and the fields it takes, by name. */
interface RowDefaults {
  readonly runs: FunctionId;
  readonly fields: readonly { readonly name: string; readonly hasDefault: boolean }[];
}

/** The completing functions of a type's rows, by the row's name. */
export type TypeDefaults = ReadonlyMap<string, RowDefaults>;

/** The completing functions of `type`'s rows, their entries asked for of the tables (the banner). */
export function defaultsOfType(lowering: Lowering, type: Type): TypeDefaults {
  const { checker } = lowering;
  if (type.kind !== 'nominal' || namesOnlyStd(checker, type)) {
    return new Map();
  }
  const { declaration } = type.entity;
  if (declaration.kind === 'ExternStructDeclaration') {
    return new Map();
  }
  const spreads = declaration.kind !== 'EnumDeclaration' && declaration.spread !== undefined;
  return new Map(
    spreads
      ? []
      : writtenFieldGroups(declaration).flatMap(({ name, fields }) => {
          const variant = declaration.kind === 'EnumDeclaration' ? name : undefined;
          const runs = fields.some(hasDefault) ? completing(lowering, type, variant) : undefined;
          return runs === undefined
            ? []
            : [[name, { runs, fields: fields.map(takenField) }] as const];
        }),
  );
}

function takenField(field: DeclaredField): RowDefaults['fields'][number] {
  return { name: field.name.text, hasDefault: hasDefault(field) };
}

/** The entry computing the fields left out of `type`'s row; none for one the banner rejects. */
function completing(
  lowering: Lowering,
  type: NominalType,
  variant: string | undefined,
): FunctionId | undefined {
  const { checker, tables } = lowering;
  const instance = closeFunctionCall(checker.json.fieldsCall(type, variant), undefined, checker);
  const context = tables.declared.contextParameterOf(
    instance.declaration,
    substitutionOf(instance),
  );
  return context !== undefined || concreteModeOf(instanceKind(lowering, instance)) === 'live'
    ? undefined
    : tables.leavingOutIndex(instance);
}

/** The entry of type `index` of `types`, each of its rows with its completing function, if any. */
export function completed(
  types: readonly TypeDefinition[],
  index: TypeId,
  defaults: TypeDefaults,
): TypeDefinition {
  const entry = types[index] ?? unreachable(`No type ${String(index)}.`);
  const rowOf = (name: string, fields: Fields): { readonly defaults?: FieldsEntry } => {
    const row = defaults.get(name);
    return row === undefined
      ? {}
      : {
          defaults: {
            runs: { kind: 'entry', function: row.runs },
            fields: row.fields.map(({ name: field, hasDefault: computed }) => ({
              at: fields.findIndex((each) => each.name === field),
              hasDefault: computed,
            })),
          },
        };
  };
  const only = [...defaults.keys()][0] ?? '';
  switch (entry.kind) {
    case 'struct':
      return { ...entry, ...rowOf(only, entry.fields) };
    case 'shared': {
      const value = types[entry.value];
      return value?.kind === 'struct' ? { ...entry, ...rowOf(only, value.fields) } : entry;
    }
    case 'enum':
      return {
        ...entry,
        variants: entry.variants.map((each) => ({ ...each, ...rowOf(each.name, each.fields) })),
      };
    default:
      return entry;
  }
}

type Fields = Extract<TypeDefinition, { readonly kind: 'struct' }>['fields'];
