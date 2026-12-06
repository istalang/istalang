/**
 * Coherence (§8.2): a function declared in a module owning neither the type nor the trait is no
 * witness, so one that would meet a requirement is warned of where the module needs the trait for
 * the type, and a local helper it never needs so is left alone.
 */

import { describe, expect, it } from 'vitest';
import { binderDiagnostics } from '../../../../binder/diagnostics.ts';
import { reportedAt } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const point = 'struct Point { x: Int }';
const unowned = checkerDiagnostics.unownedWitness.code;

/** The codes reported for `main`, beside a module declaring `Point`. */
function codesOf(main: readonly string[]): readonly number[] {
  const files = { 'main.ista': main.join('\n'), point };
  return reportedAt('main.ista', files).codes;
}

const importsPoint = "import Point from './point'";
const importsEncode = "import encode from '/std/json'";
const importsJson = "import Json from '/std/json'";
/** A use needing `Point` to meet `Stringable`, which it doesn't. */
const showsPoint =
  'fn show<T: Stringable>(x: T) -> String: x.toString()\nfn shown(p: Point) -> String: show(p)';
const notConforming = checkerDiagnostics.notConforming.code;

describe('a function meeting a requirement for a type and trait its module owns neither of', () => {
  it('is warned of where the module needs the trait for the type, a derived one or the prelude’s', () => {
    expect(
      codesOf([
        importsPoint,
        importsEncode,
        importsJson,
        'fn toJson(self: Point) -> Json: none',
        'fn sent(p: Point) -> Json: encode([p])',
      ]),
    ).toEqual([unowned]);
    expect(codesOf([importsPoint, 'fn toString(self: Point) -> String: ""', showsPoint])).toEqual([
      notConforming,
      unowned,
    ]);
  });

  it('is not where the module never needs the trait for the type: a local helper', () => {
    expect(
      codesOf([
        importsPoint,
        importsJson,
        'fn toJson(self: Point) -> Json: none',
        'fn sent(p: Point) -> Json: p.toJson()',
      ]),
    ).toEqual([]);
  });

  it('is not where its signature meets no requirement, or its type is unknown', () => {
    expect(codesOf([importsPoint, 'fn toString(self: Point) -> Int: 1', showsPoint])).toEqual([
      notConforming,
    ]);
    expect(codesOf(['fn toString(self: Pointe) -> String: ""'])).toEqual([
      binderDiagnostics.undeclared.code,
    ]);
  });

  it('is not where its module owns the type or the trait', () => {
    expect(
      reportedAt('point', {
        point: [
          point,
          "import encode from '/std/json'",
          "import Json from '/std/json'",
          'fn toJson(self: Point) -> Json: none',
          'fn sent(p: Point) -> Json: encode(p)',
        ].join('\n'),
      }).codes,
    ).toEqual([]);
    expect(
      codesOf([
        importsPoint,
        'trait Shown { fn shown(self: Self) -> String }',
        'fn shown(self: Point) -> String: ""',
        'fn show<T: Shown>(x: T) -> String: x.shown()',
        'fn main(p: Point) -> String: show(p)',
      ]),
    ).toEqual([]);
  });
});
