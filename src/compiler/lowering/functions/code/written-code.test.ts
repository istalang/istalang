/**
 * Placing written code: labels become the positions they are placed at, every jump kept, and a label
 * jumped to but never placed is a bug in lowering. Dropped
 * code is left out where code is read, nested drops included, and the registers left are renumbered
 * in order, a read of a dropped one being a bug in lowering.
 */

import { describe, expect, it } from 'vitest';
import { Unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { handMadeSpan } from '../../../syntax/tree/tree.test-kit.ts';
import { DroppedCode, type Label, placedCode, type Written } from './written-code.ts';

const span: AnchoredSpan = handMadeSpan(0);
const label = (id: number): Label => ({ id });
const jump = (target: number): Written => ({ kind: 'jump', span, target });
const placed = (id: number): Written => ({ placed: label(id) });
const stopped: Written = { kind: 'stopped', span };

describe('placing written code', () => {
  it('keeps a jump to a label placed right after it, for the optimizer to delete', () => {
    const { instructions } = placedCode([jump(1), placed(2), placed(1), stopped]);
    expect(instructions).toEqual([{ kind: 'jump', target: 1 }, { kind: 'stopped' }]);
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

const code: readonly Written[] = Array.from({ length: 8 }, (_, id) => ({ placed: { id } }));
const ids = (written: readonly Written[]) =>
  written.map((each) => ('placed' in each ? each.placed.id : each.kind));

describe('dropped code', () => {
  it('leaves out each range dropped, one enclosing another too, read whole or in part', () => {
    const dropped = new DroppedCode();
    dropped.add({ from: 2, to: 3 }, []);
    dropped.add({ from: 1, to: 4 }, []);
    dropped.add({ from: 6, to: 7 }, []);
    expect(ids(dropped.kept(code))).toEqual([0, 4, 5, 7]);
    expect(ids(dropped.kept(code, { from: 3, to: 7 }))).toEqual([4, 5]);
  });

  it('renumbers the registers left in order and refuses a dropped one read', () => {
    const dropped = new DroppedCode();
    dropped.add({ from: 0, to: 0 }, [1, 3]);
    const { left, renumbered } = dropped.registersLeft(['a', 'b', 'c', 'd', 'e']);
    expect(left).toEqual(['a', 'c', 'e']);
    expect([0, 2, 4].map(renumbered)).toEqual([0, 1, 2]);
    expect(dropped.has(3)).toBe(true);
    expect(() => renumbered(3)).toThrow(Unreachable);
  });
});
