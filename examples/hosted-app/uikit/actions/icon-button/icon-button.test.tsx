/**
 * @vitest-environment happy-dom
 *
 * An icon button: named by its label, which shows as its tooltip on focus, and handing on its press
 * at its path; with no press, the trigger of the menu it sits in.
 */

import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, menuItem } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const iconButton = (press: true | null = true): Node => ({
  _type: 'IconButton',
  icon: { _type: 'Pencil' },
  label: 'Edit',
  press,
  variant: { _type: 'Ghost' },
  size: { _type: 'Md' },
  disabled: false,
});

describe('an icon button', () => {
  it('is named by its label and hands on its press at its path', () => {
    const { press } = drawn(iconButton());
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(press.mock.calls).toEqual([['/press']]);
  });

  it('shows its label as a tooltip when focused from the keyboard', () => {
    drawn(iconButton());
    act(() => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      screen.getByRole('button', { name: 'Edit' }).focus();
    });
    expect(screen.getByRole('tooltip').textContent).toBe('Edit');
  });

  it('opens the menu it triggers, with no press of its own', () => {
    const { press } = drawn({
      _type: 'Menu',
      trigger: [iconButton(null)],
      align: { _type: 'End' },
      items: [menuItem('Rename')],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(press).not.toHaveBeenCalled();
  });
});
