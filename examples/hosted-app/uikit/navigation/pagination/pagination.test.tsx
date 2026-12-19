/**
 * @vitest-environment happy-dom
 *
 * A pager: the pages it offers (the first, the last, those beside the current one, a gap for the
 * rest), and a step or a page pressed handing on the page it goes to at the page's path, never past
 * either end.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { drawn } from '../../drawing.test-kit.tsx';
import { pagesAround } from './pagination.tsx';

afterEach(cleanup);

/** The most pages a generated pager has. */
const MOST_PAGES = 60;
/** 196 items, 25 a page: 8 pages. */
const TOTAL = 196n;
const PAGE_SIZE = 25n;
const LAST = 8n;
/** A range running from 1 to 0, which no pager says. */
const NOTHING_RANGE = /1–0/u;

describe('the pages a pager offers', () => {
  it('holds the first, the last and the current page in order, a gap standing for the rest', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MOST_PAGES }), fc.nat(MOST_PAGES), (last, at) => {
        const page = BigInt((at % last) + 1);
        const offered = pagesAround(page, BigInt(last));
        const numbers = offered.filter((each) => each !== null);
        expect(numbers).toContain(1n);
        expect(numbers).toContain(BigInt(last));
        expect(numbers).toContain(page);
        expect(numbers).toEqual([...numbers].sort((a, b) => Number(a - b)));
        const afterGaps = offered.flatMap((each, index) =>
          each === null ? [offered[index + 1]] : [],
        );
        expect(afterGaps).not.toContain(null);
        expect(afterGaps).not.toContain(undefined);
      }),
    );
  });
});

describe('a pager', () => {
  const pager = (page: bigint) =>
    drawn({ _type: 'Pagination', page, total: TOTAL, pageSize: PAGE_SIZE });

  it('hands on the page a step or a page pressed goes to', () => {
    const second = 2n;
    const { edit } = pager(second);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    fireEvent.click(screen.getByRole('button', { name: String(LAST) }));
    expect(edit.mock.calls).toEqual([
      ['/page', second + 1n],
      ['/page', LAST],
    ]);
    expect(screen.getByText('26–50 of 196')).toBeTruthy();
  });

  it('goes past neither end', () => {
    pager(1n);
    expect(screen.getByRole('button', { name: 'Previous page' }).hasAttribute('disabled')).toBe(
      true,
    );
    cleanup();
    pager(LAST);
    expect(screen.getByRole('button', { name: 'Next page' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('a pager over what a view can hand it', () => {
  it('draws without throwing when a page holds no item', () => {
    expect(() => drawn({ _type: 'Pagination', page: 1n, total: 10n, pageSize: 0n })).not.toThrow();
  });

  it('never reads a range that ends before it starts, even with nothing to page', () => {
    drawn({ _type: 'Pagination', page: 1n, total: 0n, pageSize: PAGE_SIZE });
    expect(screen.getByRole('navigation').textContent).not.toMatch(NOTHING_RANGE);
  });
});
