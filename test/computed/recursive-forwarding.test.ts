/**
 * A recursive alias whose body is another alias of its group, written as one or reached through a
 * type `match`, is that alias (§4.6): it closes to the same recursive type, never to one with the
 * error type where its own use stands. That it checks and runs as that type is a conformance test
 * (test/conformance/04-types/06-type-aliases/).
 */

import { describe, expect, it } from 'vitest';
import { compareWrittenTypes } from '../written-types.test-kit.ts';
import { sameComputedType } from './computed.test-kit.ts';

const tree = 'type Tree = Int | Array<Tree>';

describe('a recursive alias forwarding to another of its group', () => {
  it.each([
    ['written as that alias', ['type A = B', 'type B = Int | Array<A>']],
    [
      'reached through a type match',
      ['type Id<T> = match T:', '  case _: T', 'type A = Id<B>', 'type B = Int | Array<A>'],
    ],
    [
      'reached through a type match given itself',
      ['type Wrap<T> = match T:', '  case _: Int | Array<T>', 'type A = Wrap<A>'],
    ],
  ])('is that alias, %s', (_case, declarations) => {
    expect(compareWrittenTypes('A', 'Tree', [tree, ...declarations])).toEqual(sameComputedType);
  });
});
