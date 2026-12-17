/**
 * `ista check` on the toolchain's own std sources, inside its checkout: each loads as its std
 * module (project/toolchain-files.ts), never a second time as a file of the project, so the std,
 * which its own tests keep clean (stdlib/std-modules.test.ts), checks without an error. Slow: it
 * checks every std module whole, and the std's own test modules beside them.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { toolchainFile } from '../../project/toolchain-files.ts';
import { ista } from '../cli.test-kit.ts';

describe('ista check in the std sources', () => {
  it('finds no error in a std module named', { timeout: longTestTimeout }, async () => {
    const { code, out } = await ista(toolchainFile(''), 'check', 'src/stdlib/time/time.ista');
    expect({ code, out }).toEqual({ code: 0, out: '' });
  });

  it('finds no error in every source of the std folder', { timeout: longTestTimeout }, async () => {
    // The std's own test modules call aliases (5146) to test them, so the check warns.
    const { code, out } = await ista(toolchainFile('src/stdlib'), 'check');
    expect({ code, errors: out.split('\n').filter((line) => line.includes(' error ')) }).toEqual({
      code: 0,
      errors: [],
    });
  });
});
