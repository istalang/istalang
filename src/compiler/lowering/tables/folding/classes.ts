/**
 * Fold classes: the instances of one function whose lowered code is equal but for what a
 * dictionary can hold (operands.ts), each class to become one shared entry.
 *
 * - **A family** is the entries one source function was lowered to, which share a body
 *   (`bodyOf`); only its members are compared.
 * - **Every entry is in one class,** of one where it folds with no other.
 * - **A shape** is an entry with its name and `body` left out, each register by its
 *   representation and whether it borrows, and each instruction with its foldable operands
 *   blanked: a fold never changes how a value is held.
 * - **Refined by closures:** members of a class make closures of one class, so a closure the shared
 *   entry makes is of one entry, its dictionary differing at most. Refining runs until no class
 *   splits.
 * - **Compared as canonical text** (`encodeJson`), keys in order, so how lowering spelled an
 *   instruction never splits a class. An integer and a float print alike, which only annotations
 *   hold as values, the same in every instance of a declaration.
 * - **Left out:** an entry called with no closure (`unshared`: a start, what the purpose names), and
 *   one a test may rebind (`rebound`), whose binding names its own entry.
 */

import { encodeJson } from '../../../../definition/formats/codec.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import {
  bodyOf,
  type CodeFunction,
  type FunctionDefinition,
} from '../../../../definition/tables/functions.ts';
import { representationOf } from '../../../../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../../../../definition/tables/types.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { addToGroup } from '../../../../foundation/structures/groups.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { blankedOf, type MemberScope } from './operands.ts';

/** What finding classes reads of the tables lowering finished. */
interface FoldTables {
  readonly functions: readonly FunctionDefinition[];
  readonly types: readonly TypeDefinition[];
  /** Each function's spelled key, by index. */
  readonly keys: readonly string[];
  /** The entries run with no closure, which can't read a dictionary. */
  readonly unshared: ReadonlySet<FunctionId>;
}

/** A class's members by key, the least first: the entry they share. */
export type FoldClass = readonly [FunctionId, ...FunctionId[]];

/** How entries are classed: every entry in one class. */
export type ClassesOf = (tables: FoldTables) => readonly FoldClass[];

/** Each entry's class, of the entries whose code differs only in what a dictionary holds. */
export const foldClasses: ClassesOf = (tables) => {
  const { functions, keys } = tables;
  let classes = numbered(functions.map((entry, index) => initialClass(tables, entry, index)));
  for (;;) {
    const current = classes;
    const refined = numbered(
      current.map((own, index) => refinedClass(functions[index], own, current)),
    );
    if (distinct(refined) === distinct(current)) {
      break;
    }
    classes = refined;
  }
  const members = new Map<number, FunctionId[]>();
  classes.forEach((own, index) => {
    addToGroup(members, own, index);
  });
  return [...members.values()].map((each) => {
    const [least, ...others] = each.sort((a, b) => compareOrdered(keys[a] ?? '', keys[b] ?? ''));
    return [least ?? unreachable('A class has members.'), ...others];
  });
};

/** Each entry in a class of its own, so nothing folds. */
export const classesApart: ClassesOf = ({ functions }) =>
  functions.map((_, index): FoldClass => [index]);

/** The class `entry` starts in: its family and shape, or one of its own where it can't fold. */
function initialClass(tables: FoldTables, entry: FunctionDefinition, index: FunctionId): string {
  if (
    entry.kind !== 'code' ||
    tables.unshared.has(index) ||
    entry.instructions.some(({ kind }) => kind === 'rebound')
  ) {
    return `${index}`;
  }
  return `${bodyOf(tables.functions, index)}:${shapeOf({ entry, types: tables.types })}`;
}

/** Class `own`, told apart by the classes of the entries the closures of `entry` are of. */
function refinedClass(
  entry: FunctionDefinition | undefined,
  own: number,
  classes: readonly number[],
): string {
  const made =
    entry?.kind === 'code'
      ? entry.instructions.flatMap((each) =>
          each.kind === 'closure' ? [classes[each.function]] : [],
        )
      : [];
  return [own, ...made].join(':');
}

/** Each class by a number of its own, one per distinct text. */
function numbered(classes: readonly string[]): readonly number[] {
  const numbers = new Map<string, number>();
  return classes.map((each) => memo(numbers, each, () => numbers.size));
}

function distinct(classes: readonly number[]): number {
  return new Set(classes).size;
}

function shapeOf(scope: MemberScope & { readonly entry: CodeFunction }): string {
  const { name: _, body: __, registers, instructions, ...rest } = scope.entry;
  return encodeJson([
    rest,
    registers.map(({ type, borrowed }) => [representationOf(scope.types, type), borrowed]),
    instructions.map((each) => blankedOf(each, scope)),
  ]);
}
