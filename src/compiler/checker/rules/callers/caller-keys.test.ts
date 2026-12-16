/**
 * Callers' keys across edits of a program (§6.1): an edit that keeps a caller's name, its
 * parameters and, for a lambda, what tells it from its siblings keeps its key; renaming it, or a
 * sibling lambda of its type added beside it, re-keys it.
 */

import { describe, expect, it } from 'vitest';
import { programGives } from '../../../../../test/main-runs.test-kit.ts';

/**
 * The keys `remember` reads, called from `counter`, from a local function in `panel` and from a
 * lambda nested in it, in the program `program` declares beside them.
 */
async function keysOf(program: string): Promise<unknown> {
  return await programGives(`${program}
fn remember() -> String: __caller?.toString() ?? "none"

live async fn main() -> Array<String>: [counter(), ...panel()]
`);
}

const base = `
fn counter() -> String: remember()

fn panel() -> Array<String>:
  fn row(n: Int) -> Array<String>:
    const cell = fn() -> String: remember()
    [remember(), cell()]
  row(1)
`;

describe('callers keep their keys', () => {
  it('across lines above, formatting, comments, other functions and an overload beside', async () => {
    const keys = await keysOf(base);
    const edited = `
# A comment above everything.
fn unrelated() -> Int: 1

fn counter(n: Int) -> String: "overload"

fn counter() -> String:
  # the body reformatted
  remember(  )

fn panel() -> Array<String>:
  fn row(n: Int) -> Array<String>:
    const cell = fn() -> String:   remember()
    [remember(),   cell()]
  row(1)
`;
    expect(await keysOf(edited)).toEqual(keys);
  });
});

describe('callers take new keys', () => {
  it('when renamed', async () => {
    const [counter] = (await keysOf(base)) as string[];
    const renamed = `${base.replace('fn counter()', 'fn total()')}\nfn counter() -> String: total()`;
    const [total] = (await keysOf(renamed)) as string[];
    expect(total).not.toBe(counter);
  });

  it('a lambda, and what it holds, once a sibling of its type sits beside it', async () => {
    const [counter, row, cell] = (await keysOf(base)) as string[];
    const sibling = base.replace(
      '  row(1)',
      '  const other = fn(n: Int) -> Array<String>: [String(n)]\n  [...row(1), ...other(2)].slice(0, 2)',
    );
    const [counterAfter, rowAfter, cellAfter] = (await keysOf(sibling)) as string[];
    expect(counterAfter).toBe(counter);
    expect(rowAfter).not.toBe(row);
    expect(cellAfter).not.toBe(cell);
    expect(new Set([counterAfter, rowAfter, cellAfter]).size).toBe(3);
  });
});
