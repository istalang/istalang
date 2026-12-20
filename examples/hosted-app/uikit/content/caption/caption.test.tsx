/**
 * @vitest-environment happy-dom
 *
 * A caption: its text as written, drawn in capitals by its style alone (so it reads, and is read
 * aloud, as written).
 */

import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

describe('a caption', () => {
  it('keeps its text as written, capitals coming from its style', () => {
    drawn({ _type: 'Caption', text: 'Step two' });
    const shown = screen.getByText('Step two');
    expect(shown.classList.contains('uppercase')).toBe(true);
    expect(textOf({ _type: 'Caption', text: 'Step two' })).toBe('Step two');
  });
});
