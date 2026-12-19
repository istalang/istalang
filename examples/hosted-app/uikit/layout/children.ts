/** What the kit's containers share: their nested components drawn in order, and reading as nothing. */

import type { z } from 'zod';
import type { Child } from '../kit/ui.ts';
import type { align } from '../values/align/align.schema.ts';
import type { size } from '../values/size/size.schema.ts';

/** Nested components, in order. */
export const elementsOf = (children: readonly Child[]) => children.map(({ element }) => element);

/** What a container reads as: nothing, its children reading for themselves. */
export const readsAsNothing = () => '';

/** A container's gap, from the one size scale (8, 16, 24). */
export const gaps: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'gap-2',
  Md: 'gap-4',
  Lg: 'gap-6',
};

/** How a container lines its children up across it. */
export const crossAligns: Readonly<Record<z.output<typeof align>['_type'], string>> = {
  Start: 'items-start',
  Center: 'items-center',
  End: 'items-end',
  Stretch: 'items-stretch',
  Baseline: 'items-baseline',
};
