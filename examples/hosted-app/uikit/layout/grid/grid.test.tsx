/**
 * @vitest-environment happy-dom
 *
 * A grid: as many columns as it is given when wide, at most 2 when regular, 1 when compact, any
 * `Int` it is given drawn as the nearest of 1–4; each cell a size-class container; a child whose
 * span is Full taking the whole row.
 */

import { cleanup } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, frame, numberInput } from '../../drawing.test-kit.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';

afterEach(cleanup);

/** The most columns the kit's scale holds. */
const MOST = 4;

const grid = (columns: bigint, children: readonly Node[] = [button('One')]): Node => ({
  _type: 'Grid',
  columns,
  gap: { _type: 'Md' },
  children,
});

/** The grid's own box: the first element drawn. */
const gridBox = (node: Node) => drawn(node).container.firstElementChild as Element;

/** How many columns `box` shows at each size class: compact, regular, wide. */
const columnsOf = (box: Element) => {
  const classes = [...box.classList];
  const at = (prefix: string) =>
    Number(
      classes
        .find((each) => each.startsWith(`${prefix}grid-cols-`))
        ?.split('-')
        .at(-1),
    );
  const compact = at('');
  const regular = at('@regular:') || compact;
  return [compact, regular, at('@wide:') || regular];
};

describe('a grid', () => {
  it('shows its columns when wide, at most 2 when regular, 1 when compact', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -2n, max: 9n }), (given) => {
        const most = Math.min(Math.max(Number(given), 1), MOST);
        expect(columnsOf(gridBox(grid(given)))).toEqual([1, Math.min(most, 2), most]);
        cleanup();
      }),
    );
  });

  it('makes each cell a size-class container, a Full span taking the whole row', () => {
    const box = gridBox(
      grid(BigInt(MOST), [button('One'), numberInput({ span: { ...frame.span, _type: 'Full' } })]),
    );
    const [cell, wide] = [...box.children];
    expect(cell?.classList.contains(SIZE_CLASS)).toBe(true);
    expect(cell?.classList.contains('col-span-full')).toBe(false);
    expect(wide?.classList.contains('col-span-full')).toBe(true);
  });
});
