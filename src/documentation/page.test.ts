/**
 * A page and its setup, as a writer has them: what one example doesn't use, or declares itself, never
 * costs it the rest of what the setup gives, and what it declares stands for the ones after it. And what
 * a reader looks up under a built-in type is all there.
 */

import { describe, expect, it } from 'vitest';
import { checkExamples, describeModule } from './index.ts';

const setup = `from '/std/time' import Duration, Time
from '/std/log' import *

fn limit() -> Int: 3
`;

function refusals(...page: readonly string[]) {
  return checkExamples(page.join('\n'), setup).map(({ refusal }) => refusal);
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

/** A fence of a page: the words after `ista`, and its code. */
type Fence = readonly [words: string, code: string];

const pageOf = (...fences: readonly Fence[]) =>
  fences.flatMap(([words, code]) => [`\`\`\`ista${words}`, code, '```']);

const isRefused = (...fences: readonly Fence[]) =>
  refusals(...pageOf(...fences)).map((refusal) => refusal !== undefined);

describe('what an example declares', () => {
  const ticket =
    "from '/std/log' import info\n\nstruct Ticket { fare: Int }\n\nfn fare(t: Ticket): t.fare";

  it('stands for the examples after it, its imports included, and not for those before', () => {
    const use: Fence = [' statements', 'info(`${fare(Ticket{fare: 1})}`)'];
    expect(isRefused(['', ticket], use, ['', 'struct Other'], use)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(isRefused(use, ['', ticket])).toEqual([true, false]);
  });

  it('gives way to a later example declaring it otherwise', () => {
    const later = 'struct Ticket { price: Int }';
    const use = (field: string): Fence => [' statements', `Ticket{${field}: 1}.${field}`];
    const first = 'struct Ticket { fare: Int }';
    expect(isRefused(['', first], ['', later], use('price'), use('fare'))).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it('refuses a later example that breaks an earlier one, naming its line, and passes nothing on', () => {
    const [, breaking, after] = checkExamples(
      pageOf(
        ['', ticket],
        ['', 'struct Ticket { price: Int }'],
        [' statements', 'const x: String = fare(Ticket{fare: 1})'],
      ).join('\n'),
    );
    expect(breaking?.refusal).toContain("What it stands on doesn't check: line 6, error ");
    expect(after?.refusal).toContain('error 5001');
  });

  it("stands without its module's docstring, and beside statements whatever it is named", () => {
    const documented = '"""What it is for,\nand more."""\n\nfn example(): 1';
    expect(isRefused(['', documented], [' statements', 'example() + 1'])).toEqual([false, false]);
  });

  it("takes the place of the setup's", () => {
    expect(
      isRefused(['', 'fn limit() -> String: "none"'], [' statements', 'limit() + "!"']),
    ).toEqual([false, false]);
  });

  it('stands for nothing where the example is refused, meant to be or not, or is a test module', () => {
    const use: Fence = [' statements', 'known()'];
    expect(isRefused([' error 4000', 'fn known(): missing'], use)).toEqual([false, true]);
    expect(isRefused(['', 'fn known(): missing'], use)).toEqual([true, true]);
    expect(isRefused([' title="a.test.ista"', 'fn known(): 1'], use)).toEqual([false, true]);
  });

  it("leaves the setup's problem on the setup's own line", () => {
    const [, second] = checkExamples(
      pageOf(['', ticket], [' statements', 'fare(Ticket{fare: 1})']).join('\n'),
      'fn g(): 1\nfn h(): missing()\n',
    );
    expect(second?.refusal).toContain('setup line 2, ');
  });
});

it('groups every std function on an optional under Optional, as its statics are', () => {
  const ungrouped = describeModule('/std/json')
    .declarations.filter(({ head }) => head.includes('self: T?'))
    .map(({ name, belongsTo }) => ({ name, belongsTo }));
  expect(ungrouped).toEqual([{ name: 'toJson', belongsTo: 'Optional' }]);
});
