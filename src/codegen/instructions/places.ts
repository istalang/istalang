/**
 * The lines of the instructions over places and cells (../../definition/instructions/places.ts):
 * loading, storing, referring to and lending a part, a new cell, and a transient shared between
 * calls of one instance.
 *
 * - **A path** is written as the runtime's steps (runtime/run/objects/reference.ts `Step`), a
 *   tuple's or a field's by its index, an element's by its key register, so the runtime finds the
 *   part from the node itself; it writes along a path, copying each value it reaches that
 *   something else holds.
 * - **A transient** is the running instance's, by its entry, its dictionary where the entry is
 *   shared, and its register: each instance of a shared entry has its own, and a call sharing one
 *   shares it on, so each call's `return` unshares its own (`transientEnds`).
 */

import type { Instruction, InstructionOf } from '../../definition/instructions/instruction.ts';
import type { Place } from '../../definition/instructions/places.ts';
import { isSlot } from '../../definition/tables/dictionaries.ts';
import { builtTypeOf, transientKeysOf } from '../../definition/tables/functions.ts';
import { disposeOf } from '../../definition/tables/type-facts.ts';
import type { Handlers } from '../../foundation/structures/kind-table.ts';
import { type Edges, when } from '../control/edges.ts';
import { literal } from '../literal.ts';
import { operandRead, slotRead } from './dictionary-reads.ts';
import type { EntryScope } from './entry-scope.ts';
import { assigned, emptiedAfter, held, holdsCounted, movedOut } from './holders.ts';

type PlaceKind = 'newCell' | 'load' | 'store' | 'reference' | 'lend' | 'endLend' | 'transient';

/** Each place instruction's line (the banner). */
export const placeEmitters = {
  newCell: (scope, i, at) => {
    // A shared struct's cell holds a counted struct, though its handle may be plain.
    const valueCounted = holdsCounted(scope, i.value);
    const counted = holdsCounted(scope, i.dst);
    const shared = transientKeysOf(scope.entry).get(i.dst);
    const made_ = `${scope.nameOf(i.dst)} = cell(${scope.nameOf(i.value)}, ${valueCounted}, ${counted}${sharedStructOf(scope, i)});${movedOut(scope, i, at)}`;
    return shared === undefined
      ? made_
      : `${made_} shareTransient(${transient(scope, shared)}, ${scope.nameOf(i.dst)});`;
  },
  load: (scope, i) => {
    const borrowed = scope.entry.registers[i.dst]?.borrowed === true;
    return assigned(
      scope,
      i.dst,
      `load(${rootOf(scope, i.place)}, ${pathOf(scope, i.place)})`,
      borrowed ? '' : held(scope, i.dst),
    );
  },
  store: (scope, i, at) => {
    const counted = holdsCounted(scope, i.value);
    const written = `${storeHelpers[i.place.root.kind]}(${scope.nameOf(i.place.root.register)}, ${pathOf(scope, i.place)}, ${scope.nameOf(i.value)}, ${counted})`;
    const done = movedOut(scope, i, at);
    return i.place.root.kind === 'register'
      ? `${scope.nameOf(i.place.root.register)} = ${written};${done}`
      : `${written};${done}`;
  },
  reference: (scope, i) =>
    `${scope.nameOf(i.dst)} = reference(${rootOf(scope, i.place)}, ${pathOf(scope, i.place)});`,
  lend: (scope, i) =>
    `${scope.nameOf(i.into)} = lend(${rootOf(scope, i.place)}, ${pathOf(scope, i.place)});`,
  // An ended lend's register is emptied where a panic unwinding past it would end it twice
  // (codegen/registers/unwinding.ts).
  endLend: (scope, i, at) =>
    `endLend(${scope.nameOf(i.reference)});${emptiedAfter(scope, [i.reference], at)}`,
  // A call sharing a transient shares it on too, so each call's `return` unshares its own.
  transient: (scope, i, _, edges) =>
    `${scope.nameOf(i.dst)} = sharedTransient(${transient(scope, i.key)}); ${when(`${scope.nameOf(i.dst)} !== undefined`, edges.to(i.target))}`,
} satisfies Pick<Handlers<EntryScope, Instruction, [at: number, edges: Edges], string>, PlaceKind>;

/** A place's path as the runtime walks it (runtime/run/objects/reference.ts `Step`). */
function pathOf(scope: EntryScope, place: Place): string {
  const steps = place.path.map((step) => {
    switch (step.kind) {
      case 'tuple':
        return `{ kind: 'tuple', index: ${step.index} }`;
      case 'element':
        return `{ kind: 'element', key: ${scope.nameOf(step.key)} }`;
      default:
        return `{ kind: 'field', index: ${operandRead(scope, step.field, String)} }`;
    }
  });
  return `[${steps.join(', ')}]`;
}

/** The helper writing a place, by its root's kind (runtime/run/compiled/places.ts). */
const storeHelpers = {
  register: 'storeRegister',
  cell: 'storeCell',
  reference: 'storeReference',
} as const satisfies Record<Place['root']['kind'], string>;

/** The expression a place's root is read by, as `load` and `reference` take it. */
function rootOf(scope: EntryScope, place: Place): string {
  return `${literal(place.root.kind)}, ${scope.nameOf(place.root.register)}`;
}

/**
 * The transient `key` names of the running instance, by its entry, its dictionary, where the entry
 * is shared, and its key: each instance of a shared entry has its own.
 */
function transient(scope: EntryScope, key: string): string {
  return `${scope.index}, cl?.dictionary, ${JSON.stringify(key)}`;
}

/**
 * What `newCell` passes of the shared struct its cell is the value of: its type entry, the slot's
 * where the entry is shared, whose declared `dispose` the cell runs; nothing for a variable's cell,
 * or where the type has no `dispose` and no snapshot persists it (`EntryScope.typesCells`).
 */
function sharedStructOf(scope: EntryScope, i: InstructionOf<'newCell'>): string {
  const type = builtTypeOf(scope.entry, i);
  if (type === undefined) {
    return '';
  }
  if (isSlot(type)) {
    return `, ${slotRead(scope, type)}`;
  }
  const stated =
    disposeOf(scope.types, type) !== undefined ||
    (scope.typesCells && scope.types[type]?.kind === 'shared');
  return stated ? `, ${String(type)}` : '';
}

/** Before a `return`: the transients this call shared stop being shared with calls nested later. */
export function transientEnds(scope: EntryScope): string {
  return [...transientKeysOf(scope.entry)]
    .map(([each, key]) => `unshareTransient(${transient(scope, key)}, ${scope.nameOf(each)}); `)
    .join('');
}
