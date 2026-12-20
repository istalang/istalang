/**
 * @vitest-environment happy-dom
 *
 * A `when`: what is there when it first draws doesn't animate in; a child it starts to show grows in
 * from nothing; a child it stops showing stays drawn while it shrinks out, then goes; each child
 * moves in a box of its own.
 */

import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn } from '../../drawing.test-kit.tsx';
import { instantMotion } from '../../kit/styling/motion.test-kit.ts';

instantMotion();

afterEach(cleanup);

/** How faint a child starting to grow in is: motion starts an opacity of 0 just above it. */
const NEARLY_NONE = 0.01;

const when = (children: readonly Node[]): Node => ({
  _type: 'When',
  shown: children.length > 0,
  children,
});

/** The boxes a `when` moves its children in, in order. */
const boxesOf = (container: HTMLElement) => [...container.children] as HTMLElement[];

describe('a when', () => {
  it('draws what it holds at first as it is, without growing it in', () => {
    const { container } = drawn(when([button('One')]));
    const [box] = boxesOf(container);
    expect(box?.textContent).toBe('One');
    expect(box?.style.opacity).not.toBe('0');
    expect(box?.style.height).not.toBe('0px');
  });

  it('grows in a child it starts to show, from nothing', () => {
    const { container, redraw } = drawn(when([]));
    redraw(when([button('One')]));
    const [box] = boxesOf(container);
    expect(box?.textContent).toBe('One');
    expect(Number(box?.style.opacity)).toBeLessThan(NEARLY_NONE);
    expect(box?.style.height).toBe('0px');
  });

  it('keeps a child it stops showing drawn while it shrinks out, then drops it', async () => {
    const { container, redraw } = drawn(when([button('One')]));
    redraw(when([]));
    expect(boxesOf(container).map((box) => box.textContent)).toEqual(['One']);
    await waitFor(() => expect(boxesOf(container)).toEqual([]));
  });

  it('moves each child in a box of its own', () => {
    const { container } = drawn(when([button('One'), button('Two')]));
    expect(boxesOf(container).map((box) => box.textContent)).toEqual(['One', 'Two']);
  });
});
