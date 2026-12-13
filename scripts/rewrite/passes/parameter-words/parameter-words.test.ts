/**
 * The parameter-words pass on hand-picked sources: `esc` written where a function keeps a
 * parameter, through the callers that then keep theirs, and a `clone` where a lambda keeps one.
 */

import { describe, expect, it } from 'vitest';
import { applyEdits } from '../../../../src/foundation/text/edits.ts';
import { readIsta } from '../../pass.ts';
import { parameterWords } from './index.ts';

function rewritten(text: string): string {
  const rewrites = parameterWords(readIsta('main.ista', text));
  return applyEdits(
    text,
    rewrites.flatMap(({ edits }) => edits),
  );
}

const archive = 'shared struct Archive { all: Array<Array<Int>> = [] }\n';

describe('parameter words', () => {
  it('writes esc on a kept parameter and on the callers passing theirs on', () => {
    const text = `${archive}fn keep(xs: Array<Int>, a: Archive): a->all.push(xs)\nfn pass(ys: Array<Int>, a: Archive): keep(ys, a)\n`;
    expect(rewritten(text)).toBe(
      `${archive}fn keep(esc xs: Array<Int>, a: Archive): a->all.push(xs)\nfn pass(esc ys: Array<Int>, a: Archive): keep(ys, a)\n`,
    );
  });

  it('keeps a clone where a lambda keeps its plain parameter', () => {
    const each = 'fn each(rows: Array<Array<Int>>, f: fn(Array<Int>)): for r in rows: f(r)\n';
    const text = `${archive}${each}fn all(rows: Array<Array<Int>>, a: Archive): each(rows, fn(r): a->all.push(r))\n`;
    expect(rewritten(text)).toBe(
      `${archive}${each}fn all(rows: Array<Array<Int>>, a: Archive): each(rows, fn(r): a->all.push(clone(r)))\n`,
    );
  });

  it('changes nothing that keeps nothing', () => {
    const text = 'fn total(xs: Array<Int>) -> Int: xs.length()\n';
    expect(rewritten(text)).toBe(text);
  });
});
