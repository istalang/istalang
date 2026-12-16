/**
 * Proposal 21's written operators (phase 3b, Rule 6): an extern spells a difference in its key,
 * which stores keep. How a difference checks and runs is a conformance test
 * (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { definitionOf, programRunning } from '../main-runs.test-kit.ts';

describe('an extern taking a difference', () => {
  /** The keys of `main`'s externs, `declaration` called by `call` from a live `main`. */
  function keysOf(declaration: string, call: string): readonly string[] {
    const definition = definitionOf(
      programRunning('Int', call, declaration, "import * as json from '/std/json'"),
    );
    return definition.functions.flatMap((each) =>
      each.kind === 'extern' && each.key.startsWith('/pkg/main.') ? [each.key] : [],
    );
  }

  it('spells it in its key, written or generic', () => {
    expect(keysOf('extern fn nz(code: Int - 0) -> Int', 'nz(3)')).toEqual([
      '/pkg/main.nz(Int - 0)',
    ]);
    expect(keysOf('extern fn ns(s: String - "") -> Int', 'ns("a")')).toEqual([
      '/pkg/main.ns(String - "")',
    ]);
    expect(keysOf('extern fn em<T: json.Encodable>(x: T - None) -> Int', 'em<Int?>(3)')).toEqual([
      '/pkg/main.em(T - None)',
    ]);
  });
});
