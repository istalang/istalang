/** Iterations as checked: what a loop or comprehension iterates, the passes of a field loop, and the collection a comprehension builds. */

import type { Comprehension, Spread } from '../../../syntax/expressions/collections/index.ts';
import type { For } from '../../../syntax/statements/loops.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { Type } from '../../types/type/index.ts';
import type { FieldPassType } from '../passes/passes.ts';

/** A construct that runs over an iterable (§8.4): a `for`, a comprehension, or a spread. */
export type Iteration = For | Comprehension | Spread;

/**
 * What a collection literal builds: an `Array`, a `Map`, or a value of another declared type (§3.3).
 */
export type CollectionForm = 'array' | 'map' | 'declared';

/**
 * How an iteration over `item`s runs (§8.2): through the cursor its `iterate` call gives, or, for
 * a spread of the collection its literal builds, an array or a `Map`, copied whole.
 */
export interface IterationForm {
  readonly kind: 'cursor' | 'copied';
  readonly item: Type;
}

/** A field loop's pass as checked: its key and value, and the body as the pass reads it. */
export interface FieldPass extends FieldPassType {
  readonly body: CheckedBody;
}
