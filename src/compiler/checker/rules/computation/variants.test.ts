/**
 * A persisted annotation carries an enum constructor's value as a constant computes it (§5.1, §5.3):
 * its defaults filled. How constants compute variants is a conformance test
 * (test/conformance/05-declarations/01-top-level-declarations/).
 */

import { expect, it } from 'vitest';
import { readDefinition } from '../../../../definition/definition.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';

const lib = `enum End<T>:
  Open
  Exclusive(at: T)
  Inclusive(at: T, again: T = at)
  Many(...bounds: Array<T>)

const last: End<Int> = Inclusive(-1)
struct Label { end: End<Int> }`;

it('persists a defaulted variant in an annotation', () => {
  const main = `import End, Label, last from '/pkg/lib'

const alias = last
const ends: Array<End<Int>> = [Open, End.Exclusive(-1), End.Inclusive(again: 4, at: 3)]
const positions: Map<End<Int>, Int> = [last: 1, End.Exclusive(-1): 2, alias: 3]
const many: End<Int> = Many(1, ...[2, 3])
const named: End<Int> = Many(bounds: [1, 2, 3])

@Label{end: Inclusive(-1)}
live async fn main() -> Bool:
  const local: Array<End<Int>> = [Open, End.Exclusive(-1), End.Inclusive(3, 4)]
  ends == local and last == End.Inclusive(-1, -1) and positions.size() == 2 and positions[alias] == 3 and many == named`;
  const encoded = readDefinition(compiledEncoded(main, { lib }).bytes);
  expect(encoded.definition.functions.flatMap((entry) => entry.annotations)).toContainEqual(
    expect.objectContaining({
      kind: 'struct',
      fields: [expect.objectContaining({ kind: 'variant', variant: 2, fields: [-1n, -1n] })],
    }),
  );
});
