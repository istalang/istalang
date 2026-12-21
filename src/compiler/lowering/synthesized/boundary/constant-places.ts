/**
 * The places one step inside a compile-time constant's value (§17.3, §17.4): each part, the step
 * naming it, and the type its place gives it. The one answer to what a place in a constant is, which
 * a whole build's starts (starts/held-functions.ts) and a program interface's export
 * (program-interface/constant-export.ts) both walk by, so a lambda the export keys is the start the
 * build lists under that key.
 *
 * - **Named by the language's names**: a struct's or variant's field, an item, a map's value at a
 *   key JSON writes as its text, a `String` or an `Int` (§17.4). A map keyed otherwise holds values
 *   at no place a key could name (`step` none).
 * - **A union's member or an `any` type's value is no place of its own**: it stands where its holder
 *   does, which each walk reads on as its own rule says (`none` written as `null`, a held type
 *   recorded), so they aren't steps here.
 */

import type { HoldingStep } from '../../../../foundation/language/values/constant-data.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { declaredPositionOf } from '../../../checker/surface/declared/checked-layout.ts';
import type { ConstantForm } from '../../../checker/surface/declared/constants/constant-form.ts';
import { variantNamedIn } from '../../../checker/surface/fields/named-variants.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { tupleElements } from '../../../checker/types/type/tuples.ts';
import { arrayElement, wellKnownArguments } from '../../../checker/types/type/well-known.ts';
import type { Lowering } from '../../context.ts';

/** A part of a constant's value one step inside it: what it is, its place's type, its step. */
export interface Place {
  readonly form: ConstantForm;
  /** The type its place gives it; none where its holder's type says nothing of its parts. */
  readonly type: Type | undefined;
  /** None for a map's value at a key no step can name. */
  readonly step: HoldingStep | undefined;
}

/** The places one step inside `form`, of type `type` (the banner); none for a value of no parts. */
export function placesOf(
  { checker, tables }: Lowering,
  form: ConstantForm,
  type: Type | undefined,
): readonly Place[] {
  switch (form.kind) {
    case 'struct': {
      const fields = tables.declared.fieldsOf(form.type) ?? [];
      return form.fields.map((part, index) => {
        const field = fields[index] ?? unreachable(`No field is laid out at position ${index}.`);
        return { form: part, type: field.type, step: { kind: 'field', name: field.name } };
      });
    }
    case 'variant': {
      const { variant } =
        variantNamedIn(tables.declared, form.type, form.name) ??
        unreachable(`A constant holds no variant '${form.name}'.`);
      return form.fields.map((part, index) => {
        const field = variant.fields[index] ?? unreachable('A variant value has its fields.');
        // A step names a variant's field by name and where its constructor takes it.
        const position = declaredPositionOf(variant, field.name);
        const step = { kind: 'variantField', name: field.name, position } as const;
        return { form: part, type: field.type, step };
      });
    }
    case 'tuple': {
      const elements = type === undefined ? undefined : tupleElements(type);
      return form.elements.map((part, index) => ({
        form: part,
        type: elements?.[index],
        step: { kind: 'item', index },
      }));
    }
    case 'array': {
      const element = type === undefined ? undefined : arrayElement(checker, type);
      return form.elements.map((part, index) => ({
        form: part,
        type: element,
        step: { kind: 'item', index },
      }));
    }
    case 'map': {
      const [, valueType] =
        type === undefined ? [] : (wellKnownArguments(checker, wellKnown.map, type) ?? []);
      return form.entries.map(([key, value]) => {
        const text = key.kind === 'primitive' ? key.value : undefined;
        const named = typeof text === 'string' || typeof text === 'bigint';
        return {
          form: value,
          type: valueType,
          step: named ? { kind: 'entry', key: text } : undefined,
        };
      });
    }
    case 'function':
    case 'member':
    case 'any':
    case 'primitive':
    case 'decimal':
      return [];
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}
