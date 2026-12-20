/**
 * @vitest-environment happy-dom
 *
 * Steps: the current one, named by its value, marked (as failed too), "Step n of m" for a narrow box,
 * and a finished step pressed going back to it, by its value, only when steps may be revisited.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';
import { optionOf } from '../../values/option/option.test-kit.ts';

afterEach(cleanup);

const DETAILS = /Details/u;
const SEND = /Send/u;

const steps = (revisit: boolean, failed = false): Node => ({
  _type: 'Steps',
  steps: [optionOf('details', 'Details'), optionOf('items', 'Items'), optionOf('send', 'Send')],
  current: 'items',
  failed,
  revisit: revisit ? 'items' : null,
});

describe('steps', () => {
  it('marks the current step and reads where it is', () => {
    drawn(steps(false));
    const current = document.querySelector('[aria-current="step"]');
    expect(current?.textContent).toContain('Items');
    expect(screen.getByText('Step 2 of 3')).toBeTruthy();
    expect(textOf(steps(false))).toBe('Step 2 of 3: Items');
  });

  it('keeps the current step marked while failed, and fills the narrow bar to it', () => {
    const { container } = drawn(steps(false, true));
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Items');
    expect(container.innerHTML).toContain('width: 66.');
  });

  it('goes back to a finished step only when it may be revisited', () => {
    drawn(steps(false));
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    const { edit } = drawn(steps(true, true));
    fireEvent.click(screen.getByRole('button', { name: DETAILS }));
    expect(edit.mock.calls).toEqual([['/revisit', 'details']]);
    expect(screen.queryByRole('button', { name: SEND })).toBeNull();
  });
});
