/**
 * A field loop over the meet of two open records (§11.2, B192): `for K in keyof(S & T)` visits each
 * key of the instance once, in name order, whichever part names it; its passes are checked for the
 * keys each part names and once for the others, and what a pass fails is reported there.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, joinedCalls, runMain } from '../written-types.test-kit.ts';

const structs = ['struct Wide { z: Bool, y: String, x: Int }', 'struct Pair { x: Int, y: String }'];

describe('a loop over the keys of a meet of open records', () => {
  const declarations = [
    ...structs,
    'fn names<S: { x: Int }, T: { y: String }>(v: S & T) -> String:',
    '  let seen: Array<String> = []',
    '  for K in keyof(S & T):',
    '    _ = v[K]',
    '    seen.push(K)',
    '  seen.join(",")',
    'fn overlap<S: { x: Int }, T: { x: Int, y: String }>(v: S & T) -> String:',
    '  let seen: Array<String> = []',
    '  for K in keyof(S & T):',
    '    seen.push(K)',
    '  seen.join(",")',
    'fn typed<S: { x: Int }, T: { y: String }>(v: S & T) -> String:',
    '  let seen: Array<String> = []',
    '  for K in keyof(S & T):',
    '    match v[K]:',
    '      case Int as n: seen.push(`I${n}`)',
    '      case String as s: seen.push(`S${s}`)',
    '      case _: seen.push("?")',
    '  seen.join(",")',
  ];

  it('checks without error', () => {
    expect(codesOf(...declarations)).toEqual([]);
  });

  it('visits each key once, in name order, a key both parts name included', async () => {
    const calls = [
      'names(Wide{z: true, y: "a", x: 1})',
      'names(Pair{x: 1, y: "b"})',
      'overlap(Wide{z: true, y: "a", x: 1})',
      'typed(Wide{z: true, y: "a", x: 1})',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe(
      'x,y,z|x,y|x,y,z|I1,Sa,?',
    );
  });

  it('reports what a key one part names fails, in that pass', () => {
    const body = [
      'fn bad<S: { x: Int }, T: { y: String }>(v: S & T) -> Int:',
      '  for K in keyof(S & T):',
      '    const n: Int = v[K]',
      '  1',
    ];
    expect(codesOf(...body)).toEqual([
      checkerDiagnostics.typeMismatch.code,
      checkerDiagnostics.typeMismatch.code,
    ]);
    const decided = [
      'fn ok<S: { x: Int }, T: { y: String }>(v: S & T) -> Int:',
      '  for K in keyof(S & T):',
      '    if K == "x":',
      '      const n: Int = v[K]',
      '  1',
    ];
    expect(codesOf(...decided)).toEqual([]);
  });
});
