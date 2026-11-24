/**
 * Whether a fit changes a value's own shape (§6.2), apart from fitting itself (index.ts), since only
 * choosing among overloads asks it (§6.3): one taking every argument as it is beats one reshaping.
 */

import type { Fit } from './index.ts';

/**
 * Whether `fit` changes a value's own shape, as a call taking it as it is wouldn't (§6.2): made
 * async, a one-element tuple and its element, a nominal struct's value as its shape, its parts
 * converted (§8.1), or a product split by its union part.
 */
export function reshapes(fit: Fit): boolean {
  return reshapingKinds.has(fit.conversion.kind);
}

const reshapingKinds: ReadonlySet<Fit['conversion']['kind']> = new Set([
  'numeric',
  'async',
  'tupled',
  'untupled',
  'shape',
  'parts',
  'split',
  // An instance decides how the value converts, so it may reshape it.
  'undecided',
]);
