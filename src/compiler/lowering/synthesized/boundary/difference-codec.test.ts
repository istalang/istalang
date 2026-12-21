/**
 * A difference over a type parameter crosses by the codec of the type each instantiation reduces it
 * to (proposal 21, Rule 6; §8.2), so a type with a codec of its own gets no derived one beside it.
 * What a difference reads and writes as JSON is conformance
 * (test/conformance/17-programs-and-the-host/04-values-at-the-boundary/difference-json.ista).
 */

import { expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkProgram } from '../../../checker/wiring/program/program-checking.ts';
import { diagnose, mainOf } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { Program } from '../../../program/program.ts';
import { lowerStarts } from '../../lower.ts';
import { StdLowering } from '../../tables/std/std-lowering.ts';

/** The entry of `program`'s `main`; throws when it doesn't compile. */
function entryOf(program: Program) {
  const reported = [...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics);
  const entry = mainOf(program, idOf('main'));
  if (reported.length > 0 || entry === undefined) {
    const messages = reported.map(({ code, message }) => `${code} ${message}`);
    throw new Error(`main doesn't compile: ${messages.join('; ')}`);
  }
  return entry;
}

/**
 * Writes an `Int?`, which the json module's codec of `T?` writes as `T - None` at `T = Int`: the
 * only way this program writes an `Int`.
 */
const writingOptional = [
  "from '/std/json' import * as json",
  'live async fn main() -> String:',
  '  const present = 8 as Int?',
  '  json.stringify(present)',
].join('\n');

it('leaves a type with a codec of its own no derived one', () => {
  // Over a std lowering of its own, so no std instance another program lowered first is taken over.
  const program = stdProgramOf({ main: writingOptional });
  const lowered = lowerStarts(checkProgram(program), entryOf(program), {
    std: new StdLowering(),
  }).definition;
  expect(lowered.functions.map(({ name }) => name)).not.toContain('json._toJson<Int>');
});
