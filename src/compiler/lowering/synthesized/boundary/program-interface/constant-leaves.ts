/**
 * The build's own program writing the leaves of the values a program's interface exports
 * (constant-export.ts): one start, taking nothing, giving an array of each leaf's JSON as its codec
 * writes it (its type's, or its field's own), which `ista build` runs once. An array of `Json` is
 * its own JSON, so the run's outcome is the leaves' JSON in order, whatever their count. It is
 * lowered beside the module it describes, never into it.
 */

import type { CodeFunction } from '../../../../../definition/tables/functions.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { closeCall } from '../../../calls/closed-calls.ts';
import type { Lowering } from '../../../context.ts';
import { constantValue } from '../../../tables/constants.ts';
import type { EntryOf } from '../../../tables/entries.ts';
import { SynthesizedCode } from '../../index.ts';
import { codecCall, outcomeCodecCall } from '../codec-calls.ts';
import { jsonOf } from '../host-externs.ts';
import type { ConstantLeaf } from './constant-export.ts';

/** The key the build starts its leaves by. */
export const constantLeavesKey = 'constant leaves';

/** A declaration the leaves' program stands at, for its traces: the first value exported. */
export type LeavesAnchor = EntryOf<'constantLeaves'>['anchor'];

/** The type of the leaves' JSON, in order. */
function leavesType(lowering: Lowering) {
  const { checker } = lowering;
  return (
    checker.wellKnownType(wellKnown.array, [jsonOf(checker)]) ??
    unreachable('The prelude has arrays.')
  );
}

/** The entry giving each of `leaves` as its codec writes it. */
export function constantLeavesEntry(
  lowering: Lowering,
  { anchor, leaves }: EntryOf<'constantLeaves'>,
): CodeFunction {
  const { checker, tables } = lowering;
  const type = leavesType(lowering);
  const code = new SynthesizedCode(lowering, anchor.span, {
    parameters: [],
    result: tables.types.reference(type),
    mode: 'simple',
  });
  const written = leaves.map((leaf: ConstantLeaf) => {
    // A leaf's type is as written, which picks its codec; its register's is laid out.
    const value = code.constant(
      constantValue(code, leaf.form),
      tables.declared.concrete(leaf.type),
    );
    const write =
      leaf.codec === undefined
        ? codecCall(checker, undefined, leaf.type, 'write')
        : closeCall(leaf.codec, undefined, checker);
    return code.call(write, [value]);
  });
  code.return(code.array(written, type));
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
    outcomeCodecCall(lowering.checker, leavesType(lowering)) ??
    unreachable('An array of Json is written as itself.');
  lowering.tables.startIndex(entry, {
    key: constantLeavesKey,
    encoder,
    entry: lowering.tables.index(entry),
    runs: 'run',
  });
}
