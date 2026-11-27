/** Slash literals are the std's ordinary Regex struct, including in constants, after encoding,
 * and with a different Regex in lexical scope. */
import { expect, it } from 'vitest';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';

it('constructs a persistent regex constant through the standard type identity', async () => {
  const text = `struct Regex { unrelated: Int }
const prefix = /^ab/i
const flagged = /x/si
live async fn main() -> Bool:
  const same = prefix == /^ab/i
  same and flagged == /x/is and flagged.pattern == "(?is)x" and prefix.test("ABc") and /[/]/.replaceAll("a/b", "!") == "a!b"`;
  expect(await startToEnd(testRuntime(), compiledEncoded(text))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});
