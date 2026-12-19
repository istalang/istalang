/**
 * @vitest-environment happy-dom
 *
 * A tooltip over a part that takes no focus of its own (a Badge): made focusable for it, and shown
 * when focused from the keyboard; it reads as its hint beside what it holds.
 */

import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

const tooltip: Node = {
  _type: 'Tooltip',
  content: 'Waiting on finance',
  children: [{ _type: 'Badge', label: 'Held', tone: { _type: 'Warning' }, dot: true, icon: null }],
};

describe('a tooltip', () => {
  it('shows its hint when what it holds is focused from the keyboard', () => {
    drawn(tooltip);
    act(() => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      (screen.getByText('Held').closest('[tabindex]') as HTMLElement).focus();
    });
    expect(screen.getByRole('tooltip').textContent).toBe('Waiting on finance');
  });

  it('reads as its hint, then what it holds', () => {
    expect(textOf(tooltip)).toBe('(Waiting on finance) | [Held]');
  });
});
