/**
 * A recursive type `match` use is a recursive type like any other (§4.6,
 * docs/work/done/proposals/p5-equi-recursive-identity.md, stage 2): closed through the one constructor,
 * it is matched as what it unfolds to, and read as the associated type it was written through. That
 * it is one type with a recursive alias of its structure, and checks and runs, is a conformance
 * test (test/conformance/04-types/06-type-aliases/).
 */

import { describe, expect, it } from 'vitest';
import { compareWrittenTypes, hoverCodeAt } from '../written-types.test-kit.ts';
import { sameComputedType } from './computed.test-kit.ts';

describe('a recursive type `match` use', () => {
  it('matches a recursive type as what it unfolds to, as a subject and as a pattern', () => {
    const declarations = [
      'type Tree = { n: Int, kids: Array<Tree> }',
      'type Rose = Array<Rose>',
      'type IdOf<X> = match X:',
      '  case { n: infer K }: K',
      '  case _: String',
      'type ItemOf<X> = match X:',
      '  case Array<infer T>: T',
      '  case _: String',
      'type IsTree<X> = match X:',
      '  case Tree: "tree"',
      '  case _: "other"',
    ];
    expect(compareWrittenTypes('IdOf<Tree>', 'Int', declarations)).toEqual(sameComputedType);
    expect(compareWrittenTypes('ItemOf<Rose>', 'Rose', declarations)).toEqual(sameComputedType);
    expect(
      compareWrittenTypes('IsTree<{ n: Int, kids: Array<Tree> }>', '"tree"', declarations),
    ).toEqual(sameComputedType);
    expect(compareWrittenTypes('IsTree<{ n: Int }>', '"other"', declarations)).toEqual(
      sameComputedType,
    );
  });

  it('reads, inside itself too, as the associated type it was written through', () => {
    const model = [
      'trait Node:',
      '  type Data',
      'struct Field<T>:',
      '  value: T?',
      '  type Data = T',
      'struct List<R: Node>:',
      '  rows: Array<R>',
      '  type Data = Array<R.Data>',
      'struct Group<S: { [_]: Node }>:',
      '  fields: S',
      '  type Data = match S:',
      '    case _: { [F in keyof(S)]: S[F].Data }',
      'struct Category:',
      '  name: Field<String>',
      '  children: List<Group<Category>>',
    ];
    const hover = (read: string) =>
      hoverCodeAt(...model, 'fn f(d: Group<Category>.Data):', `  const ‸a = ${read}`, '  _ = a');
    expect(hover('d')).toEqual(['(variable) a: Group<Category>.Data']);
    expect(hover('d.children')).toEqual(['(variable) a: Array<Group<Category>.Data>']);
    expect(hover('d.children[0]')).toEqual(['(variable) a: Group<Category>.Data']);
  });
});
