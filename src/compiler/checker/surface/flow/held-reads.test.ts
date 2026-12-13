/**
 * Which reads hold their value (held-reads.ts), with lowering's facts: a read of a `&` parameter
 * holds where code may run between the read and its use, a release that may dispose included.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { bodyOf } from '../../../syntax/tree/index.ts';
import { checkProgram } from '../../check.ts';
import { heldReads, readFactsOf } from './held-reads.ts';

/** How many reads of `subject`, whose parameters are all `&`, hold their value. */
function heldCountOf(source: string): number {
  const program = stdProgramOf({ main: source });
  const checker = checkProgram(program);
  const tree = program.modules.get(idOf('main'))?.tree;
  const subject = tree?.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'subject',
  );
  const block = tree === undefined || subject === undefined ? undefined : bodyOf(tree, subject);
  const checked = subject === undefined ? undefined : checker.bodyOf(subject);
  if (block === undefined || checked === undefined) {
    throw new Error('The subject was never checked.');
  }
  const flow = checked.flowOf(block, checker);
  return heldReads(flow, readFactsOf(flow, checker, new Set(flow.parameters))).size;
}

describe('a read of a & parameter', () => {
  it('holds nothing across a header that only reads a variable, whose release ends nothing', () => {
    expect(
      heldCountOf(`fn subject(xs: &Array<Int>, c: &Bool, n: &Int, m: &Int) -> (Array<Int>, Int):
  (xs, if c: n else: m)`),
    ).toBe(0);
  });

  it('holds its value across a block whose end releases a variable, which may dispose', () => {
    expect(
      heldCountOf(`fn subject(xs: &Array<Int>) -> (Array<Int>, Int):
  (xs, { const k = [1]; 5 })`),
    ).toBe(1);
  });
});
