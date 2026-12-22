/**
 * Every instance of every program has a fingerprint, the same in the optimized program the compiler
 * gives and in the one lowered and left unoptimized (docs/arch/definition.md, "Fingerprints"), so a
 * frame a debug build persisted resumes in a release build. An instance the optimizer removed has
 * no optimized twin.
 */

import { expect } from 'vitest';
import { persistedFingerprints } from '../../../src/compiler/lowering/tables/instances/entry-keys.test-kit.ts';
import { type Check, compiledOf, heldNamingItsFile, reloweredOf } from '../swept.ts';
import { unoptimizing } from './optimizing.ts';

const fingerprintedAlike = (
  _: undefined,
  { subject }: { readonly subject: Parameters<typeof compiledOf>[0] },
) =>
  heldNamingItsFile(subject, (each) => {
    const optimized = persistedFingerprints(compiledOf(each).definition);
    const unoptimized = persistedFingerprints(reloweredOf(each, unoptimizing));
    for (const [key, fingerprint] of optimized) {
      expect(unoptimized.get(key), `instance ${String(key)}`).toBe(fingerprint);
    }
    return optimized.size;
  });

export const fingerprints: Check = {
  holds: { stating: fingerprintedAlike, example: fingerprintedAlike },
};
