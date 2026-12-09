/**
 * Placing written code: labels become the positions they are placed at, a jump to the label placed
 * right after it is left out, and a label jumped to but never placed is a bug in lowering.
 */

import { describe, expect, it } from 'vitest';
import { Unreachable } from '../../../foundation/structures/unreachable.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { type Label, placedCode, type Written } from './written-code.ts';

const span: AnchoredSpan = { segment: { kind: 'body' }, from: 0, to: 0 };
const label = (id: number): Label => ({ id });
const jump = (target: number): Written => ({ kind: 'jump', span, target });
const placed = (id: number): Written => ({ placed: label(id) });
const stopped: Written = { kind: 'stopped', span };

describe('placing written code', () => {
  it('leaves out a jump to a label placed right after it, with only labels between', () => {
    const { instructions } = placedCode([jump(1), placed(2), placed(1), stopped]);
    expect(instructions).toEqual([{ kind: 'stopped' }]);
  });

  it('keeps a jump over code, at the position its label is placed at', () => {
    const { instructions } = placedCode([jump(1), stopped, placed(1), stopped]);
    expect(instructions).toEqual([
      { kind: 'jump', target: 2 },
      { kind: 'stopped' },
      { kind: 'stopped' },
    ]);
  });

  it('refuses a label jumped to and never placed', () => {
    expect(() => placedCode([jump(1), stopped])).toThrow(Unreachable);
  });
});
