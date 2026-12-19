/** What the kit's containers share: their children drawn in order, and reading as nothing. */

import type { Child } from '../kit/ui.ts';

/** A container's children, in order. */
export const elementsOf = (children: readonly Child[]) => children.map(({ element }) => element);

/** What a container reads as: nothing, its children reading for themselves. */
export const readsAsNothing = () => '';
