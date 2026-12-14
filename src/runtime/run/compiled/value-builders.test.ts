/**
 * Compiled code's composites are born held by the register they land in (proposal 25B, rule 3),
 * unless the code says none, so no hold follows a construction.
 */

import { describe, expect, it } from 'vitest';
import { holdersOf } from '../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../definition/values/equality.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';
import { ValueBuilders } from './value-builders.ts';

const builders = new ValueBuilders({} as Lifetimes, valueSemanticsOf([]), [], () => 0);

describe("compiled code's builders", () => {
  const builtWith = (counted?: boolean) => [
    builders.tuple([], counted),
    builders.struct(0, [], counted),
    builders.variant(0, 0, [], counted),
    builders.array([], counted),
    builders.closure(0, [], counted),
    builders.closure(0, [], counted, 1),
    builders.mapOf([], counted),
  ];

  it('make a value held once by default', () => {
    expect(builtWith().map((each) => holdersOf(each as object))).toEqual(builtWith().map(() => 1));
  });

  it('make a value held by none where its register is not counted', () => {
    expect(builtWith(false).map((each) => holdersOf(each as object))).toEqual(
      builtWith(false).map(() => 0),
    );
  });
});
