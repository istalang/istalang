/**
 * Top-level constants (§5.1) and duration literals as Definition constants: the checker computed
 * their values (`ConstantForm`, checker/constructs/declarations/constants/constants.ts), and
 * lowering only turns each form into a persisted value, a struct's type into its table index, and a
 * lambda into a closure of no captures of its own entry, which the constant owns. Reading one is a
 * `constant` instruction like any literal's, interned by its value (tables.ts).
 */

import type { Register } from '../../../definition/operands.ts';
import { externValue } from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import { decimalPayload } from '../../../foundation/language/values/decimal.ts';
import type { CheckedAnnotation } from '../../checker/surface/declared/checked-annotation.ts';
import type { ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import { unfolded } from '../../checker/types/type/computed-types.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../checker/types/type/literals.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeWriter } from '../functions/code-writer.ts';
import { variantIndexOf } from '../values/variant-values.ts';
import type { DefinitionTables } from './tables.ts';

/** A fresh register of `type` owning the constant `value`. */
export function emitConstant(
  context: { readonly code: CodeWriter; readonly tables: DefinitionTables },
  value: Value,
  type: Type,
  span: AnchoredSpan,
): Register {
  const { code, tables } = context;
  return code.constant(tables.constant(value), tables.types.reference(type), span);
}

/**
 * The persisted value of a form the checker computed, each type it names laid out as lowering lays
 * it out (`concrete`): the form records what the value means, a difference's union as written.
 */
export function constantValue(tables: DefinitionTables, form: ConstantForm): Value {
  const { concrete } = tables.declared;
  switch (form.kind) {
    case 'primitive':
      return form.value;
    case 'decimal':
      return externValue(tables.types.index(form.type), decimalPayload(form));
    case 'struct':
    case 'variant': {
      // Making field types concrete preserves the outer struct or enum.
      const type = concrete(form.type) as typeof form.type;
      const index = tables.types.index(type);
      const fields = form.fields.map((field) => constantValue(tables, field));
      return form.kind === 'struct'
        ? { kind: 'struct', type: index, fields }
        : {
            kind: 'variant',
            type: index,
            variant: variantIndexOf(tables.declared, type, form.name),
            fields,
          };
    }
    case 'tuple':
    case 'array':
      return {
        kind: form.kind,
        elements: form.elements.map((element) => constantValue(tables, element)),
      };
    case 'map':
      return {
        kind: 'map',
        entries: form.entries.map(([key, value]) => [
          constantValue(tables, key),
          constantValue(tables, value),
        ]),
      };
    case 'member':
      return unionConstant(tables, form);
    case 'function':
      return {
        kind: 'closure',
        function: tables.index({
          kind: 'nested',
          nested: {
            owner: form.owner,
            node: form.lambda,
          },
        }),
        captures: [],
      };
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The concrete union's tag and payload, or its single remaining member after layout. */
function unionConstant(
  tables: DefinitionTables,
  form: Extract<ConstantForm, { kind: 'member' }>,
): Value {
  const { concrete } = tables.declared;
  // A union is an enum with a variant per member, a member of one value its tag
  // (type-table/index.ts), a recursive one what it unfolds to; one its differences stripped into
  // one type is that type's value.
  const union = unfolded(concrete(form.union));
  if (union.kind !== 'union') {
    return constantValue(tables, form.value);
  }
  const member = concrete(form.member);
  return {
    kind: 'variant',
    type: tables.types.index(union),
    variant: tables.types.unionVariant(union, member),
    fields: isLiteralOrNone(member) ? [] : [constantValue(tables, form.value)],
  };
}

/** The values of `annotations`, as an entry carries them for tools to read (§5.5). */
export function annotationValues(
  tables: DefinitionTables,
  annotations: readonly CheckedAnnotation[],
): Value[] {
  return annotations.map(({ form }) => constantValue(tables, form));
}
