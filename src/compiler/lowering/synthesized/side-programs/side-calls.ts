/**
 * A side program's calls (definition/runs/side-programs.ts): each a closed call of a function, its
 * arguments values compile time computed, lowered as a start of its own taking nothing and giving
 * what the call gives, so the runner ends each on its own. The interface's leaves are the first
 * such calls, a codec writing each leaf (program-interface/constant-leaves.ts).
 *
 * - A call whose result a codec writes is listed with it, so its end carries its JSON, as the
 *   leaves' do; one whose result none writes (a function, a struct holding one: a constant's call,
 *   §5.1) is listed with no encoder, the one start a Definition lists without one, read in process
 *   by its value (definition/tables/index.ts `start`).
 */

import type { CodeFunction } from '../../../../definition/tables/functions.ts';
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

/** A closed call a side program runs. */
export interface SideCall {
  readonly callee: ClosedCall;
  readonly arguments: readonly SideArgument[];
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
    const encoder = outcomeCodecCall(checker, resultOfCall(lowering, call.callee));
    tables.startIndex(entry, { key, encoder, entry: tables.index(entry), runs: 'run' });
    return key;
  });
}
