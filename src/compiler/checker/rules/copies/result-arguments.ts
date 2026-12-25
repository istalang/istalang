/**
 * How a call's result stands to the argument its summary relates it to (`ResultSource`), as the
 * copy demands ask it of several files; a question one file asks alone sits there (cohesion):
 * kept-twice/names.ts `isPartOfArgument`, lifetimes/analysis/grains/nodes.ts `sharesArgumentNode`.
 *
 * - `holdsArgument`: the result holds the argument's own value inside (`[r]` of `wrap(r)`).
 * - `isReadOutOfArgument`: the argument still holds the result, as its own value or a part.
 */

import type { ResultSource } from '../lifetimes/summaries/value-sources.ts';

export function holdsArgument(source: ResultSource): boolean {
  return source.input.kind === 'parameter' && source.relation === 'reaches';
}

export function isReadOutOfArgument(source: ResultSource): boolean {
  return !source.items && source.relation !== 'movedFrom';
}
