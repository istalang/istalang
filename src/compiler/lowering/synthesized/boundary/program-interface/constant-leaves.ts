/**
 * The build's own program writing the leaves of the constants a program's interface exports
 * (constant-export.ts): one start, taking nothing, giving every leaf as one tuple, so the tuple's
 * codec, which writes each element by its own type's codec, writes each leaf's JSON as a host
 * would read it, and `ista build` runs it once; a lone leaf is given alone, since a tuple has two
 * elements or more (§4.5). It is lowered beside the module it describes,
 * never into it.
 */

import type { CodeFunction } from '../../../../../definition/tables/functions.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { tupleType } from '../../../../checker/types/type/tuples.ts';
import type { Lowering } from '../../../context.ts';
import { constantValue } from '../../../tables/constants.ts';
import type { EntryOf } from '../../../tables/entries.ts';
import { SynthesizedCode } from '../../index.ts';
import { outcomeCodecCall } from '../codec-calls.ts';
import type { ConstantLeaf, LeavesAnchor } from './constant-export.ts';

/** The key the build starts its leaves by. */
export const constantLeavesKey = 'constant leaves';

/** The type of the leaves' tuple; a lone leaf's own, as it is given alone. */
function leavesType(leaves: readonly ConstantLeaf[]) {
  const [only] = leaves;
  return leaves.length === 1 && only !== undefined
    ? only.type
    : tupleType(leaves.map(({ type }) => type));
}

/** The entry giving `leaves` as one tuple. */
export function constantLeavesEntry(
  lowering: Lowering,
  { anchor, leaves }: EntryOf<'constantLeaves'>,
): CodeFunction {
  const { tables } = lowering;
  const code = new SynthesizedCode(lowering, anchor.span, {
    parameters: [],
    result: tables.types.reference(leavesType(leaves)),
    mode: 'simple',
  });
  const values = leaves.map(({ form, type }) => code.constant(constantValue(code, form), type));
  code.return(values.length === 1 ? (values[0] ?? unreachable('One leaf.')) : code.tuple(values));
  return code.entry(tables.declarationHeader(anchor));
}

/** Lists the entry giving `leaves`, standing at `anchor`, as the start keyed `constantLeavesKey`. */
export function listConstantLeaves(
  lowering: Lowering,
  anchor: LeavesAnchor,
  leaves: readonly ConstantLeaf[],
): void {
  const entry = { kind: 'constantLeaves', anchor, leaves } as const;
  const encoder =
    outcomeCodecCall(lowering.checker, leavesType(leaves)) ??
    unreachable('Every leaf has a codec, so their tuple has one.');
  lowering.tables.startIndex(entry, {
    key: constantLeavesKey,
    encoder,
    entry: lowering.tables.index(entry),
    runs: 'run',
  });
}
