import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../../../compile.test-kit.ts';
import { reportedCodes } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { unknownField, typeMismatch, widerStruct } = checkerDiagnostics;

const structs = [
  'struct Point { x: Int, y: Int }',
  'struct Point3 { x: Int, y: Int, z: Int }',
  'struct Wide { x: Int, y: String, z: Int }',
  'struct Label { title: String }',
  'struct Box<T> { v: T }',
  'struct Pair<A, B> { a: A, b: B }',
];

/** The codes `line` reports after the structs above. */
const codesWith = (line: string) => reportedCodes([...structs, line, ''].join('\n'));

describe('a wider struct where a struct type is expected (§5.2)', () => {
  it.each([
    'fn f(q: Point3) -> Point: q',
    'fn f(q: Point3) -> struct { x: Int, y: Int }: q',
    'fn g(p: Point) -> Int: p.x\nfn f(q: Point3) -> Int: g(q)',
  ])('is refused, naming the open form: %s', (line) => {
    expect(codesWith(line)).toEqual([widerStruct.code]);
  });

  it.each([
    'fn f(q: Point3) -> Point?: q',
    'fn f(q: Point3?) -> Point?: q',
    'fn f(q: Point3) -> Point | Label: q',
    'fn f(q: Point3 | Label) -> Point | Label: q',
    'fn f(qs: Array<Point3>) -> Array<Point>: qs',
    'fn f(q: Box<Point3>) -> Box<Point>: q',
    'fn f(q: Box<Point3?>) -> Box<Point?>: q',
    'fn f(q: Point3 | "a") -> Point | String: q',
    'fn f(q: Pair<Point3, Int>) -> Pair<Point, Int?>: q',
    'fn f(q: (Point3, Int)) -> (Point, Int): q',
  ])(
    'is refused naming the open form inside an optional, a union or a type argument: %s',
    (line) => {
      expect(codesWith(line)).toEqual([widerStruct.code]);
    },
  );

  it('is a plain mismatch where anything else inside differs too', () => {
    expect(codesWith('fn f(q: Point3 | Int) -> Point | Label: q')).toEqual([typeMismatch.code]);
    expect(codesWith('fn f(q: Box<Wide>) -> Box<Point>: q')).toEqual([typeMismatch.code]);
  });

  it('leaves a literal with a field too many to its own report', () => {
    expect(codesWith('const p: Point = struct { x: 1, y: 2, z: 3 }')).toEqual([unknownField.code]);
  });

  it('is a plain mismatch where a shared field has another type, which no open form mends', () => {
    expect(codesWith('fn f(q: Wide) -> Point: q')).toEqual([typeMismatch.code]);
  });

  it('is taken by the open forms the report names', () => {
    expect(
      codesWith('fn g<S extends Point>(p: S) -> Int: p.x\nfn f(q: Point3) -> Int: g(q)'),
    ).toEqual([]);
    expect(
      codesWith('fn g<S: { x: Int }>(p: S) -> Int: p.x\nfn f(q: Point3) -> Int: g(q)'),
    ).toEqual([]);
  });
});

describe('the wider-struct report', () => {
  const argumentsFor = (line: string) => {
    const program = stdProgramOf({ 'main.ista': [...structs, line, ''].join('\n') });
    checkedAfterStd(program);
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
