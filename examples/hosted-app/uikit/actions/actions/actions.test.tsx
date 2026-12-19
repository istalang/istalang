/**
 * @vitest-environment happy-dom
 *
 * Actions as a view draws them: its buttons in the kit's actions row, past its overflow folding into
 * More (never the primary), each still handing on its press at its path.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { button, drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

describe('actions', () => {
  it('folds its buttons past its overflow into More, never the primary', () => {
    const { press } = drawn({
      _type: 'Actions',
      justify: { _type: 'Between' },
      overflow: 1n,
      children: [
        button('Delete'),
        button('Cancel'),
        button('Save', { variant: { _type: 'Primary' } }),
      ],
    });
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(press.mock.calls).toEqual([['/children/1/press']]);
  });
});
