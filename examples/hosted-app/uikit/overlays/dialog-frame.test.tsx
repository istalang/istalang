/**
 * @vitest-environment happy-dom
 *
 * The dialog frame as a person meets it: open, it shows its title, body and actions over the page,
 * the dialog a size-class box; its close button and Escape each call `onClose`; closed, nothing shows.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buttonChild } from '../drawing.test-kit.tsx';
import { SIZE_CLASS } from '../kit/styling/size-class.ts';
import { DialogFrame } from './dialog-frame.tsx';

afterEach(cleanup);

const ACTION = 'Reject';
const BODY = 'Body';

const dialog = (open: boolean, onClose = vi.fn()) => {
  render(
    <DialogFrame
      actions={[buttonChild(ACTION)]}
      description="Say why."
      onClose={onClose}
      open={open}
      size="Md"
      title="Reject the request?"
    >
      <p>{BODY}</p>
    </DialogFrame>,
  );
  return onClose;
};

describe('the dialog frame', () => {
  it('shows its title, description, body and actions, the dialog a size-class box', () => {
    dialog(true);
    const shown = screen.getByRole('dialog', { name: 'Reject the request?' });
    expect(shown.textContent).toContain('Say why.');
    expect(screen.getByRole('button', { name: ACTION })).toBeTruthy();
    expect(shown.classList.contains(SIZE_CLASS)).toBe(true);
    expect(shown.textContent).toContain(BODY);
  });

  it('calls onClose from its close button and from Escape', () => {
    const onClose = dialog(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows nothing while closed', () => {
    dialog(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
