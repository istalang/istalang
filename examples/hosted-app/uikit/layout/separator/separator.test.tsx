/**
 * @vitest-environment happy-dom
 *
 * A separator: announced as one, its label on the line, vertical when told.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

const separator = (label: string | null, vertical = false): Node => ({
  _type: 'Separator',
  label,
  orientation: { _type: vertical ? 'Vertical' : 'Horizontal' },
});

describe('a separator', () => {
  it('is a separator, with its label on the line', () => {
    drawn(separator('or'));
    expect(screen.getAllByRole('separator').length).toBeGreaterThan(0);
    expect(screen.getByText('or')).toBeTruthy();
    expect(textOf(separator('or'))).toBe('— or —');
  });

  it('is vertical when told', () => {
    drawn(separator(null, true));
    expect(screen.getByRole('separator').getAttribute('aria-orientation')).toBe('vertical');
  });
});
