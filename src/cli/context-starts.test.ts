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

// A host gives a start's context `none` for each field (§6.1, §17.3), and `__caller` its key: a
// context, written or inferred, is no obstacle where `none` stands for every field.
const inferred = `fn reads() using{g: Int} -> Int: g
fn label() using{name: String?} -> String: name ?? "anon"
fn who() -> Caller?: __caller
fn plain(n: Int) -> Int: n
fn needs(n: Int) -> Int: reads() + n
fn needsThrough(n: Int) -> Int: needs(n)
fn mutual(n: Int) -> Int: if n == 0: reads() else: mutualOther(n - 1)
fn mutualOther(n: Int) -> Int: mutual(n)
fn cut(n: Int) -> Int: Using{g: 1} { needs(n) }
fn optional(n: Int) -> String: label() + String(n)
fn optionalWritten(n: Int) using{name: String?} -> String: name ?? String(n)
fn caller(n: Int) -> Caller?: who()
fn bothNeeds(n: Int) -> String: label() + String(reads() + n)
const optionalLambda: fn(Int) -> String = fn(n): label()
`;

describe('a function whose context is inferred, or written with fields none stands for, as a start', () => {
  it('is a start where none stands for every field of its context', async () => {
    const keys = await startKeys({ 'main.ista': inferred });
    expect(keys).toEqual(
      expect.arrayContaining([
        '/pkg/main.plain(Int)',
        '/pkg/main.cut(Int)',
        '/pkg/main.optional(Int)',
        '/pkg/main.optionalWritten(Int)',
        '/pkg/main.caller(Int)',
        '/pkg/main.optionalLambda(Int)',
      ]),
    );
  });

  it('is left out where its calls need a field none cannot stand for, through any call', async () => {
    const keys = await startKeys({ 'main.ista': inferred });
    expect(typeof keys).not.toBe('string');
    for (const left of ['needs', 'needsThrough', 'mutual', 'mutualOther', 'bothNeeds']) {
      expect(keys).not.toContainEqual(expect.stringContaining(`main.${left}(`));
    }
  });

  it('is refused by name where its calls need a field none cannot stand for', async () => {
    expect(typeof (await startKeys({ 'main.ista': inferred }, '--start', 'needsThrough'))).toBe(
      'string',
    );
    expect(typeof (await startKeys({ 'main.ista': inferred }, '--start', 'mutual'))).toBe('string');
  });
});
