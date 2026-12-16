/**
 * Top-level constants (§5.1) and duration literals as Definition constants: the checker computed
 * their values (`ConstantForm`, checker/constructs/declarations/constants/constants.ts), and
 * lowering only turns each form into a persisted value, a struct's type into its table index, and a
 * function value into the closure a body would make of it: a lambda's of no captures of its own
 * entry, which the constant owns; a named function's of the entry its value calls (§6.4), so `==`
 * holds between the two; a converted one's of its pair's wrapping entry capturing it, where the
 * conversion changes its layout, as functions/fits/ wraps a value at run time. A value an `any`
 * type holds is its variant by the index the entry being written reads, so the entry is written
 * again as the type grows (docs/reuse/lowering-and-ir.md). Reading one is a `constant` instruction
 * like any literal's, interned by its value (tables.ts).
 */

import type { Register } from '../../../definition/operands.ts';
import {
  arrayValue,
  closureValue,
  externValue,
  mapValue,
  structValue,
  tupleValue,
  variantValue,
} from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import { decimalPayload } from '../../../foundation/language/values/decimal.ts';
import { instanceOf } from '../../checker/surface/calls/witness-closing/index.ts';
import type { CheckedAnnotation } from '../../checker/surface/declared/checked-annotation.ts';
import type { ConstantCode, ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import { unfolded } from '../../checker/types/type/computed-types.ts';
import type { FunctionType, Type } from '../../checker/types/type/index.ts';
import { isLiteralOrNone } from '../../checker/types/type/literals.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { Lowering } from '../context.ts';
import type { CodeWriter } from '../functions/code/code-writer.ts';
import { wrappingOf } from '../functions/fits/layout-changes.ts';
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
export function constantValue(lowering: Lowering, form: ConstantForm): Value {
  const { tables } = lowering;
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
      const fields = form.fields.map((field) => constantValue(lowering, field));
      return form.kind === 'struct'
        ? structValue(index, fields)
        : variantValue(index, variantIndexOf(tables.declared, type, form.name), fields);
    }
    case 'tuple':
    case 'array': {
      const elements = form.elements.map((element) => constantValue(lowering, element));
      return form.kind === 'tuple' ? tupleValue(elements) : arrayValue(elements);
    }
    case 'map':
      return mapValue(
        form.entries.map(([key, value]) => [
          constantValue(lowering, key),
          constantValue(lowering, value),
        ]),
      );
    case 'member':
      return unionConstant(lowering, form);
    case 'any': {
      const holder = concrete(form.holder) as typeof form.holder;
      // Read while the entry reading the constant is written, so it is written again with the
      // variant's final index once the `any` type grows (tables/type-table/index.ts).
      const { variant } = tables.types.anyVariant(holder, concrete(form.member));
      return variantValue(tables.types.anyIndex(holder), variant, [
        constantValue(lowering, form.value),
      ]);
    }
    case 'function':
      return functionConstant(lowering, form.code);
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The closure a function value computed at compile time is (the banner). */
function functionConstant(lowering: Lowering, code: ConstantCode): Value {
  const { tables } = lowering;
  switch (code.kind) {
    case 'lambda':
      return closureValue(
        tables.index({ kind: 'nested', nested: { owner: code.owner, node: code.lambda } }),
        [],
      );
    case 'named':
      return closureValue(
        tables.callIndex({
          kind: 'function',
          instance: instanceOf(code.call),
          binding: code.call.binding,
        }),
        [],
      );
    case 'converted': {
      const { concrete } = tables.declared;
      const value = constantValue(lowering, code.value);
      const from = concrete(code.from) as FunctionType;
      const to = concrete(code.to) as FunctionType;
      const wrapping = wrappingOf(lowering, from, to);
      return wrapping === undefined ? value : closureValue(wrapping, [value]);
    }
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
}

/** The concrete union's tag and payload, or its single remaining member after layout. */
function unionConstant(lowering: Lowering, form: Extract<ConstantForm, { kind: 'member' }>): Value {
  const { tables } = lowering;
  const { concrete } = tables.declared;
  // A union is an enum with a variant per member, a member of one value its tag
  // (type-table/index.ts), a recursive one what it unfolds to; one its differences stripped into
  // one type is that type's value.
  const union = unfolded(concrete(form.holder));
  if (union.kind !== 'union') {
    return constantValue(lowering, form.value);
  }
  const member = concrete(form.member);
  return variantValue(
    tables.types.index(union),
    tables.types.unionVariant(union, member),
    isLiteralOrNone(member) ? [] : [constantValue(lowering, form.value)],
  );
}

/** The values of `annotations`, as an entry carries them for tools to read (§5.5). */
export function annotationValues(
  lowering: Lowering,
  annotations: readonly CheckedAnnotation[],
): Value[] {
  return annotations.map(({ form }) => constantValue(lowering, form));
}
