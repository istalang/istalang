/**
 * What a future settles with stays related to what its call was given after that ends: a block's
 * constant given as an argument, or captured by the closure called, is gone where the future is
 * awaited, yet the value awaited is still it.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from '../../lifetimes.test-kit.ts';

const nodes = `from '/std/time' import * as time
shared struct Node { next: Node? = none }
fn dispose(self: Node): ()
ista async fn later(saved: Node) -> Node: {
  await time.delay(1s)
  saved
}
`;
const line = (main: string, text: string) => main.slice(0, main.indexOf(text)).split('\n').length;

describe("a future's value, awaited after what its call was given ended", () => {
  it.each([
    ['an argument', 'later(saved)'],
    [
      'a capture',
      'const job = ista async fn() -> Node: {\n      await time.delay(1s)\n      saved\n    }\n    job()',
    ],
  ])('is still what the call was given as %s', (_, call) => {
    const main = `${nodes}ista async fn subject():
  const target = new Node{}
  const pending = {
    const saved = target
    ${call}
  }
  const got = await pending
  target->next = got
`;
    expect(findingsIn(main)).toEqual([`${line(main, 'target->next = got')}:write`]);
  });
});
