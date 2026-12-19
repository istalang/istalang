/**
 * A pager (kit: Pagination): from a regular width, the range shown ("26–50 of 196") and a window
 * of three pages around the current one (at an end, the three there) with the first and last
 * (‹ 1 2 3 … 8 ›, ‹ 1 … 4 5 6 … 8 ›), ghost numbers with the current one filled; compact,
 * Previous, "2 of 8", Next in a row at the start. An unknown total shows the page alone, Next always
 * open. `Pager` is what Table and List draw for their own page.
 */

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from 'react-aria-components';
import { buttonClass } from '../../actions/button/button.tsx';
import { type Edited, uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { clamp } from '../../values/clamp.ts';
import { pagination } from './pagination.schema.ts';

/** How many pages show on each side of the current one. */
const AROUND = 1n;

/** The pages to offer, in order, `null` where some are left out: the first, the last, and a window
 * of `2 × AROUND + 1` pages holding `page`, kept whole at either end. */
export function pagesAround(page: bigint, last: bigint): readonly (bigint | null)[] {
  const pages: (bigint | null)[] = [];
  const from = clamp(page - AROUND, 1n, clamp(last - 2n * AROUND, 1n, null));
  const to = from + 2n * AROUND;
  for (let each = 1n; each <= last; each += 1n) {
    const near = each === 1n || each === last || (each >= from && each <= to);
    if (near) {
      pages.push(each);
    } else if (pages.at(-1) !== null) {
      pages.push(null);
    }
  }
  return pages;
}

const step = buttonClass('Ghost', 'Sm');

/** The pager's words. */
const WORDS = { previous: 'Previous', next: 'Next', gap: '…' };

/**
 * What a pager reads off what its view hands it, whatever that is: a page holds one item at least,
 * there is one page at least, and the page shown is within them (a view's page past the end shows as
 * the last); the range shown (`26–50 of 196`, `0 of 0` with nothing to page).
 */
function pagingOf(page: bigint, pageSize: bigint, total: bigint | null) {
  const size = clamp(pageSize, 1n, null);
  const counted = total === null ? 0n : clamp(total, 0n, null);
  const last = total === null ? null : (counted + size - 1n) / size || 1n;
  const current = clamp(page, 1n, last);
  const first = (current - 1n) * size + 1n;
  const end = first + size - 1n;
  let range = `Page ${current}`;
  if (total !== null) {
    const shownTo = clamp(end, null, counted);
    range = counted === 0n ? '0 of 0' : `${first}–${shownTo} of ${counted}`;
  }
  return { last, current, range };
}

export function Pager({
  page,
  pageSize,
  total,
}: {
  readonly page: Edited<bigint>;
  readonly pageSize: bigint;
  readonly total: bigint | null;
}) {
  const { last, current, range } = pagingOf(page.value, pageSize, total);
  const to = (target: bigint) => () => page.edit(target);
  const previous = (
    <Button
      aria-label="Previous page"
      className={step}
      isDisabled={current <= 1n}
      onPress={to(current - 1n)}
    >
      <ChevronLeft aria-hidden="true" className="size-[1.1em]" />
      <span className="@regular:hidden">{WORDS.previous}</span>
    </Button>
  );
  const next = (
    <Button
      aria-label="Next page"
      className={step}
      isDisabled={last !== null && current >= last}
      onPress={to(current + 1n)}
    >
      <span className="@regular:hidden">{WORDS.next}</span>
      <ChevronRight aria-hidden="true" className="size-[1.1em]" />
    </Button>
  );
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-ink-2 text-sm">
      <span className="hidden tabular-nums @regular:inline">{range}</span>
      <div className="flex items-center gap-1">
        {previous}
        <span className="px-2 tabular-nums @regular:hidden">
          {last === null ? `${current}` : `${current} of ${last}`}
        </span>
        {last === null ? null : (
          <span className="hidden items-center gap-1 @regular:flex">
            {pagesAround(current, last).map((each, index) =>
              each === null ? (
                <span className="min-w-8 text-center" key={`gap-${index}`}>
                  {WORDS.gap}
                </span>
              ) : (
                <Button
                  aria-current={each === current ? 'page' : false}
                  className={`${step} min-w-8 px-2 tabular-nums ${each === current ? 'bg-ink-1! text-canvas!' : ''}`}
                  key={String(each)}
                  onPress={to(each)}
                >
                  {String(each)}
                </Button>
              ),
            )}
          </span>
        )}
        {next}
      </div>
    </nav>
  );
}

export const paginationUi = uiOf(pagination, {
  view: ({ page, total, pageSize }) => <Pager page={page} pageSize={pageSize} total={total} />,
  text: readsAsNothing,
});
