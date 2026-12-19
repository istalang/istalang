/**
 * @vitest-environment happy-dom
 *
 * Code: inline in its text, or a block keeping its lines (a `pre`, scrolling sideways).
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const SOURCE = 'let days = 3\nsend(days)';

describe('code', () => {
  it('is inline unless a block, which keeps its lines', () => {
    drawn({ _type: 'Code', text: 'days', block: false });
    expect(screen.getByText('days').closest('pre')).toBeNull();
    cleanup();
    const { container } = drawn({ _type: 'Code', text: SOURCE, block: true });
    expect(container.querySelector('pre')?.textContent).toBe(SOURCE);
  });
});
