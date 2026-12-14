/**
 * Which registers a let-go finds empty (empty-registers.ts) over code
 * written by hand; the corpus sweep holds it to the ownership verifier's states over every program.
 */

import { describe, expect, it } from 'vitest';
import type { CodeFunction } from '../tables/functions.ts';
import { handWrittenEntry } from '../validation/ownership.test-kit.ts';
import { emptyBefore as emptyIn } from './empty-registers.ts';
import { owningIn } from './forward.ts';

/** `emptyBefore` over `code`, as its types (none: a tuple counted, a `Unit` plain) say what owns. */
const emptyBefore = (code: CodeFunction) => emptyIn(code, owningIn(code, []));

describe('what a register holds where a let-go finds it (`emptyBefore`)', () => {
  it('is empty after a move out of it or a let-go of it, and not where one path still owns it', () => {
    const code = handWrittenEntry([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'branch', condition: 0, whenTrue: 3, whenFalse: 5 },
      { kind: 'letGo', registers: [2] },
      { kind: 'jump', target: 5 },
      { kind: 'letGo', registers: [1, 2] },
      { kind: 'return', value: 3, releasing: [1, 2] },
    ]);
    const empty = emptyBefore(code);
    expect([empty(1, 1), empty(2, 2), empty(4, 2), empty(5, 2), empty(6, 1), empty(6, 2)]).toEqual([
      false,
      false,
      true,
      false,
      true,
      true,
    ]);
  });

  it('owns what a conditional write found only where it jumps, and calls no non-owning register empty', () => {
    const code = handWrittenEntry([
      { kind: 'contextConstant', dst: 1, name: 'seen', target: 2 },
      { kind: 'return', value: 3, releasing: [1] },
      { kind: 'letGo', registers: [1] },
      { kind: 'return', value: 3, releasing: [] },
    ]);
    const empty = emptyBefore(code);
    expect([empty(1, 1), empty(2, 1), empty(3, 1), empty(0, 0), empty(1, 3)]).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
  });

  it('calls nothing empty where no path reaches', () => {
    const code = handWrittenEntry([
      { kind: 'return', value: 3, releasing: [] },
      { kind: 'letGo', registers: [1] },
    ]);
    expect(emptyBefore(code)(1, 1)).toBe(false);
  });
});
