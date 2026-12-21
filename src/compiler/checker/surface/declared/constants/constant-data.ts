/**
 * A constant's form as plain data (foundation/language/values/constant-data.ts), what tooling reads
 * of a module's constant. Struct and variant fields come laid out, so each is named here, once,
 * from the type the form was built as, a variant's listed as declared, the order a step's position
 * counts (`DataStep`); a union's member is the value it holds. Decimals and functions have no plain spelling and read as opaque.
 */

import type { ConstantData } from '../../../../../foundation/language/values/constant-data.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../../check.ts';
import { namedValues } from '../../../types/type/fields/field-order.ts';
import { variantNamedIn } from '../../fields/named-variants.ts';
import type { ConstantForm } from './constant-form.ts';

/** What reading a form needs of the checker: the names of a struct's and a variant's fields. */
type FieldNames = Pick<Checker, 'fieldsOf' | 'variantsOf'>;

/** `form` as plain data, its fields named by `checker`. */
export function dataOf(form: ConstantForm, checker: FieldNames): ConstantData {
  switch (form.kind) {
    case 'primitive':
      return { kind: 'primitive', value: form.value };
    case 'struct':
      return {
        kind: 'struct',
        fields: dataByName(namedValues(checker.fieldsOf(form.type) ?? [], form.fields), checker),
      };
    case 'variant': {
      const { variant } =
        variantNamedIn(checker, form.type, form.name) ??
        unreachable(`A constant holds no variant '${form.name}'.`);
      const named = namedValues(variant.fields, form.fields);
      const declared = variant.declared.map(
        ({ name }) =>
          [name, named.get(name) ?? unreachable('A variant value has its fields.')] as const,
      );
      return { kind: 'variant', name: form.name, fields: dataByName(new Map(declared), checker) };
    }
    case 'tuple':
    case 'array':
      return {
        kind: form.kind,
        elements: form.elements.map((element) => dataOf(element, checker)),
      };
    case 'map':
      return {
        kind: 'map',
        entries: form.entries.map(([key, value]) => [dataOf(key, checker), dataOf(value, checker)]),
      };
    case 'member':
    case 'any':
      return dataOf(form.value, checker);
    case 'decimal':
    case 'function':
      return { kind: 'opaque' };
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

function dataByName(
  named: ReadonlyMap<string, ConstantForm>,
  checker: FieldNames,
): ReadonlyMap<string, ConstantData> {
  return new Map([...named].map(([name, value]) => [name, dataOf(value, checker)]));
}
