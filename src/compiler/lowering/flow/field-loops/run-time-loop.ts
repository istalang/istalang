/**
 * A field loop run at run time (index.ts), written over its first pass's code: a counter, 0 where
 * the loop is gone into, which the code reads its pass's items by, and a test before each pass
 * whether passes are left.
 *
 * - **Code before the loop goes to where the first pass begins**, its leading labels, so the counter
 *   starts there; going on from where the first pass ends lets go of what its registers own,
 *   counts, and goes back to the test.
 * - **A comprehension's struct** (comprehensions.ts) is made before the test, none of its fields
 *   set, and each pass's part stored into its field where the pass ends.
 */

import type { Register } from '../../../../definition/operands.ts';
import type { SlotRead } from '../../../../definition/tables/dictionaries.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { intType } from '../../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { FunctionContext } from '../../context.ts';
import { boolType } from '../../functions/code/code-writer.ts';
import type { Label, Written } from '../../functions/code/written-code.ts';
import type { PassItem } from '../../tables/folding/sharing.ts';
import { type AlignedPasses, sharedPasses } from './aligned.ts';
import type { Comprehension } from './comprehensions.ts';

/**
 * Writes the loop run at run time over the passes `aligned`, building `comprehension` if given: the
 * register holding its struct once the loop is done.
 */
export function writeRunTimeLoop(
  context: FunctionContext,
  aligned: AlignedPasses,
  comprehension: Comprehension | undefined,
): Register | undefined {
  const { code, tables } = context;
  const [body = unreachable('A loop has passes.')] = aligned.passes;
  const span = spanOf(body);
  const entries = leadingLabels(body);
  code.append(entries);
  const counter = context.constant(0n, intType, span);
  const byPass = (items: readonly PassItem[]): SlotRead => ({
    kind: 'slot',
    slot: code.ownSlot({ kind: 'passes', items: [...items] }),
    pass: counter,
  });
  const count = context.constant(BigInt(aligned.passes.length), intType, span);
  const struct = comprehension === undefined ? undefined : code.allocate(comprehension.type);
  if (struct !== undefined) {
    code.emit({ kind: 'blankStruct', span, dst: struct });
  }
  const test = code.newLabel();
  code.place(test);
  const { left, past } = passesLeft(context, { counter, count }, span);
  const shared = sharedPasses(aligned, {
    members: aligned.members.map((member) => ({ ...member, index: undefined })),
    instanceOf: (entry) => ({ kind: 'entry', function: entry }),
    slot: byPass,
    alike: () => false,
    // Whether the program makes instances isn't known until every entry is lowered.
    typesCells: true,
  });
  code.append(shared.slice(entries.length));
  if (struct !== undefined && comprehension !== undefined) {
    const field = byPass(comprehension.fields.map((each) => ({ kind: 'field', field: each })));
    code.emit({
      kind: 'store',
      span,
      place: { root: { kind: 'register', register: struct }, path: [{ kind: 'field', field }] },
      value: code.take(comprehension.part, span),
    });
  }
  code.letGo(aligned.owns[0] ?? [], span);
  const one = context.constant(1n, intType, span);
  const counted = code.allocate(tables.types.reference(intType));
  code.emit({ kind: 'primitive', span, dst: counted, op: 'intAdd', operands: [counter, one] });
  code.letGo([counter, one], span);
  code.emit({ kind: 'move', span, dst: counter, src: code.take(counted, span) });
  code.jump(test, span);
  code.place(past);
  code.letGo([left, counter, count], span);
  return struct;
}

/**
 * Goes on into the pass `counter` counts while it is less than `count`, else to `past`: `left`
 * holds which, let go of on the way in, and past.
 */
function passesLeft(
  { code, tables }: FunctionContext,
  { counter, count }: { readonly counter: Register; readonly count: Register },
  span: AnchoredSpan,
): { readonly left: Register; readonly past: Label } {
  const comparison = code.allocate(tables.types.reference(intType));
  code.emit({
    kind: 'primitive',
    span,
    dst: comparison,
    op: 'intCompare',
    operands: [counter, count],
  });
  const left = code.allocate(boolType);
  code.emit({ kind: 'order', span, dst: left, comparison, relation: 'less' });
  code.letGo([comparison], span);
  const again = code.newLabel();
  const past = code.newLabel();
  code.branch(left, again, past, span);
  code.place(again);
  code.letGo([left], span);
  return { left, past };
}

/** The labels the first pass's code begins with, which code before the loop may go to. */
export function leadingLabels(body: readonly Written[]): readonly Written[] {
  const first = body.findIndex((each) => !('placed' in each));
  return body.slice(0, first < 0 ? body.length : first);
}

/** Where the loop's own code stands: at its first pass's first instruction. */
function spanOf(body: readonly Written[]): AnchoredSpan {
  const instruction = body.find((each) => !('placed' in each));
  return instruction !== undefined && !('placed' in instruction)
    ? instruction.span
    : unreachable('A pass runs some instruction.');
}
