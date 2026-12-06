/**
 * Coherence (§8.2): a function declared in a module owning neither the type nor the trait is no
 * witness, so one that would meet a requirement of a trait in scope is warned of where declared.
 */

import { describe, expect, it } from 'vitest';
import { binderDiagnostics } from '../../../../../binder/diagnostics.ts';
import { reportedAt } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';

const point = 'struct Point { x: Int }';
const unowned = checkerDiagnostics.unownedWitness.code;

/** The codes reported for `main`, beside a module declaring `Point`. */
function codesOf(main: readonly string[]): readonly number[] {
  const files = { 'main.ista': main.join('\n'), point };
  return reportedAt('main.ista', files).codes;
}

describe('a function meeting a requirement for a type and trait its module owns neither of', () => {
  it('is warned of, a trait imported or the prelude’s', () => {
    expect(
      codesOf([
        "import Point from './point'",
        "import Encodable from '/std/json'",
        "import Json from '/std/json'",
        'fn toJson(self: Point) -> Json: none',
        'fn toString(self: Point) -> String: ""',
      ]),
    ).toEqual([unowned, unowned]);
  });

  it('is not where its signature meets no requirement, or its type is unknown', () => {
    expect(codesOf(["import Point from './point'", 'fn toString(self: Point) -> Int: 1'])).toEqual(
      [],
    );
    expect(codesOf(['fn toString(self: Pointe) -> String: ""'])).toEqual([
      binderDiagnostics.undeclared.code,
    ]);
  });

  it('is not where its module owns the type or the trait', () => {
    expect(
      reportedAt('point', { point: [point, 'fn toString(self: Point) -> String: ""'].join('\n') })
        .codes,
    ).toEqual([]);
    expect(
      codesOf([
        "import Point from './point'",
        'trait Shown { fn shown(self: Self) -> String }',
        'fn shown(self: Point) -> String: ""',
      ]),
    ).toEqual([]);
  });
});
