/**
 * A pager (kit: Pagination): from a regular width, the range shown ("26–50 of 196") and the pages
 * around the current one with the first and last (‹ 1 … 4 5 6 … 8 ›); compact, Previous, "2 of 8",
 * Next. An unknown total shows the page alone, Next always open. `Pager` is what Table and List
 * draw for their own page.
 */

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from 'react-aria-components';
import { buttonClass } from '../../actions/button/button.tsx';
import { type Edited, uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { pagination } from './pagination.schema.ts';

/** How many pages show on each side of the current one. */
const AROUND = 1n;

/** The pages to offer, in order, `null` where some are left out. */
export function pagesAround(page: bigint, last: bigint): readonly (bigint | null)[] {
  const pages: (bigint | null)[] = [];
  for (let each = 1n; each <= last; each += 1n) {
    const near = each === 1n || each === last || (each >= page - AROUND && each <= page + AROUND);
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

export function Pager({
  page,
  pageSize,
  total,
}: {
  readonly page: Edited<bigint>;
  readonly pageSize: bigint;
  readonly total: bigint | null;
}) {
  const last = total === null ? null : (total + pageSize - 1n) / pageSize;
  const first = (page.value - 1n) * pageSize + 1n;
  const lastShown = first + pageSize - 1n;
  const to = (target: bigint) => () => page.edit(target);
  const previous = (
    <Button
      aria-label="Previous page"
      className={step}
      isDisabled={page.value <= 1n}
      onPress={to(page.value - 1n)}
    >
      <ChevronLeft aria-hidden="true" className="size-[1.1em]" />
      <span className="@regular:hidden">{WORDS.previous}</span>
    </Button>
  );
  const next = (
    <Button
      aria-label="Next page"
      className={step}
      isDisabled={last !== null && page.value >= last}
      onPress={to(page.value + 1n)}
    >
      <span className="@regular:hidden">{WORDS.next}</span>
      <ChevronRight aria-hidden="true" className="size-[1.1em]" />
    </Button>
  );
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2 text-ink-2 text-sm">
      <span className="hidden tabular-nums @regular:inline">
        {total === null
          ? `Page ${page.value}`
          : `${first}–${lastShown < total ? lastShown : total} of ${total}`}
      </span>
      <div className="flex w-full items-center justify-between gap-1 @regular:w-auto">
        {previous}
        <span className="tabular-nums @regular:hidden">
          {last === null ? `${page.value}` : `${page.value} of ${last}`}
        </span>
        {last === null ? null : (
          <span className="hidden items-center gap-1 @regular:flex">
            {pagesAround(page.value, last).map((each, index) =>
              each === null ? (
                <span className="px-1" key={`gap-${index}`}>
                  {WORDS.gap}
                </span>
              ) : (
                <Button
                  aria-current={each === page.value ? 'page' : false}
                  className={`min-w-8 tabular-nums ${each === page.value ? buttonClass('Secondary', 'Sm') : step}`}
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
