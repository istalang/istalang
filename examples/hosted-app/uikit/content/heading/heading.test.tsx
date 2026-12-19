/**
 * @vitest-environment happy-dom
 *
 * A heading: the level it is given as that level's heading, any `Int` drawn as the nearest of 1–3,
 * read as text with as many `#` as its level.
 */

import { cleanup, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';

afterEach(cleanup);

/** The deepest level the scale holds. */
const DEEPEST = 3;

const heading = (level: bigint): Node => ({ _type: 'Heading', text: 'Totals', level });

describe('a heading', () => {
  it('is a heading of its level, the nearest of 1–3, and reads with as many #', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -2n, max: 7n }), (given) => {
        const level = Math.min(Math.max(Number(given), 1), DEEPEST);
        drawn(heading(given));
        expect(screen.getByRole('heading', { level }).textContent).toBe('Totals');
        expect(textOf(heading(given))).toBe(`${'#'.repeat(level)} Totals`);
        cleanup();
      }),
    );
  });
});
