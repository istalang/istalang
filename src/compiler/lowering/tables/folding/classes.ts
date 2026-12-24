/**
 * Fold classes: the instances of one function whose lowered code is equal but for what a
 * dictionary can hold (operands.ts), each class to become one shared entry.
 *
 * - **A family** is the entries one source function was lowered to, which share a body
 *   (`bodyOf`); only its members are compared.
 * - **Every entry is in one class,** of one where it folds with no other, as the only entry of its
 *   family does, whose shape is never written.
 * - **A shape** (`shapeOf`) is code alike up to representation: each register by its
 *   representation and whether it borrows, each instruction with its foldable operands blanked, so
 *   a fold never changes how a value is held. A field loop's passes are alike by it too
 *   (flow/field-loops/aligned.ts). An entry's class reads it beside the rest of the entry, its name,
 *   `body` and fingerprint left out, and its own items by their count, each member's going to its
 *   dictionary.
 * - **Compared as canonical text** (`encodeJson`), keys in order, so how lowering spelled an
 *   instruction never splits a class. An integer and a float print alike, which only annotations
 *   hold as values, the same in every instance of a declaration.
 * - **An extern's shape** is its declaration's, whatever its types: its instances differ only in
 *   the types its one native is bound with, which a dictionary holds (definition/tables/
 *   functions.ts `signatureType`), and binding sees no register. A host's extern binds by its
 *   declared key alone.
 * - **Left out:** an entry called with no closure (`unshared`: a start, what the purpose names), and
 *   one a test may rebind (`rebound`; in a Definition run by tests, every extern), whose binding
 *   names its own entry.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import type { Instruction } from '../../../../definition/instructions/instruction.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import { bodyOf, type ExternFunction } from '../../../../definition/tables/functions.ts';
import { representationOf } from '../../../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { addToGroup } from '../../../../foundation/structures/collections/groups.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { blankedOf } from './operands.ts';
import type { MemberScope } from './sharing.ts';
import type { UnfoldedFunction } from './unfolded.ts';

/** What finding classes reads of the tables lowering finished. */
interface FoldTables {
  readonly functions: readonly UnfoldedFunction[];
  readonly types: readonly TypeDefinition[];
  /** Each function's spelled key, by index. */
  readonly keys: readonly string[];
  /** The entries run with no closure, which can't read a dictionary. */
  readonly unshared: ReadonlySet<FunctionId>;
  /** Whether a test may rebind any extern, as one run by tests may. */
  readonly rebindable: boolean;
}

/** A class's members by key, the least first: the entry they share. */
export type FoldClass = readonly [FunctionId, ...FunctionId[]];

/** How entries are classed: every entry in one class. */
export type ClassesOf = (tables: FoldTables) => readonly FoldClass[];

/** Each entry's class, of the entries whose code differs only in what a dictionary holds. */
export const foldClasses: ClassesOf = (tables) => {
  const { functions, keys } = tables;
  const families = Map.groupBy(functions.keys(), (index) => bodyOf(functions, index));
  const members = new Map<string, FunctionId[]>();
  functions.forEach((entry, index) => {
    const family = bodyOf(functions, index);
    const isAlone = families.get(family)?.length === 1;
    addToGroup(members, isAlone ? `${index}` : classOf(tables, entry, { index, family }), index);
  });
  return [...members.values()].map((each) => {
    const [least, ...others] = each.sort((a, b) => compareOrdered(keys[a] ?? '', keys[b] ?? ''));
    return [least ?? unreachable('A class has members.'), ...others];
  });
};

/** Each entry in a class of its own, so nothing folds. */
export const classesApart: ClassesOf = ({ functions }) =>
  functions.map((_, index): FoldClass => [index]);

/** The class `entry`, of a family of several, is in: its family and shape, or one of its own where it can't fold. */
function classOf(
  tables: FoldTables,
  entry: UnfoldedFunction,
  { index, family }: { readonly index: FunctionId; readonly family: FunctionId },
): string {
  if (entry.kind === 'extern') {
    return tables.rebindable || entry.host !== undefined
      ? `${index}`
      : `${family}:${externShapeOf(entry)}`;
  }
  if (tables.unshared.has(index) || entry.instructions.some(({ kind }) => kind === 'rebound')) {
    return `${index}`;
  }
  const {
    name: _,
    body: __,
    fingerprint: ___,
    registers: ____,
    instructions,
    items,
    ...rest
  } = entry;
  const scope = { entry, types: tables.types };
  return `${family}:${encodeJson([rest, items?.length ?? 0])}${shapeOf(scope, instructions)}`;
}

function externShapeOf(entry: ExternFunction): string {
  const { name: _, body: __, parameters, result: ___, ...rest } = entry;
  return encodeJson([rest, parameters.length]);
}

/** `instructions`, run over `scope`'s registers, as code alike up to representation reads them. */
export function shapeOf(scope: MemberScope, instructions: readonly Instruction[]): string {
  const { entry, types } = scope;
  return encodeJson([
    entry.registers.map(({ type, borrowed }) => [representationOf(types, type), borrowed]),
    instructions.map((each) => blankedOf(each, scope)),
  ]);
}
