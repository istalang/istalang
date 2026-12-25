/**
 * Lowering's own net under the expansion rule (5111): a build lowers only a program the rule
 * passed, so these lower one it would refuse, as a cycle the rule has no edge for would arrive.
 */

import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkProgram } from '../../../checker/wiring/program/program-checking.ts';
import { mainOf } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { lowerStarts } from '../../lower.ts';

/** What the guard's refusal says: the function, and the rule that should have refused it. */
const namesEndless = /'endless'.*5111/su;

/** Lowers `main` as written, whatever its check reports. */
function loweredUnchecked(main: string): unknown {
  const program = stdProgramOf({ main });
  const entry = mainOf(program, idOf('main')) ?? unreachable('The program has no main.');
  return lowerStarts(checkProgram(program), entry).definition;
}

describe('an instantiation the expansion rule missed', () => {
  it('is refused by name where its type arguments nest without end', () => {
    const endless = `fn endless<T>(x: T) -> Int: endless([x])
live async fn main() -> Int: endless(1)
`;
    expect(() => loweredUnchecked(endless)).toThrow(/'endless'.*5111/su);
  });

  it('lowers a recursion over one instance, and types nested as deep as code writes them', () => {
    const finite = `fn count<T>(x: T, n: Int) -> Int: if n == 0: 0 else: 1 + count(x, n - 1)
live async fn main() -> Int: count([[[[[[[[1]]]]]]]], 3)
`;
    expect(() => loweredUnchecked(finite)).not.toThrow();
  });
});
