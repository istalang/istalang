/**
 * An alignment as text lines up (a text, a table's cells): Stretch justifies, Baseline is the start.
 * One table, so a text and a cell line up alike; a table adds tabular figures to an end column on
 * its own (its numbers line up by digit).
 */

import type { z } from 'zod';
import type { align } from './align.schema.ts';

export const textAligns: Readonly<Record<z.output<typeof align>['_type'], string>> = {
  Start: 'text-start',
  Center: 'text-center',
  End: 'text-end',
  Stretch: 'text-justify',
  Baseline: 'text-start',
};
