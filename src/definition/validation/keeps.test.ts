/**
 * The keep verifier (keeps.ts) over code written by hand: a `park` keeps exactly what its code goes
 * on to need, a let-go of an empty register asking for nothing, each by a key of its own, and no two
 * parks of an entry stand at one site.
 */

import { describe, expect, it } from 'vitest';
import type { Instruction } from '../instructions/instruction.ts';
import type { Register } from '../operands.ts';
import { keepIssues } from './keeps.ts';
import { handWrittenEntry } from './ownership.test-kit.ts';

/** A park at `site` keeping `kept`, each named `r<n>`, resumed into the `Unit` in 3. */
function park(site: string, kept: readonly Register[]): Instruction {
  return {
    kind: 'park',
    dst: 3,
    stop: 0,
    site,
    keeps: kept.map((register) => ({ register, key: `r${String(register)}` })),
  };
}

/** Writes the counted value in 1, parks keeping `kept`, runs `read`, then returns what it resumed with. */
function parkedBefore(read: readonly Instruction[], kept: readonly Register[]): Instruction[] {
  return [
    { kind: 'tuple', dst: 1, elements: [] },
    park('@0-1', kept),
    ...read,
    { kind: 'return', value: 3, releasing: [] },
  ];
}

describe('a park', () => {
  it('keeps what its code reads after it', () => {
    const code = handWrittenEntry(parkedBefore([{ kind: 'letGo', registers: [1] }], [1]));
    expect(keepIssues(code)).toEqual([]);
  });

  it('is refused keeping less or more than its code needs', () => {
    const fewer = handWrittenEntry(parkedBefore([{ kind: 'letGo', registers: [1] }], []));
    const more = handWrittenEntry(parkedBefore([], [1]));
    expect(keepIssues(fewer)).toEqual([
      'the park at 1 (@0-1) keeps r[], its code goes on to need r[1].',
    ]);
    expect(keepIssues(more)).toEqual([
      'the park at 1 (@0-1) keeps r[1], its code goes on to need r[].',
    ]);
  });

  it('keeps nothing a let-go finds empty on every path', () => {
    const code = handWrittenEntry([
      park('@0-1', []),
      { kind: 'letGo', registers: [1] },
      { kind: 'return', value: 3, releasing: [] },
    ]);
    expect(keepIssues(code)).toEqual([]);
  });

  it('is refused naming two registers alike, or standing where another does', () => {
    const named = handWrittenEntry([
      { kind: 'tuple', dst: 1, elements: [] },
      {
        kind: 'park',
        dst: 3,
        stop: 0,
        site: '@0-1',
        keeps: [
          { register: 0, key: 'same' },
          { register: 1, key: 'same' },
        ],
      },
      { kind: 'letGo', registers: [1] },
      park('@0-1', [0]),
      { kind: 'return', value: 3, releasing: [] },
    ]);
    expect(keepIssues(named)).toEqual([
      'the park at 1 (@0-1) keeps two registers by same.',
      'the park at 3 (@0-1) shares its site with another park.',
    ]);
  });
});
