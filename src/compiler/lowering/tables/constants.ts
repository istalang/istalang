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
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { instanceOf } from '../../checker/surface/calls/witness-closing/index.ts';
import type { CheckedAnnotation } from '../../checker/surface/declared/checked-annotation.ts';
import type { ConstantCode, ConstantForm } from '../../checker/surface/declared/constant-form.ts';
import { unfolded } from '../../checker/types/type/computed-types.ts';
import type { Type } from '../../checker/types/type/index.ts';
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
 * The persisted value of a form the checker computed: the form records what the value means, its
 * types as written (a difference's union, an alias), and lowering lays them all out first, in one
 * step (`laidOutForm`), so no arm below reads a written type.
 */
export function constantValue(lowering: Lowering, form: ConstantForm): Value {
  return persistedValue(lowering, laidOutForm(form, lowering.tables.declared.concrete));
}

/**
 * `form` with every type it names laid out as lowering lays it out (`concrete`), at any depth. A
 * union its differences strip to one type is no union once laid out, so its member's value stands
 * for it, as that type's value.
 */
function laidOutForm(form: ConstantForm, concrete: (type: Type) => Type): ConstantForm {
  const part = (each: ConstantForm) => laidOutForm(each, concrete);
  // Laying out a type rewrites its parts, never its kind.
  const kept = <T extends Type>(type: T): T => {
    const laid = concrete(type);
    return laid.kind === type.kind
      ? (laid as T)
      : unreachable(`Laying out changed a ${type.kind}.`);
  };
  switch (form.kind) {
    case 'primitive':
      return form;
    case 'decimal':
      return { ...form, type: kept(form.type) };
    case 'struct':
    case 'variant':
      return { ...form, type: kept(form.type), fields: form.fields.map(part) } as typeof form;
    case 'tuple':
    case 'array':
      return { ...form, elements: form.elements.map(part) };
    case 'map':
      return { kind: 'map', entries: form.entries.map(([key, value]) => [part(key), part(value)]) };
    case 'member': {
      // A recursive union is what it unfolds to (type-table/index.ts).
      const holder = unfolded(concrete(form.holder));
      const value = part(form.value);
      return holder.kind === 'union'
        ? { kind: 'member', holder, member: concrete(form.member), value }
        : value;
    }
    case 'any':
      return {
        ...form,
        holder: kept(form.holder),
        member: concrete(form.member),
        value: part(form.value),
      };
    case 'function': {
      const { code } = form;
      return code.kind === 'converted'
        ? {
            kind: 'function',
            code: { ...code, from: kept(code.from), to: kept(code.to), value: part(code.value) },
          }
        : form;
    }
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The persisted value of `form`, its types laid out. */
function persistedValue(lowering: Lowering, form: ConstantForm): Value {
  const { tables } = lowering;
  const part = (each: ConstantForm) => persistedValue(lowering, each);
  switch (form.kind) {
    case 'primitive':
      return form.value;
    case 'decimal':
      return externValue(tables.types.index(form.type), decimalPayload(form));
    case 'struct':
      return structValue(tables.types.index(form.type), form.fields.map(part));
    case 'variant': {
      const variant = variantIndexOf(tables.declared, form.type, form.name);
      return variantValue(tables.types.index(form.type), variant, form.fields.map(part));
    }
    case 'tuple':
      return tupleValue(form.elements.map(part));
    case 'array':
      return arrayValue(form.elements.map(part));
    case 'map':
      return mapValue(form.entries.map(([key, value]) => [part(key), part(value)]));
    case 'member': {
      // A union is an enum with a variant per member, a member of one value its tag.
      const { holder, member } = form;
      const fields = isLiteralOrNone(member) ? [] : [part(form.value)];
      return variantValue(
        tables.types.index(holder),
        tables.types.unionVariant(holder, member),
        fields,
      );
    }
    case 'any': {
      // Read while the entry reading the constant is written, so it is written again with the
      // variant's final index once the `any` type grows (tables/type-table/index.ts).
      const { variant } = tables.types.anyVariant(form.holder, form.member);
      return variantValue(tables.types.anyIndex(form.holder), variant, [part(form.value)]);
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
      const value = persistedValue(lowering, code.value);
      const wrapping = wrappingOf(lowering, code.from, code.to);
      return wrapping === undefined ? value : closureValue(wrapping, [value]);
    }
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
}

/** The values of `annotations`, as an entry carries them for tools to read (§5.5). */
export function annotationValues(
  lowering: Lowering,
  annotations: readonly CheckedAnnotation[],
): Value[] {
  return annotations.map(({ form }) => constantValue(lowering, form));
}
