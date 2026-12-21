/**
 * A side program's calls (definition/runs/side-programs.ts): each a closed call of a function, its
 * arguments values compile time computed, lowered as a start of its own taking nothing and giving
 * what the call gives, so the runner ends each on its own. The interface's leaves are the first
 * such calls, a codec writing each leaf (program-interface/constant-leaves.ts).
 *
 * - A call says what its caller reads of it (`SideReading`): its JSON, which its result's codec
 *   writes as its start's encoder, as the leaves' do; or its value, read in process, as a
 *   constant's call's is (§5.1), whose start lists no encoder, the one start a Definition lists
 *   without one (definition/tables/index.ts `start`), so no codec runs, whatever its result.
 */

import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { ConstantForm } from '../../../checker/surface/declared/constants/constant-form.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { ConstantDeclaration } from '../../../syntax/declarations/index.ts';
import { type ClosedCall, resultOfCall } from '../../calls/closed-calls.ts';
import type { Lowering } from '../../context.ts';
import { constantValue } from '../../tables/constants.ts';
import type { EntryOf } from '../../tables/entries.ts';
import { outcomeCodecCall } from '../boundary/codec-calls.ts';
import { SynthesizedCode } from '../index.ts';

/** An argument of a side call: the value compile time computed, of the type it is written as. */
interface SideArgument {
  readonly form: ConstantForm;
  readonly type: Type;
}

/** What a side call's caller reads of it: the JSON its result's codec writes, or its value. */
export type SideReading = 'json' | 'value';

/** A closed call a side program runs. */
export interface SideCall {
  readonly callee: ClosedCall;
  readonly arguments: readonly SideArgument[];
  readonly reads: SideReading;
}

/** The declaration a side program's calls stand at, for their traces. */
export type SideAnchor = ConstantDeclaration | FunctionDeclaration;

/** What a side program runs: its calls, each a start, standing at `anchor`. */
export interface SideRequest {
  readonly anchor: SideAnchor;
  readonly calls: readonly SideCall[];
}

/** The entry giving what its call gives. */
export function sideCallEntry(
  lowering: Lowering,
  { anchor, call }: EntryOf<'sideCall'>,
): CodeFunction {
  const { tables } = lowering;
  const code = new SynthesizedCode(lowering, anchor.span, {
    parameters: [],
    result: tables.types.reference(resultOfCall(lowering, call.callee)),
    mode: 'simple',
  });
  // An argument's type is as written, which picks its callee; its register's is laid out.
  const values = call.arguments.map(({ form, type }) =>
    code.constant(constantValue(code, form), tables.declared.concrete(type)),
  );
  code.return(code.call(call.callee, values));
  return code.entry(tables.declarationHeader(anchor));
}

/** Lists each of `request`'s calls as a start of its own; their keys, in order. */
export function listSideCalls(
  lowering: Lowering,
  { anchor, calls }: SideRequest,
): readonly string[] {
  const { checker, tables } = lowering;
  return calls.map((call, index) => {
    const key = `side call ${index}`;
    const entry = { kind: 'sideCall', anchor, call, key } as const;
    const encoder =
      call.reads === 'value'
        ? undefined
        : (outcomeCodecCall(checker, resultOfCall(lowering, call.callee)) ??
          unreachable('A side call read as JSON gives what no codec writes.'));
    tables.startIndex(entry, { key, encoder, entry: tables.index(entry), runs: 'run' });
    return key;
  });
}
