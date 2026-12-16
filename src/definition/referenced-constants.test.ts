import { describe, expect, it } from 'vitest';
import { codeEntry, programOf } from './definition.test-kit.ts';
import { withReferencedConstants } from './referenced-constants.ts';
import type { RegisterEntry } from './tables/functions.ts';

const int: RegisterEntry = { type: { kind: 'primitive', name: 'Int' }, borrowed: false };

/** A program of one entry reading constant `read` among `constants`. */
function reading(read: number, constants: readonly (bigint | null)[]) {
  const entry = codeEntry(
    [int],
    [
      { kind: 'constant', dst: 0, constant: read },
      { kind: 'return', value: 0, releasing: [] },
    ],
  );
  return { ...programOf([entry]), constants: [...constants] };
}

describe('withReferencedConstants', () => {
  it('drops the constants nothing reads and renumbers the rest in order', () => {
    const pruned = withReferencedConstants(reading(2, [10n, 11n, 12n]));
    expect(pruned.constants).toEqual([12n]);
    expect(pruned.functions[0]).toMatchObject({
      instructions: [{ kind: 'constant', dst: 0, constant: 0 }, { kind: 'return' }],
    });
  });

  it('keeps a constant whose value is null', () => {
    expect(withReferencedConstants(reading(1, [10n, null])).constants).toEqual([null]);
  });

  it('gives a Definition referencing every constant back as it is', () => {
    const program = reading(0, [10n]);
    expect(withReferencedConstants(program)).toBe(program);
  });
});
