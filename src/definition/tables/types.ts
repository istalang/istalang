/**
 * The type table, and the types every register states (docs/arch/definition.md, "Types and locations").
 *
 * - **Typed code.** Every register has a type (functions.ts), so a backend lays values out
 *   and counts holders from the code alone; generics are compiled once per concrete set of type
 *   arguments, so no reference names a type parameter.
 * - **Reach facts on every entry.** `disposable` says a value of the entry may reach a disposable
 *   (the checker's `reachesDisposable`): only such values are counted to dispose them (§16), and no
 *   cycle passes through one. `heap` says a value is an allocation: anything but a scalar. Its
 *   lifetime class is `lifetimeOf`'s (type-facts.ts).
 * - **One kind per meaning.** A struct, an enum, a shared struct (a handle to a cell holding its
 *   struct, §5.4), an extern type the runtime or a host implements, and a recursive alias that
 *   unfolds to a structural type (§4.6, `type Step = fn(Int) -> Step`), which a reference holding
 *   it would otherwise never end.
 * - **Labels, not identity.** An entry is its index; its `name` labels it for messages, and a
 *   run never reads it (`runType`). A role marks what the runtime must know of an entry beyond its
 *   natives, set by lowering from the checker's entities, never from a std spelling.
 */

import { z } from 'zod';
import { primitiveNames } from '../../foundation/language/primitives.ts';
import { variantIndex } from '../operands.ts';
import { typeId } from '../table-ids.ts';
import { literalValue, value } from '../values/on-disk.ts';
import { fieldsEntry, instanceReference } from './instance-reference.ts';

const primitive = z.strictObject({ kind: z.literal('primitive'), name: z.enum(primitiveNames) });

const named = z.strictObject({ kind: z.literal('named'), type: typeId });

const tuple = z.strictObject({
  kind: z.literal('tuple'),
  get elements() {
    return z.array(typeReference);
  },
});

/**
 * A function type, `reachesDisposable` where a value of it may reach a disposable: what its `Send`
 * says (§7.4), an `inert fn` reaching none (proposal 25B, rule 3).
 */
const functionType = z.strictObject({
  kind: z.literal('function'),
  reachesDisposable: z.boolean(),
  get parameters() {
    return z.array(typeReference);
  },
  get result() {
    return typeReference;
  },
});

/** A `&` parameter's register: a reference to a place of type `to` (§7.3). */
const referenceType = z.strictObject({
  kind: z.literal('reference'),
  get to() {
    return typeReference;
  },
});

/** A use of a type: a primitive, a table entry, a structural type, or a reference to a place. */
export const typeReference = z.discriminatedUnion('kind', [
  primitive,
  named,
  tuple,
  functionType,
  referenceType,
]);

export type TypeReference = z.output<typeof typeReference>;

/** A tuple or function type, which has no entry of its own: what a recursive alias stands for. */
const structuralReference = z.discriminatedUnion('kind', [tuple, functionType]);

export type StructuralReference = z.output<typeof structuralReference>;

const field = z.strictObject({
  name: z.string(),
  type: typeReference,
  /** Annotation values in source order, each a struct value of the annotation's type. */
  annotations: z.array(value),
});

export type Field = z.output<typeof field>;

/** A field as a run reads it: annotations are read only where code is lowered. */
const runField = field.omit({ annotations: true });

/**
 * What a run reads of an enum's values: a `json` enum is the json module's `Json`, JSON held
 * as a value, which the host boundary moves across (§17.4).
 */
const enumRole = z.enum(['json']);

export type EnumRole = z.output<typeof enumRole>;

/**
 * What the runtime makes of an extern type's values: every `Array<T>`, every `Map<K, V>`, every
 * `_Cell<T>` (a variable passed by `&` or captured, §7.3, §6.4, or a transient, §7.1), every
 * weak reference (§16), every `Instance<T>` `spawn` gives, holding the instance's name (§17.1), and
 * the handle of an async call, the execution running it (§16).
 */
const externRole = z.enum(['array', 'map', 'cell', 'weakRef', 'instance', 'call']);

export type ExternRole = z.output<typeof externRole>;

/**
 * The table's kinds, over `fields`, the shape of a field, and what an entry, an enum and a row (a
 * struct or a variant) state beside what a run reads: a Definition's (`typeDefinition`), or
 * nothing (`runType`).
 */
function typeEntries<
  Fields extends z.ZodType,
  Entry extends z.ZodRawShape,
  Enum extends z.ZodRawShape,
  Row extends z.ZodRawShape,
>(
  fields: Fields,
  { entry, union, row }: { readonly entry: Entry; readonly union: Enum; readonly row: Row },
) {
  /** What every entry states: its arguments and reach facts. */
  const common = {
    ...entry,
    arguments: z.array(typeReference),
    disposable: z.boolean(),
    heap: z.boolean(),
  };
  return z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('struct'), ...common, fields: z.array(fields), ...row }),
    z.strictObject({
      kind: z.literal('enum'),
      ...common,
      variants: z.array(
        z.strictObject({
          name: z.string(),
          fields: z.array(fields),
          ...row,
          /** A union's literal member's one value, which its variant holds nothing of (§4.3). */
          literal: literalValue.optional(),
        }),
      ),
      role: enumRole.optional(),
      ...union,
    }),
    /** A shared struct's handle (§5.4): a cell holding a value of the struct entry `value`. */
    z.strictObject({
      kind: z.literal('shared'),
      ...common,
      value: typeId,
      ...row,
      /** The declared `dispose`'s instance, run when the handle loses its last holder (§16). */
      dispose: instanceReference.optional(),
    }),
    /**
     * A type the runtime or a host implements: a role's, or a host's, whose values are its JSON,
     * or resource objects when it declares a `dispose` (§16, §17.2).
     */
    z.strictObject({
      kind: z.literal('extern'),
      ...common,
      role: externRole.optional(),
      dispose: instanceReference.optional(),
      /**
       * An `Instance<T>` entry's, when a codec writes `T`: the instance encoding the outcome of
       * every instance spawned as one (§17.1), whichever native spawns it.
       */
      encoder: instanceReference.optional(),
    }),
    z.strictObject({ kind: z.literal('alias'), ...common, type: structuralReference }),
  ]);
}

export const typeDefinition = typeEntries(field, {
  entry: {
    /** A declared type's module-qualified name, `/std/time.Duration`; any other's table key. */
    name: z.string(),
  },
  union: {
    /** Which variant is `none`, of a union it is a member of (§4.2): what a field added later holds. */
    none: variantIndex.optional(),
  },
  row: {
    /**
     * The function building a value of the row from its fields as declared, computing each left out
     * (definition.md, "Names"), which a value persisted before the row declared a field is completed
     * by; only where the program makes instances (../analysis/instance-makers.ts) and a field has a
     * default.
     */
    defaults: fieldsEntry.optional(),
  },
});

export type TypeDefinition = z.output<typeof typeDefinition>;

/**
 * A type entry as a run reads it (../run/run-tables.ts): no field annotations, nor what only another
 * build reads, which the program's keys say (../run/program-keys.ts).
 */
export const runType = typeEntries(runField, { entry: {}, union: {}, row: {} });

export type RunType = z.output<typeof runType>;
