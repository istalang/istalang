/**
 * A path's view (react-aria's Breadcrumbs): its crumbs in a row, separated, the last the current
 * page; compact, only the parent, as a back link.
 */

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { readsAsNothing } from '../../layout/children.ts';
import { breadcrumbs } from './breadcrumbs.schema.ts';

export const breadcrumbsUi = uiOf(breadcrumbs, {
  view: ({ children }) => {
    const parent = children.at(-2);
    return (
      <nav aria-label="Breadcrumbs" className={SIZE_CLASS}>
        {parent === undefined ? null : (
          <span className="flex items-center gap-1 text-sm @regular:hidden">
            <ChevronLeft aria-hidden="true" className="size-4 text-ink-3" />
            {parent.element}
          </span>
        )}
        <ol className="hidden flex-wrap items-center gap-1 text-sm @regular:flex">
          {children.map((child, index) => (
            <li
              aria-current={index === children.length - 1 ? 'page' : undefined}
              className="flex items-center gap-1"
              key={child.path}
            >
              {index === 0 ? null : (
                <ChevronRight aria-hidden="true" className="size-4 text-ink-3 rtl:rotate-180" />
              )}
              {child.element}
            </li>
          ))}
        </ol>
      </nav>
    );
  },
  text: readsAsNothing,
});
