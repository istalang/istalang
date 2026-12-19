/**
 * @vitest-environment happy-dom
 *
 * An actions row: past its overflow the rest of its buttons fold into More, never a primary one,
 * More coming first; a folded button, opened from More, still hands on its press at its path.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button } from '../drawing.test-kit.tsx';
import type { Child } from '../kit/ui.ts';
import { ActionsRow, foldedOf } from './actions-row.tsx';
import { buttonUi } from './button/button.tsx';

afterEach(cleanup);

/** The most buttons, and the largest overflow, a generated row has. */
const MOST_BUTTONS = 8;
const LARGEST_OVERFLOW = 5;

/** A drawn button child, primary or not, pressing `press`. */
const child = (label: string, primary: boolean, press = vi.fn()): Child => {
  const node = button(label, { variant: { _type: primary ? 'Primary' : 'Secondary' } });
  const drawnProps = {
    ...(node as Extract<typeof node, { _type: 'Button' }>),
    press,
  };
  return { path: `/${label}`, node, element: buttonUi.view(drawnProps) };
};

describe('an actions row', () => {
  it('shows every primary and the first `overflow` of the others, folding the rest', () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { maxLength: MOST_BUTTONS }),
        fc.nat(LARGEST_OVERFLOW),
        (primaries, overflow) => {
          const buttons = primaries.map((primary, index) => child(`b${index}`, primary));
          const { shown, folded } = foldedOf(buttons, overflow);
          const others = buttons.filter((_, index) => !primaries[index]);
          expect(shown).toEqual(
            buttons.filter((each, index) => primaries[index] || others.indexOf(each) < overflow),
          );
          expect(folded).toEqual(others.slice(overflow));
        },
      ),
    );
  });

  it('opens its folded buttons from More, which comes first, and they still press', () => {
    const cancelled = vi.fn();
    render(
      <ActionsRow
        buttons={[child('Delete', false), child('Cancel', false, cancelled), child('Save', true)]}
        overflow={1}
      />,
    );
    const shown = screen
      .getAllByRole('button')
      .map((each) => each.getAttribute('aria-label') ?? each.textContent);
    expect(shown).toEqual(['More', 'Delete', 'Save']);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
