/**
 * A conversion composing inside an array (§4.1, §8.1) seen from the host: the run commits, every
 * instance stays inspectable, and the value round-trips through JSON. What the program computes is
 * a conformance test (test/conformance/08-generics-and-traits/01-generics/).
 */

import { describe, expect, it } from 'vitest';
import { valueSemanticsWays } from '../golden/pipeline/index.ts';
import { programGives, programRunning } from '../main-runs.test-kit.ts';

describe('conversions composing inside types (§4.1, §5.2, §8.1, §6.4, §4.5)', () => {
  it('converts `Array<Int>` into `Array<Int?>`, persists across a commit, and round-trips through JSON', async () => {
    const decls = ['import * as json from "/std/json"', 'import * as time from "/std/time"'];
    const body = [
      'const ints: Array<Int> = [10, 20, 30]',
      'const opts: Array<Int?> = ints',
      'await time.delay(1ms)',
      'const text = json.stringify(opts)',
      'const decoded = match json.parse<Array<Int?>>(text):',
      '  case Ok(xs): (xs[0] ?? 0) + (xs[1] ?? 0) + (xs[2] ?? 0)',
      '  case Err(_): -1',
      '`${text}:${decoded}`',
    ].join('\n');
    // Crashing at every await reads each commit back, as the persisted value must read.
    const source = programRunning('String', body, ...decls);
    expect(await programGives(source, {}, valueSemanticsWays.crashingEveryAwait)).toBe(
      '[10,20,30]:60',
    );
  });
});
