/**
 * A function writing a `using` clause is no start (§6.1, §17.3): no host provides its context, so a
 * whole build leaves it out, and naming it as a start is refused. A function without one beside it
 * stays a start.
 */

import { describe, expect, it } from 'vitest';
import { startKeys } from './starts.test-kit.ts';

const main = `fn plain(n: Int) -> Int: n
fn reads() using{g: Int} -> Int: g
struct Home { n: Int }
fn Home.read(h: Home) using{g: Int} -> Int: g + h.n
const withContext: fn(Int) using{g: Int} -> Int = fn(n) using{g: Int}: n + g
const without: fn(Int) -> Int = fn(n): n
`;

describe('a function with a context clause as a start', () => {
  it('is left out of a whole build, the functions beside it kept', async () => {
    const keys = await startKeys({ 'main.ista': main });
    expect(keys).toEqual(['/pkg/main.plain(Int)', '/pkg/main.without(Int)']);
  });

  it('is refused when a build names it', async () => {
    const refused = await startKeys({ 'main.ista': main }, '--start', 'reads');
    expect(typeof refused).toBe('string');
    const refusedStatic = await startKeys({ 'main.ista': main }, '--start', 'Home.read');
    expect(typeof refusedStatic).toBe('string');
  });
});
