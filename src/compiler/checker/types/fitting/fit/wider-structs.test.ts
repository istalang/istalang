/**
 * The arguments of the wider-struct report (§5.2), read by its message. Where it is reported is a
 * conformance test (test/conformance/05-declarations/02-structs/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../../compile.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { widerStruct } = checkerDiagnostics;

const structs = [
  'struct Point { x: Int, y: Int }',
  'struct Point3 { x: Int, y: Int, z: Int }',
  'struct Wide { x: Int, y: String, z: Int }',
  'struct Label { title: String }',
  'struct Box<T> { v: T }',
  'struct Pair<A, B> { a: A, b: B }',
];

describe('the wider-struct report', () => {
  const argumentsFor = (line: string) => {
    const program = stdProgramOf({ 'main.ista': [...structs, line, ''].join('\n') });
    return diagnosedAt(program, 'main.ista').diagnostics.map((each) =>
      widerStruct.argumentsOf(each),
    );
  };

  it('names the wider struct inside the type found, and the struct type it stands for', () => {
    expect(argumentsFor('fn f(q: Box<Point3>) -> Box<Point>: q')).toEqual([
      [
        {
          expected: 'Box<Point>',
          found: 'Box<Point3>',
          inside: { wider: 'Point3', narrower: 'Point' },
          named: 'Point',
        },
      ],
    ]);
  });

  it('says only that the struct found has more fields where it is the whole type', () => {
    expect(argumentsFor('fn f(q: Point3) -> Point: q')).toEqual([
      [{ expected: 'Point', found: 'Point3', inside: undefined, named: 'Point' }],
    ]);
  });
});
