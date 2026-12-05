import { describe, expect, it } from 'vitest';
import { reportedCodes } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { typeMismatch, widerStruct } = checkerDiagnostics;

const structs = [
  'struct Point { x: Int, y: Int }',
  'struct Point3 { x: Int, y: Int, z: Int }',
  'struct Wide { x: Int, y: String, z: Int }',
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
