/**
 * The instances of a folded program: each member of a class is its shared entry and a dictionary
 * of its own, numbered by the members' keys (index.ts), so numbering never depends on the order
 * lowering reached them. What referred to a member by its entry refers to its instance, through
 * every place a Definition names one outside code: a closure value's, a type's `dispose` and
 * encoder, a start's encoder.
 */

import type { DictionaryId, FunctionId } from '../../../../definition/table-ids.ts';
import type { InstanceReference } from '../../../../definition/tables/dictionaries.ts';
import type { Field, TypeDefinition } from '../../../../definition/tables/types.ts';
import { replacingParts } from '../../../../definition/values/replacing.ts';
import type { Value } from '../../../../definition/values/values.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';

/** A member's instance: the entry its class shares, and its own dictionary. */
export interface FoldedInstance {
  readonly function: FunctionId;
  readonly dictionary: DictionaryId;
}

/** Each member of `classes`' instance, by its entry, its dictionary numbered by its key. */
export function instancesOf(
  classes: readonly (readonly FunctionId[])[],
  keys: readonly string[],
): ReadonlyMap<FunctionId, FoldedInstance> {
  const members = classes.flatMap((each) => {
    const [shared = -1] = each;
    return each.map((member) => ({ member, shared }));
  });
  members.sort((a, b) => compareOrdered(keys[a.member] ?? '', keys[b.member] ?? ''));
  return new Map(
    members.map(({ member, shared }, dictionary: DictionaryId) => [
      member,
      { function: shared, dictionary },
    ]),
  );
}

/** The instances a program names, each entry's its own where it didn't fold. */
export type InstanceOf = (entry: FunctionId) => InstanceReference;

/** `value` with every closure of a folded entry one of its instance. */
export function valueNaming(value: Value, instanceOf: InstanceOf): Value {
  return replacingParts(value, (part) => {
    if (part.kind !== 'closure') {
      return;
    }
    const { function: entry, dictionary } = instanceOf(part.function);
    return {
      ...part,
      function: entry,
      captures: part.captures.map((captured) => valueNaming(captured, instanceOf)),
      ...(dictionary === undefined ? {} : { dictionary }),
    };
  });
}

/** `type` naming the instances of its `dispose`, its encoder and its fields' annotations. */
export function typeNaming(type: TypeDefinition, instanceOf: InstanceOf): TypeDefinition {
  const fields = (each: readonly Field[]) =>
    each.map((field) => ({
      ...field,
      annotations: field.annotations.map((value) => valueNaming(value, instanceOf)),
    }));
  switch (type.kind) {
    case 'struct':
      return { ...type, fields: fields(type.fields) };
    case 'enum':
      return {
        ...type,
        variants: type.variants.map((variant) => ({ ...variant, fields: fields(variant.fields) })),
      };
    case 'shared':
      return type.dispose === undefined
        ? type
        : { ...type, dispose: instanceOf(type.dispose.function) };
    case 'extern':
      return {
        ...type,
        ...(type.dispose === undefined ? {} : { dispose: instanceOf(type.dispose.function) }),
        ...(type.encoder === undefined ? {} : { encoder: instanceOf(type.encoder.function) }),
      };
    case 'alias':
      return type;
    default: {
      const unhandled: never = type;
      return unhandled;
    }
  }
}
