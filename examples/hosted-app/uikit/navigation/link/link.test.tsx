/**
 * @vitest-environment happy-dom
 *
 * A link: an `href` it goes to (an external one in a new tab), or a press it hands on at its path.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const link = (over: Partial<Extract<Node, { _type: 'Link' }>>): Node => ({
  _type: 'Link',
  text: 'Policy',
  href: null,
  press: null,
  external: false,
  ...over,
});

describe('a link', () => {
  it('goes to its href, an external one in a new tab', () => {
    drawn(link({ href: 'https://example.org/policy', external: true }));
    const shown = screen.getByRole('link', { name: 'Policy' });
    expect(shown.getAttribute('href')).toBe('https://example.org/policy');
    expect(shown.getAttribute('target')).toBe('_blank');
  });

  it('hands on its press at its path', () => {
    const { press } = drawn(link({ press: true }));
    fireEvent.click(screen.getByText('Policy'));
    expect(press.mock.calls).toEqual([['/press']]);
  });
});
