/**
 * A page and its setup, as a writer has them: every example is judged on the same setup, so what one
 * example doesn't use, or declares itself, never costs it the rest of what the setup gives. And what
 * a reader looks up under a built-in type is all there.
 */

import { describe, expect, it } from 'vitest';
import { checkExample, describeModule, examplesOf } from './index.ts';

const setup = `from '/std/time' import Duration, Time
from '/std/log' import *

fn limit() -> Int: 3
`;

function refusals(...page: readonly string[]) {
  return examplesOf(page.join('\n')).map((example) => checkExample(example, setup).refusal);
}

describe('a page on its setup', () => {
  it('is not refused for what an example leaves unused', () => {
    expect(refusals('```ista', 'fn f(): 1', '```', '```ista statements', 'limit()', '```')).toEqual(
      [undefined, undefined],
    );
  });

  it('keeps the other names of an import whose one name an example declares', () => {
    expect(
      refusals('```ista', 'struct Time', '', 'fn wait(d: Duration) -> Duration: d', '```'),
    ).toEqual([undefined]);
  });
});

it('groups every std function on an optional under Optional, as its statics are', () => {
  const ungrouped = describeModule('/std/json')
    .declarations.filter(({ head }) => head.includes('self: T?'))
    .map(({ name, belongsTo }) => ({ name, belongsTo }));
  expect(ungrouped).toEqual([{ name: 'toJson', belongsTo: 'Optional' }]);
});
