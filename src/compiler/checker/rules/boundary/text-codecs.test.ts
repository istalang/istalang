/**
 * Which types cross as their text (§17.4's table; json-forms.ts `crossesAsText`): read off the
 * reading codec the program finds, so the std's text types and a project's own type written the
 * same way cross as a string, and no other.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedApart, parameterTypesOf } from '../../check.test-kit.ts';

const main = [
  "import * as json from '/std/json'",
  "import Decimal from '/std/decimal'",
  "import Duration from '/std/time'",
  'struct Code { text: String }',
  'fn toString(self: Code) -> String: self.text',
  'fn Code.parse(text: String) -> Result<Code>: Ok(Code{text: text})',
  'fn toJson(self: Code) -> json.Json: json.encodeText(self)',
  'fn Code.fromJson(value: json.Json, path: String) -> Result<Code>: json.decodeText(value, path)',
  'struct Plain { text: String }',
  'fn crossing(decimal: Decimal, duration: Duration, code: Code, plain: Plain, count: Int): ()',
].join('\n');

describe('a type crossing as its text', () => {
  it('is one whose reading codec calls decodeText alone, the std’s or a project’s', () => {
    const program = stdProgramOf({ 'main.ista': main });
    const checker = checkedApart(program);
    const types = parameterTypesOf(checker, program, 'crossing');
    expect(types.map((type) => checker.json.crossesAsText(type))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});
