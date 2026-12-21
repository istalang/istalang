/**
 * The code `annotation` lowers to (§5.5): a constant per field loop pass and per instance, so
 * instances of one representation share an entry and a loop over fields stays one run-time loop,
 * each pass and each instance reading its own annotation. What the calls give is the conformance
 * tree's (test/conformance/05-declarations/05-annotations/annotation-reads.test.ista).
 */

import { describe, expect, it } from 'vitest';
import { definitionOf, mainGives, programRunning } from '../../../../test/main-runs.test-kit.ts';
import { lines } from '../../parser/parse.test-kit.ts';
import { entriesNamed, sharedEntries } from '../tables/folding/folding.test-kit.ts';

const declarations = lines(
  'struct Column { name: String }',
  'struct A:',
  '  @Column{"a_x"}',
  '  x: Int',
  '',
  '  y: Int',
  'struct B:',
  '  p: Int',
  '',
  '  @Column{"b_q"}',
  '  q: Int',
  '',
  '  r: Int',
  'fn columns<S: { [_]: Int }>() -> String:',
  '  let out = ""',
  '  for K in keyof S:',
  '    out = out + (annotation<Column, S, K>()?.name ?? K) + ";"',
  '  out',
);
const body = '[columns<A>(), columns<B>()]';

describe('annotation reads', () => {
  it('fold instances whose passes differ only in the annotation each reads', () => {
    const definition = definitionOf(programRunning('Array<String>', body, declarations));
    expect(entriesNamed(definition, '/pkg/main.columns<')).toEqual(['/pkg/main.columns<_>']);
    expect(sharedEntries(definition).get('/pkg/main.columns<_>')).toBe(2);
  });

  it('read each pass and each instance its own annotation in the shared entry', async () => {
    expect(await mainGives('Array<String>', body, declarations)).toEqual(['a_x;y;', 'p;b_q;r;']);
  });
});
