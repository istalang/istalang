/**
 * Instructions that build and read values.
 *
 * - **Ownership is in the instruction** (docs/arch/definition.md, "Holders"). `move` hands a value
 *   on, emptying its source; `copy` makes another holder of it. Construction moves its parts in, so
 *   a part kept elsewhere is copied first. A read of a part borrows it into a borrowed register,
 *   holding nothing, valid while the value it was read from stays unchanged in its register.
 * - **One instruction per meaning.** A tuple's element, a struct's field and a variant's field are
 *   read apart; a variant's field is read where its variant is known (after a `switch`).
 * - Only what can't be an ordinary call is an instruction: construction of the built-in shapes, the
 *   operators the spec makes non-overloadable (§10.2: structural `==`, `not`), the primitive
 *   operations (./primitive-ops.ts) and turning a comparison's result into a `Bool`. Everything
 *   else is a call of a resolved function.
 */

import { z } from 'zod';
import { fieldIndex, register, variantIndex } from '../operands.ts';
import { constantId } from '../table-ids.ts';
import { namedInstanceOperand, orSlot, slotRead } from '../tables/dictionaries.ts';
import { placement } from '../tables/placement.ts';
import { defineInstruction } from './define-instruction.ts';
import { primitiveOp } from './primitive-ops.ts';

/** A constant of the Definition's table, or of the running entry's dictionary, owned by `dst`. */
const constant = defineInstruction('constant', {
  dst: register,
  constant: orSlot(constantId),
});

/** Hands `src`'s value on to `dst`, emptying `src`. */
const move = defineInstruction('move', { dst: register, src: register });

/**
 * Makes `dst` another holder of `src`'s value; `clone`'s holder where `cause` says so (proposal
 * 25B, rule 3), which a test build records, so a write the share makes copy counts it as asked for.
 */
const copy = defineInstruction('copy', {
  dst: register,
  src: register,
  cause: z.literal('clone').optional(),
});

const tuple = defineInstruction('tuple', { dst: register, elements: z.array(register) });

/**
 * A struct of the entry `dst`'s type names, its fields in its entry's order; of the entry `type`
 * reads where it is set, of the same layout (a shared entry's instances differ there).
 */
const struct = defineInstruction('struct', {
  dst: register,
  fields: z.array(register),
  type: slotRead.optional(),
});

/**
 * A struct of the entry `dst`'s type names, or `type` reads, as `struct`'s, none of whose fields
 * is set yet: code `store`s each before anything reads the struct, as a field loop run at run time
 * builds its comprehension's (definition.md, "Field loops").
 */
const blankStruct = defineInstruction('blankStruct', { dst: register, type: slotRead.optional() });

/** Variant `variant` of the enum entry `dst`'s type names, or `type` reads, as `struct`'s. */
const variant = defineInstruction('variant', {
  dst: register,
  variant: orSlot(variantIndex),
  fields: z.array(register),
  type: slotRead.optional(),
});

/**
 * `src`, moved in, as a value of the union `dst`'s type names, or `type` reads, as `struct`'s:
 * where `placement` says (tables/placement.ts), or a slot's where instances differ. One instruction
 * for every way a value goes into a union, so code doing it reads alike whatever an instantiation
 * made of either type (§8.1).
 */
const intoUnion = defineInstruction('intoUnion', {
  dst: register,
  src: register,
  placement: orSlot(placement),
  type: slotRead.optional(),
});

/**
 * The value a literal union's `src` stands for, as its base's (§4.3): the literal of its variant
 * (types.ts), so code reading it is alike whatever literals an instantiation's union has.
 */
const literalOf = defineInstruction('literalOf', { dst: register, src: register });

/**
 * An array of `elements` in order; a spread's every item, each copied, its register kept (§3.1).
 */
const array = defineInstruction('array', {
  dst: register,
  elements: z.array(z.strictObject({ value: register, spread: z.boolean() })),
});

const mapEntry = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('entry'), key: register, value: register }),
  z.strictObject({ kind: z.literal('spread'), value: register }),
]);

/** A `Map` of its entries in order, a later key replacing an earlier; a spread as `array`'s. */
const map = defineInstruction('map', { dst: register, entries: z.array(mapEntry) });

/**
 * `collection`, an array being built, with `item` appended, both moved in: changed in place where
 * nothing else holds it, so a comprehension builds its array in linear time (§10.5).
 */
const append = defineInstruction('append', {
  dst: register,
  collection: register,
  item: register,
});

/** `collection`, a `Map` being built, with `key` set to `value`, as `append` appends: a key there is replaced. */
const appendEntry = defineInstruction('appendEntry', {
  dst: register,
  collection: register,
  key: register,
  value: register,
});

/** A closure of `instance` carrying `captures` (§6.4), which names its instance and calls nothing. */
const closure = defineInstruction('closure', {
  dst: register,
  instance: namedInstanceOperand,
  captures: z.array(register),
});

/** The closure the running code entry runs as, borrowed: a local `fn`'s own name (§6.4). */
const currentClosure = defineInstruction('currentClosure', { dst: register });

const tupleItem = defineInstruction('tupleItem', {
  dst: register,
  src: register,
  index: fieldIndex,
});

/** A field of `src`, or of the field `field` reads where instances or passes differ in it. */
const structField = defineInstruction('structField', {
  dst: register,
  src: register,
  field: orSlot(fieldIndex),
});

/** A field of `src`, which holds variant `variant` of its enum. */
const variantField = defineInstruction('variantField', {
  dst: register,
  src: register,
  variant: variantIndex,
  field: fieldIndex,
});

/** The built-in structural `==` (§10.2). */
const equal = defineInstruction('equal', { dst: register, left: register, right: register });

const not = defineInstruction('not', { dst: register, src: register });

/** Whether a comparison's `Int` result (negative, zero, positive) stands in `relation`. */
const order = defineInstruction('order', {
  dst: register,
  comparison: register,
  relation: z.enum(['less', 'lessOrEqual', 'greater', 'greaterOrEqual']),
});

/** A primitive operation of a backend's own (./primitive-ops.ts). */
const primitive = defineInstruction('primitive', {
  dst: register,
  op: primitiveOp,
  operands: z.array(register),
});

export const dataInstructions = [
  constant,
  move,
  copy,
  tuple,
  struct,
  blankStruct,
  variant,
  intoUnion,
  literalOf,
  array,
  map,
  append,
  appendEntry,
  closure,
  currentClosure,
  tupleItem,
  structField,
  variantField,
  equal,
  not,
  order,
  primitive,
] as const;
