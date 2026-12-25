/**
 * How a call's result stands to the argument its summary relates it to (`ResultSource`), each
 * meaning the copy demands ask named once:
 *
 * - `holdsArgument`: the result holds the argument's own value inside (`[r]` of `wrap(r)`).
 * - `isPartOfArgument`: the result is the argument, a part of it, or something it reaches
 *   (`x` of `id(x)`, `s.xs` of a getter, `rows[0]`): never said which.
 * - `isReadOutOfArgument`: the argument still holds the result, as its own value or a part.
 *
 * Whether the two share a node is the `nodes` grain's question
 * (lifetimes/analysis/grains/nodes.ts `sharesArgumentNode`).
 */

import type { ResultSource } from '../lifetimes/summaries/value-sources.ts';

export function holdsArgument(source: ResultSource): boolean {
  return source.input.kind === 'parameter' && source.relation === 'reaches';
}

export function isPartOfArgument(source: ResultSource): boolean {
  return (
    source.input.kind === 'parameter' &&
    !source.items &&
    (source.relation === 'reachedBy' || source.relation === 'aliases')
  );
}

export function isReadOutOfArgument(source: ResultSource): boolean {
  return !source.items && source.relation !== 'movedFrom';
}
