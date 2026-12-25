/**
 * How a call's result stands to the argument its summary relates it to (`ResultSource`), each
 * meaning the copy demands ask named once:
 *
 * - `holdsArgument`: the result holds the argument's own value inside (`[r]` of `wrap(r)`).
 * - a result that is the argument, a part of it, or something it reaches is the kept-twice rule's
 *   alone to ask (kept-twice/names.ts `isPartOfArgument`).
 * - `isReadOutOfArgument`: the argument still holds the result, as its own value or a part.
 *
 * Whether the two share a node is the `nodes` grain's question
 * (lifetimes/analysis/grains/nodes.ts `sharesArgumentNode`).
 */

import type { ResultSource } from '../lifetimes/summaries/value-sources.ts';

export function holdsArgument(source: ResultSource): boolean {
  return source.input.kind === 'parameter' && source.relation === 'reaches';
}

export function isReadOutOfArgument(source: ResultSource): boolean {
  return !source.items && source.relation !== 'movedFrom';
}
