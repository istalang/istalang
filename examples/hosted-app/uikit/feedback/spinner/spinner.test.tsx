/**
 * @vitest-environment happy-dom
 *
 * A spinner says what loads, or "Loading" to a screen reader when it has no label.
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

describe('a spinner', () => {
  it('says what loads, or Loading', () => {
    drawn({ _type: 'Spinner', label: 'Fetching requests', size: { _type: 'Sm' } });
    expect(screen.getByRole('status').textContent).toBe('Fetching requests');
    cleanup();
    drawn({ _type: 'Spinner', label: null, size: { _type: 'Md' } });
    expect(screen.getByRole('status').textContent).toBe('Loading');
  });
});
