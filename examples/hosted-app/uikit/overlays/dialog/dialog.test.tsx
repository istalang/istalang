/**
 * @vitest-environment happy-dom
 *
 * A dialog bound to its view: open while its state holds, closed by its close button handing on false;
 * closed, it shows nothing and reads as nothing of its own.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, textNode } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const dialog = (open: boolean): Node => ({
  _type: 'Dialog',
  title: 'Reject the request?',
  open,
  description: null,
  size: { _type: 'Md' },
  actions: [button('Reject')],
  children: [textNode('Say why.')],
});

describe('a dialog', () => {
  it('shows while open, and hands on false when closed', () => {
    const { edit, press } = drawn(dialog(true));
    expect(screen.getByRole('dialog', { name: 'Reject the request?' }).textContent).toContain(
      'Say why.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(press.mock.calls).toEqual([['/actions/0/press']]);
    expect(edit.mock.calls).toEqual([['/open', false]]);
  });

  it('hands on false when Escape is pressed, as its close button does', () => {
    const { edit } = drawn(dialog(true));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(edit.mock.calls).toEqual([['/open', false]]);
  });

  it('shows nothing while closed', () => {
    drawn(dialog(false));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
