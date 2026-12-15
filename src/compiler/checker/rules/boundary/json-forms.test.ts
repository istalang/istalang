/**
 * What the checker says of a type that can't cross as JSON (§17.4): a codec declared with another
 * result is no codec and says what it gives, and a union's refusal says which unions cross. Which
 * types cross is conformance (test/conformance/17-programs-and-the-host/04-values-at-the-boundary/).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

describe('a codec declared with another result', () => {
  it('is no codec, and says what it gives', () => {
    const main = [
      "import Encodable from '/std/json'",
      'struct Point { x: Int }',
      'fn toJson(self: Point) -> Point: self',
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Point>()',
    ].join('\n');
    const [unmet, ...rest] = diagnosedAt(
      stdProgramOf({ 'main.ista': main }),
      'main.ista',
    ).diagnostics;
    expect([unmet?.code, rest]).toEqual([checkerDiagnostics.notConforming.code, []]);
    expect(unmet?.message).toContain("'toJson' giving Json, where the one declared gives Point");
  });
});

describe('a union crossing as JSON', () => {
  it('says which unions cross', () => {
    const main = [
      "import Encodable from '/std/json'",
      'fn writes<T: Encodable>(of: T? = none) -> Int: 1',
      'fn main() -> Int: writes<Int | String>()',
    ].join('\n');
    const [unmet] = diagnosedAt(stdProgramOf({ 'main.ista': main }), 'main.ista').diagnostics;
    expect(unmet?.message).toBe(
      "Int | String doesn't satisfy Encodable: it needs a JSON form, which a union has only as an optional or as literals.",
    );
  });
});
