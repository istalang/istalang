/**
 * The types written type nodes resolve to (types/written/), each an entry of its own, so a node is
 * resolved once per revision, and a later revision takes it over where what it read answers alike.
 */

import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { sameNormalFormSpelled } from '../parts/spellings.ts';
import type { Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import { resolveTypeNode } from './resolve-type.ts';

/** Each written type node's type, by the module it is written in. */
export type ResolvedTypes = EntryTable<CheckerNote, TypeNode, Type, ModuleId>;

/** The table of the types `checker`'s written type nodes resolve to. */
export function resolvedTypesOf(checker: CheckerContext): ResolvedTypes {
  return checker.entries.table({
    name: 'resolved types',
    compute: (node, module) => resolveTypeNode(checker, module, node),
    equal: sameNormalFormSpelled,
    // A cycle entered at a written node before the declaration it reaches, or a node read while
    // its declaration's bound needs it: the declaration's table reports the cycle, so the node
    // answers the error type and says nothing more (`Self.Child.Child`, `S["a"]` in `S`'s bound).
    cyclic: { standIn: () => errorType, dropsMemberNotes: true },
  });
}
