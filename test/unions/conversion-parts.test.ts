/**
 * Converting a value part by part (§8.1) reads one decomposition of the conversion in three
 * places: the emitted code rebuilds the value, a top-level constant is computed at compile time,
 * and lifetime analysis walks it (rules/lifetimes/conversion-witnesses.test.ts). Each case here
 * converts one family of parts and reads the result back, so a part dropped, reordered or
 * converted at the wrong type changes the number. A top-level `const` must hold what the same
 * conversion computes when it runs, so each case is run both ways and the two must agree.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, runMain } from '../written-types.test-kit.ts';

interface Conversion {
  readonly name: string;
  readonly declarations: readonly string[];
  /** The converted value `wide`, read as an `Int` from a `narrow` one. */
  readonly narrow: string;
  readonly wide: string;
  readonly read: string;
  readonly gives: number;
}

const conversions: readonly Conversion[] = [
  {
    name: 'map values',
    declarations: [],
    narrow: 'Map<String, Array<Int>> = ["a": [1, 2], "b": [3]]',
    wide: 'Map<String, Array<Int?>>',
    read: '(wide["a"][1] ?? 0) * 10 + (wide["b"][0] ?? 0)',
    gives: 23,
  },
  {
    name: 'tuple elements',
    declarations: [],
    narrow: '(Int, Array<Int>, Map<String, Int>) = (1, [2], ["k": 3])',
    wide: '(Int?, Array<Int?>, Map<String, Int?>)',
    read: '(wide.0 ?? 0) * 100 + (wide.1[0] ?? 0) * 10 + (wide.2["k"] ?? 0)',
    gives: 123,
  },
  {
    name: 'a struct as a shape, the fields laid out in name order',
    declarations: ['struct P { y: Array<Int>, x: Int }'],
    narrow: 'P = P{y: [2], x: 1}',
    wide: '{x: Int?, y: Array<Int?>}',
    read: '(wide.x ?? 0) * 10 + (wide.y[0] ?? 0)',
    gives: 12,
  },
  {
    name: 'a generic struct, each field at its own conversion',
    declarations: ['struct G<T> { z: Array<T>, a: Map<String, T>, m: (T, T) }'],
    narrow: 'G<Int> = G{z: [1], a: ["k": 2], m: (3, 4)}',
    wide: 'G<Int?>',
    read: '(wide.z[0] ?? 0) * 1000 + (wide.a["k"] ?? 0) * 100 + (wide.m.0 ?? 0) * 10 + (wide.m.1 ?? 0)',
    gives: 1234,
  },
  {
    name: 'a shape of shapes',
    declarations: [],
    narrow: '{a: Int, b: {c: Array<Int>}} = struct{a: 1, b: struct{c: [2]}}',
    wide: '{a: Int?, b: {c: Array<Int?>}}',
    read: '(wide.a ?? 0) * 10 + (wide.b.c[0] ?? 0)',
    gives: 12,
  },
  {
    name: 'literals into their base inside a collection',
    declarations: ['type S = "a" | "b"'],
    narrow: 'Map<String, Array<S>> = ["k": ["a", "b"]]',
    wide: 'Map<String, Array<String>>',
    read: 'if wide["k"][0] == "a" and wide["k"][1] == "b": 2 else: 0',
    gives: 2,
  },
];

describe('a conversion of parts rebuilds each part at its own type (§8.1)', () => {
  it.each(conversions)('through $name, at run time and as a top-level constant', async (c) => {
    const asConstant = [
      ...c.declarations,
      `const narrow: ${c.narrow}`,
      `const wide: ${c.wide} = narrow`,
    ];
    const asLocal = [`const narrow: ${c.narrow}`, `const wide: ${c.wide} = narrow`, c.read];
    expect(await runMain('Int', asLocal.join('\n  '), c.declarations)).toBe(c.gives);
    expect(await runMain('Int', c.read, asConstant)).toBe(c.gives);
  });

  it('keeps an enum payload and a recursive enum converted variant by variant', async () => {
    const declarations = [
      'enum L<T>:',
      '  Nil',
      '  Cons(h: T, t: L<T>, w: Array<T>)',
      'fn sum(l: L<Int?>) -> Int:',
      '  match l:',
      '    case Nil: 0',
      '    case Cons(h, t, w): (h ?? 0) + (w[0] ?? 0) + sum(t)',
    ];
    const body = [
      'const l: L<Int> = L.Cons(h: 1, t: L.Cons(h: 2, t: L.Nil, w: [20]), w: [10])',
      'sum(l) + sum(L.Nil)',
    ].join('\n  ');
    expect(await runMain('Int', body, declarations)).toBe(33);
  });

  it('computes no constant for a conversion only the runtime makes, and says so', () => {
    expect(
      codesOf(
        'const u: Int | String = 1',
        'const xs: Array<Int | String> = [u]',
        'const ys: Array<Int | String | Bool> = xs',
      ),
    ).toEqual([checkerDiagnostics.notConstant.code]);
  });

  it('computes a function converted part by part as the closure wrapping it (§5.1)', async () => {
    const declarations = [
      'fn h(x: Int) -> Int: x',
      'const fs: Array<fn(Int) -> Int> = [h]',
      'const fo: Array<fn(Int) -> Int?> = fs',
    ];
    expect(await runMain('Int', 'fo[0](5) ?? 0', declarations)).toBe(5);
  });
});
