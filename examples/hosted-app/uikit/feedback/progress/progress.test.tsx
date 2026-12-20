/**
 * @vitest-environment happy-dom
 *
 * A progress bar: its label with the percentage, past 100 when over a limit (the bar itself never
 * past whole), and none while indeterminate.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

/** Past whole: over a limit. */
const OVER = 104n;
const PART = 40n;
const LIMIT = 100n;

const progress = (value: bigint | null): Node => ({
  _type: 'Progress',
  value,
  label: 'Budget',
  tone: { _type: value !== null && value > LIMIT ? 'Danger' : 'Neutral' },
});

describe('a progress bar', () => {
  it('shows its label and percentage, over a limit too, the bar never past whole', () => {
    const { container } = drawn(progress(OVER));
    expect(screen.getByRole('progressbar').textContent).toContain('104%');
    expect(container.innerHTML).toContain('width: 100%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('104%');
    expect(textOf(progress(PART))).toBe('Budget 40%');
  });

  it('shows no percentage while indeterminate', () => {
    drawn(progress(null));
    expect(screen.getByRole('progressbar').textContent).not.toContain('%');
    expect(textOf(progress(null))).toBe('Budget …');
  });
});
