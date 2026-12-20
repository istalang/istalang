/**
 * How a row's items spread along it (a Row, an actions row), one table each, as values/align owns
 * how text lines up. An actions row justifies only from the regular size class (compact stacks its
 * buttons), so its classes are written with that variant: Tailwind reads classes as written.
 */

import type { z } from 'zod';
import type { justify } from './justify.schema.ts';

export type Justify = z.output<typeof justify>['_type'];

export const justifies: Readonly<Record<Justify, string>> = {
  Start: 'justify-start',
  End: 'justify-end',
  Between: 'justify-between',
};

/** As `justifies`, from the regular size class on; Between pushes the first item to the start. */
export const justifiesFromRegular: Readonly<Record<Justify, string>> = {
  Start: '@regular:justify-start',
  End: '@regular:justify-end',
  Between: '@regular:justify-between @regular:[&>:first-child]:me-auto',
};
