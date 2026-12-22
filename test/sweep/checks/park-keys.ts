/**
 * What a `park` stands at and keeps, by key, is the program's own meaning: a program lowered and
 * left unoptimized names every park's site and every register it keeps as the optimized program the
 * compiler gives does (src/compiler/lowering/functions/code/keep-keys.ts), however the optimizer
 * renamed, merged or dropped the registers. A snapshot written by one build is read by the other by
 * these keys. Entries are paired by their durable keys (`functionKeys`); an entry the optimizer
 * removed has no optimized twin, and what the row holds is each park of an entry both have.
 */

import { expect } from 'vitest';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { type Check, compiledOf, heldNamingItsFile, reloweredOf } from '../swept.ts';
import { unoptimizing } from './optimizing.ts';

/** Each code entry's parks, as `site keeps <keys>`, by the entry's key digest. */
function parksByEntry(definition: Definition): ReadonlyMap<string, readonly string[]> {
  const parks = new Map<string, readonly string[]>();
  definition.functions.forEach((entry, index) => {
    if (entry.kind !== 'code') {
      return;
    }
    const key = definition.functionKeys[index];
    expect(key, `${entry.name} has a function key`).toBeDefined();
    const spelled = entry.instructions
      .flatMap((each) =>
        each.kind === 'park'
          ? [
              `${each.site} keeps ${each.keeps
                .map(({ key: kept }) => kept)
                .toSorted()
                .join(' ')}`,
            ]
          : [],
      )
      .toSorted();
    parks.set(String(key), spelled);
  });
  return parks;
}

const keyedAlike = (
  _: undefined,
  { subject }: { readonly subject: Parameters<typeof compiledOf>[0] },
) =>
  heldNamingItsFile(subject, (each) => {
    const optimized = parksByEntry(compiledOf(each).definition);
    const unoptimized = parksByEntry(reloweredOf(each, unoptimizing));
    let parks = 0;
    for (const [key, spelled] of optimized) {
      const before = unoptimized.get(key);
      expect(before, `entry ${key} is missing unoptimized`).toBeDefined();
      expect(spelled).toEqual(before);
      parks += spelled.length;
    }
    return parks;
  });

export const parkKeys: Check = { holds: { stating: keyedAlike, example: keyedAlike } };
