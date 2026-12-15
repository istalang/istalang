/**
 * Producers agreeing in a constraint scope (open-agreement.ts): what is expected of them, where it
 * is known whole, is what they agree on, so the message for one that doesn't fit names it. Which
 * one is reported is a conformance test (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';

const id = 'fn id<T>(x: T) -> T: x';

/** The messages checking `function` beside `id` reports. */
function messagesOf(function_: string): readonly string[] {
  const text = [
    id,
    function_,
    "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
  ].join('\n');
  return diagnosedAt(stdProgramOf({ main: text }), 'main').diagnostics.map(
    ({ message }) => message,
  );
}

describe('branches with what is expected of them known', () => {
  it('word the one that doesn’t fit it against it', () => {
    expect(messagesOf('fn f(c: Bool) -> Int | String: if c: id(1) else: true')).toEqual([
      'Expected Int | String, found Bool.',
    ]);
  });
});
