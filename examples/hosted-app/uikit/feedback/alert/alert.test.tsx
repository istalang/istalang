/**
 * @vitest-environment happy-dom
 *
 * An alert as a person meets it: its title and text in its tone, its action pressed at its slot's
 * path, a close button only when the view can dismiss it, pressed at `/dismiss`; a danger one is
 * announced at once.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, textNode } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

const alert = (over: Partial<Extract<Node, { _type: 'Alert' }>> = {}): Node => ({
  _type: 'Alert',
  title: 'Budget almost spent',
  tone: { _type: 'Warning' },
  action: [button('Review')],
  dismiss: null,
  children: [textNode('92% of this quarter is used.')],
  ...over,
});

describe('an alert', () => {
  it('shows its title and text, announced, and reads as its title', () => {
    drawn(alert());
    expect(screen.getByRole('alert').textContent).toContain('92% of this quarter is used.');
    expect(textOf(alert())).toBe('! Budget almost spent | <Review> | 92% of this quarter is used.');
  });

  it('presses its action at its slot path', () => {
    const { press } = drawn(alert());
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(press.mock.calls).toEqual([['/action/0/press']]);
  });

  it('has a close button only when it can be dismissed', () => {
    drawn(alert());
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    cleanup();
    const { press } = drawn(alert({ dismiss: true, tone: { _type: 'Info' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(press.mock.calls).toEqual([['/dismiss']]);
    expect(screen.getByRole('status')).toBeTruthy();
  });
});
